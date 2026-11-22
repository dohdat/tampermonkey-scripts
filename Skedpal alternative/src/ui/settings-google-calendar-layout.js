import { buildIconButton } from "./icon-button.js";
import { buildSwitchControl } from "./switch-control.js";

export function buildCalendarOptionSwitch({ testId, calendarId, datasetKey, label, checked }) {
  const field = document.createElement("label");
  field.className = "flex items-center justify-center";
  field.setAttribute("data-test-skedpal", `${testId}-label`);
  field.title = label;

  const { control, input } = buildSwitchControl(testId, checked);
  input.dataset[datasetKey] = "true";
  input.dataset.calendarId = calendarId || "";
  input.setAttribute("aria-label", label);
  field.appendChild(control);
  return field;
}

function buildCalendarColumnHeader(label, testId) {
  const header = document.createElement("span");
  header.className = "text-[10px] font-semibold uppercase tracking-[0.24em] text-slate-500";
  header.textContent = label;
  header.setAttribute("data-test-skedpal", testId);
  return header;
}

export function buildCalendarListHeader() {
  const header = document.createElement("div");
  header.className =
    "hidden items-center gap-2 px-3 pb-1 text-center md:grid md:grid-cols-[minmax(0,1fr)_64px_64px_64px_84px_36px_36px]";
  header.setAttribute("data-test-skedpal", "google-calendar-list-header");
  const source = buildCalendarColumnHeader("Source calendar", "google-calendar-header-source");
  source.classList.add("text-left");
  header.appendChild(source);
  header.appendChild(buildCalendarColumnHeader("Default", "google-calendar-header-default"));
  header.appendChild(buildCalendarColumnHeader("Sync", "google-calendar-header-sync"));
  header.appendChild(buildCalendarColumnHeader("Tasks", "google-calendar-header-tasks"));
  header.appendChild(buildCalendarColumnHeader("TimeMaps", "google-calendar-header-timemaps"));
  const spacer = document.createElement("span");
  spacer.setAttribute("data-test-skedpal", "google-calendar-header-spacer");
  header.appendChild(spacer);
  const spacerSecondary = document.createElement("span");
  spacerSecondary.setAttribute("data-test-skedpal", "google-calendar-header-action-spacer");
  header.appendChild(spacerSecondary);
  return header;
}

export function buildCalendarAdvancedToggle(expanded) {
  const button = document.createElement("button");
  button.type = "button";
  button.className =
    "pointer-events-none inline-flex h-7 w-7 items-center justify-center rounded-full border border-slate-800 bg-slate-900/80 text-slate-400 opacity-0 transition group-hover:pointer-events-auto group-hover:opacity-100 group-focus-within:pointer-events-auto group-focus-within:opacity-100 hover:border-lime-400 hover:text-lime-200";
  button.dataset.calendarAdvancedToggle = "true";
  button.setAttribute("data-test-skedpal", "google-calendar-advanced-toggle");
  button.setAttribute(
    "aria-label",
    expanded ? "Collapse advanced calendar settings" : "Expand advanced calendar settings"
  );
  button.setAttribute("aria-expanded", expanded ? "true" : "false");
  button.title = expanded ? "Collapse advanced calendar settings" : "Expand advanced calendar settings";
  button.innerHTML = `<svg aria-hidden="true" viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" data-test-skedpal="google-calendar-advanced-toggle-icon"><path d="m6 8 4 4 4-4"></path></svg>`;
  button
    .querySelector?.("[data-test-skedpal='google-calendar-advanced-toggle-icon']")
    ?.classList.toggle("rotate-180", expanded);
  return button;
}

export function buildCalendarRemoveButton(calendarName) {
  const label = `Remove ${calendarName} from this app`;
  const button = buildIconButton({
    label,
    preset: "delete",
    className:
      "pointer-events-none inline-flex h-7 w-7 items-center justify-center rounded-full border border-slate-800 bg-slate-900/80 text-slate-500 opacity-0 transition group-hover:pointer-events-auto group-hover:opacity-100 group-focus-within:pointer-events-auto group-focus-within:opacity-100",
    dataset: { calendarRemoveButton: "true" },
    testId: "google-calendar-remove-button",
    iconTestId: "google-calendar-remove-icon",
    labelTestId: "google-calendar-remove-label"
  });
  button.title = `Remove ${calendarName} from this app`;
  return button;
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
    button.setAttribute(
      "aria-label",
      expanded ? "Collapse advanced calendar settings" : "Expand advanced calendar settings"
    );
    button.title = expanded ? "Collapse advanced calendar settings" : "Expand advanced calendar settings";
    button
      .querySelector?.("[data-test-skedpal='google-calendar-advanced-toggle-icon']")
      ?.classList.toggle("rotate-180", expanded);
  }
  row.classList.toggle("border-sky-400/40", expanded);
  row.classList.toggle("bg-slate-900/80", expanded);
}
