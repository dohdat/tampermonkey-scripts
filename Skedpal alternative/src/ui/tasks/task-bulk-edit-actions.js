import { saveTask } from "../../data/db.js";
import { showNotificationBanner } from "../notifications.js";
import { state } from "../state/page-state.js";
import { getBulkEditNodes } from "./task-bulk-edit-form.js";
import { closeBulkEditFieldPopovers } from "./task-bulk-edit-popovers.js";
import { openBulkTaskReminderModal } from "./task-reminders.js";
import { duplicateTaskTrees } from "./task-duplicate-selected.js";
import { promptForBulkDuplicate } from "./task-bulk-duplicate-dialog.js";

async function resolveDuplicateActionDeps(deps = {}) {
  return {
    saveTaskFn: deps.saveTask || saveTask,
    duplicateTaskTreesFn: deps.duplicateTaskTrees || duplicateTaskTrees,
    showNotificationBannerFn: deps.showNotificationBanner || showNotificationBanner,
    closeBulkEditBannerFn: deps.closeBulkEditBanner,
    loadTasksFn: deps.loadTasks || (await import("./tasks-actions.js")).loadTasks,
    maybeAutoSortSubsectionOnAddFn:
      deps.maybeAutoSortSubsectionOnAdd ||
      (await import("./task-auto-sort.js")).maybeAutoSortSubsectionOnAdd
  };
}

export async function runBulkEditDuplicateAction(taskIds, deps = {}) {
  const selectedIds = [...new Set((taskIds || []).filter(Boolean))];
  if (!selectedIds.length) {return false;}
  const message = `Duplicate ${selectedIds.length} selected task${selectedIds.length === 1 ? "" : "s"}?`;
  const confirmed = deps.confirmDuplicate
    ? await deps.confirmDuplicate(message)
    : await promptForBulkDuplicate(message, deps.triggerElement);
  if (!confirmed) {return false;}
  const {
    saveTaskFn,
    duplicateTaskTreesFn,
    showNotificationBannerFn,
    closeBulkEditBannerFn,
    loadTasksFn,
    maybeAutoSortSubsectionOnAddFn
  } = await resolveDuplicateActionDeps(deps);
  const { rootIds } = await duplicateTaskTreesFn(selectedIds, state.tasksCache, {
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
  const opened = openBulkTaskReminderModalFn(taskIds, { event });
  if (opened) {closeBulkEditFieldPopovers(getBulkEditNodes());}
  return opened;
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
