import {
  CODEX_CHATBOT_ACTIONS_CLOSE_TAG,
  CODEX_CHATBOT_ACTIONS_OPEN_TAG,
  CODEX_CHATBOT_CONTEXT_SUBSECTION_LIMIT,
  CODEX_CHATBOT_CONTEXT_TASK_LIMIT,
  CODEX_CHATBOT_HISTORY_MAX_MESSAGES,
  chatBubbleIconSvg,
  closeIconSvg,
  sendIconSvg
} from "./constants.js";
import {
  applyCodexChatActions,
  formatCodexActionSummary,
  parseCodexChatActions
} from "./codex-chat-actions.js";
import { requestCodexCliChat } from "./codex-cli-client.js";
import { buildIconButton } from "./icon-button.js";
import { state } from "./state/page-state.js";

const CHATBOT_ROOT_ID = "codex-chatbot-root";
const CHATBOT_CLOSE_SELECTOR = "[data-test-skedpal='codex-chatbot-close']";

let chatHistory = [];
let isSending = false;
let refs = null;

function setTestId(node, value) {
  node.setAttribute("data-test-skedpal", value);
  return node;
}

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

function appendTaskContextPart(parts, condition, value) {
  if (condition) {
    parts.push(value);
  }
}

function formatRepeatContext(repeat) {
  if (!repeat || repeat.type === "none") {return "none";}
  return JSON.stringify(repeat);
}

function formatTimeMapRefs(ids = [], timeMapNames = new Map()) {
  const normalized = Array.isArray(ids) ? ids.filter(Boolean) : [];
  if (!normalized.length) {return "none";}
  return normalized.map((id) => `${timeMapNames.get(id) || id}(${id})`).join(",");
}

function formatTemplateContext(template, timeMapNames) {
  if (!template || typeof template !== "object") {return "";}
  const parts = [];
  appendTaskContextPart(parts, template.durationMin, `templateDurationMin=${template.durationMin}`);
  appendTaskContextPart(parts, template.minBlockMin, `templateMinBlockMin=${template.minBlockMin}`);
  appendTaskContextPart(parts, template.priority, `templatePriority=${template.priority}`);
  appendTaskContextPart(
    parts,
    Array.isArray(template.timeMapIds) && template.timeMapIds.length,
    `templateTimeMapIds=${formatTimeMapRefs(template.timeMapIds, timeMapNames)}`
  );
  appendTaskContextPart(parts, template.repeat, `templateRepeat=${formatRepeatContext(template.repeat)}`);
  appendTaskContextPart(parts, template.deadline, `templateDeadline=${template.deadline}`);
  appendTaskContextPart(parts, template.startFrom, `templateStartFrom=${template.startFrom}`);
  return parts.length ? `; ${parts.join("; ")}` : "";
}

function formatTaskContextLine(task, sectionNames, subsectionNames) {
  const sectionName = sectionNames.get(task.section) || task.section || "none";
  const subsectionName = subsectionNames.get(task.subsection) || task.subsection || "none";
  const parts = [
    `id=${task.id || "missing"}`,
    `title=${task.title}`,
    `section=${sectionName}(${task.section || ""})`,
    `subsection=${subsectionName}(${task.subsection || ""})`,
    `priority=${task.priority || "unset"}`,
    `durationMin=${task.durationMin || "unset"}`,
    `repeat=${formatRepeatContext(task.repeat)}`
  ];
  appendTaskContextPart(parts, task.deadline, `deadline=${task.deadline}`);
  appendTaskContextPart(parts, task.startFrom, `startFrom=${task.startFrom}`);
  appendTaskContextPart(parts, task.scheduleStatus, `scheduleStatus=${task.scheduleStatus}`);
  appendTaskContextPart(parts, task.subtaskParentId, `parentTask=${task.subtaskParentId}`);
  return `- ${parts.join("; ")}`;
}

function formatSectionContext(settings = {}, timeMaps = []) {
  const lines = [];
  const subsectionsBySection = settings?.subsections || {};
  const timeMapNames = getTimeMapNameById(timeMaps);
  (settings?.sections || []).forEach((section) => {
    if (!section?.id) {return;}
    lines.push(`- section id=${section.id}; name=${section.name || section.id}`);
    (subsectionsBySection[section.id] || [])
      .filter((subsection) => subsection?.id)
      .slice(0, CODEX_CHATBOT_CONTEXT_SUBSECTION_LIMIT)
      .forEach((subsection) => {
        lines.push(
          `  - subsection id=${subsection.id}; name=${subsection.name || subsection.id}; parent=${subsection.parentId || "none"}${formatTemplateContext(subsection.template, timeMapNames)}`
        );
      });
  });
  return lines.join("\n") || "- none";
}

