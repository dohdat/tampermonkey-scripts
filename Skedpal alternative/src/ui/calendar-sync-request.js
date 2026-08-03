import { CALENDAR_SYNC_START_REQUEST_TYPE } from "../constants.js";

export function requestCalendarSyncJobStart() {
  if (!globalThis.chrome?.runtime?.sendMessage) {
    return Promise.resolve(false);
  }
  return new Promise((resolve) => {
    chrome.runtime.sendMessage({ type: CALENDAR_SYNC_START_REQUEST_TYPE }, (response) => {
      if (chrome.runtime.lastError) {
        console.warn("Failed to queue calendar sync.", chrome.runtime.lastError.message);
        resolve(false);
        return;
      }
      resolve(Boolean(response?.ok));
    });
  });
}
