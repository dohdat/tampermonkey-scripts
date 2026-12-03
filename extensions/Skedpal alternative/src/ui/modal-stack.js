import {
  MODAL_ACTIVE_ATTR,
  MODAL_FROM_TRANSPARENT_OVERLAY_ATTR,
  MODAL_HANDOFF_ATTR,
  MODAL_OPEN_ATTR,
  MODAL_SCROLL_LOCK_ATTR,
  MODAL_SUSPENDED_ATTR,
  MODAL_TRANSPARENT_OVERLAY_SELECTOR,
  ONE
} from "./constants.js";
import { initModalScrollbar } from "./modal-scrollbar.js";
import { restoreFocusWithoutTooltip } from "./tooltip.js";

export function isModalSuspended(modal) {
  return Boolean(modal?.hasAttribute?.(MODAL_SUSPENDED_ATTR));
}

function setModalLayer(modal, active, suspended) {
  modal.toggleAttribute(MODAL_ACTIVE_ATTR, active);
  modal.toggleAttribute(MODAL_SUSPENDED_ATTR, suspended);
}

function clearModalLayer(modal) {
  setModalLayer(modal, false, false);
  modal.removeAttribute(MODAL_HANDOFF_ATTR);
  modal.removeAttribute(MODAL_FROM_TRANSPARENT_OVERLAY_ATTR);
}

function isOpenModal(modal, appModals) {
  return modal.isConnected && (
    modal.hasAttribute(MODAL_OPEN_ATTR) || modal.matches("dialog:modal") ||
    (appModals.has(modal) && !modal.hidden && !modal.classList.contains("hidden"))
  );
}

export function initModalStack(doc = document, Observer = globalThis.MutationObserver) {
  if (!doc.body || typeof Observer !== "function") {return () => {};}
  const appModals = new Set(doc.querySelectorAll(".task-modal"));
  const openModals = new Set();
  const scrollLockedModals = new WeakSet();
  const rememberedFocus = new WeakMap();
  const modalScrollbar = initModalScrollbar(doc);
  let activeModal = null;

  function syncOpenState(modal, fromTransparentOverlay = false) {
    const open = isOpenModal(modal, appModals);
    if (open && !openModals.has(modal)) {
      modal.toggleAttribute(MODAL_HANDOFF_ATTR, Boolean(activeModal));
      modal.toggleAttribute(MODAL_FROM_TRANSPARENT_OVERLAY_ATTR, fromTransparentOverlay);
      openModals.add(modal);
      if (doc.body.classList.contains("modal-open")) {scrollLockedModals.add(modal);}
    } else if (!open && openModals.delete(modal)) {
      clearModalLayer(modal);
      scrollLockedModals.delete(modal);
      rememberedFocus.delete(modal);
    }
  }

  function updateLayers() {
    const previous = activeModal;
    const layers = [...openModals];
    // A native modal keeps the rest of the document inert until it closes.
    activeModal = layers.findLast((modal) => modal.matches("dialog:modal")) || layers[layers.length - ONE] || null;
    for (const modal of openModals) {
      setModalLayer(modal, modal === activeModal, modal !== activeModal);
    }
    doc.body.toggleAttribute(MODAL_SCROLL_LOCK_ATTR, scrollLockedModals.has(activeModal));
    modalScrollbar.sync(activeModal);
    if (previous && activeModal && !openModals.has(previous) && !activeModal.contains(doc.activeElement)) {
      restoreFocusWithoutTooltip(rememberedFocus.get(activeModal));
    }
  }

  function rememberModalFocus(event) {
    const modal = event.target.closest?.(`.task-modal, dialog:modal, [${MODAL_OPEN_ATTR}]`);
    if (modal) {rememberedFocus.set(modal, event.target);}
  }

  function handleModalChanges(records) {
    // Capture the previous backdrop before processing a dialog replacement.
    const fromTransparentOverlay = Boolean(activeModal?.matches(MODAL_TRANSPARENT_OVERLAY_SELECTOR) ||
      activeModal?.hasAttribute(MODAL_FROM_TRANSPARENT_OVERLAY_ATTR));
    for (const { target } of records) {
      syncOpenState(target, fromTransparentOverlay);
    }
    updateLayers();
  }

  const observer = new Observer(handleModalChanges);
  for (const modal of appModals) {
    observer.observe(modal, { attributeFilter: ["class", "hidden"] });
    syncOpenState(modal);
  }
  for (const modal of doc.querySelectorAll(`dialog:modal, [${MODAL_OPEN_ATTR}]`)) {
    syncOpenState(modal);
  }
  // Watch class changes only on dialog roots. Native and image dialogs can be added later.
  observer.observe(doc.body, { subtree: true, attributeFilter: ["open", MODAL_OPEN_ATTR] });
  doc.addEventListener("focusin", rememberModalFocus);
  updateLayers();

  return () => {
    observer.disconnect();
    modalScrollbar.cleanup();
    doc.removeEventListener("focusin", rememberModalFocus);
    doc.body.removeAttribute(MODAL_SCROLL_LOCK_ATTR);
    openModals.forEach(clearModalLayer);
    openModals.clear();
  };
}
