import {
  AUTO_RESCHEDULE_INTERVAL_HOURS_DEFAULT,
  AUTO_RESCHEDULE_INTERVAL_HOURS_LEGACY,
  AUTO_RESCHEDULE_INTERVAL_HOURS_MAX
} from "./constants.js";

export function normalizeAutoRescheduleIntervalHours(value) {
  const numericValue = Number(value);
  if (!Number.isFinite(numericValue)) {
    return AUTO_RESCHEDULE_INTERVAL_HOURS_DEFAULT;
  }
  return Math.min(
    AUTO_RESCHEDULE_INTERVAL_HOURS_MAX,
    Math.max(AUTO_RESCHEDULE_INTERVAL_HOURS_DEFAULT, Math.round(numericValue))
  );
}

export function resolveAutoRescheduleIntervalHours(settings = {}) {
  const normalizedHours = normalizeAutoRescheduleIntervalHours(
    settings?.autoRescheduleIntervalHours
  );
  if (normalizedHours > AUTO_RESCHEDULE_INTERVAL_HOURS_DEFAULT) {
    return normalizedHours;
  }
  return settings?.autoReschedule
    ? AUTO_RESCHEDULE_INTERVAL_HOURS_LEGACY
    : AUTO_RESCHEDULE_INTERVAL_HOURS_DEFAULT;
}

export function isAutoRescheduleEnabled(settings = {}) {
  return resolveAutoRescheduleIntervalHours(settings) > AUTO_RESCHEDULE_INTERVAL_HOURS_DEFAULT;
}

export function buildAutoRescheduleSettings(intervalHours) {
  const normalizedHours = normalizeAutoRescheduleIntervalHours(intervalHours);
  return {
    autoReschedule: normalizedHours > AUTO_RESCHEDULE_INTERVAL_HOURS_DEFAULT,
    autoRescheduleIntervalHours: normalizedHours
  };
}
