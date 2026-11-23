import { setDisclosureButtonState } from "./task-templates-utils.js";

let restorePortaledTimeMapModal = null;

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
  const originalParent = timeMapModal?.parentNode || null;
  if (!originalParent || !body || originalParent === body) {return;}
  restorePortaledTimeMapModal = () => {
    if (!timeMapModal.parentNode || timeMapModal.parentNode === originalParent) {return;}
    timeMapModal.parentNode.removeChild?.(timeMapModal);
    originalParent.appendChild(timeMapModal);
  };
  body.appendChild(timeMapModal);
}

export function restoreTimeMapModalParent() {
  restorePortaledTimeMapModal?.();
  restorePortaledTimeMapModal = null;
}
