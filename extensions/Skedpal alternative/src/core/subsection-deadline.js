import {
  SUBSECTION_DEADLINE_MODE_DATE,
  SUBSECTION_DEADLINE_MODE_DAYS
} from "./constants.js";

export function normalizeSubsectionDeadlineMode(value) {
  return value === SUBSECTION_DEADLINE_MODE_DAYS
    ? SUBSECTION_DEADLINE_MODE_DAYS
    : SUBSECTION_DEADLINE_MODE_DATE;
}

export function normalizeSubsectionDeadlineDays(value) {
  if (value === null || value === undefined || String(value).trim() === "") {return null;}
  const days = Number(value);
  return Number.isInteger(days) && days >= 0 ? days : null;
}

export function resolveSubsectionDeadline(template, createdAt = new Date()) {
  const mode = normalizeSubsectionDeadlineMode(template?.deadlineMode);
  if (mode !== SUBSECTION_DEADLINE_MODE_DAYS) {
    return template?.deadline || "";
  }
  const days = normalizeSubsectionDeadlineDays(template?.deadlineDays);
  if (days === null) {return "";}
  const createdDate = createdAt instanceof Date ? new Date(createdAt.getTime()) : new Date(createdAt);
  if (Number.isNaN(createdDate.getTime())) {return "";}
  const deadline = new Date(createdDate.getTime());
  deadline.setHours(0, 0, 0, 0);
  deadline.setDate(deadline.getDate() + days);
  return deadline.toISOString();
}
