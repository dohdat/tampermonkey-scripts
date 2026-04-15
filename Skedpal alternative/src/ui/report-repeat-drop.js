import { TASK_REPEAT_NONE } from "../constants.js";

function cloneRepeatConfig(repeat) {
  if (!repeat || typeof repeat !== "object") {return null;}
  return JSON.parse(JSON.stringify(repeat));
}

function stringifyRepeatConfig(repeat) {
  const cloned = cloneRepeatConfig(repeat);
  if (!cloned) {return "";}
  return JSON.stringify(cloned);
}

export function resolveReportRepeatDropUpdate(sourceTask, targetTask) {
  const sourceRepeat = sourceTask?.repeat;
  const targetRepeat = targetTask?.repeat;
  if (!sourceTask?.id || !targetTask?.id) {return null;}
  if (sourceTask.id === targetTask.id) {return null;}
  if (!targetRepeat || targetRepeat.type === TASK_REPEAT_NONE) {return null;}
  if (stringifyRepeatConfig(sourceRepeat) === stringifyRepeatConfig(targetRepeat)) {return null;}
  const nextRepeat = cloneRepeatConfig(targetRepeat);
  if (!nextRepeat) {return null;}
  return { repeat: nextRepeat };
}
