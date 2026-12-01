import { parseBackupIntervalDays, resolveBackupIntervalDays } from "../core/backup-schedule.js";
import { BACKUP_AUTO_SYNC_MESSAGE } from "../core/constants.js";
import { state } from "./state/page-state.js";

export function syncBackgroundAutomaticBackup() {
  const runtime = globalThis.chrome?.runtime;
  runtime?.sendMessage?.({ type: BACKUP_AUTO_SYNC_MESSAGE }, (response) => {
    const error = runtime.lastError?.message || response?.error;
    if (error) {console.warn("Failed to update automatic backup schedule.", error);}
  });
}

function getBackupIntervalInput() {
  return globalThis.document?.getElementById("backup-interval-days");
}

export function updateBackupIntervalInput(backupIntervalInput = getBackupIntervalInput()) {
  if (backupIntervalInput) {
    backupIntervalInput.value = String(resolveBackupIntervalDays(state.settingsCache));
  }
}

export function initBackupIntervalSetting(persistSettings, setStatus, refreshStatus) {
  const backupIntervalInput = getBackupIntervalInput();
  if (!backupIntervalInput) {return () => {};}
  updateBackupIntervalInput(backupIntervalInput);

  async function handleIntervalChange() {
    const previous = resolveBackupIntervalDays(state.settingsCache);
    const days = parseBackupIntervalDays(backupIntervalInput.value);
    backupIntervalInput.value = String(days ?? previous);
    if (days === null) {
      setStatus("Enter a positive whole number of days.");
      return;
    }
    try {
      await persistSettings({ backupIntervalDays: days });
      syncBackgroundAutomaticBackup();
      void refreshStatus();
    } catch (error) {
      if (state.settingsCache.backupIntervalDays === days) {
        state.settingsCache.backupIntervalDays = previous;
        updateBackupIntervalInput(backupIntervalInput);
      }
      console.warn("Failed to save automatic backup interval.", error);
      setStatus("Failed to save automatic backup interval.");
    }
  }

  backupIntervalInput.addEventListener("change", handleIntervalChange);
  return () => backupIntervalInput.removeEventListener("change", handleIntervalChange);
}
