import { EXTERNAL_CALENDAR_TIMEMAP_PREFIX } from "../constants.js";
import { isExternalCalendarTimeMapId } from "../utils.js";
import { getRepeatSummary } from "../repeat.js";
import { getRepeatStreak } from "../../core/scheduler/repeat-streaks.js";
import { state } from "../state/page-state.js";
import { buildTaskCreatedHelper, buildTaskNotesDetails } from "./task-card-details.js";
import { buildTaskMeta } from "./task-card-detail-meta.js";

export function drainTaskDetailCleanupMap(cleanupMap = state.taskDetailCleanup) {
  if (!(cleanupMap instanceof Map) || cleanupMap.size === 0) {return;}
  const cleanupEntries = [...cleanupMap.values()];
  cleanupMap.clear();
  cleanupEntries.forEach((cleanup) => cleanup?.());
}

export function runTaskDetailCleanup(taskId, cleanupMap = state.taskDetailCleanup) {
  const cleanup = cleanupMap.get(taskId);
  cleanupMap.delete(taskId);
  cleanup?.();
}

function resolveExternalCalendarLabel(timeMapId) {
  const calendarId = String(timeMapId || "").slice(EXTERNAL_CALENDAR_TIMEMAP_PREFIX.length);
  if (!calendarId) {return "External calendar";}
  const cached = Array.isArray(state.googleCalendarListCache)
    ? state.googleCalendarListCache
    : [];
  const entry = cached.find((calendar) => calendar.id === calendarId);
  return entry?.summary || calendarId || "External calendar";
}

function buildTimeMapOptions(task, timeMapById) {
  const options = [];
  const seen = new Set();
  const entries = Array.from(timeMapById.entries()).map(([id, timeMap]) => ({
    id,
    label: timeMap?.name || "Untitled"
  }));
  entries.sort((a, b) => a.label.localeCompare(b.label));
  entries.forEach((entry) => {
    if (seen.has(entry.id)) {return;}
    seen.add(entry.id);
    options.push(entry);
  });
  const taskIds = Array.isArray(task.timeMapIds) ? task.timeMapIds : [];
  taskIds.forEach((id) => {
    if (seen.has(id)) {return;}
    const label = isExternalCalendarTimeMapId(id)
      ? resolveExternalCalendarLabel(id)
      : timeMapById.get(id)?.name || "Unknown";
    seen.add(id);
    options.push({ id, label });
  });
  return options;
}

function resolveDetailsOptions(task, timeMapById, options) {
  return {
    timeMapOptions: Array.isArray(options.timeMapOptions)
      ? options.timeMapOptions
      : buildTimeMapOptions(task, timeMapById),
    repeatSummary: options.repeatSummary || getRepeatSummary(task.repeat),
    streak: options.streak || getRepeatStreak(task)
  };
}

function registerTaskDetailsCleanup(taskId, metaCleanup, notesCleanup, cleanupMap) {
  runTaskDetailCleanup(taskId, cleanupMap);
  cleanupMap.set(taskId, () => {
    metaCleanup();
    notesCleanup?.();
  });
}

export function appendTaskDetailsToSurface(
  taskCardSurface,
  task,
  timeMapById,
  options = {}
) {
  if (options.detailsOpen === false || !taskCardSurface || !task) {return null;}
  const disableInteractions = Boolean(options.disableInteractions);
  const { timeMapOptions, repeatSummary, streak } = resolveDetailsOptions(
    task,
    timeMapById,
    options
  );
  const detailsWrap = document.createElement("div");
  detailsWrap.className = "task-details";
  detailsWrap.setAttribute("data-test-skedpal", "task-details");
  const { meta, cleanup } = buildTaskMeta(task, timeMapOptions, repeatSummary, streak, {
    disableInteractions,
    derivedStartFrom: options.derivedStartFrom || null,
    hasChildren: Boolean(options.hasChildren)
  });
  const notesDetails = buildTaskNotesDetails(task, { disableInteractions, taskCard: taskCardSurface });
  detailsWrap.appendChild(meta);
  if (notesDetails.item) {
    detailsWrap.appendChild(notesDetails.item);
  }
  const createdHelper = buildTaskCreatedHelper(task);
  if (createdHelper) {
    detailsWrap.appendChild(createdHelper);
  }
  taskCardSurface.appendChild(detailsWrap);
  if (!disableInteractions) {
    registerTaskDetailsCleanup(
      task.id, cleanup, notesDetails.cleanup, options.taskDetailCleanup || state.taskDetailCleanup
    );
  }
  return detailsWrap;
}
