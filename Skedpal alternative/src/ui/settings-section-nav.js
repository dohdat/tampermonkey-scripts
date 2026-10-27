import {
  SETTINGS_SECTION_BACKUP,
  SETTINGS_SECTION_CALENDAR,
  SETTINGS_SECTION_COLORS,
  SETTINGS_SECTION_GENERAL,
  SETTINGS_SECTION_RESCHEDULE,
  SETTINGS_SECTION_SECTIONS,
  SETTINGS_SECTION_SKILLS,
  SETTINGS_SECTION_THEME,
  SETTINGS_SECTION_ICON_BY_ID,
  SETTINGS_SECTION_OPTIONS,
  domRefs
} from "./constants.js";
import { state } from "./state/page-state.js";
import { isChatSkillsEnabled } from "./codex-chat-feature.js";
import { syncSectionNavButton } from "./section-nav-button.js";

const SETTINGS_SECTION_ALIASES = Object.freeze({
  [SETTINGS_SECTION_COLORS]: SETTINGS_SECTION_THEME,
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
    syncSectionNavButton(button, {
      isActive,
      iconSvg: SETTINGS_SECTION_ICON_BY_ID[button.dataset.settingsSection],
      iconTestId: "settings-section-nav-icon",
      labelTestId: "settings-section-nav-label"
    });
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
