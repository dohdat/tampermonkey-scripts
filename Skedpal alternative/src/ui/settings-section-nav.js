import {
  SETTINGS_SECTION_BACKUP,
  SETTINGS_SECTION_CALENDAR,
  SETTINGS_SECTION_CONTENT_ALIGN_MIN_WIDTH,
  SETTINGS_SECTION_COLORS,
  SETTINGS_SECTION_GENERAL,
  SETTINGS_SECTION_RESCHEDULE,
  SETTINGS_SECTION_OPTIONS,
  domRefs
} from "./constants.js";
import { state } from "./state/page-state.js";

const SETTINGS_SECTION_ALIASES = Object.freeze({
  [SETTINGS_SECTION_COLORS]: SETTINGS_SECTION_GENERAL,
  [SETTINGS_SECTION_CALENDAR]: SETTINGS_SECTION_GENERAL,
  [SETTINGS_SECTION_BACKUP]: SETTINGS_SECTION_GENERAL,
  [SETTINGS_SECTION_RESCHEDULE]: SETTINGS_SECTION_GENERAL
});

function normalizeSettingsSectionId(sectionId = "") {
  return SETTINGS_SECTION_ALIASES[sectionId] || sectionId;
}

function getValidSettingsSectionIds() {
  return SETTINGS_SECTION_OPTIONS.map((option) => option.id);
}

function getActiveSettingsSection() {
  const normalizedSection = normalizeSettingsSectionId(state.settingsActiveSection);
  return getValidSettingsSectionIds().includes(normalizedSection)
    ? normalizedSection
    : SETTINGS_SECTION_GENERAL;
}

function shouldAlignSettingsContent() {
  return Number(globalThis.window?.innerWidth) >= SETTINGS_SECTION_CONTENT_ALIGN_MIN_WIDTH;
}

function syncSettingsSectionContentAlignment(settingsView = domRefs.settingsView) {
  const compactCard = settingsView?.querySelector?.("[data-test-skedpal='settings-compact-card']");
  if (!compactCard?.style) {return;}
  compactCard.style.marginTop = "";
  if (!shouldAlignSettingsContent()) {return;}
  const layout = settingsView.querySelector?.("[data-test-skedpal='settings-section-layout']");
  const activeButton = settingsView.querySelector?.("[data-settings-section][aria-pressed='true']");
  const layoutRect = layout?.getBoundingClientRect?.();
  const activeRect = activeButton?.getBoundingClientRect?.();
  if (!layoutRect || !activeRect) {return;}
  const offset = Math.max(0, Math.round(activeRect.top - layoutRect.top));
  compactCard.style.marginTop = `${offset}px`;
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
    const isActive = button.dataset.settingsSection === activeSection;
    button.setAttribute("aria-pressed", isActive ? "true" : "false");
    button.className = isActive
      ? "w-full rounded-xl border border-lime-400/60 bg-lime-400/10 px-3 py-2 text-left text-sm font-semibold text-lime-200"
      : "w-full rounded-xl border border-slate-800 bg-slate-950/40 px-3 py-2 text-left text-sm font-semibold text-slate-300 hover:border-lime-400/60 hover:bg-slate-800 hover:text-slate-100";
  });

  panels.forEach((panel) => {
    const isActive = panel.dataset.settingsPanel === activeSection;
    panel.classList.toggle("hidden", !isActive);
  });
  syncSettingsSectionContentAlignment(settingsView);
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

  function handleSettingsSectionResize() {
    syncSettingsSectionNav(settingsView);
  }

  syncSettingsSectionNav(settingsView);
  settingsView.addEventListener("click", handleSettingsSectionClick);
  globalThis.window?.addEventListener?.("resize", handleSettingsSectionResize);
  return () => {
    settingsView.removeEventListener("click", handleSettingsSectionClick);
    globalThis.window?.removeEventListener?.("resize", handleSettingsSectionResize);
  };
}
