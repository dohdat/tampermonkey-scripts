import { buildGuestEmailResult, fillSubsectionGuestsInput, normalizeGuestEmails } from "./calendar-create-guests.js";
import { domRefs } from "./constants.js";

export function getSubsectionGuestEmails() {
  return normalizeGuestEmails(domRefs.subsectionTaskGuestsInput?.value || "");
}

export function applySubsectionGuestEmails(template) {
  fillSubsectionGuestsInput(domRefs.subsectionTaskGuestsInput, template);
}

export function hasInvalidSubsectionGuests() {
  const error = buildGuestEmailResult(domRefs.subsectionTaskGuestsInput?.value || "").error;
  if (!error) {return false;}
  alert(error);
  domRefs.subsectionTaskGuestsEntry?.focus?.();
  return true;
}
