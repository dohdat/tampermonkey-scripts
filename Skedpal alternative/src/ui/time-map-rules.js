import { TIME_MAP_DEFAULT_END, TIME_MAP_DEFAULT_START } from "./constants.js";
import { TIME_MAP_RULE_MODE_FALLBACK, TIME_MAP_RULE_MODE_REGULAR } from "../constants.js";
import { minutesToTimeString, normalizeTimeRange } from "./time-map-timeline.js";

export function collectSelectedValues(container) {
  if (!container?.querySelectorAll) {return [];}
  return [...container.querySelectorAll("input[type='checkbox']:checked")].map((el) => {
    const val = el.value;
    return /^\d+$/.test(val) ? Number(val) : val;
  });
}

export function collectTimeMapRules(container) {
  const rules = [];
  container.querySelectorAll("[data-day-row]").forEach((row) => {
    const day = Number(row.dataset.dayRow);
    row.querySelectorAll("[data-block]").forEach((blockRow) => {
      const mode = blockRow?.dataset?.blockMode === TIME_MAP_RULE_MODE_FALLBACK
        ? TIME_MAP_RULE_MODE_FALLBACK
        : TIME_MAP_RULE_MODE_REGULAR;
      const startMinutes = Number(blockRow.dataset.startMinute);
      const endMinutes = Number(blockRow.dataset.endMinute);
      let startTime = "";
      let endTime = "";
      if (Number.isFinite(startMinutes) && Number.isFinite(endMinutes)) {
        if (startMinutes >= endMinutes) {return;}
        const normalized = normalizeTimeRange(startMinutes, endMinutes);
        startTime = minutesToTimeString(normalized.start);
        endTime = minutesToTimeString(normalized.end);
      } else {
        const start = blockRow.querySelector("input[data-start-for]");
        const end = blockRow.querySelector("input[data-end-for]");
        startTime = start?.value || TIME_MAP_DEFAULT_START;
        endTime = end?.value || TIME_MAP_DEFAULT_END;
      }
      if (startTime && endTime && startTime < endTime) {
        rules.push({ day, startTime, endTime, mode });
      }
    });
  });
  return rules.sort((a, b) => a.day - b.day);
}
