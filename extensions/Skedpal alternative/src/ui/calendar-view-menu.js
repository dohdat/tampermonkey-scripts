import { CALENDAR_RANGE_LABELS, CALENDAR_VIEW_SETTINGS_DEFAULTS } from "../core/constants.js";
import { saveSettings } from "../data/db.js";
import { caretDownIconSvg, caretRightIconSvg, domRefs } from "./constants.js";
import { state } from "./state/page-state.js";

export function getCalendarViewSettings(settings = state.settingsCache) {
  return { ...CALENDAR_VIEW_SETTINGS_DEFAULTS, ...settings?.calendarViewSettings };
}

export function syncCalendarRangeMenu(viewMode) {
  const { calendarRangePicker, calendarRangeMenu } = domRefs;
  if (!calendarRangePicker) {return;}
  calendarRangePicker.value = viewMode;
  const label = calendarRangePicker.querySelector?.('[data-test-skedpal="calendar-range-label"]');
  if (label) {
    label.textContent = CALENDAR_RANGE_LABELS[viewMode];
    calendarRangePicker.setAttribute("aria-label", `Calendar range, ${label.textContent}`);
  }
  calendarRangeMenu?.querySelectorAll("[data-calendar-range]").forEach((button) => {
    button.setAttribute("aria-pressed", String(button.dataset.calendarRange === viewMode));
  });
  const settings = getCalendarViewSettings();
  calendarRangeMenu?.querySelectorAll("[data-calendar-view-setting]").forEach((input) => {
    input.checked = settings[input.dataset.calendarViewSetting];
  });
}

export function setupCalendarRangeMenu(onRangeChange, onSettingsChange) {
  const { calendarRangePicker: trigger, calendarRangeMenu: menu } = domRefs;
  if (!trigger || !menu) {return null;}
  const toggle = menu.querySelector('[data-test-skedpal="calendar-view-settings-toggle"]');
  const panel = menu.querySelector('[data-test-skedpal="calendar-view-settings-panel"]');
  trigger.querySelector('[data-test-skedpal="calendar-range-caret"]').innerHTML = caretDownIconSvg;
  toggle.querySelector('[data-test-skedpal="calendar-view-settings-caret"]').innerHTML = caretRightIconSvg;

  function setSettingsOpen(open) {
    panel.hidden = !open;
    toggle.setAttribute("aria-expanded", String(open));
  }

  function handleBeforeToggle(event) {
    setSettingsOpen(false);
    if (event.newState !== "open") {return;}
    const { bottom, right } = trigger.getBoundingClientRect();
    const viewportWidth = document.documentElement.clientWidth;
    menu.style.setProperty("--calendar-range-menu-top", `${bottom}px`);
    menu.style.setProperty("--calendar-range-menu-right", `${viewportWidth - right}px`);
  }

  function handleClick(event) {
    if (toggle.contains(event.target)) {
      setSettingsOpen(panel.hidden);
      return;
    }
    const viewMode = event.target.closest?.("[data-calendar-range]")?.dataset.calendarRange;
    if (!Object.hasOwn(CALENDAR_RANGE_LABELS, viewMode)) {return;}
    menu.hidePopover();
    onRangeChange(viewMode);
  }

  function handleChange(event) {
    const key = event.target.dataset.calendarViewSetting;
    if (!Object.hasOwn(CALENDAR_VIEW_SETTINGS_DEFAULTS, key)) {return;}
    const next = { ...getCalendarViewSettings(), [key]: event.target.checked };
    state.settingsCache = { ...state.settingsCache, calendarViewSettings: next };
    state.pendingSettingsSave = saveSettings(state.settingsCache).catch((error) => {
      console.warn("Failed to save calendar view settings.", error);
    });
    onSettingsChange();
  }

  function handleKeydown(event) {
    if (event.key !== "Escape" || panel.hidden) {return;}
    event.preventDefault();
    setSettingsOpen(false);
    toggle.focus();
  }

  menu.addEventListener("beforetoggle", handleBeforeToggle);
  menu.addEventListener("click", handleClick);
  menu.addEventListener("change", handleChange);
  menu.addEventListener("keydown", handleKeydown);
  return () => {
    menu.removeEventListener("beforetoggle", handleBeforeToggle);
    menu.removeEventListener("click", handleClick);
    menu.removeEventListener("change", handleChange);
    menu.removeEventListener("keydown", handleKeydown);
    setSettingsOpen(false);
    menu.hidePopover();
  };
}
