import { DEFAULT_SCHEDULE_GROUP_WINDOW_DAYS } from "../data/db.js";
import {
  HORIZON_PERSIST_DEBOUNCE_MS,
  SCHEDULE_GROUP_WINDOW_DAYS_MAX,
  SCHEDULE_GROUP_WINDOW_DAYS_MIN,
  domRefs
} from "./constants.js";
import { state } from "./state/page-state.js";
import { debounce, normalizeHorizonDays } from "./utils.js";

export function updateScheduleGroupWindowInputValue(
  input = domRefs.scheduleGroupWindowDaysInput,
  settings = state.settingsCache
) {
  if (!input) {return;}
  input.value = String(
    normalizeHorizonDays(
      settings?.scheduleGroupWindowDays,
      SCHEDULE_GROUP_WINDOW_DAYS_MIN,
      SCHEDULE_GROUP_WINDOW_DAYS_MAX,
      DEFAULT_SCHEDULE_GROUP_WINDOW_DAYS
    )
  );
}

export function initScheduleGroupWindowSetting(
  persistSettings,
  input = domRefs.scheduleGroupWindowDaysInput
) {
  if (!input) {return () => {};}
  const normalizeGroupWindowInput = () => {
    const days = normalizeHorizonDays(
      input.value,
      SCHEDULE_GROUP_WINDOW_DAYS_MIN,
      SCHEDULE_GROUP_WINDOW_DAYS_MAX,
      DEFAULT_SCHEDULE_GROUP_WINDOW_DAYS
    );
    input.value = String(days);
    return days;
  };
  updateScheduleGroupWindowInputValue(input);
  const persist = async () => {
    const days = normalizeGroupWindowInput();
    await persistSettings({ scheduleGroupWindowDays: days });
  };
  const persistSafely = () =>
    void persist().catch((error) =>
      console.warn("Failed to save schedule group window setting.", error)
    );
  const debouncedPersist = debounce(persistSafely, HORIZON_PERSIST_DEBOUNCE_MS);
  input.addEventListener("input", debouncedPersist);
  input.addEventListener("change", persistSafely);
  return () => {
    input.removeEventListener("input", debouncedPersist);
    input.removeEventListener("change", persistSafely);
    debouncedPersist.cancel?.();
  };
}
