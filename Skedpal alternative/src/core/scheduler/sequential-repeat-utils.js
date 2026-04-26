import { endOfDay, startOfDay } from "./date-utils.js";
import { buildCompletedOccurrenceStore } from "./completion-utils.js";
import { compareSequentialIndex } from "./sequential-utils.js";

function getLatestCompletionDate(task) {
  const store = buildCompletedOccurrenceStore(task?.completedOccurrences);
  return store.dates.reduce((latest, date) => {
    if (!(date instanceof Date) || Number.isNaN(date.getTime())) {return latest;}
    return !latest || date > latest ? date : latest;
  }, null);
}

export function buildPreviousSequentialTaskMap(tasks, sequentialInfoById) {
  const groups = new Map();
  tasks.forEach((task) => {
    if (!task?.id) {return;}
    const info = sequentialInfoById.get(task.id);
    if (!info?.groupId || !Number.isFinite(info.flatIndex)) {return;}
    if (!groups.has(info.groupId)) {
      groups.set(info.groupId, []);
    }
    groups.get(info.groupId).push({ task, flatIndex: info.flatIndex });
  });
  const previousById = new Map();
  groups.forEach((items) => {
    items.sort((a, b) => compareSequentialIndex(a.flatIndex, b.flatIndex));
    items.forEach((item, index) => {
      if (index <= 0) {return;}
      previousById.set(item.task.id, items[index - 1].task);
    });
  });
  return previousById;
}

function buildSequentialCompletionOverrideEntry(task, previousTask, now, horizonEnd) {
  const repeat = task?.repeat || {};
  if (repeat.type === "none" || repeat.unit !== "day" || repeat.dayMode !== "completion") {
    return null;
  }
  const previousLatest = getLatestCompletionDate(previousTask);
  if (!previousLatest) {return null;}
  const currentLatest = getLatestCompletionDate(task);
  if (currentLatest && currentLatest >= previousLatest) {return null;}
  const cycleStart = startOfDay(previousLatest);
  const candidate = cycleStart < startOfDay(now) ? startOfDay(now) : cycleStart;
  const date = endOfDay(candidate);
  if (date > horizonEnd) {return null;}
  return { date, cycleStart };
}

export function resolveSequentialCompletionEntries({
  task,
  occurrenceEntries,
  previousSequentialTaskById,
  now,
  horizonEnd
}) {
  const previousTask = previousSequentialTaskById.get(task.id);
  const overrideEntry = buildSequentialCompletionOverrideEntry(
    task,
    previousTask,
    now,
    horizonEnd
  );
  return overrideEntry ? [overrideEntry] : occurrenceEntries;
}
