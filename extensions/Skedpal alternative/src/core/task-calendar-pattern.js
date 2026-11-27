import { CALENDAR_TASK_PATTERNS } from "./constants.js";

export function normalizeTaskCalendarPattern(value, fallback) {
  const pattern = value ?? fallback;
  return typeof pattern === "string" && Object.hasOwn(CALENDAR_TASK_PATTERNS, pattern) ? pattern : "";
}
