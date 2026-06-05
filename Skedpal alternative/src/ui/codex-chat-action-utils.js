import { FIVE } from "./constants.js";
import { parseLocalDateInput } from "./utils.js";

export function cleanString(value) {
  return typeof value === "string" ? value.trim() : "";
}

export function normalizeName(value) {
  return cleanString(value).toLowerCase();
}

export function toPositiveNumber(value, fallback) {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

export function toPriority(value, fallback) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) {return fallback;}
  return Math.min(FIVE, Math.max(1, Math.round(parsed)));
}

export function firstDefined(...values) {
  return values.find((value) => value !== undefined);
}

export function hasDefinedActionValue(action, keys) {
  return keys.some((key) => action[key] !== undefined);
}

export function toDateIso(value, fallback = null) {
  if (value === null || value === "") {return null;}
  const text = cleanString(value);
  if (!text) {return fallback;}
  const localDate = /^\d{4}-\d{2}-\d{2}$/.test(text) ? parseLocalDateInput(text) : null;
  if (localDate) {return localDate;}
  const date = new Date(text);
  return Number.isNaN(date.getTime()) ? fallback : date.toISOString();
}

export function actionType(action = {}) {
  return cleanString(action.type || action.action).toLowerCase().replace(/-/g, "_");
}

export function copyArray(value) {
  return Array.isArray(value) ? [...value] : [];
}

export function copyObject(value) {
  return value && typeof value === "object" && !Array.isArray(value) ? { ...value } : {};
}

export function cloneJson(value) {
  return value === undefined ? undefined : JSON.parse(JSON.stringify(value));
}
