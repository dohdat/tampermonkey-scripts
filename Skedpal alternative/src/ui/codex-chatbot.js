import { CODEX_CHATBOT_ACTIONS_CLOSE_TAG, CODEX_CHATBOT_ACTIONS_OPEN_TAG, CODEX_CHATBOT_CONTEXT_MATCH_MIN_LENGTH, CODEX_CHATBOT_CONTEXT_TASK_LIMIT, CODEX_CHATBOT_HISTORY_MAX_MESSAGES, FIVE, SIX, chatBubbleIconSvg, closeIconSvg, sendIconSvg } from "./constants.js";
import {
  applyCodexChatActions,
  formatCodexActionSummary,
  parseCodexChatActions
} from "./codex-chat-actions.js";
import {
  formatCodexChatAttachmentSummary,
  getCodexChatClipboardImageFiles,
  readCodexChatImageAttachments,
  renderCodexChatAttachmentPreviews
} from "./codex-chat-attachments.js";
import { buildCodexChatInitialSearchContext, resolveCodexChatSearchResponse } from "./codex-chat-search.js";
import { formatCodexUndoSummary, showCodexChatUndoBanner, undoCodexChatActions } from "./codex-chat-undo.js";
import { requestCodexCliChat, requestCodexCliResume, requestCodexCliWarm } from "./codex-cli-client.js";
import { buildIconButton } from "./icon-button.js";
import { state } from "./state/page-state.js";

const CHATBOT_ROOT_ID = "codex-chatbot-root";
const CHATBOT_ATTACHMENT_REMOVE_SELECTOR = "[data-test-skedpal='codex-chatbot-attachment-remove']";
const CHATBOT_CLOSE_SELECTOR = "[data-test-skedpal='codex-chatbot-close']";
const RESUME_COMMAND = "/resume";
const UNDO_COMMAND = "/undo";
const PRIORITY_CONTEXT_SCALE = "Priority scale: internal 5=P1 highest, 4=P2 high, 3=P3 medium, 2=P4 low, 1=P5 lowest. Higher internal number means higher priority; lower P label means higher priority.";

let chatHistory = [];
let isSending = false;
let lastActionUndo = null;
let pendingImageAttachments = [];
let refs = null;

function setTestId(node, value) { node.setAttribute("data-test-skedpal", value); return node; }

function getSectionNameById(settings = {}) {
  return new Map(
    (settings?.sections || [])
      .filter((section) => section?.id)
      .map((section) => [section.id, section.name || section.id])
  );
}

function getSubsectionNameById(settings = {}) {
  const names = new Map();
  Object.values(settings?.subsections || {}).forEach((list) => {
    (list || []).forEach((subsection) => {
      if (subsection?.id) {
        names.set(subsection.id, subsection.name || subsection.id);
      }
    });
  });
  return names;
}

function getTimeMapNameById(timeMaps = []) {
  return new Map(
    (Array.isArray(timeMaps) ? timeMaps : [])
      .filter((timeMap) => timeMap?.id)
      .map((timeMap) => [timeMap.id, timeMap.name || timeMap.id])
  );
}

function appendTaskContextPart(parts, condition, value) { if (condition) { parts.push(value); } }

function formatRepeatContext(repeat) { return !repeat || repeat.type === "none" ? "none" : JSON.stringify(repeat); }
function formatPriorityContext(value) { const priority = Number(value); if (!Number.isFinite(priority) || priority < 1) {return "unset";} return priority <= FIVE ? `P${SIX - priority}(internal=${priority})` : `internal=${priority}`; }

function formatTimeMapRefs(ids = [], timeMapNames = new Map()) {
  const normalized = Array.isArray(ids) ? ids.filter(Boolean) : [];
  if (!normalized.length) {return "none";}
  return normalized.map((id) => `${timeMapNames.get(id) || id}(${id})`).join(",");
}

function formatTaskContextLine(task, sectionNames, subsectionNames) {
  const sectionName = sectionNames.get(task.section) || task.section || "none";
  const subsectionName = subsectionNames.get(task.subsection) || task.subsection || "none";
  const parts = [
    `id=${task.id || "missing"}`,
    `title=${task.title}`,
    `section=${sectionName}(${task.section || ""})`,
    `subsection=${subsectionName}(${task.subsection || ""})`,
    `priority=${formatPriorityContext(task.priority)}`,
    `durationMin=${task.durationMin || "unset"}`,
    `repeat=${formatRepeatContext(task.repeat)}`
  ];
  appendTaskContextPart(parts, task.deadline, `deadline=${task.deadline}`);
  appendTaskContextPart(parts, task.startFrom, `startFrom=${task.startFrom}`);
  appendTaskContextPart(parts, task.scheduleStatus, `scheduleStatus=${task.scheduleStatus}`);
  appendTaskContextPart(parts, task.subtaskParentId, `parentTask=${task.subtaskParentId}`);
  return `- ${parts.join("; ")}`;
}

