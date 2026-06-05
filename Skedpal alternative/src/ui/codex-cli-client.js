import { CODEX_CHAT_REQUEST_TYPE } from "./constants.js";

function createClientRequestId() {
  return globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random()}`;
}

function addCodexDeltaListener(runtime, clientRequestId, onDelta) {
  if (typeof onDelta !== "function" || !runtime?.onMessage?.addListener) {return () => {};}
  function handleMessage(message) {
    if (message?.type === "codex-chat-delta" && message.clientRequestId === clientRequestId) {
      onDelta(message.delta || "");
    }
  }
  runtime.onMessage.addListener(handleMessage);
  return () => runtime.onMessage.removeListener?.(handleMessage);
}

export function requestCodexCliChat(prompt, options = {}) {
  const runtime = globalThis.chrome?.runtime;
  if (!runtime?.sendMessage) {
    return Promise.resolve({ ok: false, error: "Chrome runtime is not available." });
  }
  const attachments = Array.isArray(options.attachments) ? options.attachments : [];
  const clientRequestId = options.clientRequestId || createClientRequestId();
  options.onClientRequestId?.(clientRequestId);
  return new Promise((resolve) => {
    const cleanupDeltaListener = addCodexDeltaListener(runtime, clientRequestId, options.onDelta);
    const message = {
      clientRequestId,
      type: CODEX_CHAT_REQUEST_TYPE,
      prompt,
      resume: Boolean(options.resume)
    };
    if (attachments.length) {
      message.attachments = attachments;
    }
    runtime.sendMessage(message, (response) => {
      cleanupDeltaListener();
      resolve(response || {
        ok: false,
        error: runtime.lastError?.message || "No response from extension background."
      });
    });
  });
}

export function requestCodexCliCancel(clientRequestId) {
  const runtime = globalThis.chrome?.runtime;
  if (!runtime?.sendMessage) {
    return Promise.resolve({ ok: false, error: "Chrome runtime is not available." });
  }
  return new Promise((resolve) => {
    runtime.sendMessage({ clientRequestId, type: CODEX_CHAT_REQUEST_TYPE, cancel: true }, (response) => {
      resolve(response || { ok: false, error: runtime.lastError?.message || "No response from extension background." });
    });
  });
}

export function requestCodexCliWarm() {
  const runtime = globalThis.chrome?.runtime;
  if (!runtime?.sendMessage) {
    return Promise.resolve({ ok: false, error: "Chrome runtime is not available." });
  }
  return new Promise((resolve) => {
    runtime.sendMessage({ type: CODEX_CHAT_REQUEST_TYPE, warm: true }, (response) => {
      resolve(response || { ok: false, error: runtime.lastError?.message || "No response from extension background." });
    });
  });
}

export function requestCodexCliResume(prompt = "", options = {}) {
  return requestCodexCliChat(prompt, { ...options, resume: true });
}
