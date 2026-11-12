import { normalizeTimeMapOverrides } from "../../core/scheduler/availability-utils.js";

function getTaskTimeMapOverridesInput() {
  return document.getElementById("task-timemap-overrides");
}

function getSubsectionTimeMapOverridesInput() {
  return document.getElementById("subsection-timemap-overrides");
}

function getBulkEditTimeMapOverridesInput() {
  return document.getElementById("task-bulk-edit-timemap-overrides");
}

export function parseTaskTimeMapOverridesValue(value = "") {
  if (!value || typeof value !== "string") {return {};}
  try {
    return normalizeTimeMapOverrides(JSON.parse(value));
  } catch (_error) {
    return {};
  }
}

export function readTaskTimeMapOverrides(input = getTaskTimeMapOverridesInput()) {
  return parseTaskTimeMapOverridesValue(input?.value || "");
}

export function writeTaskTimeMapOverrides(overrides = {}, input = getTaskTimeMapOverridesInput()) {
  if (!input) {return;}
  const normalized = normalizeTimeMapOverrides(overrides);
  input.value = JSON.stringify(normalized);
}

export function readSubsectionTimeMapOverrides(input = getSubsectionTimeMapOverridesInput()) {
  return parseTaskTimeMapOverridesValue(input?.value || "");
}

export function writeSubsectionTimeMapOverrides(
  overrides = {},
  input = getSubsectionTimeMapOverridesInput()
) {
  writeTaskTimeMapOverrides(overrides, input);
}

export function readBulkEditTimeMapOverrides(input = getBulkEditTimeMapOverridesInput()) {
  return parseTaskTimeMapOverridesValue(input?.value || "");
}

export function writeBulkEditTimeMapOverrides(
  overrides = {},
  input = getBulkEditTimeMapOverridesInput()
) {
  writeTaskTimeMapOverrides(overrides, input);
}

export function hasTaskTimeMapOverride(overrides, timeMapId) {
  return Boolean(timeMapId && normalizeTimeMapOverrides(overrides)[timeMapId]?.rules?.length);
}

export function hasAnyTaskTimeMapOverride(overrides) {
  return Object.keys(normalizeTimeMapOverrides(overrides)).length > 0;
}

export function hasTaskTimeMapTitleOverride(overrides) {
  return Object.values(normalizeTimeMapOverrides(overrides)).some((override) =>
    override.rules.some((rule) => typeof rule.titleOverride === "string" && rule.titleOverride.trim())
  );
}

export function filterTaskTimeMapOverrides(overrides = {}, selectedIds = []) {
  const allowed = new Set(Array.isArray(selectedIds) ? selectedIds.map(String) : []);
  const normalized = normalizeTimeMapOverrides(overrides);
  return Object.entries(normalized).reduce((filtered, [timeMapId, value]) => {
    if (!allowed.has(String(timeMapId))) {return filtered;}
    filtered[timeMapId] = value;
    return filtered;
  }, {});
}
