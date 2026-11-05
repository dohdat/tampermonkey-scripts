import { saveTask } from "../../data/db.js";
import { showNotificationBanner } from "../notifications.js";
import { state } from "../state/page-state.js";
import { openBulkTaskReminderModal } from "./task-reminders.js";
import { duplicateTaskTrees } from "./task-duplicate-selected.js";

function getDuplicateConfirmationMessage(taskIds = []) {
  const count = [...new Set((taskIds || []).filter(Boolean))].length;
  if (count <= 0) {return "Duplicate selected tasks?";}
  return `Duplicate ${count} selected task${count === 1 ? "" : "s"}?`;
}

function confirmDuplicateAction(taskIds, confirmDuplicateFn) {
  if (typeof confirmDuplicateFn !== "function") {return true;}
  return confirmDuplicateFn(getDuplicateConfirmationMessage(taskIds));
}

async function resolveDuplicateActionDeps(deps = {}) {
  return {
    saveTaskFn: deps.saveTask || saveTask,
    duplicateTaskTreesFn: deps.duplicateTaskTrees || duplicateTaskTrees,
    showNotificationBannerFn: deps.showNotificationBanner || showNotificationBanner,
    closeBulkEditBannerFn: deps.closeBulkEditBanner,
    confirmDuplicateFn: deps.confirmDuplicate || window?.confirm,
    loadTasksFn: deps.loadTasks || (await import("./tasks-actions.js")).loadTasks,
    maybeAutoSortSubsectionOnAddFn:
      deps.maybeAutoSortSubsectionOnAdd ||
      (await import("./task-auto-sort.js")).maybeAutoSortSubsectionOnAdd
  };
}

export async function runBulkEditDuplicateAction(taskIds, deps = {}) {
  const {
    saveTaskFn,
    duplicateTaskTreesFn,
    showNotificationBannerFn,
    closeBulkEditBannerFn,
    confirmDuplicateFn,
    loadTasksFn,
    maybeAutoSortSubsectionOnAddFn
  } = await resolveDuplicateActionDeps(deps);
  if (!confirmDuplicateAction(taskIds, confirmDuplicateFn)) {return false;}
  const { rootIds } = await duplicateTaskTreesFn(taskIds, state.tasksCache, {
    saveTask: saveTaskFn,
    loadTasks: loadTasksFn,
    maybeAutoSortSubsectionOnAdd: maybeAutoSortSubsectionOnAddFn
  });
  if (!rootIds.length) {
    showNotificationBannerFn("No duplicates.", { autoHideMs: 2500 });
    return false;
  }
  closeBulkEditBannerFn?.();
  showNotificationBannerFn(`${rootIds.length} task${rootIds.length === 1 ? "" : "s"} duplicated`, {
    autoHideMs: 2500
  });
  return true;
}

export function runBulkEditReminderAction(taskIds, event, deps = {}) {
  const openBulkTaskReminderModalFn =
    deps.openBulkTaskReminderModal || openBulkTaskReminderModal;
  return openBulkTaskReminderModalFn(taskIds, { event });
}

export async function runBulkEditHoldAction(taskIds, holdUntil, deps = {}) {
  const applyTaskMenuHoldUpdateFn =
    deps.applyTaskMenuHoldUpdate ||
    (await import("./task-menu-action-updates.js")).applyTaskMenuHoldUpdate;
  const showNotificationBannerFn = deps.showNotificationBanner || showNotificationBanner;
  const taskIdsToUpdate = [...new Set((taskIds || []).filter(Boolean))];
  let updatedCount = 0;

  for (const taskId of taskIdsToUpdate) {
    if (await applyTaskMenuHoldUpdateFn(taskId, holdUntil)) {
      updatedCount += 1;
    }
  }

  if (!updatedCount) {
    showNotificationBannerFn("No changes.", { autoHideMs: 2500 });
    return false;
  }
  deps.closeBulkEditBanner?.();
  showNotificationBannerFn(
    `${updatedCount} task${updatedCount === 1 ? "" : "s"} put on hold`,
    { autoHideMs: 2500 }
  );
  return true;
}
