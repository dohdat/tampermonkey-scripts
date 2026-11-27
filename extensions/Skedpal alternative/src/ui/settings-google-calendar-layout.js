import { GOOGLE_CALENDAR_SETTING_HELP } from "../core/constants.js";
import { GOOGLE_CALENDAR_SETTING_COLUMNS, caretDownIconSvg, removeIconSvg } from "./constants.js";
import { buildFieldHelpButton, buildIconButton } from "./icon-button.js";
import { buildSwitchControl } from "./switch-control.js";

export function buildCalendarOptionSwitch({ testId, calendarId, datasetKey, column, label, checked }) {
  const field = document.createElement("label");
  field.className = "calendar-sync-setting";
  field.setAttribute("data-test-skedpal", `${testId}-label`);
  field.title = label;

  const { control, input } = buildSwitchControl(testId, checked);
  input.dataset[datasetKey] = "true";
  input.dataset.calendarId = calendarId || "";
  input.setAttribute("aria-label", label);
  field.appendChild(buildCalendarSettingCaption(column, `${testId}-caption`));
  field.appendChild(control);
  return field;
}

function buildCalendarColumnHeader(label, testId) {
  const header = document.createElement("span");
  header.className = "calendar-sync-column-label";
  header.textContent = label;
  header.setAttribute("data-test-skedpal", testId);
  return header;
}

export function buildCalendarSettingCaption(column, testId) {
  const caption = buildCalendarColumnHeader(GOOGLE_CALENDAR_SETTING_COLUMNS[column], testId);
  caption.classList.add("calendar-sync-setting-caption");
  caption.setAttribute("aria-hidden", "true");
  return caption;
}

export function buildCalendarListHeader() {
  const header = document.createElement("div");
  header.className = "calendar-sync-columns calendar-sync-columns--heading";
  header.setAttribute("data-test-skedpal", "google-calendar-list-header");
  header.appendChild(buildCalendarColumnHeader("Calendar", "google-calendar-header-source"));
  for (const [column, label] of Object.entries(GOOGLE_CALENDAR_SETTING_COLUMNS)) {
    const columnLabel = buildCalendarColumnHeader(label, `google-calendar-header-${column}`);
    const description = GOOGLE_CALENDAR_SETTING_HELP[column];
    if (!description) {
      header.appendChild(columnLabel);
      continue;
    }
    const helpColumn = document.createElement("div");
    helpColumn.className = "calendar-sync-column-help";
    helpColumn.setAttribute("data-test-skedpal", `google-calendar-header-${column}-help-column`);
    helpColumn.appendChild(columnLabel);
    helpColumn.appendChild(buildFieldHelpButton({
      label: `About ${label}`,
      description,
      testId: `google-calendar-header-${column}-help`
    }));
    header.appendChild(helpColumn);
  }
  return header;
}

export function buildCalendarAdvancedToggle() {
  return buildIconButton({
    label: "Expand advanced calendar settings",
    iconSvg: caretDownIconSvg,
    className: "settings-list-action",
    dataset: { calendarAdvancedToggle: "true" },
    testId: "google-calendar-advanced-toggle",
    iconTestId: "google-calendar-advanced-toggle-icon",
    labelTestId: "google-calendar-advanced-toggle-label"
  });
}

export function buildCalendarRemoveButton(calendarName) {
  return buildIconButton({
    label: `Remove ${calendarName} from this app`,
    iconSvg: removeIconSvg,
    className: "settings-list-action settings-list-action--danger calendar-sync-remove",
    dataset: { calendarRemoveButton: "true" },
    testId: "google-calendar-remove-button",
    iconTestId: "google-calendar-remove-icon",
    labelTestId: "google-calendar-remove-label"
  });
}

export function setCalendarAdvancedExpanded(row, expanded, enabled = true) {
  if (!row) {return;}
  const content = row.querySelector?.("[data-test-skedpal='google-calendar-advanced']");
  const button = row.querySelector?.("[data-calendar-advanced-toggle]");
  if (content) {
    content.classList.toggle("hidden", !expanded);
    content.setAttribute("aria-hidden", expanded ? "false" : "true");
  }
  if (button) {
    button.classList.toggle("hidden", !enabled);
    button.disabled = !enabled;
    button.setAttribute("aria-hidden", enabled ? "false" : "true");
    button.setAttribute("aria-expanded", expanded ? "true" : "false");
    const label = expanded ? "Collapse advanced calendar settings" : "Expand advanced calendar settings";
    button.setAttribute("aria-label", label);
    button.setAttribute("data-skedpal-tooltip", label);
  }
}
