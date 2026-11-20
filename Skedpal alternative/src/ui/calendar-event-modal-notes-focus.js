import { maximizeIconSvg, minimizeIconSvg } from "./constants.js";
import { buildIconButton } from "./icon-button.js";

export function addCalendarNotesFocusButton(actions) {
  const button = buildIconButton({
    label: "Expand notes",
    iconSvg: maximizeIconSvg,
    className: "task-notes-section__action",
    testId: "calendar-event-modal-notes-expand",
    iconTestId: "calendar-event-modal-notes-expand-icon"
  });
  button.setAttribute("aria-expanded", "false");
  let expanded = false;

  function toggleNotesFocus() {
    expanded = !expanded;
    const label = expanded ? "Restore notes" : "Expand notes";
    button.setAttribute("aria-expanded", String(expanded));
    button.setAttribute("aria-label", label);
    button.setAttribute("data-skedpal-tooltip", label);
    button.children[0].innerHTML = expanded ? minimizeIconSvg : maximizeIconSvg;
    button.children[1].textContent = label;
  }

  button.addEventListener("click", toggleNotesFocus);
  actions.appendChild(button);
  return () => button.removeEventListener("click", toggleNotesFocus);
}

export function restoreCalendarNotesFocus(modal) {
  const button = modal?.querySelector?.('[data-test-skedpal="calendar-event-modal-notes-expand"][aria-expanded="true"]');
  if (!button) {return false;}
  button.click();
  button.focus();
  return true;
}
