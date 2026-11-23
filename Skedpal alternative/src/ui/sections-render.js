import { domRefs, removeIconSvg } from "./constants.js";
import { buildIconButton } from "./icon-button.js";
import { getSectionName } from "./sections-data.js";
import { state } from "./state/page-state.js";
import { getSectionColorMap } from "./utils.js";

export function renderSections() {
  domRefs.sectionList.innerHTML = "";
  const sections = state.settingsCache.sections || [];
  const colors = getSectionColorMap(sections);
  sections.forEach((section) => {
    const isDefault =
      section.id === "section-work-default" || section.id === "section-personal-default";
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

    if (!isDefault) {
      const removeBtn = buildIconButton({
        label: "Delete section",
        iconSvg: removeIconSvg,
        className: "settings-list-action settings-list-action--danger",
        dataset: { removeSection: section.id },
        testId: "section-remove-btn",
        iconTestId: "section-remove-btn-icon",
        labelTestId: "section-remove-btn-label"
      });
      row.appendChild(removeBtn);
    }
    domRefs.sectionList.appendChild(row);
  });
}

export function openSectionForm() {
  const { sectionModal, sectionInput, sectionAddBtn } = domRefs;
  if (!sectionModal || sectionAddBtn?.disabled) {return;}
  sectionModal.classList.remove("hidden");
  sectionModal.setAttribute("aria-hidden", "false");
  document.body?.classList?.add("modal-open");
  sectionInput?.focus();
}

export function closeSectionForm() {
  const { sectionModal, sectionInput, sectionFormToggle, sectionAddBtn } = domRefs;
  if (sectionAddBtn?.disabled) {return;}
  if (sectionModal && !sectionModal.classList.contains("hidden")) {
    sectionModal.classList.add("hidden");
    sectionModal.setAttribute("aria-hidden", "true");
    document.body?.classList?.remove("modal-open");
    sectionFormToggle?.focus();
  }
  if (sectionInput) {
    sectionInput.value = "";
    sectionInput.setCustomValidity?.("");
  }
}
