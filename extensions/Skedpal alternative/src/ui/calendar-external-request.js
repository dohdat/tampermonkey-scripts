export function requestExternalCalendarEvents(runtime, payload, timeoutMs) {
  let timeoutId;
  return new Promise((resolve, reject) => {
    if (timeoutMs) {
      timeoutId = setTimeout(() => reject(new Error("Calendar events request timed out")), timeoutMs);
    }
    runtime.sendMessage(payload, (response) => {
      if (runtime.lastError) {
        reject(new Error(runtime.lastError.message));
      } else {
        resolve(response);
      }
    });
  }).finally(() => clearTimeout(timeoutId));
}
