import { TIMEMAP_GROUP_REGULAR_LABEL } from "./constants.js";
import { themeColors } from "./theme.js";
import { buildTimeMapOptionLabel, buildTimeMapOptionSection } from "./time-map-option-groups.js";
import { normalizeTimeMap } from "./utils.js";

function getHolidayFallbackField() {
  return document.getElementById("timemap-holiday-fallback-field");
}

function getSkipHolidaysInput() {
  return document.getElementById("timemap-skip-holidays");
}

function normalizeSelectedTimeMapIds(selectedIds = []) {
  return new Set(
    (Array.isArray(selectedIds) ? selectedIds : [selectedIds])
      .map((id) => String(id || "").trim())
      .filter(Boolean)
  );
}

function buildEmptyFallbackMessage() {
  const empty = document.createElement("div");
  empty.className = "rounded-lg border border-slate-800 bg-slate-950/70 px-3 py-2 text-xs text-slate-500";
  empty.textContent = "No other TimeMaps available.";
  empty.setAttribute("data-test-skedpal", "timemap-holiday-fallback-empty");
  return empty;
}

export function syncTimeMapHolidayFallbackVisibility() {
  const field = getHolidayFallbackField();
  if (!field) {return;}
  const isVisible = Boolean(getSkipHolidaysInput()?.checked);
  field.classList.toggle("hidden", !isVisible);
  field.setAttribute("aria-hidden", String(!isVisible));
}

function handleTimeMapSkipHolidaysChange() {
  syncTimeMapHolidayFallbackVisibility();
}

export function setupTimeMapHolidayFallbackVisibility(input, cleanupFns = []) {
  if (!input) {return;}
  input.addEventListener("change", handleTimeMapSkipHolidaysChange);
  cleanupFns.push(() => input.removeEventListener("change", handleTimeMapSkipHolidaysChange));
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
      className: "flex items-center gap-2 rounded-lg border border-slate-800 bg-slate-950/80 px-3 py-2 text-xs text-slate-200 transition hover:border-lime-400/60 hover:bg-slate-900",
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