function normalizeContextText(value) { return String(value || "").trim().toLowerCase(); }

function promptIncludesContextValue(promptText, value) {
  const normalized = normalizeContextText(value);
  return normalized.length >= CODEX_CHATBOT_CONTEXT_MATCH_MIN_LENGTH && promptText.includes(normalized);
}

function taskMatchesPromptContext(task, sectionNames, subsectionNames, promptText) {
  return [
    task.title,
    task.section,
    task.subsection,
    sectionNames.get(task.section),
    subsectionNames.get(task.subsection)
  ].some((value) => promptIncludesContextValue(promptText, value));
}

function prioritizeTasksForPrompt(activeTasks, sectionNames, subsectionNames, prompt) {
  const promptText = normalizeContextText(prompt);
  if (!promptText) {return activeTasks;}
  const matching = [];
  const remaining = [];
  activeTasks.forEach((task) => {
    if (taskMatchesPromptContext(task, sectionNames, subsectionNames, promptText)) {
      matching.push(task);
      return;
    }
    remaining.push(task);
  });
  return matching.length ? [...matching, ...remaining] : activeTasks;
}

function formatSectionContext(settings = {}) {
  const lines = [];
  const subsectionsBySection = settings?.subsections || {};
  (settings?.sections || []).forEach((section) => {
    if (!section?.id) {return;}
    const subsectionCount = (subsectionsBySection[section.id] || []).filter((subsection) => subsection?.id).length;
    lines.push(`- section id=${section.id}; name=${section.name || section.id}; subsectionCount=${subsectionCount}`);
  });
  return lines.length ? `${lines.join("\n")}\n- Exact subsection ids/templates are available through in-app search.` : "- none";
}

function buildTaskContext(tasks = [], settings = {}, timeMaps = [], prompt = "") {
  const allTasks = Array.isArray(tasks) ? tasks : [];
  const activeTasks = allTasks.filter(
    (task) => task?.title && !task.completed && !task.deleted && !task.isDeleted
  );
  const sectionNames = getSectionNameById(settings);
  const subsectionNames = getSubsectionNameById(settings);
  const prioritizedActiveTasks = prioritizeTasksForPrompt(activeTasks, sectionNames, subsectionNames, prompt);
  const visibleTasks = prioritizedActiveTasks.slice(0, CODEX_CHATBOT_CONTEXT_TASK_LIMIT);
  const taskLines = visibleTasks.map((task) => formatTaskContextLine(task, sectionNames, subsectionNames));
  const searchContext = buildCodexChatInitialSearchContext(prompt, { tasks: allTasks, settings });
  return [
    `Active task count: ${activeTasks.length}`,
    `Initial task context: showing ${visibleTasks.length} prioritized active task${visibleTasks.length === 1 ? "" : "s"}; use in-app search for exact IDs or omitted tasks.`,
    PRIORITY_CONTEXT_SCALE,
    `Default TimeMap: ${formatTimeMapRefs([settings?.defaultTimeMapId].filter(Boolean), getTimeMapNameById(timeMaps))}`,
    `Sections and subsections:\n${formatSectionContext(settings)}`,
    searchContext,
    `Active tasks:\n${taskLines.join("\n") || "- none"}`
  ].filter(Boolean).join("\n");
}

