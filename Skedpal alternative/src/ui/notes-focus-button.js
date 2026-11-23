import { maximizeIconSvg, minimizeIconSvg } from "./constants.js";
import { buildIconButton } from "./icon-button.js";

export function addNotesFocusButton(actions, testId, onToggle) {
  const button = buildIconButton({
    label: "Expand notes",
    iconSvg: maximizeIconSvg,
    className: "task-notes-section__action",
    testId,
    iconTestId: `${testId}-icon`
  });
  button.setAttribute("aria-expanded", "false");
  button.setAttribute("data-notes-focus-toggle", "");
  let expanded = false;

  function toggleNotesFocus() {
    expanded = !expanded;
    const label = expanded ? "Restore notes" : "Expand notes";
    button.setAttribute("aria-expanded", String(expanded));
    button.setAttribute("aria-label", label);
    button.setAttribute("data-skedpal-tooltip", label);
    button.children[0].innerHTML = expanded ? minimizeIconSvg : maximizeIconSvg;
    button.children[1].textContent = label;
    onToggle(expanded, button);
  }

  button.addEventListener("click", toggleNotesFocus);
  const moreButton = actions.querySelector?.('[data-test-skedpal="task-notes-more"]');
  if (moreButton) {actions.insertBefore(button, moreButton);}
  else {actions.appendChild(button);}
  return () => button.removeEventListener("click", toggleNotesFocus);
}
