import { domRefs } from "../constants.js";

function getBulkEditTriggerButtons() {
  return [
    domRefs.taskSelectionDateBtn,
    domRefs.taskSelectionPriorityBtn,
    domRefs.taskSelectionEditBtn
  ].filter(Boolean);
}

export function syncBulkEditTriggerButtons(isOpen) {
  getBulkEditTriggerButtons().forEach((button) => {
    button.setAttribute("aria-expanded", isOpen ? "true" : "false");
  });
}
