import { initModalKeyboardShortcuts } from "./modal-keyboard.js";
import { initModalBackdropClose } from "./modal-backdrop.js";
import { TIMEMAP_CREATE_TITLE, TIMEMAP_EDIT_TITLE } from "../constants.js";

export function setTimeMapEditorMode(isEditing) {
  const heading = document.getElementById("timemap-modal-title");
  if (heading) {
    heading.textContent = isEditing ? TIMEMAP_EDIT_TITLE : TIMEMAP_CREATE_TITLE;
  }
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

export function showTimeMapEditor(modal, panel) {
  setTimeMapEditorMode(Boolean(document.getElementById("timemap-id")?.value));
  showTimeMapModal(modal, panel);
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
