import {
  DAYS_PER_WEEK,
  HOURS_PER_DAY,
  MINUTES_PER_HOUR,
  TIME_MAP_RULE_MODE_FALLBACK,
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

export function getTimeMapRuleContentOverrides(rule = {}) {
  const overrides = {};
  const title = typeof rule.titleOverride === "string" ? rule.titleOverride.trim() : "";
  if (title) {overrides.titleOverride = title;}
  if (typeof rule.linkOverride === "string") {overrides.linkOverride = rule.linkOverride.trim();}
  if (typeof rule.notesOverride === "string") {overrides.notesOverride = rule.notesOverride.trim();}
  return overrides;
}

function normalizeTimeMapOverrideRules(rules = [], includeContent = true) {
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
      return {
        day,
        startTime: rule.startTime,
        endTime: rule.endTime,
        ...(rule.mode === TIME_MAP_RULE_MODE_FALLBACK ? { mode: rule.mode } : {}),
        ...(includeContent ? getTimeMapRuleContentOverrides(rule) : {})
      };
    })
    .filter(Boolean)
    .sort((a, b) => a.day - b.day);
}

export function resolveTimeMapContentOverrides(overrides, timeMapId, scheduledStart) {
  const start = scheduledStart instanceof Date ? scheduledStart : new Date(scheduledStart);
  if (!timeMapId || Number.isNaN(start.getTime())) {return {};}
  const rules = normalizeTimeMapOverrides(overrides)[timeMapId]?.rules || [];
  const day = start.getDay();
  const minutes = start.getHours() * MINUTES_PER_HOUR + start.getMinutes();
  const matchingRules = rules.filter((candidate) => {
    if (candidate.day !== day) {return false;}
    const startMinutes = parseAvailabilityTime(candidate.startTime);
    const endMinutes = parseAvailabilityTime(candidate.endTime, true);
    return startMinutes !== null && endMinutes !== null && minutes >= startMinutes && minutes < endMinutes;
  });
  const titleRule = matchingRules.find((rule) => rule.titleOverride);
  const notesRule = matchingRules.find((rule) => rule.notesOverride !== undefined);
  return {
    titleOverride: titleRule?.titleOverride,
    titleOverrideRange: titleRule && [titleRule.day, titleRule.startTime, titleRule.endTime],
    linkOverride: matchingRules.find((rule) => rule.linkOverride !== undefined)?.linkOverride,
    notesOverride: notesRule?.notesOverride,
    notesOverrideRange: notesRule && [notesRule.day, notesRule.startTime, notesRule.endTime]
  };
}

export function normalizeTimeMapOverrides(overrides = {}, { availabilityOnly = false } = {}) {
  if (!overrides || typeof overrides !== "object" || Array.isArray(overrides)) {return {};}
  return Object.entries(overrides).reduce((normalized, [timeMapId, value]) => {
    const contentOnly = value?.contentOnly === true;
    if (availabilityOnly && contentOnly) {return normalized;}
    const rules = normalizeTimeMapOverrideRules(value?.rules, !availabilityOnly);
    if (!timeMapId || !rules.length) {return normalized;}
    normalized[timeMapId] = contentOnly ? { rules, contentOnly } : { rules };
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

function compileSlotRules(rules) {
  return rules.map((rule) => ({
    days: rule.days || [rule.day],
    startMinutes: parseAvailabilityTime(rule.startTime),
    endMinutes: parseAvailabilityTime(rule.endTime, true)
  }));
}

function constrainSlot(slot, rules, constrained) {
  if (!slot?.start || !slot?.end) {return;}
  const slotDay = slot.start.getDay();
  const slotStartMs = slot.start.getTime();
  const slotEndMs = slot.end.getTime();
  rules.forEach(({ days, startMinutes, endMinutes }) => {
    if (!days.includes(slotDay)) {return;}
    const ruleStart = buildRuleDate(slot.start, startMinutes);
    const ruleEnd = buildRuleDate(slot.start, endMinutes);
    const start = Math.max(slotStartMs, ruleStart.getTime());
    const end = Math.min(slotEndMs, ruleEnd.getTime());
    if (end > start) {
      constrained.push({ ...slot, start: new Date(start), end: new Date(end) });
    }
  });
}

export function applyAvailabilityRulesToSlots(slots = [], rules = []) {
  const compiledRules = compileSlotRules(normalizeAvailabilityRules(rules));
  if (!compiledRules.length) {return slots;}
  const constrained = [];
  slots.forEach((slot) => constrainSlot(slot, compiledRules, constrained));
  return mergeAvailabilitySlots(constrained);
}

export function applyTimeMapOverridesToSlots(slots = [], overrides = {}) {
  const normalizedOverrides = normalizeTimeMapOverrides(overrides, { availabilityOnly: true });
  const entries = Object.entries(normalizedOverrides);
  if (!entries.length) {return slots;}
  const rulesByTimeMap = new Map(entries.map(([id, override]) => [id, compileSlotRules(override.rules)]));
  const constrained = [];
  slots.forEach((slot) => {
    const rules = rulesByTimeMap.get(String(slot?.timeMapId));
    if (!rules) {
      constrained.push(slot);
      return;
    }
    const overrideSlots = [];
    constrainSlot(slot, rules, overrideSlots);
    constrained.push(...mergeAvailabilitySlots(overrideSlots));
  });
  return mergeAvailabilitySlots(constrained);
}
