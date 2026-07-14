import {
  closeIconSvg,
  domRefs,
  plusIconSvg
} from "./constants.js";
import { buildIconButton } from "./icon-button.js";
import { getSectionName } from "./sections-data.js";
import { state } from "./state/page-state.js";

export function renderSections() {
  domRefs.sectionList.innerHTML = "";
  (state.settingsCache.sections || []).forEach((section) => {
    const isDefault =
      section.id === "section-work-default" || section.id === "section-personal-default";
    const chip = document.createElement("div");
    chip.className =
      "flex items-center gap-1 rounded-full border-slate-700 bg-slate-800/70 px-3 py-1 text-xs font-semibold text-slate-200";
    chip.setAttribute("data-test-skedpal", "section-chip");
    const label = document.createElement("span");
    label.textContent = getSectionName(section.id) || section.name;
    label.setAttribute("data-test-skedpal", "section-chip-name");
    const removeBtn = buildIconButton({
      label: "Delete section",
      preset: "delete",
      className:
        "title-icon-btn h-5 w-5 border-slate-700 bg-transparent text-slate-300",
      dataset: { removeSection: section.id },
      testId: "section-remove-btn",
      iconTestId: "section-remove-btn-icon",
      labelTestId: "section-remove-btn-label"
    });
    if (isDefault) {
      removeBtn.classList.add("hidden");
    }
    chip.appendChild(label);
    chip.appendChild(removeBtn);
    domRefs.sectionList.appendChild(chip);
  });
}

export function openSectionForm() {
  if (domRefs.sectionFormRow) {
    domRefs.sectionFormRow.classList.remove("hidden");
  }
  if (domRefs.sectionFormToggle) {
    domRefs.sectionFormToggle.innerHTML = closeIconSvg;
    domRefs.sectionFormToggle.title = "Hide section form";
    domRefs.sectionFormToggle.setAttribute("aria-label", "Hide section form");
  }
  domRefs.sectionInput?.focus();
}

export function closeSectionForm() {
  if (domRefs.sectionFormRow) {
    domRefs.sectionFormRow.classList.add("hidden");
  }
  if (domRefs.sectionFormToggle) {
    domRefs.sectionFormToggle.innerHTML = plusIconSvg;
    domRefs.sectionFormToggle.title = "Add a new section";
    domRefs.sectionFormToggle.setAttribute("aria-label", "Add a new section");
  }
  if (domRefs.sectionInput) {
    domRefs.sectionInput.value = "";
  }
}
