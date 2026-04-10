import { SIXTY, TASK_DURATION_STEP_MIN, TEN } from "./constants.js";

function toPositiveMinutes(value) {
  const parsed = Math.round(Number(value));
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

function parsePlainMinutes(normalized) {
  if (!/^\d+(?:\.\d+)?$/.test(normalized)) {return null;}
  return toPositiveMinutes(normalized);
}

function parseColonMinutes(normalized) {
  const colonMatch = normalized.match(/^(\d+):(\d{1,2})$/);
  if (!colonMatch) {return null;}
  return toPositiveMinutes(Number(colonMatch[1]) * SIXTY + Number(colonMatch[2]));
}

function parseHoursAndMinutes(normalized) {
  const hoursAndMinutesMatch = normalized.match(
    /^(\d+(?:\.\d+)?)\s*h(?:ours?)?\s*(\d{1,2})(?:\s*m(?:in(?:ute)?s?)?)?$/
  );
  if (hoursAndMinutesMatch) {
    return toPositiveMinutes(
      Number(hoursAndMinutesMatch[1]) * SIXTY + Number(hoursAndMinutesMatch[2])
    );
  }
  const hoursOnlyMatch = normalized.match(/^(\d+(?:\.\d+)?)\s*h(?:ours?)?$/);
  if (hoursOnlyMatch) {
    return toPositiveMinutes(Number(hoursOnlyMatch[1]) * SIXTY);
  }
  const minutesOnlyMatch = normalized.match(/^(\d+(?:\.\d+)?)\s*m(?:in(?:ute)?s?)?$/);
  if (minutesOnlyMatch) {
    return toPositiveMinutes(minutesOnlyMatch[1]);
  }
  return null;
}

function parseTokenizedMinutes(normalized) {
  const tokenHourMatch = normalized.match(/(\d+(?:\.\d+)?)\s*h(?:ours?)?/);
  const tokenMinuteMatch = normalized.match(/(\d+(?:\.\d+)?)\s*m(?:in(?:ute)?s?)?/);
  if (!tokenHourMatch && !tokenMinuteMatch) {return null;}
  return toPositiveMinutes(
    Number(tokenHourMatch?.[1] || 0) * SIXTY + Number(tokenMinuteMatch?.[1] || 0)
  );
}

export function formatDurationShort(minutes) {
  const mins = Number(minutes) || 0;
  if (mins >= SIXTY) {
    const hours = mins / SIXTY;
    const rounded = Math.round(hours * TEN) / TEN;
    return `${Number.isInteger(rounded) ? rounded : rounded}h`;
  }
  return `${Math.max(1, mins)}m`;
}

export function formatDurationLong(minutes) {
  const mins = Math.max(0, Math.round(Number(minutes) || 0));
  if (!mins) {return "0m";}
  const hours = Math.floor(mins / SIXTY);
  const remainder = mins % SIXTY;
  if (!hours) {return `${remainder}m`;}
  if (!remainder) {return `${hours}h`;}
  return `${hours}h ${remainder}m`;
}

export function parseMinutesInputValue(value, options = {}) {
  const { allowBlank = false } = options;
  const normalized = String(value ?? "").trim().toLowerCase();
  if (!normalized) {
    return allowBlank ? undefined : null;
  }
  return (
    parsePlainMinutes(normalized) ??
    parseColonMinutes(normalized) ??
    parseHoursAndMinutes(normalized) ??
    parseTokenizedMinutes(normalized)
  );
}

export function formatMinutesInputValue(input, options = {}) {
  if (!input) {return null;}
  const minutes = parseMinutesInputValue(input.value, options);
  if (!Number.isFinite(minutes) || minutes <= 0) {return minutes;}
  input.value = formatDurationLong(minutes);
  return minutes;
}

export function setMinutesInputValue(input, minutes, options = {}) {
  if (!input) {return;}
  const { allowBlank = false } = options;
  if ((minutes === undefined || minutes === null || minutes === "") && allowBlank) {
    input.value = "";
    return;
  }
  input.value = formatDurationLong(minutes);
}

export function stepMinutesInputValue(input, direction, options = {}) {
  if (!input) {return null;}
  const step = Number(options.step) || TASK_DURATION_STEP_MIN;
  const min = Number(options.min) || step;
  const fallback = Number(options.fallback) || min;
  const current = parseMinutesInputValue(input.value, { allowBlank: true });
  const base = Number.isFinite(current) && current > 0 ? current : fallback;
  const next = Math.max(min, base + direction * step);
  setMinutesInputValue(input, next);
  return next;
}
