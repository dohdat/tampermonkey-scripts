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

function buildMinimumGapBusyBlocks(task, scheduledPlacements = []) {
  const minimumGapMs = Number(task?.minimumGapMs) || ZERO;
  if (minimumGapMs <= ZERO) {return [];}
  return scheduledPlacements
    .filter((placement) => isSameTaskPlacement(task, placement))
    .filter((placement) => placement.occurrenceId !== task.occurrenceId)
    .map((placement) => ({
      start: new Date(placement.start.getTime() - minimumGapMs),
      end: new Date(placement.start.getTime() + minimumGapMs)
    }))
    .filter((block) => block.end > block.start);
}

export function buildTaskBusyWithMinimumGap(task, busy = [], scheduledPlacements = []) {
  const gapBlocks = buildMinimumGapBusyBlocks(task, scheduledPlacements);
  return gapBlocks.length ? [...busy, ...gapBlocks] : busy;
}
