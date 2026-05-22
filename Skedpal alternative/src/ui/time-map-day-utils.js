import { dayOptions, TIME_MAP_DEFAULT_END, TIME_MAP_DEFAULT_START } from "./constants.js";
import { TIME_MAP_RULE_MODE_REGULAR } from "../constants.js";

export function buildDefaultTimeMapRules() {
  return dayOptions.map((day) => ({
    day: day.value,
    startTime: TIME_MAP_DEFAULT_START,
    endTime: TIME_MAP_DEFAULT_END,
    mode: TIME_MAP_RULE_MODE_REGULAR
  }));
}

export function getTimeMapDayRowsList(container) {
  return [...(container?.children || [])].filter((row) => row?.dataset?.dayRow !== undefined);
}

function isTimeMapDayRowVisible(row) {
  if (!row) {return false;}
  if (row.hidden) {return false;}
  if (row.attributes?.["aria-hidden"] === "true") {return false;}
  if (row.getAttribute?.("aria-hidden") === "true") {return false;}
  if (row.classList?.contains?.("hidden")) {return false;}
  if (row.style?.display === "none") {return false;}
  return true;
}

function getVisibleTimeMapDays(rowsContainer) {
  return getTimeMapDayRowsList(rowsContainer)
    .filter((row) => isTimeMapDayRowVisible(row))
    .map((row) => Number(row.dataset?.dayRow))
    .filter((day) => Number.isFinite(day));
}

export function sortTimeMapDayRows(container) {
  const rows = getTimeMapDayRowsList(container);
  rows.sort((a, b) => Number(a.dataset.dayRow) - Number(b.dataset.dayRow));
  if (typeof container?.removeChild === "function") {
    rows.forEach((row) => container.appendChild(row));
    return;
  }
  container.children = [];
  rows.forEach((row) => container.appendChild(row));
}

export function syncTimeMapDaySelectOptions(select, rowsContainer) {
  if (!select || !rowsContainer) {return;}
  const used = new Set(
    getTimeMapDayRowsList(rowsContainer)
      .map((row) => Number(row.dataset?.dayRow))
      .filter((day) => Number.isFinite(day))
  );
  const currentValue = select.value;
  select.innerHTML = "";
  dayOptions.forEach((day) => {
    if (used.has(day.value)) {return;}
    const option = document.createElement("option");
    option.value = String(day.value);
    option.textContent = day.label;
    select.appendChild(option);
  });
  if (select.options.length === 0) {
    const option = document.createElement("option");
    option.value = "";
    option.textContent = "All days added";
    option.disabled = true;
    select.appendChild(option);
    select.value = "";
    return;
  }
  const stillAvailable = [...select.options].some((option) => option.value === currentValue);
  if (stillAvailable) {
    select.value = currentValue;
    return;
  }
  select.selectedIndex = 0;
}

function getSourceTimeMapDayRow(rowsContainer, activeElement) {
  const rows = getTimeMapDayRowsList(rowsContainer);
  if (!rows.length) {return null;}
  const activeRow =
    activeElement && typeof activeElement.closest === "function"
      ? activeElement.closest("[data-day-row]")
      : null;
  if (activeRow && rows.includes(activeRow)) {return activeRow;}
  return rows[0];
}

function buildDuplicatedRulesForDays(sourceRules, targetDays = []) {
  const uniqueDays = [...new Set(targetDays)];
  return uniqueDays.flatMap((day) =>
    sourceRules.map((rule) => ({
      day,
      startTime: rule.startTime,
      endTime: rule.endTime,
      mode: rule.mode || TIME_MAP_RULE_MODE_REGULAR
    }))
  );
}

function getValidTimeMapDays(days = []) {
  const validDays = new Set(dayOptions.map((day) => day.value));
  return [...new Set(days.map(Number))]
    .filter((day) => validDays.has(day))
    .sort((a, b) => a - b);
}

export function getDuplicatedRulesForAllDays(rowsContainer, activeElement, collectTimeMapRules) {
  const sourceRow = getSourceTimeMapDayRow(rowsContainer, activeElement);
  if (!sourceRow) {return [];}
  const sourceRules = collectTimeMapRules({
    querySelectorAll: () => [sourceRow]
  });
  if (!sourceRules.length) {return [];}
  return buildDuplicatedRulesForDays(sourceRules, getVisibleTimeMapDays(rowsContainer));
}

export function getDuplicatedRulesForSelectedDays(
  rowsContainer,
  activeElement,
  selectedDays,
  collectTimeMapRules
) {
  const sourceRow = getSourceTimeMapDayRow(rowsContainer, activeElement);
  if (!sourceRow) {return [];}
  const sourceRules = collectTimeMapRules({
    querySelectorAll: () => [sourceRow]
  });
  const targetDays = getValidTimeMapDays(selectedDays);
  if (!sourceRules.length || !targetDays.length) {return [];}
  const targetDaySet = new Set(targetDays);
  const existingRules = collectTimeMapRules(rowsContainer)
    .filter((rule) => !targetDaySet.has(Number(rule.day)));
  return [
    ...existingRules,
    ...buildDuplicatedRulesForDays(sourceRules, targetDays)
  ].sort((a, b) => a.day - b.day || a.startTime.localeCompare(b.startTime));
}
