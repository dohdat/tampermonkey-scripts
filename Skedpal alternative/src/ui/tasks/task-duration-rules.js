export const MIN_BLOCK_EXCEEDS_DURATION_MESSAGE =
  "Min block length cannot be more than duration.";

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

