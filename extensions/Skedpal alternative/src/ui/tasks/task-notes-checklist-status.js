import { TASK_NOTES_CHECKLIST_SELECTION, TASK_NOTES_CHECKLIST_TOGGLE_SELECTOR } from "../constants.js";

const { checkedClass, failedClass, checkboxTestId } = TASK_NOTES_CHECKLIST_SELECTION;

function syncChecklistAccessibility(checkbox) {
  const failed = checkbox.classList.contains(failedClass);
  const checked = checkbox.classList.contains(checkedClass);
  checkbox.setAttribute("aria-checked", failed ? "mixed" : String(checked));
  checkbox.setAttribute("aria-label", failed ? "Failed checklist item" : "Checklist item");
  checkbox.title = failed ? "Right-click or press X to clear failure" : "Right-click or press X to mark failed";
}

export function setTaskNotesChecklistStatus(checkbox, { checked = false, failed = false }) {
  checkbox.setAttribute("data-test-skedpal", checkboxTestId);
  checkbox.classList.toggle(checkedClass, checked && !failed);
  checkbox.classList.toggle(failedClass, failed);
  syncChecklistAccessibility(checkbox);
}

export function extendTaskNotesChecklistRenderer(renderer) {
  // The list tool also uses these methods when nesting, moving, or splitting rows.
  const renderItem = renderer.renderItem.bind(renderer);
  const getItemMeta = renderer.getItemMeta.bind(renderer);
  const toggleCheckbox = renderer.toggleCheckbox.bind(renderer);

  renderer.renderItem = (content, meta) => {
    const item = renderItem(content, meta);
    const checkbox = item.querySelector(TASK_NOTES_CHECKLIST_TOGGLE_SELECTOR);
    checkbox.setAttribute("role", "checkbox");
    if (renderer.readOnly) {checkbox.setAttribute("aria-disabled", "true");} else {checkbox.tabIndex = 0;}
    setTaskNotesChecklistStatus(checkbox, { checked: meta.checked === true, failed: meta.failed === true });
    return item;
  };
  renderer.getItemMeta = (item) => {
    const checkbox = item.querySelector(TASK_NOTES_CHECKLIST_TOGGLE_SELECTOR);
    if (checkbox?.classList.contains(failedClass)) {return { checked: false, failed: true };}
    return getItemMeta(item);
  };
  renderer.toggleCheckbox = (checkbox) => {
    if (renderer.readOnly) {return;}
    checkbox.classList.toggle(failedClass, false);
    toggleCheckbox(checkbox);
    syncChecklistAccessibility(checkbox);
  };
}
