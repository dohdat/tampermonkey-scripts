import { buildGuestEmailResult } from "./calendar-create-guests.js";

function buildStartDate(dateValue, timeValue, parseTimeInput) {
  if (!dateValue || !timeValue) {return { error: "Pick date/time." };}
  const minutes = parseTimeInput(timeValue);
  if (!Number.isFinite(minutes)) {return { error: "Invalid time." };}
  const date = new Date(`${dateValue}T00:00:00`);
  if (Number.isNaN(date.getTime())) {return { error: "Invalid date." };}
  date.setMinutes(minutes, 0, 0);
  return { date };
}

export function buildCalendarCreatePayload({
  calendarId,
  domRefs,
  msPerMinute,
  normalizeDuration,
  parseTimeInput
}) {
  if (!calendarId) {return { error: "Select calendar." };}
  const title = domRefs.calendarCreateTitle?.value?.trim() || "";
  const startResult = buildStartDate(
    domRefs.calendarCreateDate?.value || "",
    domRefs.calendarCreateTime?.value || "",
    parseTimeInput
  );
  if (startResult.error) {return startResult;}
  const duration = normalizeDuration(domRefs.calendarCreateDuration?.value);
  const end = new Date(startResult.date.getTime() + duration * msPerMinute);
  const guestResult = buildGuestEmailResult(domRefs.calendarCreateGuests?.value || "");
  if (guestResult.error) {return { error: guestResult.error };}
  return {
    calendarId,
    title,
    start: startResult.date,
    end,
    guestEmails: guestResult.guestEmails
  };
}
