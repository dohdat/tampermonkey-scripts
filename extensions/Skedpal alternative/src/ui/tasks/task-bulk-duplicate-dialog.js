import { TASK_BULK_DUPLICATE_DIALOG_ID } from "../constants.js";
import { initModalKeyboardShortcuts } from "../modal-keyboard.js";
import { setManagedDialogOpen } from "../modal-micromodal.js";
import { getBulkEditNodes } from "./task-bulk-edit-form.js";
import { closeBulkEditFieldPopovers } from "./task-bulk-edit-popovers.js";

export function promptForBulkDuplicate(message, triggerElement = document.activeElement) {
  const dialog = document.getElementById?.(TASK_BULK_DUPLICATE_DIALOG_ID);
  const form = dialog?.querySelector("form");
  if (!form || !dialog.hidden) {return false;}
  const nodes = getBulkEditNodes();
  const returnFocus = triggerElement?.closest?.('[data-test-skedpal="task-bulk-edit-more-panel"]')
    ? nodes.banner?.querySelector('[data-test-skedpal="task-bulk-edit-more-trigger"]')
    : triggerElement;
  closeBulkEditFieldPopovers(nodes);
  dialog.querySelector('[data-test-skedpal="task-bulk-duplicate-title"]').textContent = message;

  return new Promise((resolve) => {
    function handleDialogClick(event) {
      event.stopPropagation();
    }

    function handleSubmit(event) {
      event.preventDefault();
      finish(event.submitter?.value === "duplicate");
    }

    function finish(duplicate = false) {
      cleanupKeyboard();
      form.removeEventListener("submit", handleSubmit);
      dialog.removeEventListener("click", handleDialogClick);
      setManagedDialogOpen(dialog, false);
      returnFocus?.focus?.({ preventScroll: true });
      resolve(duplicate);
    }

    const cleanupKeyboard = initModalKeyboardShortcuts([{ getModal: () => dialog, onClose: () => finish() }], dialog);
    form.addEventListener("submit", handleSubmit);
    dialog.addEventListener("click", handleDialogClick);
    setManagedDialogOpen(dialog, true);
    form.querySelector("[autofocus]")?.focus?.({ preventScroll: true });
  });
}
