import { EXTERNAL_CALENDAR_TIMEMAP_PREFIX } from "../constants.js";
import { isExternalCalendarTimeMapId } from "../utils.js";
import { getRepeatSummary } from "../repeat.js";
import { getRepeatStreak } from "../../core/scheduler/repeat-streaks.js";
import { state } from "../state/page-state.js";
import { buildTaskCreatedHelper, buildTaskNotesDetails } from "./task-card-details.js";
import { buildTaskMeta } from "./task-card-detail-meta.js";
import { revealTaskDetailsWhenReady } from "./task-details-reveal.js";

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

function preserveOpenTaskNotes(tasks) {
  const available = new Map();
  for (const task of tasks) {
    if (!state.expandedTaskDetails.has(task.id)) {continue;}
    const notes = state.taskDetailCleanup.get(task.id)?.takeNotes?.(task);
    if (notes) {available.set(task.id, { notes, restoreScroll: notes.captureScroll() });}
  }
  if (!available.size) {return null;}
  const restoredScroll = [];
  return {
    claim(task, surface) {
      const entry = available.get(task.id);
      if (!entry) {return null;}
      entry.notes.rebind(task, surface);
      available.delete(task.id);
      restoredScroll.push(entry.restoreScroll);
      return entry.notes;
    },
    finish() {
      available.forEach(({ notes }) => notes.cleanup());
      available.clear();
      restoredScroll.splice(0).forEach((restore) => restore());
    }
  };
}

export function renderWithPreservedTaskNotes(model, scrollTop, renderList) {
  const preservedNotes = preserveOpenTaskNotes(model.filteredTasks);
  if (!preservedNotes) {renderList(model, scrollTop); return;}
  // Reattach the existing editors before the next paint, including in later sections.
  model.context.preservedNotes = preservedNotes;
  model.context.renderViewportRowsImmediately = true;
  try {
    renderList(model, scrollTop ?? document.scrollingElement?.scrollTop);
  } finally {
    delete model.context.preservedNotes;
    preservedNotes.finish();
  }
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

function registerTaskDetailsCleanup(taskId, metaCleanup, notesDetails, cleanupMap) {
  runTaskDetailCleanup(taskId, cleanupMap);
  let notes = notesDetails;
  function cleanup() {
    metaCleanup();
    notes?.cleanup();
  }
  cleanup.appendNotesAttachmentBlocks = (files) => notes?.appendAttachmentBlocks?.(files);
  cleanup.takeNotes = (task) => {
    if (!notes?.canReuse?.(task)) {return null;}
    const reusedNotes = notes;
    notes = null;
    return reusedNotes;
  };
  cleanupMap.set(taskId, cleanup);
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
  const notesDetails = options.preservedNotes?.claim(task, taskCardSurface) ??
    buildTaskNotesDetails(task, { disableInteractions, taskCard: taskCardSurface });
  detailsWrap.appendChild(meta);
  if (notesDetails.item) {
    detailsWrap.appendChild(notesDetails.item);
  }
  const createdHelper = buildTaskCreatedHelper(task);
  if (createdHelper) {
    detailsWrap.appendChild(createdHelper);
  }
  taskCardSurface.appendChild(detailsWrap);
  revealTaskDetailsWhenReady(detailsWrap, notesDetails.mediaLayoutReady, options.revealMediaNotes);
  if (!disableInteractions) {
    registerTaskDetailsCleanup(
      task.id, cleanup, notesDetails, options.taskDetailCleanup || state.taskDetailCleanup
    );
  }
  return detailsWrap;
}
