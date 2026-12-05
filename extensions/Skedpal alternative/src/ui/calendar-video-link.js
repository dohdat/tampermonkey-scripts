import { CALENDAR_VIDEO_LINK_DESCRIPTION_PREFIX } from "./constants.js";
import { findVideoMeetingUrl, isVideoMeetingUrl } from "./calendar-external-title.js";
import { linkifyTaskNotesText } from "./tasks/task-notes-autolink.js";

export function normalizeCalendarVideoLink(value) {
  return String(value || "").trim();
}

export function buildCalendarVideoLinkResult(value) {
  const videoLink = normalizeCalendarVideoLink(value);
  if (!videoLink) {return { error: "", videoLink: "" };}
  return isVideoMeetingUrl(videoLink)
    ? { error: "", videoLink }
    : { error: "Enter a valid video meeting link.", videoLink: "" };
}

export function extractCalendarVideoLink(event) {
  return findVideoMeetingUrl(event?.description || "", event?.title || "", event?.link || "");
}

export function clearCalendarVideoLinkInput(input) {
  if (!input) {return;}
  input.value = "";
  if (input.dataset) {delete input.dataset.originalDescription;}
}

export function fillCalendarVideoLinkInput(input, event) {
  if (input) {input.value = extractCalendarVideoLink(event);}
}

export function stripCalendarVideoLinkLines(description) {
  return String(description || "")
    .split(/\r?\n/)
    .filter((line) => !findVideoMeetingUrl(line))
    .join("\n")
    .trim();
}

export function buildCalendarDescriptionWithVideoLink(description, videoLink, richText = false) {
  const baseDescription = richText ? description : stripCalendarVideoLinkLines(description);
  const normalizedLink = normalizeCalendarVideoLink(videoLink);
  if (!normalizedLink) {return baseDescription;}
  const footer = `${CALENDAR_VIDEO_LINK_DESCRIPTION_PREFIX} ${normalizedLink}`;
  return richText ? `${baseDescription}<p>${linkifyTaskNotesText(footer)}</p>` : [baseDescription, footer].filter(Boolean).join("\n\n");
}
