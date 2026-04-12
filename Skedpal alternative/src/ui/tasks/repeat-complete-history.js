import { getLocalDateKey, parseLocalDateInput } from "../utils.js";

const localDateKeyPattern = /^\d{4}-\d{2}-\d{2}$/;

export function parseCompletedOccurrenceDate(value) {
  if (!value) {return null;}
  if (typeof value === "string" && localDateKeyPattern.test(value)) {
    const iso = parseLocalDateInput(value);
    return iso ? new Date(iso) : null;
  }
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function buildCompletedOccurrenceEntries(task) {
  const entries = [];
  const seenKeys = new Set();
  (task?.completedOccurrences || []).forEach((value) => {
    const date = parseCompletedOccurrenceDate(value);
    if (!date) {return;}
    const key = getLocalDateKey(date);
    if (!key || seenKeys.has(key)) {return;}
    seenKeys.add(key);
    entries.push({ date, key });
  });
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