export function buildCodexChatMessages({
  prompt,
  history = chatHistory,
  tasks = state.tasksCache,
  settings = state.settingsCache,
  timeMaps = state.tasksTimeMapsCache
} = {}) {
  const recentHistory = (Array.isArray(history) ? history : [])
    .slice(-CODEX_CHATBOT_HISTORY_MAX_MESSAGES)
    .filter((entry) => entry?.role && typeof entry.content === "string");
  return [
    {
      role: "system",
      content:
        "You are Codex inside the user's SkedPal-style scheduler. Answer concisely and practically. " +
        "When asked about current tasks, use the provided context only and say when more detail is needed. " +
        `When the user asks you to create, update, or delete tasks, sections, or subsections, include a JSON array between ${CODEX_CHATBOT_ACTIONS_OPEN_TAG} and ${CODEX_CHATBOT_ACTIONS_CLOSE_TAG}. ` +
        "Supported action types are create_task, update_task, delete_task, create_section, update_section, delete_section, create_subsection, update_subsection, and delete_subsection. " +
        "Task actions support title, sectionId/sectionName, subsectionId/subsectionName, durationMin, minBlockMin, priority, deadline, startFrom, notes, timeMapId/timeMapIds, repeatText, repeat, and streakEnabled. " +
        "If you need exact task, section, or subsection matches before answering, request an in-app search with <skedpal-searches>[{\"query\":\"text\"}]</skedpal-searches>; the app will send search results back before the final answer. " +
        `${PRIORITY_CONTEXT_SCALE} Set action priority with the internal number, not the P label. ` +
        "Delete actions must use ids from context when available; prefer delete_subsection when cleaning up extra subsections. " +
        "For repeating tasks, always set repeatText such as daily, weekly, every weekday, every 2 weeks on Mon Wed, monthly, or yearly; or set repeat as {type:'custom',unit:'day|week|month|year',interval:1}. " +
        "Use ids from context when available. Keep the user-facing reply concise and do not mention the action markup."
    },
    {
      role: "system",
      content: `Current SkedPal context:\n${buildTaskContext(tasks, settings, timeMaps, prompt)}`
    },
    ...recentHistory,
    {
      role: "user",
      content: String(prompt || "").trim()
    }
  ];
}

export function buildCodexChatPrompt(options = {}) {
  return buildCodexChatMessages(options)
    .map((message) => `${message.role.toUpperCase()}:\n${message.content}`)
    .join("\n\n");
}

function buildActionOptions(options) {
  return {
    tasks: options.tasks || state.tasksCache,
    settings: options.settings || state.settingsCache,
    loadTasksFn: options.loadTasksFn || loadTasksAfterCodexActions,
    deleteTaskFn: options.deleteTaskFn,
    saveTaskFn: options.saveTaskFn,
    saveSettingsFn: options.saveSettingsFn,
    now: options.now
  };
}

async function loadTasksAfterCodexActions() {
  const { loadTasks } = await import("./tasks/tasks-actions.js");
  await loadTasks();
}

function formatCodexReply(parsedReply, summaryText) {
  const reply = parsedReply || (summaryText ? "Done." : "No response.");
  return summaryText ? `${reply}\n\n${summaryText}` : reply;
}

function renderMessage(role, content) {
  if (!refs?.messages) {return null;}
  const message = setTestId(document.createElement("article"), "codex-chatbot-message");
  message.className = `codex-chatbot__message codex-chatbot__message--${role}`;
  message.dataset.role = role;
  const label = setTestId(document.createElement("div"), "codex-chatbot-message-label");
  label.className = "codex-chatbot__message-label";
  label.textContent = role === "user" ? "You" : "Codex";
  const body = setTestId(document.createElement("div"), "codex-chatbot-message-body");
  body.className = "codex-chatbot__message-body";
  body.textContent = content || "";
  message.appendChild(label);
  message.appendChild(body);
  refs.messages.appendChild(message);
  refs.messages.scrollTop = refs.messages.scrollHeight || 0;
  return message;
}

function updateMessageContent(message, content) {
  const body = message?.children?.[1];
  if (body) { body.textContent = content || ""; }
}

function renderPendingImageAttachments() {
  renderCodexChatAttachmentPreviews(refs?.attachments, pendingImageAttachments, setTestId);
}

function setStatus(message, variant = "info") {
  if (!refs?.status) {return;}
  refs.status.textContent = message || "";
  refs.status.dataset.variant = variant;
  refs.status.classList.toggle("hidden", !message);
}

function setOpen(isOpen) {
  if (!refs?.panel || !refs?.toggle) {return;}
  refs.panel.hidden = !isOpen;
  refs.panel.classList.toggle("hidden", !isOpen);
  refs.panel.setAttribute("aria-hidden", isOpen ? "false" : "true");
  refs.toggle.setAttribute("aria-expanded", isOpen ? "true" : "false");
  if (isOpen) {
    refs.input?.focus?.();
  }
}

