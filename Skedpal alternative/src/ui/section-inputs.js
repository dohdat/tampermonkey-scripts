import { handleRemoveSection } from "./sections.js";

export function handleSectionNameInput(event) {
  event.currentTarget.setCustomValidity("");
}

export function handleSectionListClick(event) {
  const btn = event.target.closest("button[data-remove-section]");
  if (!btn) {return;}
  handleRemoveSection(btn.dataset.removeSection);
}
