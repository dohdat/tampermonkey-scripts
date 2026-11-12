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

function getTimeMapRuleMode(blockRow) {
  return blockRow?.dataset?.blockMode === TIME_MAP_RULE_MODE_FALLBACK
    ? TIME_MAP_RULE_MODE_FALLBACK
    : TIME_MAP_RULE_MODE_REGULAR;
}

function getTimeMapRuleTimesFromDataset(blockRow) {
  const startMinutes = Number(blockRow.dataset.startMinute);
  const endMinutes = Number(blockRow.dataset.endMinute);
  if (!Number.isFinite(startMinutes) || !Number.isFinite(endMinutes) || startMinutes >= endMinutes) {
    return null;
  }
  const normalized = normalizeTimeRange(startMinutes, endMinutes);
  return {
    startTime: minutesToTimeString(normalized.start),
    endTime: minutesToTimeString(normalized.end)
  };
}

function getTimeMapRuleTimesFromInputs(blockRow) {
  const start = blockRow.querySelector("input[data-start-for]");
  const end = blockRow.querySelector("input[data-end-for]");
  return {
    startTime: start?.value || TIME_MAP_DEFAULT_START,
    endTime: end?.value || TIME_MAP_DEFAULT_END
  };
}

function hasTimeMapRuleMinuteMetadata(blockRow) {
  return blockRow?.dataset?.startMinute !== undefined || blockRow?.dataset?.endMinute !== undefined;
}

function getTimeMapRuleTimes(blockRow) {
  return hasTimeMapRuleMinuteMetadata(blockRow)
    ? getTimeMapRuleTimesFromDataset(blockRow)
    : getTimeMapRuleTimesFromInputs(blockRow);
}

function getTimeMapRuleTitleOverride(blockRow) {
  return typeof blockRow?.dataset?.titleOverride === "string"
    ? blockRow.dataset.titleOverride.trim()
    : "";
}

function buildTimeMapRule(blockRow, day) {
  const timeRange = getTimeMapRuleTimes(blockRow);
  if (!timeRange) {return null;}
  const { startTime, endTime } = timeRange;
  if (!startTime || !endTime || startTime >= endTime) {return null;}
  const mode = getTimeMapRuleMode(blockRow);
  const titleOverride = getTimeMapRuleTitleOverride(blockRow);
  return titleOverride
    ? { day, startTime, endTime, mode, titleOverride }
    : { day, startTime, endTime, mode };
}

export function collectTimeMapRules(container) {
  const rules = [];
  container.querySelectorAll("[data-day-row]").forEach((row) => {
    const day = Number(row.dataset.dayRow);
    row.querySelectorAll("[data-block]").forEach((blockRow) => {
      const rule = buildTimeMapRule(blockRow, day);
      if (rule) {rules.push(rule);}
    });
  });
  return rules.sort((a, b) => a.day - b.day);
}
