import { caretDownIconSvg, caretRightIconSvg } from "../constants.js";
import { appendTaskDetailsToSurface, runTaskDetailCleanup } from "./task-card-details-panel.js";
import { updateTaskNotesButtonState } from "./task-notes-button.js";
import { syncRenderedTasksViewSignature } from "./task-view-signature.js";

function buildTimeMapById(timeMaps) {
  return new Map(
    (Array.isArray(timeMaps) ? timeMaps : [])
      .filter((timeMap) => timeMap?.id)
      .map((timeMap) => [timeMap.id, timeMap])
  );
}

function getTaskById(tasks) {
  return new Map(
    (Array.isArray(tasks) ? tasks : [])
      .filter((task) => task?.id)
      .map((task) => [task.id, task])
  );
}

function getTaskIdsWithChildren(tasks) {
  return new Set(
    (Array.isArray(tasks) ? tasks : [])
      .map((task) => task?.subtaskParentId || "")
      .filter(Boolean)
  );
}

function removeTaskDetailsPanel(taskId, detailsPanel, taskDetailCleanup) {
  if (!detailsPanel) {return;}
  runTaskDetailCleanup(taskId, taskDetailCleanup);
  detailsPanel.remove?.();
}

function setTaskDetailsButtonState(button, open) {
  if (!button) {return;}
  if (button.getAttribute?.("data-test-skedpal") === "task-notes-btn") {
    updateTaskNotesButtonState(button, open);
    return;
  }
  button.setAttribute?.("aria-label", open ? "Hide details" : "Show details");
  button.setAttribute?.("aria-pressed", open ? "true" : "false");
  button.innerHTML = open ? caretDownIconSvg : caretRightIconSvg;
}

function syncTaskDetailsButtons(card, open) {
  const buttons = card.querySelectorAll?.("[data-toggle-task-details]") || [];
  Array.from(buttons).forEach((button) => setTaskDetailsButtonState(button, open));
}

function syncTaskCardDetails(card, task, { expandedTaskDetails, taskDetailCleanup, timeMapById, parentTaskIds }) {
  const taskId = task?.id || card?.dataset?.taskId || "";
  if (!taskId) {return;}
  const open = expandedTaskDetails?.has?.(taskId) || false;
  const surface = card.querySelector?.("[data-test-skedpal='task-card-surface']");
  const detailsPanel = surface?.querySelector?.("[data-test-skedpal='task-details']");
  syncTaskDetailsButtons(card, open);
  if (!surface) {return;}
  if (!open) {
    removeTaskDetailsPanel(taskId, detailsPanel, taskDetailCleanup);
    return;
  }
  if (detailsPanel || !task) {return;}
  appendTaskDetailsToSurface(surface, task, timeMapById, {
    detailsOpen: true,
    revealMediaNotes: true,
    hasChildren: parentTaskIds.has(task.id),
    taskDetailCleanup
  });
}

export function syncTaskDetailsForCards(cards, state, detailState = state) {
  const taskById = getTaskById(state.tasksCache);
  const context = {
    expandedTaskDetails: detailState.expandedTaskDetails,
    taskDetailCleanup: detailState.taskDetailCleanup,
    parentTaskIds: getTaskIdsWithChildren(state.tasksCache),
    timeMapById: buildTimeMapById(state.tasksTimeMapsCache)
  };
  cards.forEach((card) => {
    const taskId = card.dataset?.taskId || "";
    syncTaskCardDetails(card, taskById.get(taskId), context);
  });
}

export function applyTaskDetailsDomState(state) {
  const cards = globalThis.document?.querySelectorAll?.("[data-test-skedpal='task-card'][data-task-id]") || [];
  syncTaskDetailsForCards(Array.from(cards).filter((card) => !card.dataset?.globalSearchTaskCard), state);
  syncRenderedTasksViewSignature(state.tasksCache, state.tasksTimeMapsCache);
}
