import {
  AUTO_RESCHEDULE_INTERVAL_HOURS_DEFAULT,
  AUTO_RESCHEDULE_INTERVAL_HOURS_LEGACY,
  AUTO_RESCHEDULE_INTERVAL_HOURS_MAX
} from "../core/constants.js";
import {
  buildAutoRescheduleSettings,
  isAutoRescheduleEnabled,
  normalizeAutoRescheduleIntervalHours,
  resolveAutoRescheduleIntervalHours
} from "../core/auto-reschedule.js";
import { domRefs } from "./constants.js";
import { state } from "./state/page-state.js";

const AUTO_RESCHEDULE_LAST_RUN_EMPTY_LABEL = "Never";
const AUTO_RESCHEDULE_LAST_RUN_UPDATED_MESSAGE = "auto-reschedule-last-run-updated";

export function syncBackgroundAutoRescheduleAlarm() {
  if (!globalThis.chrome?.runtime?.sendMessage) {return;}
  chrome.runtime.sendMessage({ type: "auto-reschedule-settings-updated" }, () => {
    void chrome.runtime?.lastError;
  });
}

export function handleAutoRescheduleLastRunMessage(message) {
  if (message?.type !== AUTO_RESCHEDULE_LAST_RUN_UPDATED_MESSAGE) {return false;}
  const timestamp = message.autoRescheduleLastRunAt || null;
  state.settingsCache = {
    ...state.settingsCache,
    autoRescheduleLastRunAt: timestamp
  };
  updateAutoRescheduleInputValue();
  return false;
}

function initAutoRescheduleLastRunListener() {
  if (!globalThis.chrome?.runtime?.onMessage) {return () => {};}
  chrome.runtime.onMessage.addListener(handleAutoRescheduleLastRunMessage);
  return () => {
    chrome.runtime.onMessage.removeListener(handleAutoRescheduleLastRunMessage);
  };
}

export function formatAutoRescheduleLastRun(value) {
  if (!value) {return AUTO_RESCHEDULE_LAST_RUN_EMPTY_LABEL;}
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {return AUTO_RESCHEDULE_LAST_RUN_EMPTY_LABEL;}
  return date.toLocaleString([], {
    dateStyle: "medium",
    timeStyle: "short"
  });
}

export function updateAutoRescheduleInputValue() {
  const {
    autoRescheduleEnabledCheckbox,
    autoRescheduleHoursInput,
    autoRescheduleLastRunValue
  } = domRefs;
  const enabled = isAutoRescheduleEnabled(state.settingsCache);
  if (autoRescheduleEnabledCheckbox) {
    autoRescheduleEnabledCheckbox.checked = enabled;
  }
  if (autoRescheduleHoursInput) {
    autoRescheduleHoursInput.value = String(
      resolveAutoRescheduleIntervalHours(state.settingsCache)
    );
    autoRescheduleHoursInput.disabled = !enabled;
    autoRescheduleHoursInput.classList.toggle("opacity-60", !enabled);
  }
  if (autoRescheduleLastRunValue) {
    autoRescheduleLastRunValue.textContent = formatAutoRescheduleLastRun(
      state.settingsCache?.autoRescheduleLastRunAt
    );
  }
}

export function initAutoRescheduleSetting(persistSettings) {
  const { autoRescheduleEnabledCheckbox, autoRescheduleHoursInput } = domRefs;
  if (!autoRescheduleHoursInput && !autoRescheduleEnabledCheckbox) {return () => {};}
  if (autoRescheduleHoursInput) {
    autoRescheduleHoursInput.min = String(AUTO_RESCHEDULE_INTERVAL_HOURS_DEFAULT);
    autoRescheduleHoursInput.max = String(AUTO_RESCHEDULE_INTERVAL_HOURS_MAX);
  }
  updateAutoRescheduleInputValue();
  async function handleChange() {
    const intervalHours = normalizeAutoRescheduleIntervalHours(autoRescheduleHoursInput.value);
    autoRescheduleHoursInput.value = String(intervalHours);
    try {
      await persistSettings(buildAutoRescheduleSettings(intervalHours));
      updateAutoRescheduleInputValue();
      syncBackgroundAutoRescheduleAlarm();
    } catch (error) {
      console.warn("Failed to save auto-reschedule preference.", error);
    }
  }
  async function handleEnabledChange() {
    const currentHours = normalizeAutoRescheduleIntervalHours(autoRescheduleHoursInput?.value);
    const intervalHours = autoRescheduleEnabledCheckbox.checked
      ? Math.max(currentHours, AUTO_RESCHEDULE_INTERVAL_HOURS_LEGACY)
      : AUTO_RESCHEDULE_INTERVAL_HOURS_DEFAULT;
    if (autoRescheduleHoursInput) {
      autoRescheduleHoursInput.value = String(intervalHours);
    }
    try {
      await persistSettings(buildAutoRescheduleSettings(intervalHours));
      updateAutoRescheduleInputValue();
      syncBackgroundAutoRescheduleAlarm();
    } catch (error) {
      console.warn("Failed to save auto-reschedule preference.", error);
    }
  }
  autoRescheduleHoursInput?.addEventListener("change", handleChange);
  autoRescheduleEnabledCheckbox?.addEventListener("change", handleEnabledChange);
  const cleanupLastRunListener = initAutoRescheduleLastRunListener();
  return () => {
    autoRescheduleHoursInput?.removeEventListener("change", handleChange);
    autoRescheduleEnabledCheckbox?.removeEventListener("change", handleEnabledChange);
    cleanupLastRunListener();
  };
}
