import { normalizeAvailabilityRules, normalizeTimeMapOverrides } from "../../core/scheduler/availability-utils.js";
import { getLocalDateKey } from "../../core/scheduler/date-utils.js";
import { TIME_MAP_RULE_MODE_FALLBACK } from "../constants.js";
import { normalizeTimeMap } from "../utils.js";

export function normalizeHolidayDateSet(holidayDates = []) {
  return new Set(
    (Array.isArray(holidayDates) ? holidayDates : [])
      .map((dateKey) => String(dateKey || "").trim())
      .filter((dateKey) => /^\d{4}-\d{2}-\d{2}$/.test(dateKey))
  );
}

function getTaskTimeMapIds(task) {
  return new Set((Array.isArray(task?.timeMapIds) ? task.timeMapIds : []).map(String));
}

function buildTimeMapById(timeMaps) {
  return new Map((Array.isArray(timeMaps) ? timeMaps : [])
    .filter((timeMap) => timeMap?.id)
    .map((timeMap) => [String(timeMap.id), normalizeTimeMap(timeMap)]));
}

function ruleMatchesDay(rule, day) {
  return Number(rule?.day) === day;
}

function regularRuleMatchesDay(rule, day) {
  return rule?.mode !== TIME_MAP_RULE_MODE_FALLBACK && ruleMatchesDay(rule, day);
}

function hasAvailabilityRuleOnDate(task, day) {
  const rules = normalizeAvailabilityRules(task?.availabilityRules);
  if (!rules.length) {return true;}
  return rules.some((rule) => rule.days.includes(day));
}

function getHolidayFallbackTimeMapIds(timeMap) {
  const fallbackIds = Array.isArray(timeMap?.holidayFallbackTimeMapIds)
    ? timeMap.holidayFallbackTimeMapIds
    : [timeMap?.holidayFallbackTimeMapId];
  return fallbackIds
    .map((id) => String(id || "").trim())
    .filter(Boolean);
}

function hasDonatedHolidayRuleOnDate(taskTimeMapIds, timeMaps, day) {
  for (const timeMap of timeMaps) {
    if (!timeMap?.skipHolidays) {continue;}
    if (!timeMap.rules?.some((rule) => regularRuleMatchesDay(rule, day))) {continue;}
    if (getHolidayFallbackTimeMapIds(timeMap).some((id) => taskTimeMapIds.has(id))) {
      return true;
    }
  }
  return false;
}

function hasOverrideRuleOnDate(task, timeMapId, day) {
  const overrides = normalizeTimeMapOverrides(task?.timeMapOverrides, { availabilityOnly: true });
  const overrideRules = overrides[timeMapId]?.rules;
  if (!overrideRules?.length) {return null;}
  return overrideRules.some((rule) => ruleMatchesDay(rule, day));
}

function hasDirectTimeMapRuleOnDate(task, timeMapIds, timeMapById, day, isHoliday) {
  for (const timeMapId of timeMapIds) {
    const timeMap = timeMapById.get(timeMapId);
    if (isHoliday && timeMap?.skipHolidays) {continue;}
    const overrideMatches = hasOverrideRuleOnDate(task, timeMapId, day);
    if (overrideMatches) {return true;}
    if (overrideMatches === false) {continue;}
    if (timeMap?.rules?.some((rule) => regularRuleMatchesDay(rule, day))) {return true;}
  }
  return false;
}

export function hasTaskTimeMapRuleOnDate(task, date, timeMaps, holidayDateSet = new Set()) {
  if (!Array.isArray(timeMaps) || !timeMaps.length) {return true;}
  const day = date.getDay();
  if (!hasAvailabilityRuleOnDate(task, day)) {return false;}
  const timeMapIds = getTaskTimeMapIds(task);
  if (!timeMapIds.size) {return false;}
  const isHoliday = holidayDateSet.has(getLocalDateKey(date));
  const timeMapById = buildTimeMapById(timeMaps);
  if (hasDirectTimeMapRuleOnDate(task, timeMapIds, timeMapById, day, isHoliday)) {return true;}
  return isHoliday && hasDonatedHolidayRuleOnDate(timeMapIds, [...timeMapById.values()], day);
}