function setSending(nextSending) {
  isSending = nextSending;
  if (refs?.send) {
    refs.send.disabled = nextSending;
    refs.send.dataset.loading = nextSending ? "true" : "false";
  }
  if (refs?.input) {
    refs.input.disabled = nextSending;
  }
}

function trimHistory() {
  chatHistory = chatHistory.slice(-CODEX_CHATBOT_HISTORY_MAX_MESSAGES);
}

function parseResumeCommand(prompt = "") {
  const trimmed = String(prompt || "").trim();
  const lower = trimmed.toLowerCase();
  if (lower !== RESUME_COMMAND && !lower.startsWith(`${RESUME_COMMAND} `)) {
    return null;
  }
  return trimmed.slice(RESUME_COMMAND.length).trim();
}

function isUndoCommand(prompt = "") {
  return String(prompt || "").trim().toLowerCase() === UNDO_COMMAND;
}

async function undoLastCodexChanges(options = {}) {
  if (!lastActionUndo) {
    return "No Codex changes to undo.";
  }
  const summary = await undoCodexChatActions(lastActionUndo, buildActionOptions(options));
  lastActionUndo = null;
  const summaryText = formatCodexUndoSummary(summary);
  return summaryText ? `Undone last Codex changes.\n\n${summaryText}` : "Undone last Codex changes.";
}

function buildCodexPromptOptions(prompt, resumePrompt, options = {}) {
  return {
    prompt: resumePrompt === null ? prompt : resumePrompt,
    history: options.history || chatHistory,
    tasks: options.tasks || state.tasksCache,
    settings: options.settings || state.settingsCache,
    timeMaps: options.timeMaps || state.tasksTimeMapsCache
  };
}

function buildCodexRequest(prompt, options = {}) {
  const resumePrompt = parseResumeCommand(prompt);
  const codexPrompt = resumePrompt === ""
    ? ""
    : buildCodexChatPrompt(buildCodexPromptOptions(prompt, resumePrompt, options));
  return {
    attachments: options.attachments || [],
    prompt: codexPrompt,
    resume: resumePrompt !== null
  };
}

async function sendCodexRequest(request, options = {}) {
  if (request.resume) {
    return await requestCodexCliResume(request.prompt, { attachments: request.attachments, onDelta: options.onDelta });
  }
  return await requestCodexCliChat(request.prompt, { attachments: request.attachments, onDelta: options.onDelta });
}

export async function requestCodexChatReply(prompt, options = {}) {
  if (isUndoCommand(prompt)) {
    return await undoLastCodexChanges(options);
  }
  const request = buildCodexRequest(prompt, options);
  const response = await sendCodexRequest(request, { onDelta: options.onDelta });
  if (!response?.ok) {
    throw new Error(response?.error || "Codex chat failed.");
  }
  const actionOptions = buildActionOptions(options);
  const responseText = await resolveCodexChatSearchResponse(response.text || "", request, actionOptions, (nextRequest) => sendCodexRequest(nextRequest, { onDelta: options.onDelta }));
  const parsed = parseCodexChatActions(responseText);
  const actionSummary = await applyCodexChatActions(parsed.actions, actionOptions);
  if (actionSummary.undo) { lastActionUndo = actionSummary.undo; showCodexChatUndoBanner(actionSummary.undo, { ...actionOptions, onUndo: () => { lastActionUndo = null; } }); }
  const summaryText = formatCodexActionSummary(actionSummary);
  return formatCodexReply(parsed.reply, summaryText);
}

async function sendCurrentPrompt() {
  if (isSending || !refs?.input) {return;}
  const attachments = pendingImageAttachments;
  const hasAttachments = attachments.length > 0;
  const prompt = refs.input.value.trim() || (hasAttachments ? "Please review the pasted image." : "");
  if (!prompt && !hasAttachments) {
    setStatus("Ask a question first.", "error");
    return;
  }
  refs.input.value = "";
  pendingImageAttachments = [];
  renderPendingImageAttachments();
  setStatus(getPromptStatus(prompt), "loading");
  const userMessage = [prompt, formatCodexChatAttachmentSummary(attachments)].filter(Boolean).join("\n");
  renderMessage("user", userMessage);
  chatHistory.push({ role: "user", content: userMessage });
  trimHistory();
  setSending(true);
  let assistantMessage = null;
  let streamedReply = "";
  function handleCodexDelta(delta) {
    streamedReply += delta || "";
    if (streamedReply.includes("<skedpal-")) { updateMessageContent(assistantMessage, "Thinking..."); return; }
    assistantMessage = assistantMessage || renderMessage("assistant", "");
    updateMessageContent(assistantMessage, streamedReply);
  }
  try {
    const reply = await requestCodexChatReply(prompt, { attachments, onDelta: handleCodexDelta });
    chatHistory.push({ role: "assistant", content: reply });
    trimHistory();
    if (assistantMessage) { updateMessageContent(assistantMessage, reply); } else { renderMessage("assistant", reply); }
    setStatus("");
  } catch (error) {
    console.error("Codex chatbot request failed.", error);
    setStatus(error?.message || "Codex chat failed.", "error");
  } finally {
    setSending(false);
  }
}

