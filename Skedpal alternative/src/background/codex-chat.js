import {
  CODEX_CHAT_HOST_NAME,
  CODEX_CHAT_REQUEST_TYPE,
  CODEX_CHAT_TIMEOUT_MS,
  ONE
} from "../constants.js";

let codexChatPort = null;
let nextCodexChatRequestId = ONE;
const pendingCodexChatRequests = new Map();

function getErrorMessage(error) {
  if (error instanceof Error) {
    return error.message;
  }
  return String(error || "Codex chat failed.");
}

function ensureCodexChatPort() {
  if (codexChatPort) {
    return codexChatPort;
  }
  if (typeof chrome === "undefined" || !chrome.runtime?.connectNative) {
    return null;
  }
  try {
    codexChatPort = chrome.runtime.connectNative(CODEX_CHAT_HOST_NAME);
  } catch {
    codexChatPort = null;
    return null;
  }
  codexChatPort.onMessage.addListener(handleCodexChatNativeMessage);
  codexChatPort.onDisconnect.addListener(handleCodexChatDisconnect);
  return codexChatPort;
}

function handleCodexChatTimeout(requestId) {
  const request = pendingCodexChatRequests.get(requestId);
  if (!request) {
    return;
  }
  pendingCodexChatRequests.delete(requestId);
  request.sendResponse({ ok: false, error: "Timed out waiting for Codex chat." });
}

function resolveCodexChatRequest(message) {
  const request = pendingCodexChatRequests.get(message.requestId);
  if (!request) {
    return;
  }
  pendingCodexChatRequests.delete(message.requestId);
  clearTimeout(request.timeout);
  if (message.type === "codex-chat-error") {
    request.sendResponse({ ok: false, error: message.error || "Codex chat failed." });
    return;
  }
  request.sendResponse({ ok: true, text: message.text || "" });
}

function handleCodexChatNativeMessage(message) {
  if (message?.type !== "codex-chat-done" && message?.type !== "codex-chat-error") {
    return;
  }
  resolveCodexChatRequest(message);
}

function rejectPendingCodexChatRequests(error) {
  for (const [requestId, request] of pendingCodexChatRequests.entries()) {
    clearTimeout(request.timeout);
    request.sendResponse({ ok: false, error });
    pendingCodexChatRequests.delete(requestId);
  }
}

function handleCodexChatDisconnect() {
  const error = chrome.runtime.lastError?.message || "Codex chat helper disconnected.";
  rejectPendingCodexChatRequests(error);
  codexChatPort = null;
}

export function handleCodexChatMessage(message, sendResponse) {
  const isResume = message?.resume === true;
  if (!isResume && (!message?.prompt || typeof message.prompt !== "string")) {
    sendResponse({ ok: false, error: "Codex chat prompt is missing." });
    return false;
  }
  const prompt = typeof message?.prompt === "string" ? message.prompt : "";
  const port = ensureCodexChatPort();
  if (!port) {
    sendResponse({ ok: false, error: "Could not connect to Codex chat helper." });
    return false;
  }
  const attachments = Array.isArray(message?.attachments) ? message.attachments : [];
  const requestId = nextCodexChatRequestId;
  nextCodexChatRequestId += ONE;
  const timeout = setTimeout(() => handleCodexChatTimeout(requestId), CODEX_CHAT_TIMEOUT_MS);
  pendingCodexChatRequests.set(requestId, { sendResponse, timeout });
  try {
    const nativeMessage = { type: isResume ? "resume" : "chat", requestId, prompt };
    if (attachments.length) {
      nativeMessage.attachments = attachments;
    }
    port.postMessage(nativeMessage);
  } catch (error) {
    resolveCodexChatRequest({
      type: "codex-chat-error",
      requestId,
      error: getErrorMessage(error)
    });
  }
  return true;
}

export function resetCodexChatForTests() {
  codexChatPort = null;
  nextCodexChatRequestId = ONE;
  rejectPendingCodexChatRequests("Codex chat test reset.");
}

export { CODEX_CHAT_REQUEST_TYPE };
