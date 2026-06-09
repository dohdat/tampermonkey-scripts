import {
  DAYS_PER_YEAR,
  ONE,
  TASK_REPEAT_NONE
} from "../constants.js";
import { addDays } from "./date-picker-utils.js";
import { getUpcomingOccurrences } from "../core/scheduler.js";
import { getWeekdayShortLabel } from "./utils.js";
import { state as pageState } from "./state/page-state.js";
import { DATE_PICKER_SUGGESTED_COUNT } from "./constants.js";

export function buildSuggestedQuickOptions(
  task,
  now = new Date(),
  count = DATE_PICKER_SUGGESTED_COUNT
) {
  if (!task?.repeat || task.repeat.type === TASK_REPEAT_NONE) {return [];}
  const upcoming = getUpcomingOccurrences(
    task,
    now,
    count,
    DAYS_PER_YEAR,
    pageState.tasksCache || []
  );
  return upcoming.map(({ date }, index) => {
    const weekday = getWeekdayShortLabel(date.getDay());
    const label = index === 0 ? `Next ${weekday}` : `Then ${weekday}`;
    return { label, date };
  });
}

function startOfLocalDay(date) {
  const copy = new Date(date);
  copy.setHours(0, 0, 0, 0);
  return copy;
}

function buildNextAllowedWeekdayOptions(repeat, now, count) {
  const weeklyDays = Array.isArray(repeat?.weeklyDays) ? repeat.weeklyDays : [];
  if (!weeklyDays.length) {return [];}
  const allowedDays = Array.from(
    new Set(weeklyDays.map((day) => Number(day)).filter((day) => Number.isFinite(day)))
  );
  if (!allowedDays.length) {return [];}
  const start = addDays(startOfLocalDay(now), ONE);
  const options = [];
  for (let offset = 0; offset < DAYS_PER_YEAR && options.length < count; offset += 1) {
    const candidate = addDays(start, offset);
    if (!allowedDays.includes(candidate.getDay())) {continue;}
    const weekday = getWeekdayShortLabel(candidate.getDay());
    const label = options.length === 0 ? `Next ${weekday}` : `Then ${weekday}`;
    options.push({ label, date: candidate });
  }
  return options;
}

export function buildReportDelaySuggestions(
  task,
  now = new Date(),
  count = DATE_PICKER_SUGGESTED_COUNT
) {
  if (!task?.repeat || task.repeat.type === TASK_REPEAT_NONE) {return [];}
  if (task.repeat.unit === "week") {
    const quick = buildNextAllowedWeekdayOptions(task.repeat, now, count);
    if (quick.length) {return quick;}
  }
  return buildSuggestedQuickOptions(task, now, count);
}
