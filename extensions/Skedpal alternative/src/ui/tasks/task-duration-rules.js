import {
  DEFAULT_TASK_DURATION_MIN,
  DEFAULT_TASK_MIN_BLOCK_MIN,
  TASK_MIN_BLOCK_LABEL
} from "../constants.js";

export const MIN_BLOCK_EXCEEDS_DURATION_MESSAGE =
  `${TASK_MIN_BLOCK_LABEL} cannot be more than duration.`;

function hasPositiveNumber(value) {
  return Number.isFinite(Number(value)) && Number(value) > 0;
}

export function getMinBlockDurationError(values = {}) {
  const durationMin = Number(values.durationMin);
  const minBlockMin = Number(values.minBlockMin);
  if (!hasPositiveNumber(durationMin) || !hasPositiveNumber(minBlockMin)) {return "";}
  return minBlockMin > durationMin ? MIN_BLOCK_EXCEEDS_DURATION_MESSAGE : "";
}

export function clampMinBlockToDuration(task = {}) {
  const durationMin = Number(task.durationMin);
  const minBlockMin = Number(task.minBlockMin);
  if (!hasPositiveNumber(durationMin) || !hasPositiveNumber(minBlockMin)) {
    return { ...task };
  }
  if (minBlockMin <= durationMin) {return { ...task };}
  return {
    ...task,
    minBlockMin: durationMin
  };
}

export function getCurrentMinBlock(task = {}) {
  const currentDuration = Number(task.durationMin) || DEFAULT_TASK_DURATION_MIN;
  const currentMinBlock = Number(task.minBlockMin);
  if (Number.isFinite(currentMinBlock) && currentMinBlock > 0) {
    return Math.min(currentMinBlock, currentDuration);
  }
  return Math.min(DEFAULT_TASK_MIN_BLOCK_MIN, currentDuration);
}

export function isDurationLinked(task = {}) {
  return Number(task.durationMin) === getCurrentMinBlock(task);
}

export function buildDurationUpdatePayload(task, nextDuration) {
  const updates = { durationMin: nextDuration };
  if (isDurationLinked(task)) {
    updates.minBlockMin = nextDuration;
  }
  return updates;
}

export function buildMinBlockUpdatePayload(task, nextMinBlock) {
  const updates = { minBlockMin: nextMinBlock };
  if (isDurationLinked(task)) {
    updates.durationMin = nextMinBlock;
  }
  return updates;
}
