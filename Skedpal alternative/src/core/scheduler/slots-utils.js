import { addDays, parseTime } from "./date-utils.js";
import {
  TIME_MAP_RULE_MODE_FALLBACK,
  TIME_MAP_RULE_MODE_REGULAR
} from "../../constants.js";
import {
  applyAvailabilityRulesToSlots,
  applyTimeMapOverridesToSlots,
  normalizeTimeMapOverrides
} from "./availability-utils.js";

function normalizeTimeMapRuleMode(mode) {
  return mode === TIME_MAP_RULE_MODE_FALLBACK
    ? TIME_MAP_RULE_MODE_FALLBACK
    : TIME_MAP_RULE_MODE_REGULAR;
}

function normalizeTimeMap(timeMap) {
  if (Array.isArray(timeMap.rules) && timeMap.rules.length > 0) {
    return {
      ...timeMap,
      rules: timeMap.rules.map((r) => ({
        ...r,
        day: Number(r.day),
        mode: normalizeTimeMapRuleMode(r?.mode)
      }))
    };
  }
  const days = timeMap.days || [];
  const startTime = timeMap.startTime || "09:00";
  const endTime = timeMap.endTime || "12:00";
  return {
    ...timeMap,
    rules: days.map((day) => ({
      day: Number(day),
      startTime,
      endTime,
      mode: TIME_MAP_RULE_MODE_REGULAR
    }))
  };
}

export function buildWindows(timeMaps, now, horizonEnd) {
  const windows = [];
  timeMaps.forEach((timeMapRaw) => {
    const timeMap = normalizeTimeMap(timeMapRaw);
    timeMap.rules.forEach((rule) => {
      const { hours: startH, minutes: startM } = parseTime(rule.startTime);
      const { hours: endH, minutes: endM } = parseTime(rule.endTime);
      for (let offset = 0; ; offset += 1) {
        const day = addDays(now, offset);
        if (day > horizonEnd) {
          break;
        }
        if (day.getDay() !== rule.day) {
          continue;
        }
        const start = new Date(day);
        start.setHours(startH, startM, 0, 0);
        const end = new Date(day);
        end.setHours(endH, endM, 0, 0);
        if (end > horizonEnd) {
          end.setTime(horizonEnd.getTime());
        }
        if (start >= end) {
          continue;
        }
        if (end <= now) {
          continue;
        }
        if (start < now && now < end) {
          start.setTime(now.getTime());
        }
        windows.push({
          start,
          end,
          timeMapId: timeMap.id,
          timeMapMode: normalizeTimeMapRuleMode(rule?.mode)
        });
      }
    });
  });
  return windows.sort((a, b) => a.start - b.start);
}

export function buildTaskTimeMapOverrideWindows(tasks, now, horizonEnd) {
  const windows = [];
  tasks.forEach((task) => {
    if (!task?.id) {return;}
    const overrides = normalizeTimeMapOverrides(task.timeMapOverrides);
    Object.entries(overrides).forEach(([timeMapId, override]) => {
      const overrideWindows = buildWindows(
        [{ id: timeMapId, rules: override.rules }],
        now,
        horizonEnd
      );
      overrideWindows.forEach((window) => {
        windows.push({
          ...window,
          taskOverrideOwnerId: String(task.id)
        });
      });
    });
  });
  return windows.sort((a, b) => a.start - b.start);
}

function splitSlot(slot, busy) {
  const noOverlap = busy.start >= slot.end || busy.end <= slot.start;
  if (noOverlap) {
    return [slot];
  }
  const parts = [];
  if (busy.start > slot.start) {
    parts.push({ ...slot, end: new Date(busy.start) });
  }
  if (busy.end < slot.end) {
    parts.push({ ...slot, start: new Date(busy.end) });
  }
  return parts;
}

export function removeBlockFromSlots(slots, block) {
  return slots
    .flatMap((slot) => splitSlot(slot, block))
    .filter((slot) => slot.end > slot.start)
    .sort((a, b) => a.start - b.start);
}

export function subtractBusy(windows, busy) {
  const sortedBusy = [...busy].sort((a, b) => a.start - b.start);
  let free = [];
  windows.forEach((window) => {
    let current = [window];
    sortedBusy.forEach((block) => {
      current = current.flatMap((slot) => splitSlot(slot, block));
    });
    current
      .filter((slot) => slot.end > slot.start)
      .forEach((slot) => free.push(slot));
  });
  return free.sort((a, b) => a.start - b.start);
}

export function getBlockingBusyForTask(busy, task) {
  if (!Array.isArray(busy) || busy.length === 0) {return [];}
  const allowed = new Set(task?.externalCalendarIds || []);
  if (allowed.size === 0) {return busy;}
  return busy.filter((block) => !block?.calendarId || !allowed.has(block.calendarId));
}

function slotBelongsToTaskOverride(slot, task) {
  return slot?.taskOverrideOwnerId && String(slot.taskOverrideOwnerId) === String(task?.id);
}

function getOverriddenTimeMapIds(task) {
  return new Set(Object.keys(normalizeTimeMapOverrides(task?.timeMapOverrides)));
}

function buildOwnedOverrideTimeMapIds(slots, task) {
  return slots.reduce((ids, slot) => {
    if (slotBelongsToTaskOverride(slot, task)) {
      ids.add(String(slot.timeMapId));
    }
    return ids;
  }, new Set());
}

function filterSlotsForTaskTimeMapOverrides(slots, task) {
  const overriddenTimeMapIds = getOverriddenTimeMapIds(task);
  const hasTaskOverrideSlots = slots.some((slot) => slot?.taskOverrideOwnerId);
  if (!overriddenTimeMapIds.size && !hasTaskOverrideSlots) {
    return slots;
  }
  const ownedOverrideTimeMapIds = buildOwnedOverrideTimeMapIds(slots, task);
  const filtered = slots.filter((slot) => {
    if (!slot) {return false;}
    if (slot.taskOverrideOwnerId) {
      return slotBelongsToTaskOverride(slot, task);
    }
    if (!overriddenTimeMapIds.has(String(slot.timeMapId))) {
      return true;
    }
    return !ownedOverrideTimeMapIds.has(String(slot.timeMapId));
  });
  return filtered.length === slots.length ? slots : filtered;
}

export function getAvailableSlotsForTask(slots, busy, task) {
  const blockingBusy = getBlockingBusyForTask(busy, task);
  const taskSlots = filterSlotsForTaskTimeMapOverrides(slots, task);
  const freeSlots = blockingBusy.length === 0 ? taskSlots : subtractBusy(taskSlots, blockingBusy);
  const availabilitySlots = applyAvailabilityRulesToSlots(freeSlots, task?.availabilityRules);
  return applyTimeMapOverridesToSlots(availabilitySlots, task?.timeMapOverrides);
}

export function applyPlacementsToSlots(slots, placements) {
  if (!placements.length) {return slots;}
  return placements.reduce((nextSlots, placement) => {
    return removeBlockFromSlots(nextSlots, placement);
  }, slots);
}
