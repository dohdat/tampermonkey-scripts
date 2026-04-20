import { initModalKeyboardShortcuts } from "./modal-keyboard.js";

function dismissOnOverlayClick(event, getModal, onDismiss) {
  const modal = getModal?.();
  if (!modal || event.target !== modal) {return;}
  onDismiss?.();
}

export function showTimeMapModal(modal, panel) {
  if (modal) {
    modal.classList.remove("hidden");
    modal.setAttribute("aria-hidden", "false");
  }
  if (panel) {
    panel.classList.remove("hidden");
  }
  document.body?.classList?.add("modal-open");
}

export function hideTimeMapModal(modal, panel) {
  if (modal) {
    modal.classList.add("hidden");
    modal.setAttribute("aria-hidden", "true");
  }
  if (panel) {
    panel.classList.add("hidden");
  }
  document.body?.classList?.remove("modal-open");
}

export function initTimeMapModalInteractions({ getModal, onDismiss, onPrimaryAction = null }) {
  if (typeof document?.addEventListener !== "function") {
    return () => {};
  }
  function handleOverlayClick(event) {
    dismissOnOverlayClick(event, getModal, onDismiss);
  }
  const modal = getModal?.();
  if (modal) {
    modal.addEventListener("click", handleOverlayClick);
  }
  const cleanupKeyboardShortcuts = initModalKeyboardShortcuts([
    {
      getModal,
      onClose: onDismiss,
      shortcuts: onPrimaryAction
        ? [
            {
              key: "Enter",
              commandKey: true,
              allowInInput: true,
              run: onPrimaryAction
            }
          ]
        : []
    }
  ]);
  return () => {
    if (modal) {
      modal.removeEventListener("click", handleOverlayClick);
    }
    cleanupKeyboardShortcuts();
  };
}
