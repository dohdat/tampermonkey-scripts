import { getOccurrenceEntries } from "../core/scheduler/occurrences.js";
import {
  SUBTASK_SCHEDULE_SEQUENTIAL_SINGLE,
  TASK_REPEAT_NONE,
  UPCOMING_OCCURRENCE_LOOKAHEAD_DAYS
} from "./constants.js";
import { addDays, endOfDay } from "./report-timemap-helpers.js";

function resolveSequentialSingleNextOccurrenceAt(task, tasks, now) {
  if (!task?.repeat || task.repeat.type === TASK_REPEAT_NONE) {
    return Number.POSITIVE_INFINITY;
  }
  const occurrenceHorizonEnd = endOfDay(addDays(now, UPCOMING_OCCURRENCE_LOOKAHEAD_DAYS));
  const entries = getOccurrenceEntries(task, now, occurrenceHorizonEnd, tasks);
  const firstDate = entries[0]?.date;
  if (!(firstDate instanceof Date) || Number.isNaN(firstDate.getTime())) {
    return Number.POSITIVE_INFINITY;
  }
  return firstDate.getTime();
}

export function buildSequentialSingleNextChildMap(tasks, now = new Date()) {
  const byParent = (tasks || []).reduce((map, task, index) => {
    if (!task?.subtaskParentId) {return map;}
    if (!map.has(task.subtaskParentId)) {map.set(task.subtaskParentId, []);}
    map.get(task.subtaskParentId).push({
      id: task.id,
      order: Number(task.order),
      completed: Boolean(task.completed),
      nextOccurrenceAt: resolveSequentialSingleNextOccurrenceAt(task, tasks, now),
      index
    });
    return map;
  }, new Map());
  const parentModeById = (tasks || []).reduce((map, task) => {
    if (!task?.id) {return map;}
    map.set(task.id, task.subtaskScheduleMode || "");
    return map;
  }, new Map());
  const nextChildByParent = new Map();
  byParent.forEach((children, parentId) => {
    if (parentModeById.get(parentId) !== SUBTASK_SCHEDULE_SEQUENTIAL_SINGLE) {return;}
    const active = children.filter((child) => !child.completed);
    if (!active.length) {return;}
    active.sort((a, b) => {
      const aNextOccurrenceAt = Number.isFinite(a.nextOccurrenceAt)
        ? a.nextOccurrenceAt
        : Number.MAX_SAFE_INTEGER;
      const bNextOccurrenceAt = Number.isFinite(b.nextOccurrenceAt)
        ? b.nextOccurrenceAt
        : Number.MAX_SAFE_INTEGER;
      if (aNextOccurrenceAt !== bNextOccurrenceAt) {
        return aNextOccurrenceAt - bNextOccurrenceAt;
      }
      const aOrder = Number.isFinite(a.order) ? a.order : Number.MAX_SAFE_INTEGER;
      const bOrder = Number.isFinite(b.order) ? b.order : Number.MAX_SAFE_INTEGER;
      if (aOrder !== bOrder) {return aOrder - bOrder;}
      return a.index - b.index;
    });
    nextChildByParent.set(parentId, active[0].id);
  });
  return nextChildByParent;
}

export function isSequentialSingleBlocked(task, nextChildByParent) {
  if (!task?.subtaskParentId) {return false;}
  if (!nextChildByParent?.has(task.subtaskParentId)) {return false;}
  const nextChildId = nextChildByParent.get(task.subtaskParentId);
  return Boolean(nextChildId && nextChildId !== task.id);
}
