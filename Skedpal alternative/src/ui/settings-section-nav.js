import {
  SETTINGS_SECTION_BACKUP,
  SETTINGS_SECTION_CALENDAR,
  SETTINGS_SECTION_COLORS,
  SETTINGS_SECTION_GENERAL,
  SETTINGS_SECTION_RESCHEDULE,
  SETTINGS_SECTION_SECTIONS,
  SETTINGS_SECTION_SKILLS,
  SETTINGS_SECTION_OPTIONS,
  domRefs
} from "./constants.js";
import { state } from "./state/page-state.js";
import { isChatSkillsEnabled } from "./codex-chat-feature.js";

const SETTINGS_SECTION_ALIASES = Object.freeze({
  [SETTINGS_SECTION_COLORS]: SETTINGS_SECTION_GENERAL,
  [SETTINGS_SECTION_CALENDAR]: SETTINGS_SECTION_GENERAL,
  [SETTINGS_SECTION_BACKUP]: SETTINGS_SECTION_GENERAL,
  [SETTINGS_SECTION_SECTIONS]: SETTINGS_SECTION_GENERAL,
  [SETTINGS_SECTION_RESCHEDULE]: SETTINGS_SECTION_GENERAL
});

function normalizeSettingsSectionId(sectionId = "") {
  return SETTINGS_SECTION_ALIASES[sectionId] || sectionId;
}

function getValidSettingsSectionIds() {
  return SETTINGS_SECTION_OPTIONS
    .map((option) => option.id)
    .filter((id) => id !== SETTINGS_SECTION_SKILLS || isChatSkillsEnabled());
}

function getActiveSettingsSection() {
  const normalizedSection = normalizeSettingsSectionId(state.settingsActiveSection);
  return getValidSettingsSectionIds().includes(normalizedSection)
    ? normalizedSection
    : SETTINGS_SECTION_GENERAL;
}

export function setActiveSettingsSection(sectionId) {
  const normalizedSection = normalizeSettingsSectionId(sectionId);
  const nextSection = getValidSettingsSectionIds().includes(normalizedSection)
    ? normalizedSection
    : SETTINGS_SECTION_GENERAL;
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
    const isAvailable = button.dataset.settingsSection !== SETTINGS_SECTION_SKILLS || isChatSkillsEnabled();
    const isActive = button.dataset.settingsSection === activeSection;
    button.setAttribute("aria-pressed", isActive ? "true" : "false");
    button.className = isActive
      ? "w-full rounded-xl border border-lime-400/60 bg-lime-400/10 px-3 py-2 text-left text-sm font-semibold text-lime-200"
      : "w-full rounded-xl border border-slate-800 bg-slate-950/40 px-3 py-2 text-left text-sm font-semibold text-slate-300 hover:border-lime-400/60 hover:bg-slate-800 hover:text-slate-100";
    button.hidden = !isAvailable;
    button.classList.toggle("hidden", !isAvailable);
  });

  panels.forEach((panel) => {
    const isActive = panel.dataset.settingsPanel === activeSection;
    const isAvailable = panel.dataset.settingsPanel !== SETTINGS_SECTION_SKILLS || isChatSkillsEnabled();
    panel.hidden = !isAvailable || !isActive;
    panel.classList.toggle("hidden", !isAvailable || !isActive);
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
