import { CODEX_CHAT_REQUEST_TYPE } from "./constants.js";

export function requestCodexCliChat(prompt, options = {}) {
  const runtime = globalThis.chrome?.runtime;
  if (!runtime?.sendMessage) {
    return Promise.resolve({ ok: false, error: "Chrome runtime is not available." });
  }
  const attachments = Array.isArray(options.attachments) ? options.attachments : [];
  return new Promise((resolve) => {
    const message = {
      type: CODEX_CHAT_REQUEST_TYPE,
      prompt,
      resume: Boolean(options.resume)
    };
    if (attachments.length) {
      message.attachments = attachments;
    }
    runtime.sendMessage(message, (response) => {
      resolve(response || {
        ok: false,
        error: runtime.lastError?.message || "No response from extension background."
      });
    });
  });
}

export function requestCodexCliResume(prompt = "", options = {}) {
  return requestCodexCliChat(prompt, { ...options, resume: true });
}
