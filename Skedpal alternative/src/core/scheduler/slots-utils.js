import { addDays, getLocalDateKey, parseTime } from "./date-utils.js";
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

function normalizeHolidayDateSet(holidayDates = []) {
  return new Set(
    (Array.isArray(holidayDates) ? holidayDates : [])
      .map((dateKey) => String(dateKey || "").trim())
      .filter((dateKey) => /^\d{4}-\d{2}-\d{2}$/.test(dateKey))
  );
}

function shouldSkipHolidayWindow(timeMap, day, holidayDateSet) {
  return Boolean(timeMap?.skipHolidays) && holidayDateSet.has(getLocalDateKey(day));
}

function getHolidayFallbackTimeMapIds(timeMap) {
  const fallbackIds = Array.isArray(timeMap?.holidayFallbackTimeMapIds)
    ? timeMap.holidayFallbackTimeMapIds
    : [timeMap?.holidayFallbackTimeMapId];
  const ownId = String(timeMap?.id || "");
  return [...new Set(
    fallbackIds
      .map((id) => String(id || "").trim())
      .filter((id) => id && id !== ownId)
  )];
}

function getHolidayWindowTimeMapIds(timeMap, day, holidayDateSet, options = {}) {
  if (!shouldSkipHolidayWindow(timeMap, day, holidayDateSet)) {
    return timeMap.id ? [timeMap.id] : [];
  }
  if (options.allowHolidayFallback === false) {
    return [];
  }
  return getHolidayFallbackTimeMapIds(timeMap);
}

export function buildWindows(timeMaps, now, horizonEnd, options = {}) {
  const holidayDateSet = normalizeHolidayDateSet(options.holidayDates);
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
        const timeMapIds = getHolidayWindowTimeMapIds(timeMap, day, holidayDateSet, options);
        if (timeMapIds.length === 0) {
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
        timeMapIds.forEach((timeMapId) => {
          windows.push({
            start: new Date(start),
            end: new Date(end),
            timeMapId,
            timeMapMode: normalizeTimeMapRuleMode(rule?.mode)
          });
        });
      }
    });
  });
  return windows.sort((a, b) => a.start - b.start);
}

export function buildSchedulingWindows(tasks, timeMaps, now, horizonEnd, settings = {}) {
  const options = { holidayDates: settings.holidayDates };
  return [
    ...buildWindows(timeMaps, now, horizonEnd, options),
    ...buildTaskTimeMapOverrideWindows(tasks, timeMaps, now, horizonEnd, options)
  ].sort((a, b) => a.start - b.start);
}

function resolveTimeMapById(timeMaps = []) {
  return new Map(
    (Array.isArray(timeMaps) ? timeMaps : [])
      .filter((timeMap) => timeMap?.id)
      .map((timeMap) => [String(timeMap.id), timeMap])
  );
}

