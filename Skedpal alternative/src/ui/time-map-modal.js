import { initModalKeyboardShortcuts } from "./modal-keyboard.js";
import { initModalBackdropClose } from "./modal-backdrop.js";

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
  const modal = getModal?.();
  const cleanupBackdropClose = initModalBackdropClose(modal, onDismiss);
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
    cleanupBackdropClose();
    cleanupKeyboardShortcuts();
  };
}