function buildTaskContext(tasks = [], settings = {}, timeMaps = []) {
  const allTasks = Array.isArray(tasks) ? tasks : [];
  const activeTasks = allTasks.filter(
    (task) => task?.title && !task.completed && !task.deleted && !task.isDeleted
  );
  const sectionNames = getSectionNameById(settings);
  const subsectionNames = getSubsectionNameById(settings);
  const taskLines = activeTasks
    .slice(0, CODEX_CHATBOT_CONTEXT_TASK_LIMIT)
    .map((task) => formatTaskContextLine(task, sectionNames, subsectionNames));
  return [
    `Active task count: ${activeTasks.length}`,
    `Default TimeMap: ${formatTimeMapRefs([settings?.defaultTimeMapId].filter(Boolean), getTimeMapNameById(timeMaps))}`,
    `Sections and subsections:\n${formatSectionContext(settings, timeMaps)}`,
    `Active tasks:\n${taskLines.join("\n") || "- none"}`
  ].join("\n");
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
        `When the user asks you to create or update tasks, sections, or subsections, include a JSON array between ${CODEX_CHATBOT_ACTIONS_OPEN_TAG} and ${CODEX_CHATBOT_ACTIONS_CLOSE_TAG}. ` +
        "Supported action types are create_task, update_task, create_section, update_section, create_subsection, and update_subsection. " +
        "Task actions support title, sectionId/sectionName, subsectionId/subsectionName, durationMin, minBlockMin, priority, deadline, startFrom, notes, timeMapId/timeMapIds, repeatText, repeat, and streakEnabled. " +
        "For repeating tasks, always set repeatText such as daily, weekly, every weekday, every 2 weeks on Mon Wed, monthly, or yearly; or set repeat as {type:'custom',unit:'day|week|month|year',interval:1}. " +
        "Use ids from context when available. Keep the user-facing reply concise and do not mention the action markup."
    },
    {
      role: "system",
      content: `Current SkedPal context:\n${buildTaskContext(tasks, settings, timeMaps)}`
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

export async function requestCodexChatReply(prompt, options = {}) {
  const response = await requestCodexCliChat(
    buildCodexChatPrompt({
      prompt,
      history: options.history || chatHistory,
      tasks: options.tasks || state.tasksCache,
      settings: options.settings || state.settingsCache,
      timeMaps: options.timeMaps || state.tasksTimeMapsCache
    })
  );
  if (!response?.ok) {
    throw new Error(response?.error || "Codex chat failed.");
  }
  const parsed = parseCodexChatActions(response.text || "");
  const actionSummary = await applyCodexChatActions(parsed.actions, buildActionOptions(options));
  const summaryText = formatCodexActionSummary(actionSummary);
  return formatCodexReply(parsed.reply, summaryText);
}

async function sendCurrentPrompt() {
  if (isSending || !refs?.input) {return;}
  const prompt = refs.input.value.trim();
  if (!prompt) {
    setStatus("Ask a question first.", "error");
    return;
  }
  refs.input.value = "";
  setStatus("Thinking...", "loading");
  renderMessage("user", prompt);
  chatHistory.push({ role: "user", content: prompt });
  trimHistory();
  setSending(true);
  try {
    const reply = await requestCodexChatReply(prompt);
    chatHistory.push({ role: "assistant", content: reply });
    trimHistory();
    renderMessage("assistant", reply);
    setStatus("");
  } catch (error) {
    console.error("Codex chatbot request failed.", error);
    setStatus(error?.message || "Codex chat failed.", "error");
  } finally {
    setSending(false);
  }
}

function handleToggleClick() {
  setOpen(Boolean(refs?.panel?.hidden || refs?.panel?.classList?.contains("hidden")));
}

function handleCloseClick() {
  setOpen(false);
}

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
  form.appendChild(input);
  form.appendChild(send);
  return { form, input, send };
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

  const { header, close } = buildHeader();
  const messages = setTestId(document.createElement("div"), "codex-chatbot-messages");
  messages.className = "codex-chatbot__messages";
  const status = setTestId(document.createElement("div"), "codex-chatbot-status");
  status.className = "codex-chatbot__status hidden";
  status.setAttribute("role", "status");
  status.setAttribute("aria-live", "polite");
  const { form, input, send } = buildForm();
  panel.appendChild(header);
  panel.appendChild(messages);
  panel.appendChild(status);
  panel.appendChild(form);
  root.appendChild(panel);
  root.appendChild(toggle);
  return { root, toggle, panel, close, messages, status, form, input, send };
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
  refs.input.addEventListener("keydown", handleInputKeydown);
  document.addEventListener?.("keydown", handleDocumentKeydown);
  const currentRefs = refs;
  return () => {
    currentRefs.root?.removeEventListener("click", handleRootClick);
    currentRefs.root?.removeEventListener("pointerdown", handleRootPointerDown);
    currentRefs.toggle?.removeEventListener("click", handleToggleClick);
    currentRefs.close?.removeEventListener("click", handleCloseClick);
    currentRefs.form?.removeEventListener("submit", handleFormSubmit);
    currentRefs.input?.removeEventListener("keydown", handleInputKeydown);
    document.removeEventListener?.("keydown", handleDocumentKeydown);
    currentRefs.root?.remove?.();
    if (refs === currentRefs) {
      refs = null;
      isSending = false;
    }
  };
}