export function buildTaskTimeMapOverrideWindows(
  tasks,
  timeMapsOrNow,
  nowOrHorizonEnd,
  horizonEndOrOptions,
  optionsMaybe
) {
  const hasTimeMapsArg = Array.isArray(timeMapsOrNow);
  const timeMaps = hasTimeMapsArg ? timeMapsOrNow : [];
  const now = hasTimeMapsArg ? nowOrHorizonEnd : timeMapsOrNow;
  const horizonEnd = hasTimeMapsArg ? horizonEndOrOptions : nowOrHorizonEnd;
  const options = hasTimeMapsArg ? optionsMaybe || {} : horizonEndOrOptions || {};
  const timeMapById = resolveTimeMapById(timeMaps);
  const windows = [];
  tasks.forEach((task) => {
    if (!task?.id) {return;}
    const overrides = normalizeTimeMapOverrides(task.timeMapOverrides, { availabilityOnly: true });
    Object.entries(overrides).forEach(([timeMapId, override]) => {
      const sourceTimeMap = timeMapById.get(String(timeMapId)) || {};
      const overrideWindows = buildWindows(
        [{ ...sourceTimeMap, id: timeMapId, rules: override.rules }],
        now,
        horizonEnd,
        { ...options, allowHolidayFallback: false }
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

function removeBlockFromSortedSlots(slots, block) {
  const remaining = [];
  const blockStart = block.start.getTime();
  const blockEnd = block.end.getTime();
  for (let index = 0; index < slots.length; index += 1) {
    const slot = slots[index];
    const slotStart = slot.start.getTime();
    if (blockEnd <= slotStart) {
      return remaining.concat(slots.slice(index));
    }
    const slotEnd = slot.end.getTime();
    if (blockStart >= slotEnd) {
      remaining.push(slot);
      continue;
    }
    if (blockStart > slotStart) {
      remaining.push({ ...slot, end: new Date(blockStart) });
    }
    if (blockEnd < slotEnd) {
      remaining.push({ ...slot, start: new Date(blockEnd) });
    }
  }
  return remaining;
}

export function removeBlockFromSlots(slots, block, { sorted = false } = {}) {
  if (sorted) {
    return removeBlockFromSortedSlots(slots, block);
  }
  const remaining = [];
  const blockStart = block.start.getTime();
  const blockEnd = block.end.getTime();
  let previousStart = null;
  let slotsAreSorted = true;
  slots.forEach((slot) => {
    const slotStart = slot.start.getTime();
    const slotEnd = slot.end.getTime();
    if (previousStart !== null && slotStart < previousStart) {
      slotsAreSorted = false;
    }
    previousStart = slotStart;
    if (blockStart >= slotEnd || blockEnd <= slotStart) {
      remaining.push(slot);
      return;
    }
    if (blockStart > slotStart) {
      remaining.push({ ...slot, end: new Date(blockStart) });
    }
    if (blockEnd < slotEnd) {
      remaining.push({ ...slot, start: new Date(blockEnd) });
    }
  });
  return slotsAreSorted ? remaining : remaining.sort(compareStarts);
}

function doesReplacementKeepSlotsSorted(slots, index, segments) {
  let previousStart = index > 0 ? slots[index - 1].start : null;
  for (const segment of segments) {
    if (previousStart && segment.start < previousStart) {
      return false;
    }
    previousStart = segment.start;
  }
  const nextSlot = slots[index + 1];
  return !previousStart || !nextSlot || nextSlot.start >= previousStart;
}

export function replaceSlotAndRemovePlacement(slots, index, segments, placement) {
  const nextSlots = [...slots.slice(0, index), ...segments, ...slots.slice(index + 1)];
  return removeBlockFromSlots(nextSlots, placement, {
    sorted: doesReplacementKeepSlotsSorted(slots, index, segments)
  });
}

function compareStarts(a, b) {
  return a.start.getTime() - b.start.getTime();
}

function sortByStartIfNeeded(entries) {
  let previousStart = entries[0]?.start.getTime();
  for (let index = 1; index < entries.length; index += 1) {
    const start = entries[index].start.getTime();
    if (start < previousStart) {
      return [...entries].sort(compareStarts);
    }
    previousStart = start;
  }
  return entries;
}

export function subtractBusy(windows, busy) {
  const sortedWindows = sortByStartIfNeeded(windows);
  const sortedBusy = sortByStartIfNeeded(busy);
  let free = [];
  let firstRelevantBusyIndex = 0;

  sortedWindows.forEach((window) => {
    const windowStart = window.start.getTime();
    const windowEnd = window.end.getTime();
    while (
      firstRelevantBusyIndex < sortedBusy.length &&
      sortedBusy[firstRelevantBusyIndex].end.getTime() <= windowStart
    ) {
      firstRelevantBusyIndex += 1;
    }

    let cursor = windowStart;
    let busyIndex = firstRelevantBusyIndex;
    while (busyIndex < sortedBusy.length) {
      const block = sortedBusy[busyIndex];
      const blockStart = block.start.getTime();
      if (blockStart >= windowEnd) {
        break;
      }
      const blockEnd = block.end.getTime();
      if (blockEnd <= cursor) {
        busyIndex += 1;
        continue;
      }
      if (blockStart > cursor) {
        free.push({ ...window, start: new Date(cursor), end: new Date(blockStart) });
      }
      if (blockEnd > cursor) {
        cursor = blockEnd;
      }
      if (cursor >= windowEnd) {
        break;
      }
      busyIndex += 1;
    }

    if (cursor < windowEnd) {
      free.push({ ...window, start: new Date(cursor), end: new Date(windowEnd) });
    }
  });
  return free;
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
  return new Set(Object.keys(normalizeTimeMapOverrides(task?.timeMapOverrides, { availabilityOnly: true })));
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
  if (placements.length === 1) {
    return removeBlockFromSlots(slots, placements[0]);
  }
  return subtractBusy(slots, placements);
}
