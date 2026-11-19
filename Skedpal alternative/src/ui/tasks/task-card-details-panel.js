import {
  calendarIconSvg,
  EXTERNAL_CALENDAR_TIMEMAP_PREFIX,
  TASK_REPEAT_NONE
} from "../constants.js";
import {
  formatDateTime,
  isExternalCalendarTimeMapId
} from "../utils.js";
import { getRepeatSummary } from "../repeat.js";
import { getRepeatStreak } from "../../core/scheduler/repeat-streaks.js";
import { state } from "../state/page-state.js";
import { buildTaskCreatedHelper, buildTaskNotesDetails } from "./task-card-details.js";
import { buildDetailItemElement, buildTaskMeta } from "./task-card-detail-meta.js";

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

function buildTaskScheduleDetails(task) {
  const scheduledStart = task.scheduledStart ? formatDateTime(task.scheduledStart) : "";
  const scheduledEnd = task.scheduledEnd ? formatDateTime(task.scheduledEnd) : "";
  if (!scheduledStart && !scheduledEnd) {
    return null;
  }
  const rangeMarkup =
    scheduledStart && scheduledEnd
      ? `${scheduledStart} -> ${scheduledEnd}`
      : scheduledStart || scheduledEnd;
  const statusRow = document.createElement("div");
  statusRow.className = "task-details__schedule";
  statusRow.setAttribute("data-test-skedpal", "task-status-details");
  const { item, valueEl } = buildDetailItemElement({
    key: "schedule",
    label: "Schedule",
    iconSvg: calendarIconSvg,
    extraClass: "task-details__item--schedule"
  });
  valueEl.textContent = rangeMarkup;
  if (scheduledStart) {
    const legacyStart = document.createElement("span");
    legacyStart.className = "sr-only";
    legacyStart.setAttribute("data-test-skedpal", "task-scheduled-start");
    legacyStart.textContent = scheduledStart;
    valueEl.appendChild(legacyStart);
  }
  if (scheduledEnd) {
    const legacyEnd = document.createElement("span");
    legacyEnd.className = "sr-only";
    legacyEnd.setAttribute("data-test-skedpal", "task-scheduled-end");
    legacyEnd.textContent = scheduledEnd;
    valueEl.appendChild(legacyEnd);
  }
  statusRow.appendChild(item);
  return statusRow;
}

function registerTaskDetailsCleanup(task, metaCleanup, notesCleanup, disableInteractions) {
  if (typeof metaCleanup !== "function" || disableInteractions) {return;}
  const existingCleanup = state.taskDetailCleanup.get(task.id);
  if (typeof existingCleanup === "function") {
    existingCleanup();
  }
  state.taskDetailCleanup.set(task.id, () => {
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
  if (!(task.repeat && task.repeat.type !== TASK_REPEAT_NONE)) {
    const statusRow = buildTaskScheduleDetails(task);
    if (statusRow) {
      detailsWrap.appendChild(statusRow);
    }
  }
  if (notesDetails.item) {
    detailsWrap.appendChild(notesDetails.item);
  }
  const createdHelper = buildTaskCreatedHelper(task);
  if (createdHelper) {
    detailsWrap.appendChild(createdHelper);
  }
  taskCardSurface.appendChild(detailsWrap);
  registerTaskDetailsCleanup(task, cleanup, notesDetails.cleanup, disableInteractions);
  return detailsWrap;
}
