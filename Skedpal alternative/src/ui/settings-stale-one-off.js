import {
  STALE_ONE_OFF_TASK_DAYS_DEFAULT,
  STALE_ONE_OFF_TASK_DAYS_MAX,
  STALE_ONE_OFF_TASK_DAYS_MIN,
  domRefs
} from "./constants.js";
import { state } from "./state/page-state.js";
import { normalizeHorizonDays } from "./utils.js";

export function normalizeStaleOneOffTaskDays(value) {
  return normalizeHorizonDays(
    value,
    STALE_ONE_OFF_TASK_DAYS_MIN,
    STALE_ONE_OFF_TASK_DAYS_MAX,
    STALE_ONE_OFF_TASK_DAYS_DEFAULT
  );
}

export function updateStaleOneOffTaskDaysInputValue(
  input = domRefs.staleOneOffTaskDaysInput,
  settings = state.settingsCache
) {
  if (!input) {return;}
  input.value = String(normalizeStaleOneOffTaskDays(settings?.staleOneOffTaskDays));
}

export function initStaleOneOffTaskDaysSetting(
  persistSettings,
  input = domRefs.staleOneOffTaskDaysInput
) {
  if (!input) {return () => {};}
  input.min = String(STALE_ONE_OFF_TASK_DAYS_MIN);
  input.max = String(STALE_ONE_OFF_TASK_DAYS_MAX);
  updateStaleOneOffTaskDaysInputValue(input);
  async function handleChange() {
    const days = normalizeStaleOneOffTaskDays(input.value);
    input.value = String(days);
    try {
      await persistSettings({ staleOneOffTaskDays: days });
    } catch (error) {
      console.warn("Failed to save old one-off task notification setting.", error);
    }
  }
  input.addEventListener("change", handleChange);
  return () => {
    input.removeEventListener("change", handleChange);
  };
}
