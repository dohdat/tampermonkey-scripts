import { VIDEO_MEETING_HOST_PATTERNS } from "./constants.js";
export { parseExternalEventTitle } from "../core/calendar-external-title.js";

const URL_SCAN_PATTERN = /https?:\/\/[^\s<>"']+/g;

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
    const matches = (text.match(URL_SCAN_PATTERN) || []).map((url) => url.replace(/&amp;/gi, "&"));
    const match = matches.find((url) => isVideoMeetingUrl(url));
    if (match) {return match;}
  }
  return "";
}
