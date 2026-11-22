import {
  closeIconSvg,
  domRefs,
  plusIconSvg,
  removeIconSvg
} from "./constants.js";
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

function syncSectionFormToggle(isOpen) {
  const toggle = domRefs.sectionFormToggle;
  if (!toggle) {return;}
  const icon = toggle.querySelector('[data-test-skedpal="section-form-toggle-icon"]');
  const label = toggle.querySelector('[data-test-skedpal="section-form-toggle-label"]');
  if (icon) {icon.innerHTML = isOpen ? closeIconSvg : plusIconSvg;}
  if (label) {label.textContent = isOpen ? "Cancel" : "Add section";}
  toggle.setAttribute("aria-expanded", String(isOpen));
}

export function openSectionForm() {
  if (domRefs.sectionFormRow) {
    domRefs.sectionFormRow.classList.remove("hidden");
  }
  syncSectionFormToggle(true);
  domRefs.sectionInput?.focus();
}

export function closeSectionForm() {
  if (domRefs.sectionFormRow) {
    domRefs.sectionFormRow.classList.add("hidden");
  }
  syncSectionFormToggle(false);
  if (domRefs.sectionInput) {
    domRefs.sectionInput.value = "";
  }
}
