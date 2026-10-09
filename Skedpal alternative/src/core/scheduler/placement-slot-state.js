export function resolvePlacementNextSlots(result, slots, applyPlacementsToSlots) {
  if (!result.success) {return slots;}
  if (result.nextSlotsSource === slots && Array.isArray(result.nextSlots)) {
    return result.nextSlots;
  }
  return applyPlacementsToSlots(slots, result.placements);
}
