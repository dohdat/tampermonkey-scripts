import {
  SETTINGS_SECTION_OPTIONS,
  SETTINGS_SECTION_SECTIONS,
  domRefs
} from "./constants.js";
import { state } from "./state/page-state.js";

function getValidSettingsSectionIds() {
  return SETTINGS_SECTION_OPTIONS.map((option) => option.id);
}

function getActiveSettingsSection() {
  return getValidSettingsSectionIds().includes(state.settingsActiveSection)
    ? state.settingsActiveSection
    : SETTINGS_SECTION_SECTIONS;
}

export function setActiveSettingsSection(sectionId) {
  const nextSection = getValidSettingsSectionIds().includes(sectionId)
    ? sectionId
    : SETTINGS_SECTION_SECTIONS;
  const didChange = getActiveSettingsSection() !== nextSection;
  state.settingsActiveSection = nextSection;
  return didChange;
}

export function syncSettingsSectionNav(settingsView = domRefs.settingsView) {
  if (!settingsView?.querySelectorAll) {return;}
  const activeSection = getActiveSettingsSection();
  const buttons = [...settingsView.querySelectorAll("[data-settings-section]")];
  const panels = [...settingsView.querySelectorAll("[data-settings-panel]")];

  buttons.forEach((button) => {
    const isActive = button.dataset.settingsSection === activeSection;
    button.setAttribute("aria-pressed", isActive ? "true" : "false");
    button.className = isActive
      ? "w-full rounded-xl border-lime-400/60 bg-lime-400/10 px-3 py-2 text-left text-sm font-semibold text-lime-200"
      : "w-full rounded-xl border-slate-800 bg-slate-950/40 px-3 py-2 text-left text-sm font-semibold text-slate-300 hover:border-lime-400/60 hover:bg-slate-800 hover:text-slate-100";
  });

  panels.forEach((panel) => {
    const isActive = panel.dataset.settingsPanel === activeSection;
    panel.classList.toggle("hidden", !isActive);
  });
}

export function initSettingsSectionNav() {
  const settingsView = domRefs.settingsView;
  if (!settingsView) {return () => {};}

  function handleSettingsSectionClick(event) {
    const button = event.target.closest?.("[data-settings-section]");
    if (!button) {return;}
    const sectionId = button.dataset.settingsSection || "";
    setActiveSettingsSection(sectionId);
    syncSettingsSectionNav(settingsView);
  }

  syncSettingsSectionNav(settingsView);
  settingsView.addEventListener("click", handleSettingsSectionClick);
  return () => {
    settingsView.removeEventListener("click", handleSettingsSectionClick);
  };
}
