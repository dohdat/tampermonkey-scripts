import { hasRequiredTimeMapSelection, resolveSubsectionTemplateTimeMapIds } from "./sections-helpers.js";
import { collectSelectedValues } from "./time-maps.js";

const REQUIRED_TIMEMAP_MESSAGE = "Select at least one TimeMap.";

export function resolveRequiredSubsectionTimeMapIds(selectedIds, settings) {
  const normalizedIds = Array.isArray(selectedIds) ? selectedIds : [];
  return normalizedIds.length ? normalizedIds : resolveSubsectionTemplateTimeMapIds({}, null, settings);
}

export function collectRequiredSubsectionTimeMapIds(container, settings) {
  return resolveRequiredSubsectionTimeMapIds(collectSelectedValues(container), settings);
}

function getTimeMapInputs(container) {
  return [...(container?.querySelectorAll?.("input[type='checkbox']") || [])];
}

function getValidationTarget(container) {
  const inputs = getTimeMapInputs(container);
  return inputs.find((input) => hasRequiredTimeMapSelection([input.value])) || inputs[0] || null;
}

export function clearSubsectionTimeMapValidation(container) {
  getValidationTarget(container)?.setCustomValidity?.("");
}

export function validateSubsectionTimeMapSelection(container, selectedIds = []) {
  clearSubsectionTimeMapValidation(container);
  if (hasRequiredTimeMapSelection(selectedIds)) {return true;}
  const target = getValidationTarget(container);
  if (!target) {return false;}
  target.setCustomValidity?.(REQUIRED_TIMEMAP_MESSAGE);
  target.reportValidity?.();
  return false;
}

export function validateSubsectionTimeMapContainer(container) {
  return validateSubsectionTimeMapSelection(container, collectSelectedValues(container));
}
