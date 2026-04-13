import {
  DEFAULT_SCHEDULING_HORIZON_DAYS,
  GOOGLE_CALENDAR_SYNC_MIN_DAYS
} from "./constants.js";
import { normalizeHorizonDays } from "./utils.js";
import { state } from "./state/page-state.js";
import { invalidateExternalEventsCache } from "./calendar-external.js";

function getMaxSyncDays() {
  const horizon = Number(state.settingsCache?.schedulingHorizonDays);
  return Number.isFinite(horizon) && horizon > 0 ? horizon : DEFAULT_SCHEDULING_HORIZON_DAYS;
}

function normalizeSyncDays(value) {
  const maxSyncDays = getMaxSyncDays();
  return normalizeHorizonDays(
    value,
    GOOGLE_CALENDAR_SYNC_MIN_DAYS,
    maxSyncDays,
    maxSyncDays
  );
}

function buildCalendarSyncToggle(entry, calendarTaskSettings) {
  const calendarName = entry?.summary || entry?.id || "calendar";
  const syncToggleLabel = document.createElement("label");
  syncToggleLabel.className = "flex items-center justify-center text-xs text-slate-300";
  syncToggleLabel.setAttribute("data-test-skedpal", "google-calendar-sync-toggle-label");
  syncToggleLabel.title = `Sync scheduled events from ${calendarName}`;

  const syncToggle = document.createElement("input");
  syncToggle.type = "checkbox";
  syncToggle.className = "h-3.5 w-3.5 accent-lime-400";
  syncToggle.dataset.calendarSyncToggle = "true";
  syncToggle.dataset.calendarId = entry.id || "";
  syncToggle.checked = Boolean(calendarTaskSettings.syncScheduledEvents);
  syncToggle.setAttribute("data-test-skedpal", "google-calendar-sync-toggle");
  syncToggle.title = `Sync scheduled events from ${calendarName}`;
  syncToggle.setAttribute("aria-label", `Sync scheduled events from ${calendarName}`);

  const syncToggleText = document.createElement("span");
  syncToggleText.textContent = "Sync";
  syncToggleText.className = "sr-only";
  syncToggleText.setAttribute("data-test-skedpal", "google-calendar-sync-toggle-text");

  syncToggleLabel.appendChild(syncToggle);
  syncToggleLabel.appendChild(syncToggleText);
  return syncToggleLabel;
}

function buildCalendarSyncDaysField(entry, calendarTaskSettings) {
  const calendarName = entry?.summary || entry?.id || "calendar";
  const daysField = document.createElement("label");
  daysField.className = "flex flex-col gap-1";
  daysField.setAttribute("data-test-skedpal", "google-calendar-sync-days-field");
  daysField.dataset.calendarSyncDaysField = "true";
  const daysLabel = document.createElement("span");
  daysLabel.className = "text-[11px] uppercase tracking-wide text-slate-500";
  daysLabel.textContent = "Sync window (days)";
  daysLabel.setAttribute("data-test-skedpal", "google-calendar-sync-days-label");
  const daysInput = document.createElement("input");
  daysInput.type = "number";
  daysInput.min = String(GOOGLE_CALENDAR_SYNC_MIN_DAYS);
  daysInput.max = String(getMaxSyncDays());
  daysInput.className =
    "w-full rounded-lg border-slate-800 bg-slate-950/80 px-2 py-1 text-xs text-slate-100 focus:border-lime-400 focus:outline-none";
  daysInput.value = String(normalizeSyncDays(calendarTaskSettings.syncDays));
  daysInput.dataset.calendarSyncDays = "true";
  daysInput.dataset.calendarId = entry.id || "";
  daysInput.setAttribute("data-test-skedpal", "google-calendar-sync-days-input");
  daysInput.title = `Number of days to sync from ${calendarName}`;
  daysInput.setAttribute("aria-label", `Sync window in days for ${calendarName}`);
  const daysHint = document.createElement("span");
  daysHint.className = "text-[10px] text-slate-500";
  daysHint.textContent = "Turn off Sync to disable.";
  daysHint.setAttribute("data-test-skedpal", "google-calendar-sync-days-hint");

  daysField.appendChild(daysLabel);
  daysField.appendChild(daysInput);
  daysField.appendChild(daysHint);
  return daysField;
}

function setCalendarSyncControlsEnabled(row, enabled) {
  if (!row) {return;}
  const daysField = row.querySelector?.("[data-calendar-sync-days-field]");
  if (daysField) {
    daysField.classList.toggle("hidden", !enabled);
    daysField.setAttribute("aria-hidden", enabled ? "false" : "true");
  }
  const inputs = row.querySelectorAll("input[data-calendar-sync-days]");
  inputs.forEach((input) => {
    if (!input) {return;}
    input.disabled = !enabled;
    input.classList.toggle("opacity-60", !enabled);
  });
}

function handleCalendarSyncToggleChange(target, updateCalendarTaskSettings) {
  const calendarId = target?.dataset?.calendarId || "";
  const row = target?.closest?.("[data-calendar-id]");
  setCalendarSyncControlsEnabled(row, Boolean(target?.checked));
  updateCalendarTaskSettings(calendarId, { syncScheduledEvents: Boolean(target?.checked) });
  invalidateExternalEventsCache();
}

function handleCalendarSyncDaysChange(target, updateCalendarTaskSettings) {
  const calendarId = target?.dataset?.calendarId || "";
  const days = normalizeSyncDays(target?.value);
  target.value = String(days);
  updateCalendarTaskSettings(calendarId, { syncDays: days });
}

function resolveCalendarSyncToggleTarget(target) {
  if (!target) {return null;}
  if (target.matches?.("input[data-calendar-sync-toggle]")) {return target;}
  const label = target.closest?.("[data-test-skedpal='google-calendar-sync-toggle-label']");
  if (!label) {return null;}
  return label.querySelector?.("input[data-calendar-sync-toggle]") || null;
}

export {
  buildCalendarSyncDaysField,
  buildCalendarSyncToggle,
  getMaxSyncDays,
  handleCalendarSyncDaysChange,
  handleCalendarSyncToggleChange,
  resolveCalendarSyncToggleTarget,
  setCalendarSyncControlsEnabled
};
