import { MINUTES_PER_HOUR, MS_PER_MINUTE } from "../../constants.js";
import { getLocalDateKey, startOfWeek } from "./date-utils.js";

function normalizeZoneCapMinutes(value) {
  const numberValue = Number(value);
  if (!Number.isFinite(numberValue) || numberValue <= 0) {return null;}
  return Math.round(numberValue * MINUTES_PER_HOUR) * MS_PER_MINUTE;
}

export function normalizeZone(zone = {}) {
  const id = String(zone.id || "").trim();
  const name = String(zone.name || "").trim();
  return {
    id,
    name,
    maxDayMs: normalizeZoneCapMinutes(zone.maxHoursPerDay),
    maxWeekMs: normalizeZoneCapMinutes(zone.maxHoursPerWeek)
  };
}

export function buildZoneById(settings = {}) {
  return new Map(
    (Array.isArray(settings.zones) ? settings.zones : [])
      .map(normalizeZone)
      .filter((zone) => zone.id && zone.name)
      .map((zone) => [zone.id, zone])
  );
}

function cloneUsageBucket(bucket = new Map()) {
  return new Map(bucket);
}

export function cloneZoneUsage(usage = {}) {
  return {
    byDay: cloneUsageBucket(usage.byDay),
    byWeek: cloneUsageBucket(usage.byWeek)
  };
}

function getUsageKey(zoneId, date, period) {
  const dateKey = period === "week"
    ? getLocalDateKey(startOfWeek(date))
    : getLocalDateKey(date);
  return `${zoneId}::${dateKey}`;
}

function getUsageMs(usage, zoneId, date, period) {
  const bucket = period === "week" ? usage.byWeek : usage.byDay;
  return bucket.get(getUsageKey(zoneId, date, period)) || 0;
}

function addUsageMs(usage, zoneId, date, period, ms) {
  const bucket = period === "week" ? usage.byWeek : usage.byDay;
  const key = getUsageKey(zoneId, date, period);
  bucket.set(key, (bucket.get(key) || 0) + ms);
}

export function getZoneRemainingMs(task, date, zoneById, usage) {
  const zoneId = String(task?.zoneId || "").trim();
  if (!zoneId) {return Number.POSITIVE_INFINITY;}
  const zone = zoneById?.get?.(zoneId);
  if (!zone) {return Number.POSITIVE_INFINITY;}
  const dayRemaining = zone.maxDayMs
    ? Math.max(0, zone.maxDayMs - getUsageMs(usage, zoneId, date, "day"))
    : Number.POSITIVE_INFINITY;
  const weekRemaining = zone.maxWeekMs
    ? Math.max(0, zone.maxWeekMs - getUsageMs(usage, zoneId, date, "week"))
    : Number.POSITIVE_INFINITY;
  return Math.min(dayRemaining, weekRemaining);
}

export function addPlacementZoneUsage(usage, task, placement, zoneById) {
  const zoneId = String(task?.zoneId || "").trim();
  if (!zoneId || !zoneById?.has?.(zoneId)) {return usage;}
  const ms = placement.end.getTime() - placement.start.getTime();
  if (!Number.isFinite(ms) || ms <= 0) {return usage;}
  addUsageMs(usage, zoneId, placement.start, "day", ms);
  addUsageMs(usage, zoneId, placement.start, "week", ms);
  return usage;
}

export function addPlacementsZoneUsage(usage, task, placements = [], zoneById) {
  const nextUsage = cloneZoneUsage(usage);
  placements.forEach((placement) => addPlacementZoneUsage(nextUsage, task, placement, zoneById));
  return nextUsage;
}

export function buildInitialZoneUsage(tasks = [], pinnedPlacements = [], zoneById = new Map()) {
  const tasksById = new Map((Array.isArray(tasks) ? tasks : []).map((task) => [task.id, task]));
  const usage = cloneZoneUsage();
  (Array.isArray(pinnedPlacements) ? pinnedPlacements : []).forEach((placement) => {
    const task = tasksById.get(placement?.taskId);
    if (task) {addPlacementZoneUsage(usage, task, placement, zoneById);}
  });
  return usage;
}

export function buildZoneSchedulingContext(settings, tasks, pinnedPlacements) {
  const zoneById = buildZoneById(settings);
  return {
    zoneById,
    usage: buildInitialZoneUsage(tasks, pinnedPlacements, zoneById)
  };
}
