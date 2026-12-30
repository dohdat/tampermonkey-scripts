import { domRefs } from "./constants.js";
import { resolveTimeMapContentOverrides } from "../core/scheduler/availability-utils.js";
import { state } from "./state/page-state.js";
import { refreshCalendarViewFromCache, syncTaskChecklistTitle, updateTaskChecklistTitleSetting, updateTaskTimeMapTitleOverrides } from "./tasks/task-detail-updates.js";
import { renderTaskChecklistTitle } from "./tasks/task-checklist-title.js";
import { getTaskNotesForRepeatOccurrence } from "./tasks/task-repeat-checklist.js";
import { getActiveCalendarEventModalState, getDeferredCalendarEventChecklistTitle } from "./calendar-event-modal-state.js";
import { resolveCalendarModalRef } from "./calendar-event-modal-ui.js";
import { buildTaskTitleOverrideIndicator } from "./calendar-event-icons.js";

function resolveCalendarTitleOverride(task, occurrence) {
  return resolveTimeMapContentOverrides(task.timeMapOverrides, occurrence?.timeMapId, occurrence?.start ?? occurrence?.occurrenceStart);
}

export function refreshCalendarEventChecklistTitles(taskId) {
  const task = state.tasksCache.find((entry) => entry.id === taskId);
  if (task) {syncTaskChecklistTitle(task);}
  void refreshCalendarViewFromCache().catch((error) => console.warn("Failed to refresh calendar checklist titles.", error));
}

export function renderCalendarEventModalTaskTitle(task, occurrence) {
  const titleNode = resolveCalendarModalRef(domRefs.calendarEventModalTitle, "calendar-event-modal-title");
  const notesTask = getDeferredCalendarEventChecklistTitle(task.id) || task;
  const { titleOverride } = resolveCalendarTitleOverride(task, occurrence);
  renderTaskChecklistTitle(titleNode, { ...task, title: titleOverride || task.title, notes: getTaskNotesForRepeatOccurrence(notesTask, occurrence) });
  if (titleOverride && titleNode) {titleNode.appendChild(buildTaskTitleOverrideIndicator(`Base task: ${task.title}`));}
}

export function syncCalendarEventModalTaskTitle(taskId, title) {
  const { activeTask, activeEventMeta } = getActiveCalendarEventModalState();
  if (activeTask?.id !== taskId) {return;}
  activeTask.title = title;
  renderCalendarEventModalTaskTitle(activeTask, activeEventMeta);
}

export function createCalendarTitleOverrideAccess(task, occurrence) {
  const { titleOverrideRange: range } = resolveCalendarTitleOverride(task, occurrence);
  if (!range) {return null;}
  const { timeMapId } = occurrence;
  const [day, startTime, endTime] = range;

  function readTitle(currentTask) {
    const { titleOverride, titleOverrideRange } = resolveCalendarTitleOverride(currentTask, occurrence);
    return titleOverrideRange?.every((value, index) => value === range[index]) ? titleOverride : undefined;
  }

  async function writeTitles([{ task: currentTask, title, expectedTitle }], onPersist) {
    const map = currentTask.timeMapOverrides[timeMapId];
    const index = map.rules.findIndex((rule) => Number(rule.day) === day && rule.startTime === startTime &&
      rule.endTime === endTime && typeof rule.titleOverride === "string" && rule.titleOverride.trim() === expectedTitle);
    if (index < 0) {throw new Error("The calendar title override changed before saving.");}
    const rules = [...map.rules];
    rules[index] = { ...rules[index], titleOverride: title };
    const timeMapOverrides = { ...currentTask.timeMapOverrides, [timeMapId]: { ...map, rules } };
    await updateTaskTimeMapTitleOverrides(currentTask, timeMapOverrides);
    const { activeTask, activeEventMeta } = getActiveCalendarEventModalState();
    if (activeTask?.id === currentTask.id) {
      activeTask.timeMapOverrides = timeMapOverrides;
      renderCalendarEventModalTaskTitle(activeTask, activeEventMeta);
    }
    onPersist?.();
  }

  return { readTitle, writeTitles };
}

export function updateCalendarEventModalChecklistTitle(task, checked, displayTask = task) {
  return updateTaskChecklistTitleSetting(task, checked, () => {
    displayTask.checklistTitleEnabled = task.checklistTitleEnabled;
    displayTask.checklistTitleOptOut = task.checklistTitleOptOut;
    renderCalendarEventModalTaskTitle({ ...displayTask, timeMapOverrides: task.timeMapOverrides }, getActiveCalendarEventModalState().activeEventMeta);
  });
}
