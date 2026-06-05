import {
  CODEX_CHAT_HOST_NAME,
  CODEX_CHAT_REQUEST_TYPE,
  CODEX_CHAT_STOPPED_ERROR,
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
  if (message?.type === "codex-chat-delta") {
    forwardCodexChatDelta(message);
    return;
  }
  if (message?.type !== "codex-chat-done" && message?.type !== "codex-chat-error") {
    return;
  }
  resolveCodexChatRequest(message);
}

function forwardCodexChatDelta(message) {
  const request = pendingCodexChatRequests.get(message.requestId);
  if (!request?.clientRequestId || !message.delta || !chrome.runtime?.sendMessage) {return;}
  chrome.runtime.sendMessage({ type: "codex-chat-delta", clientRequestId: request.clientRequestId, delta: message.delta });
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

function warmCodexChat(sendResponse) {
  const port = ensureCodexChatPort();
  if (!port) {
    sendResponse({ ok: false, error: "Could not connect to Codex chat helper." });
    return false;
  }
  try {
    port.postMessage({ type: "warm" });
    sendResponse({ ok: true });
  } catch (error) {
    sendResponse({ ok: false, error: getErrorMessage(error) });
  }
  return false;
}

export function handleCodexChatMessage(message, sendResponse) {
  if (message?.warm === true) {
    return warmCodexChat(sendResponse);
  }
  if (message?.cancel === true) {
    return cancelCodexChatRequest(message, sendResponse);
  }
  return handleCodexPromptMessage(message, sendResponse);
}

function cancelCodexChatRequest(message, sendResponse) {
  const clientRequestId = String(message?.clientRequestId || "");
  for (const [requestId, request] of pendingCodexChatRequests.entries()) {
    if (request.clientRequestId !== clientRequestId) {continue;}
    clearTimeout(request.timeout);
    pendingCodexChatRequests.delete(requestId);
    request.sendResponse({ ok: false, error: CODEX_CHAT_STOPPED_ERROR });
    sendResponse({ ok: true });
    return false;
  }
  sendResponse({ ok: false, error: "No active Codex chat request to stop." });
  return false;
}

function isCodexPromptMissing(message, isResume) {
  return !isResume && (!message?.prompt || typeof message.prompt !== "string");
}

function postCodexNativeMessage(port, nativeMessage, requestId) {
  try {
    port.postMessage(nativeMessage);
  } catch (error) {
    resolveCodexChatRequest({ type: "codex-chat-error", requestId, error: getErrorMessage(error) });
  }
}

function handleCodexPromptMessage(message, sendResponse) {
  const isResume = message?.resume === true;
  if (isCodexPromptMissing(message, isResume)) {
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
  pendingCodexChatRequests.set(requestId, { clientRequestId: message.clientRequestId || "", sendResponse, timeout });
  const nativeMessage = { type: isResume ? "resume" : "chat", requestId, prompt };
  if (attachments.length) {
    nativeMessage.attachments = attachments;
  }
  postCodexNativeMessage(port, nativeMessage, requestId);
  return true;
}

export function resetCodexChatForTests() {
  codexChatPort = null;
  nextCodexChatRequestId = ONE;
  rejectPendingCodexChatRequests("Codex chat test reset.");
}

export { CODEX_CHAT_REQUEST_TYPE };
