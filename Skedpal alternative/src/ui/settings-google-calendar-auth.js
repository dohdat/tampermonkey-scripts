import { state } from "./state/page-state.js";

function getRuntime() { return globalThis.chrome?.runtime || null; }

export function getSelectedCalendarCount() {
  return Array.isArray(state.settingsCache.googleCalendarIds)
    ? state.settingsCache.googleCalendarIds.length
    : 0;
}

export async function requestCalendarConnect(options = {}) {
  const runtime = getRuntime();
  if (!runtime?.sendMessage) {
    throw new Error("Chrome runtime unavailable");
  }
  const response = await new Promise((resolve, reject) => {
    runtime.sendMessage({ type: "calendar-connect", ensureSetupCalendars: options.ensureSetupCalendars || {} }, (resp) => {
      if (runtime.lastError) {
        reject(new Error(runtime.lastError.message));
      } else {
        resolve(resp);
      }
    });
  });
  if (!response?.ok) {
    throw new Error(response?.error || "Failed to sign in");
  }
  return response;
}

export async function requestCalendarAuthStatus() {
  const runtime = getRuntime();
  if (!runtime?.sendMessage) {return null;}
  const response = await new Promise((resolve, reject) => {
    runtime.sendMessage({ type: "calendar-auth-status" }, (resp) => {
      if (runtime.lastError) {
        reject(new Error(runtime.lastError.message));
      } else {
        resolve(resp);
      }
    });
  });
  return response?.ok ? response : null;
}

export function formatSignedInPrefix(profile = {}) {
  return profile.email ? `Signed in as ${profile.email}. ` : "Signed in. ";
}

export function syncInitialCalendarAuthStatus(setCalendarStatus) {
  requestCalendarAuthStatus()
    .then((status) => {
      if (!status?.signedIn) {
        if (!getSelectedCalendarCount()) {
          setCalendarStatus("Sign in with Google to load your calendars.");
        }
        return;
      }
      if (!getSelectedCalendarCount()) {
        setCalendarStatus(`${formatSignedInPrefix(status.profile)}Load calendars to choose calendars.`);
      }
    })
    .catch((error) => {
      console.warn("Failed to read Google Calendar sign-in status.", error);
    });
}
