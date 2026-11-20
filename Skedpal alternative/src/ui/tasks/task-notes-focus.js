import { addNotesFocusButton } from "../notes-focus-button.js";

export function setupTaskNotesFocus(body, actions) {
  if (typeof body.showPopover !== "function") {return () => {};}
  const ownerDocument = body.ownerDocument;
  let restoreButton = null;

  function closeExpandedNotes() {
    if (!restoreButton) {return;}
    body.hidePopover();
    body.removeAttribute("popover");
    body.removeAttribute("role");
    body.removeAttribute("aria-label");
    ownerDocument.removeEventListener("keydown", handleEscape, true);
    restoreButton = null;
  }

  function handleEscape(event) {
    if (event.key !== "Escape" || event.defaultPrevented) {return;}
    event.preventDefault();
    event.stopPropagation();
    restoreButton?.click();
  }

  function toggleExpandedNotes(expanded, button) {
    if (expanded) {
      restoreButton = button;
      body.setAttribute("popover", "manual");
      body.setAttribute("role", "region");
      body.setAttribute("aria-label", "Expanded notes");
      body.showPopover();
      ownerDocument.addEventListener("keydown", handleEscape, true);
    } else {
      closeExpandedNotes();
    }
    button.focus({ preventScroll: true });
  }

  const cleanupButton = addNotesFocusButton(actions, "task-notes-expand", toggleExpandedNotes);
  return () => {
    closeExpandedNotes();
    cleanupButton();
  };
}
