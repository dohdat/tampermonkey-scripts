import { CODEX_CHATBOT_HISTORY_MAX_MESSAGES, CODEX_CHAT_STOPPED_ERROR, ONE_HUNDRED, TWELVE, copyIconSvg, grammarSuccessIconSvg } from "./constants.js";
import {
  applyCodexChatActions,
  formatCodexActionConfirmation,
  formatCodexActionSummary,
  parseCodexChatActions
} from "./codex-chat-actions.js";
import {
  formatCodexChatAttachmentSummary,
  getCodexChatClipboardImageFiles,
  readCodexChatImageAttachments,
  renderCodexChatAttachmentPreviews
} from "./codex-chat-attachments.js";
import {
  buildCodexChatMessages as buildCodexChatContextMessages,
  buildCodexChatPrompt as buildCodexChatContextPrompt
} from "./codex-chat-context.js";
import { renderCodexChatMessageBody } from "./codex-chat-message-renderer.js";
import { resolveCodexChatSearchResponse } from "./codex-chat-search.js";
import {
  clearCodexUndoActivity,
  formatCodexUndoSummary,
  showCodexChatUndoBanner,
  undoCodexChatActions
} from "./codex-chat-undo.js";
import { getAllChatSkills } from "../data/db.js";
import { requestCodexCliCancel, requestCodexCliChat, requestCodexCliResume, requestCodexCliWarm } from "./codex-cli-client.js";
import { buildCodexChatWidget } from "./codex-chat-widget.js";
import { resolveChatSkillPrompt } from "./chat-skills.js";
import { initCodexChatSkillPicker } from "./codex-chat-skill-picker.js";
import { state } from "./state/page-state.js";
import { resolveCodexChatQueryResponse } from "./codex-chat-query.js";

const CHATBOT_ATTACHMENT_REMOVE_SELECTOR = "[data-test-skedpal='codex-chatbot-attachment-remove']";
const CHATBOT_CLOSE_SELECTOR = "[data-test-skedpal='codex-chatbot-close']";
const CHATBOT_COPY_SELECTOR = "[data-codex-chat-copy]";
const CHATBOT_MESSAGE_SELECTOR = "[data-test-skedpal='codex-chatbot-message']";
const COPY_FEEDBACK_DURATION_MS = TWELVE * ONE_HUNDRED;
const RESUME_COMMAND = "/resume";
const UNDO_COMMAND = "/undo";

let chatHistory = [];
let activeCodexRequestId = "";
let isSending = false;
let lastActionUndo = null;
let lastActionUndoActivityId = "";
let pendingActionConfirmation = null;
let pendingImageAttachments = [];
let refs = null;
let chatSkillLoader = getAllChatSkills;
let chatSkillPicker = null;
const copyFeedbackTimeouts = new Set();

function setTestId(node, value) { node.setAttribute("data-test-skedpal", value); return node; }

function getChatCopyIconSvg(isCopied = false) {
  const iconSvg = isCopied ? grammarSuccessIconSvg : copyIconSvg;
  const iconTestId = isCopied ? "codex-chatbot-message-copy-success-icon" : "codex-chatbot-message-copy-icon";
  return iconSvg.replace("<svg ", `<svg data-test-skedpal="${iconTestId}" `);
}

export function buildCodexChatMessages(options = {}) {
  return buildCodexChatContextMessages({
    ...options,
    history: options.history ?? chatHistory,
    tasks: options.tasks ?? state.tasksCache,
    settings: options.settings ?? state.settingsCache,
    timeMaps: options.timeMaps ?? state.tasksTimeMapsCache
  });
}

