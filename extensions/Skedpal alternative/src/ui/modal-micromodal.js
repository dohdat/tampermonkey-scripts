import MicroModal from "../../vendor/micromodal-0.7.0/micromodal.js";
import { MICRO_MODAL_OPEN_CLASS, MODAL_OPEN_ATTR } from "./constants.js";

export function setManagedDialogOpen(modal, open) {
  modal.hidden = !open;
  modal.classList.toggle("hidden", !open);
  modal.toggleAttribute(MODAL_OPEN_ATTR, open);
  modal.setAttribute("aria-hidden", String(!open));
}

function preserveFocusOnBackdrop(event) {
  if (event.target === event.currentTarget) {event.preventDefault();}
}

export function openModalFocusTrap(modal, focusTarget) {
  if (!modal?.ownerDocument?.defaultView || !modal.matches('.task-modal[role="dialog"]')) {return;}
  MicroModal.initModal(modal, {
    openClass: MICRO_MODAL_OPEN_CLASS,
    disableEscape: true,
    restoreFocus: false,
    disableFocus: Boolean(focusTarget || modal.contains(modal.ownerDocument.activeElement))
  });
  MicroModal.show(modal);
  modal.addEventListener("mousedown", preserveFocusOnBackdrop);
}

export function closeModalFocusTrap(modal) {
  if (!modal?.classList?.contains(MICRO_MODAL_OPEN_CLASS)) {return;}
  modal.removeEventListener("mousedown", preserveFocusOnBackdrop);
  MicroModal.removeModal(modal);
}
