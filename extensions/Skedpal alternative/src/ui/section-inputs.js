import { handleRemoveSection } from "./sections.js";
import { openSectionRenameForm } from "./sections-render.js";

export function handleSectionNameInput(event) {
  event.currentTarget.setCustomValidity("");
}

export async function handleSectionListClick(event) {
  const btn = event.target.closest?.("button[data-edit-section], button[data-remove-section]");
  if (!btn || btn.disabled) {return;}
  if (btn.dataset.editSection) {
    openSectionRenameForm(btn.dataset.editSection);
    return;
  }
  await handleRemoveSection(btn.dataset.removeSection);
}
