export async function openBulkEditHoldPicker(taskIds, deps = {}) {
  const promptForSchedulingHoldUntilFn =
    deps.promptForSchedulingHoldUntil ||
    (await import("./subsection-hold-date-picker.js")).promptForSchedulingHoldUntil;
  const runBulkEditHoldActionFn =
    deps.runBulkEditHoldAction ||
    (await import("./task-bulk-edit-actions.js")).runBulkEditHoldAction;
  const holdUntil = await promptForSchedulingHoldUntilFn("", {
    ariaLabel: "Put selected tasks on hold until",
    testId: "bulk-task-hold-date-input",
    className: "bulk-task-hold-date-input sr-only"
  });
  if (!holdUntil) {return false;}
  return runBulkEditHoldActionFn(taskIds, holdUntil, {
    closeBulkEditBanner: deps.closeBulkEditBanner
  });
}
