import {
  DIMMING_MODAL_SELECTOR,
  MODAL_ACTIVE_ATTR,
  MODAL_CLOSING_ATTR,
  MODAL_FADE_OUT_ANIMATION,
  MODAL_HANDOFF_ATTR,
  MODAL_OPEN_ATTR,
  MODAL_SCROLL_LOCK_ATTR,
  MODAL_SUSPENDED_ATTR,
  ONE
} from "./constants.js";
import { initModalScrollbar } from "./modal-scrollbar.js";
import { closeModalFocusTrap, openModalFocusTrap } from "./modal-micromodal.js";
import { restoreFocusWithoutTooltip } from "./tooltip.js";

export function isModalSuspended(modal) {
  return Boolean(modal?.hasAttribute?.(MODAL_SUSPENDED_ATTR));
}

export function afterModalExit(modal, cleanup) {
  if (!modal.getAnimations) {return cleanup();}
  // The stack starts the exit animation in its mutation observer.
  return Promise.resolve().then(() => {
    const fade = modal.getAnimations().find((animation) => animation.animationName === MODAL_FADE_OUT_ANIMATION);
    return fade ? fade.finished.then(cleanup, cleanup) : cleanup();
  });
}

function setModalLayer(modal, active, suspended) {
  modal.toggleAttribute(MODAL_ACTIVE_ATTR, active);
  modal.toggleAttribute(MODAL_SUSPENDED_ATTR, suspended);
}

function clearModalLayer(modal) {
  setModalLayer(modal, false, false);
  modal.removeAttribute(MODAL_HANDOFF_ATTR);
}

function isOpenModal(modal, appModals) {
  return modal.isConnected && (
    modal.hasAttribute(MODAL_OPEN_ATTR) || modal.matches("dialog:modal") ||
    (appModals.has(modal) && !modal.hidden && !modal.classList.contains("hidden"))
  );
}

function transitionModalFocus(doc, previous, active, target) {
  if (previous?.contains(doc.activeElement)) {doc.activeElement.blur?.();}
  closeModalFocusTrap(previous);
  if (active) {
    const remembered = target && active.contains(target) ? target : null;
    openModalFocusTrap(active, remembered);
    if (!active.contains(doc.activeElement)) {restoreFocusWithoutTooltip(remembered);}
    return;
  }
  if (target?.focus && (!doc.activeElement || doc.activeElement === doc.body)) {
    restoreFocusWithoutTooltip(target);
  }
}

export function initModalStack(doc = document, Observer = globalThis.MutationObserver) {
  if (!doc.body || typeof Observer !== "function") {return () => {};}
  const appModals = new Set(doc.querySelectorAll(".task-modal"));
  const openModals = new Set();
  const scrollLockedModals = new WeakSet();
  const rememberedFocus = new WeakMap();
  const modalScrollbar = initModalScrollbar(doc);
  let activeModal = null;
  let closingModal = null;
  let pageFocus = doc.activeElement;

  function updateClosingModal(previous) {
    closingModal?.removeAttribute(MODAL_CLOSING_ATTR);
    // Animate the last dimming dialog out without delaying focus restoration.
    closingModal = !activeModal && previous?.isConnected && previous.matches(DIMMING_MODAL_SELECTOR) ? previous : null;
    closingModal?.toggleAttribute(MODAL_CLOSING_ATTR, true);
  }

  function syncOpenState(modal) {
    const open = isOpenModal(modal, appModals);
    if (open && !openModals.has(modal)) {
      // Replacing the Calendar preview with the task editor uses the short panel handoff.
      const useFullEntrance = activeModal?.id === "calendar-event-modal" &&
        modal.id !== "task-form-wrap" && modal.matches(DIMMING_MODAL_SELECTOR);
      modal.toggleAttribute(MODAL_HANDOFF_ATTR, Boolean(activeModal) && !useFullEntrance);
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
    if (previous !== activeModal) {updateClosingModal(previous);}
    for (const modal of openModals) {
      setModalLayer(modal, modal === activeModal, modal !== activeModal);
    }
    doc.body.toggleAttribute(MODAL_SCROLL_LOCK_ATTR, scrollLockedModals.has(activeModal));
    modalScrollbar.sync(activeModal);
    if (previous === activeModal) {return;}
    let returnTarget = pageFocus;
    if (activeModal) {returnTarget = openModals.has(previous) ? null : rememberedFocus.get(activeModal);}
    transitionModalFocus(doc, previous, activeModal, returnTarget?.isConnected === false ? null : returnTarget);
  }

  function rememberModalFocus(event) {
    const modal = event.target.closest?.(`.task-modal, dialog:modal, [${MODAL_OPEN_ATTR}]`);
    if (modal) {rememberedFocus.set(modal, event.target);}
    else if (!activeModal) {pageFocus = event.target;}
  }

  function handleModalChanges(records) {
    for (const { target } of records) {
      syncOpenState(target);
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
    closeModalFocusTrap(activeModal);
    modalScrollbar.cleanup();
    doc.removeEventListener("focusin", rememberModalFocus);
    doc.body.removeAttribute(MODAL_SCROLL_LOCK_ATTR);
    updateClosingModal(null);
    openModals.forEach(clearModalLayer);
    openModals.clear();
  };
}
