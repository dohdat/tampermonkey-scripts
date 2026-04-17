import { VIDEO_MEETING_HOST_PATTERNS } from "./constants.js";

const URL_PATTERN = /https?:\/\/\S+/i;
const UID_PATTERN = /#?UID:[^\s]+/;

export function isVideoMeetingUrl(url) {
  const candidate = typeof url === "string" ? url.trim() : "";
  if (!candidate) {return false;}
  try {
    const parsed = new URL(candidate);
    const hostname = (parsed.hostname || "").toLowerCase();
    return VIDEO_MEETING_HOST_PATTERNS.some((pattern) => pattern.test(hostname));
  } catch {
    return false;
  }
}

export function parseExternalEventTitle(title) {
  const titleText = typeof title === "string" ? title : "";
  const cleanedTitle = titleText.replace(UID_PATTERN, "").trim();
  const urlMatch = cleanedTitle.match(URL_PATTERN);
  const embeddedUrl = urlMatch ? urlMatch[0] : "";
  const displayTitle = embeddedUrl
    ? cleanedTitle.replace(URL_PATTERN, "").trim()
    : cleanedTitle;
  return {
    displayTitle,
    embeddedUrl
  };
}
