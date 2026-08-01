import { buildGuestEmailResult } from "./calendar-create-guests.js";
import {
  buildCalendarDescriptionWithVideoLink,
  buildCalendarVideoLinkResult
} from "./calendar-video-link.js";
import { getCalendarDescriptionValue } from "./calendar-create-description-links.js";
import {
  GOOGLE_CALENDAR_TRANSPARENCY_BUSY,
  GOOGLE_CALENDAR_TRANSPARENCY_FREE
} from "../constants.js";

function buildStartDate(dateValue, timeValue, parseTimeInput) {
  if (!dateValue || !timeValue) {return { error: "Pick date/time." };}
  const minutes = parseTimeInput(timeValue);
  if (!Number.isFinite(minutes)) {return { error: "Invalid time." };}
  const date = new Date(`${dateValue}T00:00:00`);
  if (Number.isNaN(date.getTime())) {return { error: "Invalid date." };}
  date.setMinutes(minutes, 0, 0);
  return { date };
}

function buildVideoLinkPayload(domRefs) {
  const videoLinkResult = buildCalendarVideoLinkResult(domRefs.calendarCreateVideoLink?.value || "");
  if (videoLinkResult.error) {return { error: videoLinkResult.error };}
  const description = domRefs.calendarCreateDescription
    ? getCalendarDescriptionValue(domRefs)
    : domRefs.calendarCreateVideoLink?.dataset?.originalDescription || "";
  return {
    videoLink: videoLinkResult.videoLink,
    description: buildCalendarDescriptionWithVideoLink(
      description,
      videoLinkResult.videoLink
    )
  };
}

function normalizeTransparency(value) {
  return value === GOOGLE_CALENDAR_TRANSPARENCY_FREE
    ? GOOGLE_CALENDAR_TRANSPARENCY_FREE
    : GOOGLE_CALENDAR_TRANSPARENCY_BUSY;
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
  const videoLinkPayload = buildVideoLinkPayload(domRefs);
  if (videoLinkPayload.error) {return videoLinkPayload;}
  return {
    calendarId,
    title,
    start: startResult.date,
    end,
    transparency: normalizeTransparency(domRefs.calendarCreateAvailabilitySelect?.value || ""),
    guestEmails: guestResult.guestEmails,
    ...videoLinkPayload
  };
}
