import { domRefs, ICON_BUTTON_VARIANT_DEFAULT, LAST_SECTION_DELETE_BLOCKED_MESSAGE } from "./constants.js";
import { buildIconButton } from "./icon-button.js";
import { getSectionById, getSectionName } from "./sections-data.js";
import { state } from "./state/page-state.js";
import { getSectionColorMap } from "./utils.js";
import { stopWatchingEditorDraft, watchEditorDraft } from "./unsaved-changes.js";

function appendSectionActions(row, section, canDelete) {
  const rename = buildIconButton({
    label: "Rename section",
    preset: "edit",
    variant: ICON_BUTTON_VARIANT_DEFAULT,
    className: "settings-list-action",
    dataset: { editSection: section.id },
    testId: "section-rename-btn",
    iconTestId: "section-rename-btn-icon",
    labelTestId: "section-rename-btn-label"
  });
  rename.setAttribute("aria-haspopup", "dialog");
  rename.setAttribute("aria-controls", "section-modal");
  const remove = buildIconButton({
    label: "Delete section",
    preset: "delete",
    variant: ICON_BUTTON_VARIANT_DEFAULT,
    className: "settings-list-action settings-list-action--danger",
    dataset: { removeSection: section.id },
    testId: "section-remove-btn",
    iconTestId: "section-remove-btn-icon",
    labelTestId: "section-remove-btn-label"
  });
  if (!canDelete) {
    remove.disabled = true;
    remove.setAttribute("data-skedpal-tooltip", LAST_SECTION_DELETE_BLOCKED_MESSAGE);
  }
  row.appendChild(rename);
  row.appendChild(remove);
}

export function renderSections() {
  const { sectionList } = domRefs;
  if (!sectionList) {return;}
  sectionList.innerHTML = "";
  const sections = state.settingsCache.sections || [];
  const colors = getSectionColorMap(sections);
  sections.forEach((section) => {
    const row = document.createElement("li");
    row.className = "settings-list-row settings-section-row";
    row.setAttribute("data-test-skedpal", "settings-section-row");

    const swatch = document.createElement("span");
    swatch.className = "settings-section-swatch";
    swatch.style.backgroundColor = colors.get(section.id)?.dot || "";
    swatch.setAttribute("aria-hidden", "true");
    swatch.setAttribute("data-test-skedpal", "settings-section-swatch");
    row.appendChild(swatch);

    const label = document.createElement("span");
    label.className = "settings-list-name";
    label.textContent = getSectionName(section.id) || section.name;
    label.setAttribute("data-test-skedpal", "settings-section-name");
    row.appendChild(label);

    appendSectionActions(row, section, sections.length > 1);
    sectionList.appendChild(row);
  });
}

function showSectionForm(section = null) {
  const { sectionModal, sectionInput, sectionAddBtn } = domRefs;
  if (!sectionModal || !sectionInput || !sectionAddBtn || sectionAddBtn.disabled) {return;}
  sectionModal.dataset.editSectionId = section?.id || "";
  const title = document.getElementById("section-modal-title");
  if (title) {title.textContent = section ? "Rename section" : "Add section";}
  sectionAddBtn.textContent = section ? "Save" : "Add section";
  sectionInput.value = section?.name || "";
  sectionInput.setCustomValidity?.("");
  sectionModal.classList.remove("hidden");
  sectionModal.setAttribute("aria-hidden", "false");
  watchEditorDraft(sectionModal, () => sectionInput.value.trim());
  document.body?.classList?.add("modal-open");
  sectionInput.focus();
  sectionInput.select?.();
}

export function openSectionForm() {
  showSectionForm();
}

export function openSectionRenameForm(sectionId) {
  const section = getSectionById(sectionId);
  if (section) {showSectionForm(section);}
}

function restoreSectionFormFocus(sectionId) {
  const renameButtons = domRefs.sectionList?.querySelectorAll?.("button[data-edit-section]") || [];
  const button = [...renameButtons].find((entry) => entry.dataset.editSection === sectionId);
  (button || domRefs.sectionFormToggle)?.focus();
}

export function closeSectionForm() {
  const { sectionModal, sectionInput, sectionAddBtn } = domRefs;
  if (sectionAddBtn?.disabled) {return;}
  stopWatchingEditorDraft(sectionModal);
  if (sectionModal && !sectionModal.classList.contains("hidden")) {
    sectionModal.classList.add("hidden");
    sectionModal.setAttribute("aria-hidden", "true");
    document.body?.classList?.remove("modal-open");
    restoreSectionFormFocus(sectionModal.dataset.editSectionId);
  }
  if (sectionModal) {delete sectionModal.dataset.editSectionId;}
  if (sectionInput) {
    sectionInput.value = "";
    sectionInput.setCustomValidity?.("");
  }
}
