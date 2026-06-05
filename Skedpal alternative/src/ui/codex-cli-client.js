import { CODEX_CHAT_REQUEST_TYPE } from "./constants.js";

export function requestCodexCliChat(prompt) {
  const runtime = globalThis.chrome?.runtime;
  if (!runtime?.sendMessage) {
    return Promise.resolve({ ok: false, error: "Chrome runtime is not available." });
  }
  return new Promise((resolve) => {
    runtime.sendMessage({ type: CODEX_CHAT_REQUEST_TYPE, prompt }, (response) => {
      resolve(response || {
        ok: false,
        error: runtime.lastError?.message || "No response from extension background."
      });
    });
  });
}
