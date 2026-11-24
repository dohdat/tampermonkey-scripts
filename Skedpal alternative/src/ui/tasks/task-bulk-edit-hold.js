import { BULK_EDIT_HOLD_DATE_INPUT_TEST_ID } from "../../constants.js";

export function isBulkEditHoldPickerOpen() {
  return Boolean(globalThis.document?.querySelector?.(`[data-test-skedpal="${BULK_EDIT_HOLD_DATE_INPUT_TEST_ID}"]`));
}

export async function openBulkEditHoldPicker(taskIds, deps = {}) {
  const promptForSchedulingHoldUntilFn =
    deps.promptForSchedulingHoldUntil ||
    (await import("./subsection-hold-date-picker.js")).promptForSchedulingHoldUntil;
  const runBulkEditHoldActionFn =
    deps.runBulkEditHoldAction ||
    (await import("./task-bulk-edit-actions.js")).runBulkEditHoldAction;
  const holdUntil = await promptForSchedulingHoldUntilFn("", {
    ariaLabel: "Put selected tasks on hold until",
    testId: BULK_EDIT_HOLD_DATE_INPUT_TEST_ID,
    className: "bulk-task-hold-date-input sr-only"
  });
  if (!holdUntil) {return false;}
  return runBulkEditHoldActionFn(taskIds, holdUntil, {
    closeBulkEditBanner: deps.closeBulkEditBanner
  });
}