function getPromptStatus(prompt) {
  if (isUndoCommand(prompt)) {return "Undoing...";}
  return parseResumeCommand(prompt) === null ? "Thinking..." : "Resuming...";
}

function handleToggleClick() { const isOpen = Boolean(refs?.panel?.hidden || refs?.panel?.classList?.contains("hidden")); setOpen(isOpen); if (isOpen) { requestCodexCliWarm(); } }

function handleCloseClick() { setOpen(false); }

function handleRootClick(event) {
  if (!event?.target?.closest?.(CHATBOT_CLOSE_SELECTOR)) {return;}
  event.preventDefault?.();
  event.stopPropagation?.();
  setOpen(false);
}

function handleRootPointerDown(event) {
  if (!event?.target?.closest?.(CHATBOT_CLOSE_SELECTOR)) {return;}
  event.preventDefault?.();
  event.stopPropagation?.();
  setOpen(false);
}

function handleDocumentKeydown(event) {
  if (event.key !== "Escape" || refs?.panel?.hidden) {return;}
  event.preventDefault();
  setOpen(false);
}

function handleFormSubmit(event) {
  event?.preventDefault?.();
  sendCurrentPrompt();
}

function handleInputKeydown(event) {
  if (event.key === "Escape") {
    event.preventDefault();
    setOpen(false);
    return;
  }
  if (event.key !== "Enter" || event.shiftKey) {return;}
  event.preventDefault();
  sendCurrentPrompt();
}

function handleAttachmentClick(event) {
  const remove = event?.target?.closest?.(CHATBOT_ATTACHMENT_REMOVE_SELECTOR);
  if (!remove) {return;}
  event.preventDefault?.();
  const index = Number(remove.getAttribute("data-codex-attachment-index"));
  if (!Number.isInteger(index)) {return;}
  pendingImageAttachments = pendingImageAttachments.filter((_attachment, attachmentIndex) => attachmentIndex !== index);
  renderPendingImageAttachments();
}

async function handleInputPaste(event) {
  const imageFiles = getCodexChatClipboardImageFiles(event);
  if (!imageFiles.length) {return;}
  event.preventDefault?.();
  setStatus("Attaching image...", "loading");
  try {
    const attachments = await readCodexChatImageAttachments(event);
    pendingImageAttachments = [...pendingImageAttachments, ...attachments];
    renderPendingImageAttachments();
    setStatus("");
  } catch (error) {
    console.error("Codex chatbot image paste failed.", error);
    setStatus(error?.message || "Could not attach pasted image.", "error");
  }
}

function buildHeader() {
  const header = setTestId(document.createElement("div"), "codex-chatbot-header");
  header.className = "codex-chatbot__header";
  const titleWrap = setTestId(document.createElement("div"), "codex-chatbot-title-wrap");
  titleWrap.className = "codex-chatbot__title-wrap";
  const title = setTestId(document.createElement("h2"), "codex-chatbot-title");
  title.className = "codex-chatbot__title";
  title.textContent = "Codex";
  const subtitle = setTestId(document.createElement("p"), "codex-chatbot-subtitle");
  subtitle.className = "codex-chatbot__subtitle";
  subtitle.textContent = "Ask a quick question";
  titleWrap.appendChild(title);
  titleWrap.appendChild(subtitle);
  const close = buildIconButton({
    label: "Close Codex chat",
    iconSvg: closeIconSvg,
    className: "codex-chatbot__icon-btn",
    testId: "codex-chatbot-close",
    iconTestId: "codex-chatbot-close-icon",
    labelTestId: "codex-chatbot-close-label"
  });
  header.appendChild(titleWrap);
  header.appendChild(close);
  return { header, close };
}

