import { caretDownIconSvg, caretRightIconSvg } from "../constants.js";
import { appendTaskDetailsToSurface } from "./task-card-details-panel.js";
import { syncRenderedTasksViewSignature } from "./task-view-signature.js";

function getTaskCards() {
  const cards = globalThis.document?.querySelectorAll?.("[data-test-skedpal='task-card'][data-task-id]") || [];
  return Array.from(cards);
}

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

function runTaskDetailCleanup(state, taskId) {
  if (!taskId) {return;}
  const cleanup = state.taskDetailCleanup?.get?.(taskId);
  if (typeof cleanup === "function") {
    cleanup();
  }
  state.taskDetailCleanup?.delete?.(taskId);
}

function removeTaskDetailsPanel(state, taskId, detailsPanel) {
  if (!detailsPanel) {return;}
  runTaskDetailCleanup(state, taskId);
  detailsPanel.remove?.();
}

function setTaskDetailsButtonState(button, open) {
  if (!button) {return;}
  const isNotesButton = button.getAttribute?.("data-test-skedpal") === "task-notes-btn";
  const hiddenLabel = isNotesButton ? "Hide notes" : "Hide details";
  const shownLabel = isNotesButton ? "Show notes" : "Show details";
  const label = open ? hiddenLabel : shownLabel;
  button.setAttribute?.("aria-label", label);
  button.setAttribute?.("aria-pressed", open ? "true" : "false");
  if (isNotesButton) {
    button.setAttribute?.("data-skedpal-tooltip", label);
    return;
  }
  button.innerHTML = open ? caretDownIconSvg : caretRightIconSvg;
}

function syncTaskDetailsButtons(card, open) {
  const buttons = card.querySelectorAll?.("[data-toggle-task-details]") || [];
  Array.from(buttons).forEach((button) => setTaskDetailsButtonState(button, open));
}

function syncTaskCardDetails(card, task, state, timeMapById, parentTaskIds) {
  const taskId = task?.id || card?.dataset?.taskId || "";
  if (!taskId) {return;}
  const open = state.expandedTaskDetails?.has?.(taskId) || false;
  const surface = card.querySelector?.("[data-test-skedpal='task-card-surface']");
  const detailsPanel = surface?.querySelector?.("[data-test-skedpal='task-details']");
  syncTaskDetailsButtons(card, open);
  if (!surface) {return;}
  if (!open) {
    removeTaskDetailsPanel(state, taskId, detailsPanel);
    return;
  }
  if (detailsPanel || !task) {return;}
  appendTaskDetailsToSurface(surface, task, timeMapById, {
    detailsOpen: true,
    hasChildren: parentTaskIds?.has?.(task.id) === true
  });
}

export function applyTaskDetailsDomState(state) {
  const taskById = getTaskById(state.tasksCache);
  const parentTaskIds = getTaskIdsWithChildren(state.tasksCache);
  const timeMapById = buildTimeMapById(state.tasksTimeMapsCache);
  getTaskCards().forEach((card) => {
    const taskId = card.dataset?.taskId || "";
    syncTaskCardDetails(card, taskById.get(taskId), state, timeMapById, parentTaskIds);
  });
  syncRenderedTasksViewSignature(state.tasksCache, state.tasksTimeMapsCache);
}
