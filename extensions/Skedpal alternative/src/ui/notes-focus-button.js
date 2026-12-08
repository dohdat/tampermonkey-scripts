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

  function setExpanded(nextExpanded, restoreEditorFocus) {
    if (expanded === nextExpanded) {return;}
    expanded = nextExpanded;
    const label = expanded ? "Restore notes" : "Expand notes";
    button.setAttribute("aria-expanded", String(expanded));
    button.setAttribute("aria-label", label);
    button.setAttribute("data-skedpal-tooltip", label);
    button.children[0].innerHTML = expanded ? minimizeIconSvg : maximizeIconSvg;
    button.children[1].textContent = label;
    onToggle(expanded, button, restoreEditorFocus);
  }

  function toggleNotesFocus() {
    setExpanded(!expanded);
  }

  button.addEventListener("click", toggleNotesFocus);
  actions.appendChild(button);
  return {
    expand: (restoreEditorFocus) => setExpanded(true, restoreEditorFocus),
    cleanup: () => button.removeEventListener("click", toggleNotesFocus)
  };
}
