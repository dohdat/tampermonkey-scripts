import { MS_PER_HOUR } from "../constants.js";
import { BACKUP_AUTO_ALARM_NAME, BACKUP_AUTO_SAVED_MESSAGE } from "../core/constants.js";
import { captureBackupSnapshot } from "../data/backup-snapshot.js";

let pendingSync = Promise.resolve();

export function syncAutomaticBackup({ ensure = false } = {}) {
  const alarms = globalThis.chrome?.alarms;
  if (!alarms?.create) {return Promise.resolve();}
  // Apply alarm updates in order when settings and backup events arrive together.
  const sync = pendingSync.then(async () => {
    if (ensure && await alarms.get(BACKUP_AUTO_ALARM_NAME)) {return;}
    const { snapshot, nextRunAt } = await captureBackupSnapshot({ automatic: true });
    await alarms.create(BACKUP_AUTO_ALARM_NAME, { when: nextRunAt });
    if (snapshot) {
      chrome.runtime.sendMessage({
        type: BACKUP_AUTO_SAVED_MESSAGE,
        createdAt: snapshot.createdAt
      }, () => { void chrome.runtime.lastError; });
    }
  }).catch(async (error) => {
    await alarms.create(BACKUP_AUTO_ALARM_NAME, { when: Date.now() + MS_PER_HOUR });
    throw error;
  });
  pendingSync = sync.catch((error) => console.warn("Failed to schedule automatic backup.", error));
  return sync;
}

export function handleAutomaticBackupSettingsUpdated(_message, sendResponse) {
  syncAutomaticBackup().then(
    () => sendResponse({ ok: true }),
    (error) => sendResponse({ ok: false, error: error.message })
  );
  return true;
}
