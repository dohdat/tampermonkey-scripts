import {
  MS_PER_HOUR,
  ONE,
  TWO,
  ZERO
} from "../../constants.js";

function normalizeWeeklyOccurrenceCount(value) {
  return Math.max(ONE, Number(value) || ONE);
}

function getWeeklyOccurrenceCount(repeat) {
  return repeat?.weeklyMode === "any"
    ? normalizeWeeklyOccurrenceCount(repeat.weeklyAnyCount)
    : normalizeWeeklyOccurrenceCount(repeat?.weeklyAllCount);
}

export function normalizeWeeklyMinimumGapHours(value) {
  const numeric = Number(value);
  return Number.isFinite(numeric) ? Math.max(ZERO, numeric) : TWO;
}

export function resolveWeeklyMinimumGapMs(repeat) {
  if (!repeat || repeat.unit !== "week" || getWeeklyOccurrenceCount(repeat) <= ONE) {
    return ZERO;
  }
  return normalizeWeeklyMinimumGapHours(repeat.weeklyMinimumGapHours) * MS_PER_HOUR;
}

function isSameTaskPlacement(task, placement) {
  return String(placement?.taskId || "") === String(task?.id || "");
}

function buildMinimumGapBusyBlock(start, minimumGapMs) {
  const date = start instanceof Date ? start : new Date(start);
  if (Number.isNaN(date.getTime())) {return null;}
  return {
    start: new Date(date.getTime() - minimumGapMs),
    end: new Date(date.getTime() + minimumGapMs)
  };
}

function getCompletedOccurrenceTime(value) {
  if (!value || typeof value !== "object" || value instanceof Date) {return null;}
  const completedAt = new Date(value.completedAt || "");
  return Number.isNaN(completedAt.getTime()) ? null : completedAt;
}

function buildCompletedMinimumGapBusyBlocks(task, minimumGapMs) {
  return (task?.completedOccurrences || [])
    .map((value) => buildMinimumGapBusyBlock(getCompletedOccurrenceTime(value), minimumGapMs))
    .filter(Boolean);
}

export function resolveCompletedMinimumGapStart(task) {
  const minimumGapMs = Number(task?.minimumGapMs) || resolveWeeklyMinimumGapMs(task?.repeat);
  if (minimumGapMs <= ZERO) {return null;}
  const latestCompletedAt = (task?.completedOccurrences || [])
    .map(getCompletedOccurrenceTime)
    .filter(Boolean)
    .reduce((latest, completedAt) => (!latest || completedAt > latest ? completedAt : latest), null);
  return latestCompletedAt ? new Date(latestCompletedAt.getTime() + minimumGapMs) : null;
}

function buildMinimumGapBusyBlocks(task, scheduledPlacements = []) {
  const minimumGapMs = Number(task?.minimumGapMs) || ZERO;
  if (minimumGapMs <= ZERO) {return [];}
  const scheduledBlocks = scheduledPlacements
    .filter((placement) => isSameTaskPlacement(task, placement))
    .filter((placement) => placement.occurrenceId !== task.occurrenceId)
    .map((placement) => buildMinimumGapBusyBlock(placement.start, minimumGapMs))
    .filter(Boolean)
    .filter((block) => block.end > block.start);
  return [...scheduledBlocks, ...buildCompletedMinimumGapBusyBlocks(task, minimumGapMs)];
}

export function buildTaskBusyWithMinimumGap(task, busy = [], scheduledPlacements = []) {
  const gapBlocks = buildMinimumGapBusyBlocks(task, scheduledPlacements);
  return gapBlocks.length ? [...busy, ...gapBlocks] : busy;
}
