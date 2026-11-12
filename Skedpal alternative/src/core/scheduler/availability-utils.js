import {
  DAYS_PER_WEEK,
  HOURS_PER_DAY,
  MINUTES_PER_HOUR,
  TWO,
  ZERO
} from "../../constants.js";

function parseAvailabilityTime(value, allowEndOfDay = false) {
  if (typeof value !== "string") {return null;}
  if (value === `${String(HOURS_PER_DAY).padStart(TWO, "0")}:00`) {
    return allowEndOfDay ? HOURS_PER_DAY * MINUTES_PER_HOUR : null;
  }
  const match = value.match(/^(?:[01]\d|2[0-3]):[0-5]\d$/u);
  if (!match) {return null;}
  const [hours, minutes] = value.split(":").map(Number);
  return hours * MINUTES_PER_HOUR + minutes;
}

function normalizeAvailabilityDays(value) {
  const rawDays = Array.isArray(value) ? value : [];
  return [...new Set(rawDays
    .map((day) => Number(day))
    .filter((day) => Number.isInteger(day) && day >= ZERO && day < DAYS_PER_WEEK))]
    .sort((a, b) => a - b);
}

export function normalizeAvailabilityRules(rules = []) {
  if (!Array.isArray(rules)) {return [];}
  return rules
    .map((rule) => {
      const days = normalizeAvailabilityDays(rule?.days);
      const startMinutes = parseAvailabilityTime(rule?.startTime);
      const endMinutes = parseAvailabilityTime(rule?.endTime, true);
      if (!days.length || startMinutes === null || endMinutes === null || startMinutes >= endMinutes) {
        return null;
      }
      return {
        days,
        startTime: rule.startTime,
        endTime: rule.endTime
      };
    })
    .filter(Boolean);
}

function normalizeTimeMapOverrideRules(rules = []) {
  if (!Array.isArray(rules)) {return [];}
  return rules
    .map((rule) => {
      const day = Number(rule?.day);
      const startMinutes = parseAvailabilityTime(rule?.startTime);
      const endMinutes = parseAvailabilityTime(rule?.endTime, true);
      if (
        !Number.isInteger(day) ||
        day < ZERO ||
        day >= DAYS_PER_WEEK ||
        startMinutes === null ||
        endMinutes === null ||
        startMinutes >= endMinutes
      ) {
        return null;
      }
      const titleOverride = typeof rule?.titleOverride === "string"
        ? rule.titleOverride.trim()
        : "";
      return titleOverride
        ? { day, startTime: rule.startTime, endTime: rule.endTime, titleOverride }
        : { day, startTime: rule.startTime, endTime: rule.endTime };
    })
    .filter(Boolean)
    .sort((a, b) => a.day - b.day);
}

export function resolveTimeMapOverrideTitle(overrides, timeMapId, scheduledStart) {
  const start = scheduledStart instanceof Date ? scheduledStart : new Date(scheduledStart);
  if (!timeMapId || Number.isNaN(start.getTime())) {return "";}
  const rules = normalizeTimeMapOverrides(overrides)[timeMapId]?.rules || [];
  const day = start.getDay();
  const minutes = start.getHours() * MINUTES_PER_HOUR + start.getMinutes();
  const rule = rules.find((candidate) => {
    if (candidate.day !== day || !candidate.titleOverride) {return false;}
    const startMinutes = parseAvailabilityTime(candidate.startTime);
    const endMinutes = parseAvailabilityTime(candidate.endTime, true);
    return startMinutes !== null && endMinutes !== null && minutes >= startMinutes && minutes < endMinutes;
  });
  return rule?.titleOverride || "";
}

export function normalizeTimeMapOverrides(overrides = {}) {
  if (!overrides || typeof overrides !== "object" || Array.isArray(overrides)) {return {};}
  return Object.entries(overrides).reduce((normalized, [timeMapId, value]) => {
    const rules = normalizeTimeMapOverrideRules(value?.rules);
    if (!timeMapId || !rules.length) {return normalized;}
    normalized[timeMapId] = { rules };
    return normalized;
  }, {});
}

function buildRuleDate(baseDate, minutesFromMidnight) {
  const date = new Date(baseDate);
  date.setHours(
    Math.floor(minutesFromMidnight / MINUTES_PER_HOUR),
    minutesFromMidnight % MINUTES_PER_HOUR,
    ZERO,
    ZERO
  );
  return date;
}

function canMergeAvailabilitySlots(previous, next) {
  return (
    previous?.timeMapId === next?.timeMapId &&
    previous?.timeMapMode === next?.timeMapMode &&
    previous.end >= next.start
  );
}

function mergeAvailabilitySlots(slots) {
  const merged = [];
  slots
    .sort((a, b) => a.start - b.start)
    .forEach((slot) => {
      const previous = merged[merged.length - 1];
      if (previous && canMergeAvailabilitySlots(previous, slot)) {
        previous.end = new Date(Math.max(previous.end.getTime(), slot.end.getTime()));
        return;
      }
      merged.push({ ...slot });
    });
  return merged;
}

export function applyAvailabilityRulesToSlots(slots = [], rules = []) {
  const normalizedRules = normalizeAvailabilityRules(rules);
  if (!normalizedRules.length) {return slots;}
  const constrained = [];
  slots.forEach((slot) => {
    if (!slot?.start || !slot?.end) {return;}
    const slotDay = slot.start.getDay();
    normalizedRules.forEach((rule) => {
      if (!rule.days.includes(slotDay)) {return;}
      const startMinutes = parseAvailabilityTime(rule.startTime);
      const endMinutes = parseAvailabilityTime(rule.endTime, true);
      const ruleStart = buildRuleDate(slot.start, startMinutes);
      const ruleEnd = buildRuleDate(slot.start, endMinutes);
      const start = new Date(Math.max(slot.start.getTime(), ruleStart.getTime()));
      const end = new Date(Math.min(slot.end.getTime(), ruleEnd.getTime()));
      if (end > start) {
        constrained.push({ ...slot, start, end });
      }
    });
  });
  return mergeAvailabilitySlots(constrained);
}

export function applyTimeMapOverridesToSlots(slots = [], overrides = {}) {
  const normalizedOverrides = normalizeTimeMapOverrides(overrides);
  if (!Object.keys(normalizedOverrides).length) {return slots;}
  const constrained = [];
  slots.forEach((slot) => {
    const override = normalizedOverrides[slot?.timeMapId];
    if (!override) {
      constrained.push(slot);
      return;
    }
    const rules = override.rules.map((rule) => ({ ...rule, days: [rule.day] }));
    constrained.push(...applyAvailabilityRulesToSlots([slot], rules));
  });
  return mergeAvailabilitySlots(constrained);
}
