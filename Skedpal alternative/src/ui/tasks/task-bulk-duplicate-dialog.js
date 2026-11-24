import { ESC_KEY, TASK_BULK_DUPLICATE_DIALOG_ID } from "../constants.js";
import { getBulkEditNodes } from "./task-bulk-edit-form.js";
import { closeBulkEditFieldPopovers } from "./task-bulk-edit-popovers.js";

export function promptForBulkDuplicate(message, triggerElement = document.activeElement) {
  const dialog = document.getElementById?.(TASK_BULK_DUPLICATE_DIALOG_ID);
  if (!dialog?.showModal || dialog.open) {return false;}
  const nodes = getBulkEditNodes();
  const returnFocus = triggerElement?.closest?.('[data-test-skedpal="task-bulk-edit-more-panel"]')
    ? nodes.banner?.querySelector('[data-test-skedpal="task-bulk-edit-more-trigger"]')
    : triggerElement;
  closeBulkEditFieldPopovers(nodes);
  dialog.querySelector('[data-test-skedpal="task-bulk-duplicate-title"]').textContent = message;
  dialog.returnValue = "";
  dialog.showModal();

  return new Promise((resolve) => {
    function handleDialogClick(event) {
      event.stopPropagation();
    }

    function handleDialogKeydown(event) {
      if (event.key !== ESC_KEY) {return;}
      event.preventDefault();
      event.stopPropagation();
      dialog.close();
    }

    function handleClose() {
      dialog.removeEventListener("close", handleClose);
      dialog.removeEventListener("keydown", handleDialogKeydown);
      dialog.removeEventListener("click", handleDialogClick);
      returnFocus?.focus?.({ preventScroll: true });
      resolve(dialog.returnValue === "duplicate");
    }

    dialog.addEventListener("close", handleClose);
    dialog.addEventListener("keydown", handleDialogKeydown);
    dialog.addEventListener("click", handleDialogClick);
  });
}
