import { TIME_MAP_RULE_MODE_FALLBACK } from "../../constants.js";
import { tryCalendarPrepFallbackDays } from "./calendar-prep-window.js";

export function placeTaskWithTimeMapFallback(task, freeSlots, attemptPlacement) {
  const regular = freeSlots.filter((slot) => slot?.timeMapMode !== TIME_MAP_RULE_MODE_FALLBACK);
  const regularSlots = regular.length === freeSlots.length ? freeSlots : regular;
  const primaryResult = attemptPlacement(regularSlots);
  if (primaryResult.success || regularSlots === freeSlots) {return primaryResult;}
  if (!task.hasExplicitDeadline) {return { ...primaryResult, ignored: true };}
  const fallback = task.previousTimeMapDay && tryCalendarPrepFallbackDays(task, freeSlots, attemptPlacement);
  return fallback || attemptPlacement(freeSlots);
}

export function resolvePlacementNextSlots(result, slots, applyPlacementsToSlots) {
  if (!result.success) {return slots;}
  if (result.nextSlotsSource === slots && Array.isArray(result.nextSlots)) {
    return result.nextSlots;
  }
  return applyPlacementsToSlots(slots, result.placements);
}
