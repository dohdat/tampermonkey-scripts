import { saveTask } from "../../data/db.js";
import { showNotificationBanner } from "../notifications.js";
import { state } from "../state/page-state.js";
import { getBulkEditNodes } from "./task-bulk-edit-form.js";
import { closeBulkEditFieldPopovers } from "./task-bulk-edit-popovers.js";
import { promptForTaskMenuReminder } from "./task-menu-date-picker.js";
import { addQuickTaskReminders } from "./task-quick-reminder.js";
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

export async function runBulkEditReminderAction(taskIds, selection, deps = {}) {
  const selectedIds = [...new Set(taskIds.filter(Boolean))];
  if (!selectedIds.length) {return false;}
  const nodes = getBulkEditNodes();
  const more = nodes.banner?.querySelector?.('[data-test-skedpal="task-bulk-edit-more-trigger"]');
  closeBulkEditFieldPopovers(nodes);
  const prompt = deps.promptForTaskMenuReminder || promptForTaskMenuReminder;
  const reminder = selection || await prompt({ ariaLabel: "Pick a reminder for selected tasks" });
  if (state.bulkEditActive) {more?.focus?.({ preventScroll: true });}
  if (!reminder) {return false;}
  const addReminders = deps.addQuickTaskReminders || addQuickTaskReminders;
  return addReminders(selectedIds, reminder);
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
