import { VIDEO_MEETING_HOST_PATTERNS } from "./constants.js";

const URL_PATTERN = /https?:\/\/\S+/i;
const URL_SCAN_PATTERN = /https?:\/\/\S+/g;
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

export function findVideoMeetingUrl(...values) {
  for (const value of values) {
    const text = typeof value === "string" ? value : "";
    URL_SCAN_PATTERN.lastIndex = 0;
    const matches = text.match(URL_SCAN_PATTERN) || [];
    const match = matches.find((url) => isVideoMeetingUrl(url));
    if (match) {return match;}
  }
  return "";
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
