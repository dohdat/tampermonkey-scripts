export function requestReschedule() {
  return new Promise((resolve, reject) => chrome.runtime.sendMessage({ type: "reschedule" }, (resp) => {
    if (chrome.runtime.lastError) { reject(new Error(chrome.runtime.lastError.message)); }
    else { resolve(resp); }
  }));
}
