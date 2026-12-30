import { mountTaskTitleActions } from "./task-title-actions.js";
import {
  TASK_ACTION_MENU_SHORTCUT_TEST_ATTRS,
  TASK_NOTES_INTERACTION_SELECTOR,
  TASK_SELECTION_BULK_SHORTCUT_FOCUS_FIELDS,
  domRefs
} from "../constants.js";
import { state } from "../state/page-state.js";
import { getActiveCalendarEventModalState } from "../calendar-event-modal-state.js";
import { closeTaskActionMenus, openTaskActionMenu } from "./task-list-menu.js";
import { getSelectedTaskCards, getSelectedTaskIds } from "./task-selection-utils.js";
import { openBulkEditBanner } from "./task-bulk-edit.js";
import {
  runBulkEditDuplicateAction,
  runBulkEditReminderAction
} from "./task-bulk-edit-actions.js";
import { deleteSelectedTasks } from "./task-delete-selected.js";

function isEditableShortcutTarget(target) {
  if (!target || typeof target !== "object") {return false;}
  if (target.isContentEditable) {return true;}
  const tagName = typeof target.tagName === "string" ? target.tagName.toUpperCase() : "";
  return tagName === "INPUT" || tagName === "TEXTAREA" || tagName === "SELECT";
}

function isInteractiveShortcutTarget(target) {
  if (isEditableShortcutTarget(target)) {return true;}
  if (target?.closest?.(TASK_NOTES_INTERACTION_SELECTOR)) {return true;}
  return Boolean(target?.closest?.("button, a, input, textarea, select, label"));
}

function isTaskFormOpen() {
  return Boolean(
    domRefs.taskFormWrap &&
    !domRefs.taskFormWrap.classList.contains("hidden")
  );
}

function normalizeShortcutKey(event) {
  if (!event?.key || event.ctrlKey || event.metaKey || event.altKey) {
    return "";
  }
  const key = String(event.key).toLowerCase();
  if (key === "g") {
    const { activeTask, activeExternalEvent } = getActiveCalendarEventModalState();
    if (activeTask || activeExternalEvent) {return "";}
  }
  return key;
}

function resolveShortcutDependencies(deps = {}) {
  return {
    deleteSelectedTasksFn: deps.deleteSelectedTasks || deleteSelectedTasks,
    getSelectedTaskCardsFn: deps.getSelectedTaskCards || getSelectedTaskCards,
    getSelectedTaskIdsFn: deps.getSelectedTaskIds || getSelectedTaskIds,
    openBulkEditBannerFn: deps.openBulkEditBanner || openBulkEditBanner,
    openTaskActionMenuFn: deps.openTaskActionMenu || openTaskActionMenu,
    runBulkEditDuplicateActionFn:
      deps.runBulkEditDuplicateAction || runBulkEditDuplicateAction,
    runBulkEditReminderActionFn:
      deps.runBulkEditReminderAction || runBulkEditReminderAction
  };
}

function clickSingleSelectionActionButton(card, taskId, key, openTaskActionMenuFn) {
  const testAttr = TASK_ACTION_MENU_SHORTCUT_TEST_ATTRS[key] || "";
  if (!testAttr) {return false;}
  mountTaskTitleActions(card);
  const menu = card?.querySelector?.(`[data-task-menu="${taskId}"]`) || null;
  const toggleBtn = card?.querySelector?.(`[data-task-menu-toggle="${taskId}"]`) || null;
  if (!menu || !toggleBtn || !openTaskActionMenuFn(taskId, { menu, toggleBtn })) {return false;}
  const actionButton = card.querySelector(`[data-test-skedpal="${testAttr}"]`);
  if (typeof actionButton?.click !== "function") {
    closeTaskActionMenus();
    return false;
  }
  actionButton.click();
  return true;
}

async function runBulkSelectionShortcut(key, taskIds, deps) {
  if (!taskIds.length) {return false;}
  const focusField = TASK_SELECTION_BULK_SHORTCUT_FOCUS_FIELDS[key];
  if (focusField !== undefined) {
    deps.openBulkEditBannerFn("", { focusField });
    return true;
  }
  if (key === "d") {
    return deps.runBulkEditDuplicateActionFn(taskIds);
  }
  if (key === "r") {
    return deps.runBulkEditReminderActionFn(taskIds);
  }
  if (key === "x") {
    return deps.deleteSelectedTasksFn();
  }
  return false;
}

export async function handleTaskSelectionShortcutKeydown(event, deps = {}) {
  const key = normalizeShortcutKey(event);
  if (!key) {return false;}
  if (state.taskMenuOpenId || state.bulkEditActive || isTaskFormOpen()) {return false;}
  if (isInteractiveShortcutTarget(event?.target)) {return false;}
  const resolvedDeps = resolveShortcutDependencies(deps);
  const selectedCards = resolvedDeps.getSelectedTaskCardsFn();
  if (!selectedCards.length) {return false;}

  let handled = false;
  if (selectedCards.length === 1) {
    const selectedCard = selectedCards[0];
    const taskId = selectedCard?.dataset?.taskId || "";
    handled = clickSingleSelectionActionButton(
      selectedCard,
      taskId,
      key,
      resolvedDeps.openTaskActionMenuFn
    );
  } else {
    handled = await runBulkSelectionShortcut(
      key,
      resolvedDeps.getSelectedTaskIdsFn(),
      resolvedDeps
    );
  }

  if (!handled) {return false;}
  event.preventDefault?.();
  event.stopPropagation?.();
  return true;
}

export function initTaskSelectionShortcut(deps = {}) {
  async function handleSelectionShortcutEvent(event) {
    await handleTaskSelectionShortcutKeydown(event, deps);
  }

  document.addEventListener("keydown", handleSelectionShortcutEvent);
  return () => {
    document.removeEventListener("keydown", handleSelectionShortcutEvent);
  };
}
