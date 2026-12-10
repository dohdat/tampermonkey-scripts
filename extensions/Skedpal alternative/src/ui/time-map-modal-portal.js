import { MODAL_CLOSING_ATTR } from "./constants.js";
import { setDisclosureButtonState } from "./task-templates-utils.js";
import { afterModalExit } from "./modal-stack.js";

let restorePortaledTimeMapModal = null;
let pendingRestore = null;

export function ensureTimeMapSectionExpanded(timeMapSectionContent, timeMapSectionToggleBtn) {
  if (!timeMapSectionContent) {return;}
  timeMapSectionContent.classList.remove("hidden");
  if (!timeMapSectionToggleBtn) {return;}
  timeMapSectionToggleBtn.dataset.collapsed = "false";
  setDisclosureButtonState(timeMapSectionToggleBtn, true, {
    expandedLabel: "Collapse TimeMaps",
    collapsedLabel: "Expand TimeMaps"
  });
}

export function registerClickListener(target, handler, cleanupFns) {
  if (!target) {return;}
  target.addEventListener("click", handler);
  cleanupFns.push(() => target.removeEventListener("click", handler));
}

export function portalTimeMapModalToBody(timeMapModal, body = document.body) {
  pendingRestore = null;
  const originalParent = timeMapModal?.parentNode || null;
  if (!originalParent || !body || originalParent === body) {return;}
  restorePortaledTimeMapModal = () => {
    if (!timeMapModal.parentNode || timeMapModal.parentNode === originalParent) {return;}
    timeMapModal.parentNode.removeChild?.(timeMapModal);
    originalParent.appendChild(timeMapModal);
  };
  body.appendChild(timeMapModal);
}

export function restoreTimeMapModalAfterExit(modal, cleanup) {
  function restore() {
    if (pendingRestore !== restore) {return;}
    pendingRestore = null;
    // Moving the editor restarts its CSS animation if the closing attribute is still present.
    modal?.removeAttribute(MODAL_CLOSING_ATTR);
    cleanup();
    restorePortaledTimeMapModal?.();
    restorePortaledTimeMapModal = null;
  }
  pendingRestore = restore;
  return modal ? afterModalExit(modal, restore) : restore();
}
