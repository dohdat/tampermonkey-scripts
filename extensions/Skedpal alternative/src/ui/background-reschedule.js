export function canRequestBackgroundReschedule() {
  return Boolean(globalThis.chrome?.runtime?.sendMessage);
}

export function requestBackgroundReschedule() {
  if (!canRequestBackgroundReschedule()) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    chrome.runtime.sendMessage({ type: "reschedule" }, (response) => {
      if (chrome.runtime?.lastError) {
        resolve({ ok: false, error: chrome.runtime.lastError.message });
        return;
      }
      resolve(response || null);
    });
  });
}