function buildForm() {
  const form = setTestId(document.createElement("form"), "codex-chatbot-form");
  form.className = "codex-chatbot__form";
  const attachments = setTestId(document.createElement("div"), "codex-chatbot-attachments");
  attachments.className = "codex-chatbot__attachments hidden";
  const input = setTestId(document.createElement("textarea"), "codex-chatbot-input");
  input.className = "codex-chatbot__input";
  input.rows = 2;
  input.placeholder = "Ask Codex...";
  input.setAttribute("aria-label", "Ask Codex");
  const send = buildIconButton({
    label: "Send message",
    iconSvg: sendIconSvg,
    className: "codex-chatbot__send",
    testId: "codex-chatbot-send",
    iconTestId: "codex-chatbot-send-icon",
    labelTestId: "codex-chatbot-send-label",
    type: "submit"
  });
  form.appendChild(attachments);
  form.appendChild(input);
  form.appendChild(send);
  return { attachments, form, input, send };
}

function buildWidget() {
  document.getElementById(CHATBOT_ROOT_ID)?.remove?.();
  const root = setTestId(document.createElement("div"), "codex-chatbot-root");
  root.id = CHATBOT_ROOT_ID;
  root.className = "codex-chatbot";
  const toggle = buildIconButton({
    label: "Open Codex chat",
    iconSvg: chatBubbleIconSvg,
    className: "codex-chatbot__toggle",
    testId: "codex-chatbot-toggle",
    iconTestId: "codex-chatbot-toggle-icon",
    labelTestId: "codex-chatbot-toggle-label"
  });
  toggle.setAttribute("aria-expanded", "false");
  toggle.setAttribute("aria-controls", "codex-chatbot-panel");

  const panel = setTestId(document.createElement("section"), "codex-chatbot-panel");
  panel.id = "codex-chatbot-panel";
  panel.className = "codex-chatbot__panel hidden";
  panel.hidden = true;
  panel.setAttribute("aria-label", "Codex chat");
  panel.setAttribute("aria-hidden", "true");
  panel.setAttribute("data-skedpal-tooltip-ignore", "true");

  const { header, close } = buildHeader();
  const messages = setTestId(document.createElement("div"), "codex-chatbot-messages");
  messages.className = "codex-chatbot__messages";
  const status = setTestId(document.createElement("div"), "codex-chatbot-status");
  status.className = "codex-chatbot__status hidden";
  status.setAttribute("role", "status");
  status.setAttribute("aria-live", "polite");
  const { attachments, form, input, send } = buildForm();
  panel.appendChild(header);
  panel.appendChild(messages);
  panel.appendChild(status);
  panel.appendChild(form);
  root.appendChild(panel);
  root.appendChild(toggle);
  return { root, toggle, panel, close, messages, status, attachments, form, input, send };
}

export function initCodexChatbot() {
  if (typeof document === "undefined" || !document.body) {return () => {};}
  refs = buildWidget();
  document.body.appendChild(refs.root);
  refs.root.addEventListener("click", handleRootClick);
  refs.root.addEventListener("pointerdown", handleRootPointerDown);
  refs.toggle.addEventListener("click", handleToggleClick);
  refs.close.addEventListener("click", handleCloseClick);
  refs.form.addEventListener("submit", handleFormSubmit);
  refs.attachments.addEventListener("click", handleAttachmentClick);
  refs.input.addEventListener("keydown", handleInputKeydown);
  refs.input.addEventListener("paste", handleInputPaste);
  document.addEventListener?.("keydown", handleDocumentKeydown);
  const currentRefs = refs;
  return () => {
    currentRefs.root?.removeEventListener("click", handleRootClick);
    currentRefs.root?.removeEventListener("pointerdown", handleRootPointerDown);
    currentRefs.toggle?.removeEventListener("click", handleToggleClick);
    currentRefs.close?.removeEventListener("click", handleCloseClick);
    currentRefs.form?.removeEventListener("submit", handleFormSubmit);
    currentRefs.attachments?.removeEventListener("click", handleAttachmentClick);
    currentRefs.input?.removeEventListener("keydown", handleInputKeydown);
    currentRefs.input?.removeEventListener("paste", handleInputPaste);
    document.removeEventListener?.("keydown", handleDocumentKeydown);
    currentRefs.root?.remove?.();
    if (refs === currentRefs) {
      refs = null;
      isSending = false;
      pendingImageAttachments = [];
    }
  };
}
