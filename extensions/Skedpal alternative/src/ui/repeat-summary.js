import { ONE, TASK_REPEAT_NONE, WEEKLY_REPEAT_MINIMUM_GAP_DEFAULT_HOURS, ZERO } from "../constants.js";
import { CALENDAR_REPEAT_IMMEDIATE_MODE, CALENDAR_REPEAT_UNIT } from "../core/constants.js";
import { getCalendarRepeatSelection } from "../core/scheduler/calendar-repeat.js";
import { parseExternalEventTitle } from "./calendar-external-title.js";
import { formatDate, formatOrdinal, getWeekdayShortLabel } from "./utils.js";

export function resolveWeeklyDays(repeat, fallback) {
  if (Array.isArray(repeat.weeklyDays)) {return repeat.weeklyDays;}
  if (Array.isArray(repeat.byWeekdays)) {return repeat.byWeekdays;}
  return fallback;
}

export function buildRepeatFrequencyPart(unit, interval) {
  return `Every ${interval} ${unit}${interval > 1 ? "s" : ""}`;
}

export function buildDailySummaryPart(repeat, unit) {
  if (unit !== "day" || repeat?.dayMode !== "completion") {return "";}
  return "from last completed day";
}

export function buildWeeklySummaryPart(repeat, unit, fallbackDays) {
  if (unit !== "week") {return "";}
  const weeklyDays = resolveWeeklyDays(repeat, fallbackDays);
  if (!weeklyDays.length) {return "";}
  const labels = weeklyDays.map((d) => getWeekdayShortLabel(d)).filter(Boolean);
  if (!labels.length) {return "";}
  if (repeat.weeklyMode === "any") {
    return `on any of ${labels.join(", ")}`;
  }
  return `on ${labels.join(", ")}`;
}

function normalizeWeeklyCount(value) {
  return Math.max(ONE, Number(value) || ONE);
}

function getActiveWeeklyCount(repeat) {
  return repeat?.weeklyMode === "any"
    ? normalizeWeeklyCount(repeat.weeklyAnyCount)
    : normalizeWeeklyCount(repeat?.weeklyAllCount);
}

function normalizeWeeklyMinimumGapHours(value) {
  const numeric = Number(value);
  return Number.isFinite(numeric)
    ? Math.max(ZERO, numeric)
    : WEEKLY_REPEAT_MINIMUM_GAP_DEFAULT_HOURS;
}

export function buildWeeklyMinimumGapPart(repeat, unit) {
  if (unit !== "week" || getActiveWeeklyCount(repeat) <= ONE) {return "";}
  const gapHours = normalizeWeeklyMinimumGapHours(repeat?.weeklyMinimumGapHours);
  return `min gap ${gapHours} hour${gapHours === ONE ? "" : "s"}`;
}

export function buildMonthlySummaryPart(repeat, unit) {
  if (unit !== "month") {return "";}
  if (repeat.monthlyMode === "range") {
    const start = repeat.monthlyRangeStart || 1;
    const end = repeat.monthlyRangeEnd || start;
    return `between day ${start} and day ${end}`;
  }
  if (repeat.monthlyMode === "nth") {
    const weekdayLabel = getWeekdayShortLabel(repeat.monthlyWeekday);
    return `on the ${formatOrdinal(repeat.monthlyNth || 1)} ${weekdayLabel}`;
  }
  return `on day ${repeat.monthlyDay || 1}`;
}

export function buildYearlySummaryPart(repeat, unit) {
  if (unit !== "year") {return "";}
  if (repeat.yearlyRangeStartDate && repeat.yearlyRangeEndDate) {
    return `between ${formatDate(repeat.yearlyRangeStartDate)} and ${formatDate(repeat.yearlyRangeEndDate)}`;
  }
  return `on ${repeat.yearlyMonth || ""}/${repeat.yearlyDay || ""}`;
}

export function buildRepeatEndPart(end) {
  if (end.type === "on" && end.date) {
    return `until ${formatDate(end.date)}`;
  }
  if (end.type === "after" && end.count) {
    return `for ${end.count} time${end.count > 1 ? "s" : ""}`;
  }
  return "";
}

export function buildRepeatSummary(repeat, fallbackWeeklyDays = []) {
  if (!repeat || repeat.type === TASK_REPEAT_NONE) {return "Does not repeat";}
  const unit = repeat.unit || "week";
  if (unit === CALENDAR_REPEAT_UNIT) {return buildCalendarRepeatSummary(repeat);}
  const interval = Math.max(1, Number(repeat.interval) || 1);
  const end = repeat.end || { type: "never" };
  const parts = [
    buildRepeatFrequencyPart(unit, interval),
    buildDailySummaryPart(repeat, unit),
    buildWeeklySummaryPart(repeat, unit, fallbackWeeklyDays),
    buildWeeklyMinimumGapPart(repeat, unit),
    buildMonthlySummaryPart(repeat, unit),
    buildYearlySummaryPart(repeat, unit),
    repeat.repeatSubtasksInOrder ? "ordered subtasks" : "",
    buildRepeatEndPart(end)
  ].filter(Boolean);
  return parts.join(", ") || "Custom repeat";
}
function buildCalendarRepeatSummary(repeat) {
  const selection = getCalendarRepeatSelection(repeat);
  if (!selection) {return "Calendar event";}
  const { displayTitle } = parseExternalEventTitle(repeat.calendarEventTitle);
  const title = selection.matchTitle || displayTitle || "linked event";
  const lead = selection.daysBefore === ONE ? "1 day" : `Up to ${selection.daysBefore} days`;
  const timing = selection.timing === CALENDAR_REPEAT_IMMEDIATE_MODE ? "Right" : lead;
  const end = buildRepeatEndPart(repeat.end || {});
  return [`${timing} before ${title}`, end].filter(Boolean).join(", ");
}

export function isTrackedRepeatTask(task) {
  return Boolean(
    task?.id && task.streakEnabled && !task.deleted && !task.completed &&
    task.repeat?.type && task.repeat.type !== TASK_REPEAT_NONE
  );
}

export function isPinnedStreakTask(task) {
  return isTrackedRepeatTask(task) && Boolean(task.streakPinned);
}

export function formatRepeatStreak(streak) {
  const segments = [`Current ${streak.current}`, `Best ${Math.max(streak.best, streak.current)}`];
  if (streak.isLastChance) {
    segments.push("Last chance");
  } else if (streak.isAtRisk) {
    segments.push("At risk");
  } else if (streak.hasOpenCycle && streak.dueAt) {
    segments.push(`Due ${new Date(streak.dueAt).toLocaleDateString()}`);
  } else if (streak.best > 0 && streak.current === 0) {
    segments.push("Reset");
  }
  return segments.join(" | ");
}