export function buildCodexChatPrompt(options = {}) {
  return buildCodexChatContextPrompt({
    ...options,
    history: options.history ?? chatHistory,
    tasks: options.tasks ?? state.tasksCache,
    settings: options.settings ?? state.settingsCache,
    timeMaps: options.timeMaps ?? state.tasksTimeMapsCache
  });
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

function setConfirmControlsVisible(isVisible) {
  if (!refs?.confirmation) {return;}
  refs.confirmation.hidden = !isVisible;
  refs.confirmation.classList.toggle("hidden", !isVisible);
  refs.confirm.disabled = !isVisible;
  refs.cancel.disabled = !isVisible;
}

function clearPendingActionConfirmation() {
  pendingActionConfirmation = null;
  setConfirmControlsVisible(false);
}

function renderMessage(role, content) {
  if (!refs?.messages) {return null;}
  const message = setTestId(document.createElement("article"), "codex-chatbot-message");
  message.className = `codex-chatbot__message codex-chatbot__message--${role}`;
  message.dataset.role = role;
  message.dataset.copyText = content || "";
  const label = setTestId(document.createElement("div"), "codex-chatbot-message-label");
  label.className = "codex-chatbot__message-label";
  label.textContent = role === "user" ? "You" : "Codex";
  const body = setTestId(document.createElement("div"), "codex-chatbot-message-body");
  body.className = "codex-chatbot__message-body";
  renderCodexChatMessageBody(body, content || "", setTestId);
  const copy = setTestId(document.createElement("button"), "codex-chatbot-message-copy");
  copy.type = "button";
  copy.className = "codex-chatbot__message-copy";
  copy.innerHTML = getChatCopyIconSvg();
  copy.setAttribute("aria-label", "Copy message");
  copy.setAttribute("title", "Copy message");
  copy.setAttribute("data-codex-chat-copy", "true");
  message.appendChild(label);
  message.appendChild(body);
  message.appendChild(copy);
  refs.messages.appendChild(message);
  refs.messages.scrollTop = refs.messages.scrollHeight || 0;
  return message;
}

function updateMessageContent(message, content) {
  const body = message?.children?.[1];
  if (message?.dataset) { message.dataset.copyText = content || ""; }
  if (body) { renderCodexChatMessageBody(body, content || "", setTestId); }
}

async function writeMessageToClipboard(text) {
  await navigator.clipboard.writeText(String(text || ""));
}

function resetCopyButtonFeedback(button, timeoutId) {
  copyFeedbackTimeouts.delete(timeoutId);
  if (!button) {return;}
  button.setAttribute("aria-label", "Copy message");
  button.setAttribute("title", "Copy message");
  button.classList.remove("codex-chatbot__message-copy--copied");
  button.innerHTML = getChatCopyIconSvg();
  button.disabled = false;
}

function showCopyButtonFeedback(button) {
  button.setAttribute("aria-label", "Copied");
  button.setAttribute("title", "Copied");
  button.classList.add("codex-chatbot__message-copy--copied");
  button.innerHTML = getChatCopyIconSvg(true);
  button.disabled = true;
  const timeoutId = window.setTimeout(() => resetCopyButtonFeedback(button, timeoutId), COPY_FEEDBACK_DURATION_MS);
  copyFeedbackTimeouts.add(timeoutId);
}

function clearCopyFeedbackTimeouts() {
  copyFeedbackTimeouts.forEach((timeoutId) => window.clearTimeout(timeoutId));
  copyFeedbackTimeouts.clear();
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
  } else {
    chatSkillPicker?.clear();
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
  if (refs?.stop) {
    refs.stop.disabled = !nextSending;
    refs.stop.hidden = !nextSending;
    refs.stop.classList.toggle("hidden", !nextSending);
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
  clearCodexUndoActivity(lastActionUndoActivityId);
  lastActionUndoActivityId = "";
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

async function buildCodexRequest(prompt, options = {}) {
  const resumePrompt = parseResumeCommand(prompt);
  const resolvedSkill = resumePrompt === null
    ? await resolveChatSkillPrompt(prompt, {
      loadSkillsFn: options.loadChatSkillsFn,
      skills: options.chatSkills
    })
    : { prompt };
  if (resolvedSkill.missing) {
    return {
      missingSkillReply: resolvedSkill.reply,
      prompt,
      resume: false
    };
  }
  const effectivePrompt = resolvedSkill.prompt || prompt;
  const codexPrompt = resumePrompt === ""
    ? ""
    : buildCodexChatPrompt(buildCodexPromptOptions(effectivePrompt, resumePrompt, options));
  return {
    attachments: options.attachments || [],
    prompt: codexPrompt,
    resume: resumePrompt !== null
  };
}

async function sendCodexRequest(request, options = {}) {
  const requestOptions = { attachments: request.attachments, onClientRequestId: options.onClientRequestId, onDelta: options.onDelta };
  if (request.resume) {
    return await requestCodexCliResume(request.prompt, requestOptions);
  }
  return await requestCodexCliChat(request.prompt, requestOptions);
}

export async function requestCodexChatReply(prompt, options = {}) {
  if (isUndoCommand(prompt)) {
    return await undoLastCodexChanges(options);
  }
  const request = await buildCodexRequest(prompt, options);
  if (request.missingSkillReply) {
    clearPendingActionConfirmation();
    return request.missingSkillReply;
  }
  const response = await sendCodexRequest(request, { onClientRequestId: options.onClientRequestId, onDelta: options.onDelta });
  if (!response?.ok) {
    throw new Error(response?.error || "Codex chat failed.");
  }
  const actionOptions = buildActionOptions(options);
  const searchResolvedText = await resolveCodexChatSearchResponse(response.text || "", request, actionOptions, (nextRequest) => sendCodexRequest(nextRequest, { onClientRequestId: options.onClientRequestId, onDelta: options.onDelta }));
  const responseText = await resolveCodexChatQueryResponse(searchResolvedText, request, actionOptions, (nextRequest) => sendCodexRequest(nextRequest, { onClientRequestId: options.onClientRequestId, onDelta: options.onDelta }));
  const parsed = parseCodexChatActions(responseText);
  if (parsed.actions.length) {
    pendingActionConfirmation = {
      actions: parsed.actions,
      actionOptions
    };
    setConfirmControlsVisible(true);
    return formatCodexReply(parsed.reply, formatCodexActionConfirmation(parsed.actions, actionOptions));
  }
  clearPendingActionConfirmation();
  return formatCodexReply(parsed.reply, "");
}

export function hasPendingCodexActionConfirmation() {
  return Boolean(pendingActionConfirmation);
}

export function cancelPendingCodexActionConfirmation() {
  clearPendingActionConfirmation();
  return "Canceled pending Codex changes.";
}

export async function confirmPendingCodexChatActions() {
  if (!pendingActionConfirmation) {
    return "No pending Codex changes to confirm.";
  }
  const { actions, actionOptions } = pendingActionConfirmation;
  clearPendingActionConfirmation();
  const actionSummary = await applyCodexChatActions(actions, actionOptions);
  if (actionSummary.undo) {
    lastActionUndo = actionSummary.undo;
    const activityId = showCodexChatUndoBanner(actionSummary.undo, {
      ...actionOptions,
      applied: actionSummary.applied,
      onUndo: () => {
        lastActionUndo = null;
        lastActionUndoActivityId = "";
      }
    });
    lastActionUndoActivityId = typeof activityId === "string" ? activityId : "";
  }
  const summaryText = formatCodexActionSummary(actionSummary);
  return summaryText ? `Confirmed Codex changes.\n\n${summaryText}` : "Confirmed Codex changes.";
}

async function sendCurrentPrompt() {
  if (isSending || !refs?.input) {return;}
  if (hasPendingCodexActionConfirmation()) {
    setStatus("Confirm or cancel the pending Codex changes first.", "error");
    return;
  }
  const submission = getCurrentPromptSubmission();
  if (!submission) {
    setStatus("Ask a question first.", "error");
    return;
  }
  refs.input.value = "";
  pendingImageAttachments = [];
  renderPendingImageAttachments();
  chatSkillPicker?.clear();
  setStatus(getPromptStatus(submission.prompt), "loading");
  renderMessage("user", submission.userMessage);
  chatHistory.push({ role: "user", content: submission.userMessage });
  trimHistory();
  setSending(true);
  let assistantMessage = null;
  let streamedReply = "";
  function handleClientRequestId(clientRequestId) { activeCodexRequestId = clientRequestId; }
  function handleCodexDelta(delta) {
    streamedReply += delta || "";
    if (streamedReply.includes("<skedpal-")) { updateMessageContent(assistantMessage, "Thinking..."); return; }
    assistantMessage = assistantMessage || renderMessage("assistant", "");
    updateMessageContent(assistantMessage, streamedReply);
  }
  try {
    const reply = await requestCodexChatReply(submission.prompt, { attachments: submission.attachments, loadChatSkillsFn: chatSkillLoader, onClientRequestId: handleClientRequestId, onDelta: handleCodexDelta });
    chatHistory.push({ role: "assistant", content: reply });
    trimHistory();
    if (assistantMessage) { updateMessageContent(assistantMessage, reply); } else { renderMessage("assistant", reply); }
    setStatus("");
  } catch (error) {
    if (error?.message === CODEX_CHAT_STOPPED_ERROR) {
      setStatus("Stopped.", "info");
      return;
    }
    console.error("Codex chatbot request failed.", error);
    setStatus(error?.message || "Codex chat failed.", "error");
  } finally {
    activeCodexRequestId = "";
    setSending(false);
  }
}

function getPromptStatus(prompt) {
  if (isUndoCommand(prompt)) {return "Undoing...";}
  return parseResumeCommand(prompt) === null ? "Thinking..." : "Resuming...";
}

function getCurrentPromptSubmission() {
  const attachments = pendingImageAttachments;
  const prompt = refs.input.value.trim() || (attachments.length ? "Please review the pasted image." : "");
  if (!prompt && !attachments.length) {return null;}
  return {
    attachments,
    prompt,
    userMessage: [prompt, formatCodexChatAttachmentSummary(attachments)].filter(Boolean).join("\n")
  };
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

function handleStopClick(event) {
  event?.preventDefault?.();
  if (!activeCodexRequestId) {return;}
  const requestId = activeCodexRequestId;
  setStatus("Stopping...", "loading");
  requestCodexCliCancel(requestId).then((response) => {
    if (!response?.ok && activeCodexRequestId === requestId) {
      setStatus(response?.error || "Could not stop Codex chat.", "error");
    }
  });
}

async function handleConfirmClick(event) {
  event?.preventDefault?.();
  if (isSending || !hasPendingCodexActionConfirmation()) {return;}
  setSending(true);
  setStatus("Applying...", "loading");
  try {
    const reply = await confirmPendingCodexChatActions();
    chatHistory.push({ role: "assistant", content: reply });
    trimHistory();
    renderMessage("assistant", reply);
    setStatus("");
  } catch (error) {
    console.error("Codex chatbot confirm failed.", error);
    setStatus(error?.message || "Could not apply Codex changes.", "error");
  } finally {
    setSending(false);
  }
}

function handleCancelClick(event) {
  event?.preventDefault?.();
  if (!hasPendingCodexActionConfirmation()) {return;}
  const reply = cancelPendingCodexActionConfirmation();
  chatHistory.push({ role: "assistant", content: reply });
  trimHistory();
  renderMessage("assistant", reply);
  setStatus("");
}

function handleInputKeydown(event) {
  if (chatSkillPicker?.handleKeydown(event)) {return;}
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

async function handleMessagesClick(event) {
  const copy = event?.target?.closest?.(CHATBOT_COPY_SELECTOR);
  if (!copy) {return;}
  event.preventDefault?.();
  const message = copy.closest(CHATBOT_MESSAGE_SELECTOR);
  const text = message?.dataset?.copyText || "";
  if (!text) {return;}
  try {
    await writeMessageToClipboard(text);
    showCopyButtonFeedback(copy);
  } catch (error) {
    console.error("Codex chatbot copy failed.", error);
    setStatus(error?.message || "Could not copy message.", "error");
  }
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

export function initCodexChatbot(options = {}) {
  if (typeof document === "undefined" || !document.body) {return () => {};}
  const skillsEnabled =
    options.skillsEnabled === true ||
    (options.skillsEnabled !== false && typeof options.loadChatSkillsFn === "function");
  chatSkillLoader = skillsEnabled ? options.loadChatSkillsFn || getAllChatSkills : async () => [];
  refs = buildCodexChatWidget();
  chatSkillPicker = skillsEnabled
    ? initCodexChatSkillPicker({ input: refs.input, skillList: refs.skillList, loadSkillsFn: chatSkillLoader })
    : null;
  document.body.appendChild(refs.root);
  refs.root.addEventListener("click", handleRootClick);
  refs.root.addEventListener("pointerdown", handleRootPointerDown);
  refs.toggle.addEventListener("click", handleToggleClick);
  refs.close.addEventListener("click", handleCloseClick);
  refs.form.addEventListener("submit", handleFormSubmit);
  refs.stop.addEventListener("click", handleStopClick);
  refs.confirm.addEventListener("click", handleConfirmClick);
  refs.cancel.addEventListener("click", handleCancelClick);
  refs.attachments.addEventListener("click", handleAttachmentClick);
  refs.messages.addEventListener("click", handleMessagesClick);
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
    currentRefs.stop?.removeEventListener("click", handleStopClick);
    currentRefs.confirm?.removeEventListener("click", handleConfirmClick);
    currentRefs.cancel?.removeEventListener("click", handleCancelClick);
    currentRefs.attachments?.removeEventListener("click", handleAttachmentClick);
    currentRefs.messages?.removeEventListener("click", handleMessagesClick);
    currentRefs.input?.removeEventListener("keydown", handleInputKeydown);
    currentRefs.input?.removeEventListener("paste", handleInputPaste);
    document.removeEventListener?.("keydown", handleDocumentKeydown);
    clearCopyFeedbackTimeouts();
    currentRefs.root?.remove?.();
    if (refs === currentRefs) {
      chatSkillPicker?.cleanup();
      chatSkillPicker = null;
      refs = null;
      activeCodexRequestId = "";
      isSending = false;
      lastActionUndoActivityId = "";
      pendingActionConfirmation = null;
      pendingImageAttachments = [];
      chatSkillLoader = getAllChatSkills;
    }
  };
}
