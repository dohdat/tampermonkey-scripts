import { TIMEMAP_GROUP_REGULAR_LABEL } from "./constants.js";
import { themeColors } from "./theme.js";
import { buildTimeMapOptionLabel, buildTimeMapOptionSection } from "./time-map-option-groups.js";
import { normalizeTimeMap } from "./utils.js";

function getHolidayFallbackField() {
  return document.getElementById("timemap-holiday-fallback-field");
}

function getHolidayFallbackTrigger() {
  return document.getElementById("timemap-skip-holidays-label");
}

function getSkipHolidaysInput() {
  return document.getElementById("timemap-skip-holidays");
}

let holidayFallbackPopoverOpen = false;

function normalizeSelectedTimeMapIds(selectedIds = []) {
  return new Set(
    (Array.isArray(selectedIds) ? selectedIds : [selectedIds])
      .map((id) => String(id || "").trim())
      .filter(Boolean)
  );
}

function buildEmptyFallbackMessage() {
  const empty = document.createElement("div");
  empty.className = "timemap-editor-fallback-empty";
  empty.textContent = "No other TimeMaps available.";
  empty.setAttribute("data-test-skedpal", "timemap-holiday-fallback-empty");
  return empty;
}

export function syncTimeMapHolidayFallbackVisibility() {
  const field = getHolidayFallbackField();
  if (!field) {return;}
  const trigger = getHolidayFallbackTrigger();
  const skipHolidaysInput = getSkipHolidaysInput();
  if (!skipHolidaysInput?.checked) {
    holidayFallbackPopoverOpen = false;
  }
  const isVisible = Boolean(skipHolidaysInput?.checked && holidayFallbackPopoverOpen);
  field.classList.toggle("hidden", !isVisible);
  field.setAttribute("aria-hidden", String(!isVisible));
  trigger?.setAttribute?.("aria-expanded", String(isVisible));
}

function openTimeMapHolidayFallbackPopover() {
  holidayFallbackPopoverOpen = true;
  syncTimeMapHolidayFallbackVisibility();
}

function closeTimeMapHolidayFallbackPopover() {
  holidayFallbackPopoverOpen = false;
  syncTimeMapHolidayFallbackVisibility();
}

function handleTimeMapSkipHolidaysChange() {
  if (getSkipHolidaysInput()?.checked) {
    openTimeMapHolidayFallbackPopover();
    return;
  }
  closeTimeMapHolidayFallbackPopover();
}

function handleTimeMapSkipHolidaysLabelClick(event) {
  const input = getSkipHolidaysInput();
  if (!input?.checked || event?.target === input) {return;}
  event?.preventDefault?.();
  openTimeMapHolidayFallbackPopover();
}

function handleTimeMapHolidayFallbackFieldClick(event) {
  if (!event?.target?.closest?.("[data-timemap-holiday-fallback-close]")) {return;}
  event.preventDefault?.();
  closeTimeMapHolidayFallbackPopover();
}

function handleTimeMapHolidayFallbackOutsideClick(event) {
  const target = event?.target;
  if (!target?.closest) {return;}
  if (
    target.closest("[data-timemap-holiday-fallback-trigger]") ||
    target.closest("[data-timemap-holiday-fallback-popover]")
  ) {
    return;
  }
  closeTimeMapHolidayFallbackPopover();
}

export function setupTimeMapHolidayFallbackVisibility(input, cleanupFns = []) {
  if (!input) {return;}
  const trigger = getHolidayFallbackTrigger();
  const field = getHolidayFallbackField();
  input.addEventListener("change", handleTimeMapSkipHolidaysChange);
  cleanupFns.push(() => input.removeEventListener("change", handleTimeMapSkipHolidaysChange));
  if (trigger) {
    trigger.addEventListener("click", handleTimeMapSkipHolidaysLabelClick);
    cleanupFns.push(() => trigger.removeEventListener("click", handleTimeMapSkipHolidaysLabelClick));
  }
  if (field) {
    field.addEventListener("click", handleTimeMapHolidayFallbackFieldClick);
    cleanupFns.push(() => field.removeEventListener("click", handleTimeMapHolidayFallbackFieldClick));
  }
  document.addEventListener("click", handleTimeMapHolidayFallbackOutsideClick);
  cleanupFns.push(() => document.removeEventListener("click", handleTimeMapHolidayFallbackOutsideClick));
}

export function syncTimeMapHolidayFallbackOptions({
  container,
  timeMaps = [],
  currentTimeMapId = "",
  selectedIds = []
} = {}) {
  if (!container) {return;}
  container.innerHTML = "";
  const selected = normalizeSelectedTimeMapIds(selectedIds);
  const optionNodes = (timeMaps || [])
    .map(normalizeTimeMap)
    .filter((timeMap) => timeMap.id && timeMap.id !== currentTimeMapId)
    .map((timeMap) => buildTimeMapOptionLabel({
      className: "timemap-editor-fallback-option-row",
      id: `timemap-holiday-fallback-${timeMap.id}`,
      checked: selected.has(String(timeMap.id)),
      value: timeMap.id,
      name: timeMap.name || "Unnamed TimeMap",
      color: timeMap.color || themeColors.slate400,
      testIdPrefix: "timemap-holiday-fallback"
    }));
  if (optionNodes.length === 0) {
    container.appendChild(buildEmptyFallbackMessage());
    return;
  }
  container.appendChild(buildTimeMapOptionSection(
    TIMEMAP_GROUP_REGULAR_LABEL,
    "timemap-holiday-fallback-regular",
    optionNodes
  ));
}
