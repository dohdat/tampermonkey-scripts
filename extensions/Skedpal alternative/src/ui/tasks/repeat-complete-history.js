import { getLocalDateKey, parseLocalDateInput } from "../utils.js";

const localDateKeyPattern = /^\d{4}-\d{2}-\d{2}$/;

function getCompletedOccurrenceDateValue(value) {
  if (value && typeof value === "object" && !(value instanceof Date)) {
    return value.occurrenceDate || value.date || value.occurrenceIso || "";
  }
  return value;
}

export function parseCompletedOccurrenceDate(value) {
  const dateValue = getCompletedOccurrenceDateValue(value);
  if (!dateValue) {return null;}
  if (typeof dateValue === "string" && localDateKeyPattern.test(dateValue)) {
    const iso = parseLocalDateInput(dateValue);
    return iso ? new Date(iso) : null;
  }
  const date = new Date(dateValue);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function parseCompletedOccurrenceCompletedAt(value) {
  if (!value || typeof value !== "object" || value instanceof Date) {return null;}
  const completedAt = new Date(value.completedAt || "");
  return Number.isNaN(completedAt.getTime()) ? null : completedAt;
}

function shouldReplaceCompletedEntry(existing, completedAt) {
  if (!existing) {return true;}
  if (!existing.completedAt) {return Boolean(completedAt);}
  return Boolean(completedAt && completedAt > existing.completedAt);
}

export function buildCompletedOccurrenceEntries(task) {
  const byKey = new Map();
  (task?.completedOccurrences || []).forEach((value) => {
    const date = parseCompletedOccurrenceDate(value);
    if (!date) {return;}
    const key = getLocalDateKey(date);
    if (!key) {return;}
    const completedAt = parseCompletedOccurrenceCompletedAt(value);
    const existing = byKey.get(key);
    if (shouldReplaceCompletedEntry(existing, completedAt)) {
      byKey.set(key, { date, key, completedAt });
    }
  });
  const entries = Array.from(byKey.values());
  entries.sort((a, b) => b.date.getTime() - a.date.getTime());
  return entries;
}

export function removeCompletedOccurrenceEntries(completedOccurrences, targetValue) {
  const values = Array.isArray(completedOccurrences) ? completedOccurrences : [];
  const targetDate = parseCompletedOccurrenceDate(targetValue);
  if (!targetDate) {return [...values];}
  const targetKey = getLocalDateKey(targetDate);
  if (!targetKey) {return [...values];}
  return values.filter((value) => {
    const parsed = parseCompletedOccurrenceDate(value);
    if (!parsed) {return true;}
    return getLocalDateKey(parsed) !== targetKey;
  });
}
