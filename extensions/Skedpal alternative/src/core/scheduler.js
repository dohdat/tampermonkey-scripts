import {
  addDays,
  endOfDay,
  getWeekdayOffsetFromWeekStart,
  startOfDay,
  startOfWeek
} from "./scheduler/date-utils.js";
import {
  getOccurrenceEntries,
  buildOccurrenceId,
  getPinnedOneOffOccurrenceId,
  getUpcomingOccurrences
} from "./scheduler/occurrences.js";
import { hasTaskSpecificCalendarAvailability, normalizeTask } from "./scheduler/task-utils.js?v=0.1.38";
import { applyRemainingDurationToCandidate } from "./partial-completion.js";
import {
  resolveSequentialCompletionEntries
} from "./scheduler/sequential-repeat-utils.js";
import { buildSchedulerSequentialContext } from "./scheduler/sequential-context.js";
import { applyCandidateHierarchyRank, buildCandidateHierarchyRank, compareCandidateOrder } from "./scheduler/candidate-order-utils.js?v=0.1.51";
import {
  applyPlacementsToSlots,
  buildSchedulingWindows,
  getAvailableSlotsForTask,
  replaceSlotAndRemovePlacement,
  subtractBusy
} from "./scheduler/slots-utils.js?v=0.1.38";
import { buildPinnedSchedulingState } from "./scheduler/pinned-utils.js";
import { buildFilteredPinnedInputs } from "./scheduler/pinned-filter-utils.js";
import { runSchedulingLoop } from "./scheduler/schedule-loop.js?v=0.1.38";
import {
  addPlacementZoneUsage,
  addPlacementsZoneUsage,
  buildZoneSchedulingContext,
  cloneZoneUsage,
  getZoneRemainingMs
} from "./scheduler/zone-utils.js";
import {
  buildSchedulingDisabledTaskIdSet
} from "./scheduler/subsection-scheduling-utils.js";
import {
  DEFAULT_TASK_MIN_BLOCK_MIN,
  INDEX_NOT_FOUND,
  MS_PER_DAY,
  MS_PER_MINUTE,
  THREE
} from "../constants.js";
import {
  buildCompletedOccurrenceStore,
  isOccurrenceCompleted
} from "./scheduler/completion-utils.js";
import { buildScheduleGroupSchedulingState } from "./scheduler/schedule-group-week-utils.js?v=0.1.51";
import {
  buildTaskBusyWithMinimumGap,
  resolveCompletedMinimumGapStart,
  resolveWeeklyMinimumGapMs
} from "./scheduler/weekly-repeat-gap-utils.js";
import { isTaskInactive } from "./task-state.js";
import { placeTaskWithTimeMapFallback, resolvePlacementNextSlots } from "./scheduler/placement-slot-state.js";

export { getUpcomingOccurrences };

function clampDayInMonth(year, monthIndex, day) {
  const lastDay = new Date(year, monthIndex + 1, 0).getDate();
  return Math.min(lastDay, Math.max(1, day));
}

function parseDateParts(value) {
  if (!value) {return null;}
  if (typeof value === "string") {
    const [datePart] = value.split("T");
    const parts = datePart.split("-").map((part) => Number(part));
    if (parts.length === THREE && parts.every((part) => Number.isFinite(part))) {
      const [, month, day] = parts;
      return { monthIndex: month - 1, day };
    }
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {return null;}
  return { monthIndex: date.getMonth(), day: date.getDate() };
}

function isMonthDayAfter(start, end) {
  if (!start || !end) {return false;}
  if (start.monthIndex !== end.monthIndex) {
    return start.monthIndex > end.monthIndex;
  }
  return start.day > end.day;
}

function resolveOccurrenceStart(repeat, deadline) {
  if (repeat?.unit === "month" && repeat.monthlyMode === "range") {
    const startDay = repeat.monthlyRangeStart || deadline.getDate();
    const endDay = repeat.monthlyRangeEnd || startDay;
    const startBase = new Date(
      deadline.getFullYear(),
      deadline.getMonth() - (endDay < startDay ? 1 : 0),
      1
    );
    const safeDay = clampDayInMonth(startBase.getFullYear(), startBase.getMonth(), startDay);
    return startOfDay(new Date(startBase.getFullYear(), startBase.getMonth(), safeDay));
  }
  if (repeat?.unit === "year" && repeat.yearlyRangeStartDate) {
    const rangeStartParts = parseDateParts(repeat.yearlyRangeStartDate);
    if (rangeStartParts) {
      const rangeEndParts = parseDateParts(repeat.yearlyRangeEndDate);
      const wrapsYear = isMonthDayAfter(rangeStartParts, rangeEndParts);
      const startYear = wrapsYear ? deadline.getFullYear() - 1 : deadline.getFullYear();
      const safeDay = clampDayInMonth(startYear, rangeStartParts.monthIndex, rangeStartParts.day);
      return startOfDay(new Date(startYear, rangeStartParts.monthIndex, safeDay));
    }
  }
  return startOfDay(deadline);
}

function getWeeklyAnyDays(repeat, occurrenceDate) {
  if (Array.isArray(repeat?.weeklyDays) && repeat.weeklyDays.length) {
    const days = repeat.weeklyDays
      .map((day) => Number(day))
      .filter((day) => Number.isFinite(day));
    return days.length ? days : [occurrenceDate.getDay()];
  }
  return [occurrenceDate.getDay()];
}

function clampDeadlineToRepeatEnd(deadline, repeat) {
  if (repeat?.end?.type !== "on" || !repeat?.end?.date) {
    return deadline;
  }
  const endDate = new Date(repeat.end.date);
  if (Number.isNaN(endDate.getTime())) {
    return deadline;
  }
  const limit = endOfDay(endDate);
  return limit < deadline ? limit : deadline;
}

function clampDeadlineToHorizon(deadline, horizonEnd) {
  if (!horizonEnd || deadline <= horizonEnd) {
    return deadline;
  }
  return horizonEnd;
}

function resolveWeeklyAnyDeadline(repeat, occurrenceDate, horizonEnd) {
  if (repeat?.unit === "day" && repeat?.dayMode === "completion") {
    const deadline = clampDeadlineToRepeatEnd(horizonEnd, repeat);
    return deadline < occurrenceDate ? occurrenceDate : deadline;
  }
  if (!repeat || repeat.unit !== "week" || repeat.weeklyMode !== "any") {
    return occurrenceDate;
  }
  const days = getWeeklyAnyDays(repeat, occurrenceDate);
  const deadlineDay = days.reduce(
    (latest, day) =>
      getWeekdayOffsetFromWeekStart(day) > getWeekdayOffsetFromWeekStart(latest) ? day : latest,
    days[0]
  );
  const weekStart = startOfWeek(occurrenceDate);
  const candidate = addDays(weekStart, getWeekdayOffsetFromWeekStart(deadlineDay));
  let deadline = endOfDay(candidate);
  deadline = clampDeadlineToRepeatEnd(deadline, repeat);
  deadline = clampDeadlineToHorizon(deadline, horizonEnd);
  if (deadline < occurrenceDate) {
    return occurrenceDate;
  }
  return deadline;
}

function computeRepeatWindowDays(start, end) {
  if (!start || !end) {return 0;}
  const diff = end.getTime() - start.getTime();
  if (!Number.isFinite(diff) || diff <= 0) {return 0;}
  return Math.ceil(diff / MS_PER_DAY);
}

const SCHEDULING_STEP_MS = DEFAULT_TASK_MIN_BLOCK_MIN * MS_PER_MINUTE;

function alignStartToSchedulingStep(startMs) {
  if (!Number.isFinite(startMs) || !Number.isFinite(SCHEDULING_STEP_MS) || SCHEDULING_STEP_MS <= 0) {
    return startMs;
  }
  return Math.ceil(startMs / SCHEDULING_STEP_MS) * SCHEDULING_STEP_MS;
}

function isOverdueCandidate(isRepeating, occurrenceStart, occurrenceDate, now) {
  if (!(now instanceof Date) || Number.isNaN(now.getTime())) {return false;}
  const comparisonDate = isRepeating ? occurrenceStart : occurrenceDate;
  return comparisonDate instanceof Date && !Number.isNaN(comparisonDate.getTime()) && comparisonDate < now;
}

function buildCandidateOccurrenceId(task, normalized, entry, index) {
  return buildOccurrenceId(
    normalized.id || normalized.taskId || task.id,
    entry.date,
    index,
    entry.occurrenceIndex,
    entry.sourceKey
  );
}

function resolveCandidateOccurrenceStart(repeat, entry, isRepeating) {
  return entry.occurrenceStart || (isRepeating ? resolveOccurrenceStart(repeat, entry.date) : null);
}

function resolveCandidateDeadline(repeat, entry, horizonEnd) {
  return entry.previousTimeMapDay ? startOfDay(entry.date) : resolveWeeklyAnyDeadline(repeat, entry.date, horizonEnd);
}

function buildScheduleCandidate({
  task,
  normalized,
  completedOccurrences,
  entry,
  occurrenceId,
  now,
  horizonEnd,
  hasExplicitDeadline,
  hierarchyRank
}) {
  const occurrenceDate = entry.date;
  if (isOccurrenceCompleted(completedOccurrences, occurrenceDate, normalized.repeat, occurrenceId)) {
    return null;
  }
  const isRepeating = normalized.repeat && normalized.repeat.type !== "none";
  const occurrenceStart = resolveCandidateOccurrenceStart(normalized.repeat, entry, isRepeating);
  const schedulingDeadline = resolveCandidateDeadline(isRepeating ? normalized.repeat : null, entry, horizonEnd);
  const minimumGapMs = resolveWeeklyMinimumGapMs(normalized.repeat);
  const completedMinimumGapStart = resolveCompletedMinimumGapStart({ ...normalized, minimumGapMs });
  const earliestStart = new Date(Math.max(
    now.getTime(),
    normalized.startFrom.getTime(),
    occurrenceStart ? occurrenceStart.getTime() : 0,
    completedMinimumGapStart ? completedMinimumGapStart.getTime() : 0
  ));
  const candidate = {
    ...normalized,
    hasExplicitDeadline: hasExplicitDeadline || Boolean(entry.sourceKey),
    fixedCalendarPrepEnd: Boolean(entry.fixedEnd),
    previousTimeMapDay: entry.previousTimeMapDay,
    isOverdue: isOverdueCandidate(isRepeating, occurrenceStart, occurrenceDate, now),
    isRepeating,
    repeatWindowDays: isRepeating ? computeRepeatWindowDays(occurrenceStart || earliestStart, schedulingDeadline) : 0,
    minimumGapMs,
    occurrenceCycleStart: entry.cycleStart || null,
    occurrenceId,
    deadline: schedulingDeadline,
    startFrom: earliestStart
  };
  return applyCandidateHierarchyRank(
    applyRemainingDurationToCandidate(task, candidate, occurrenceId, occurrenceDate),
    hierarchyRank
  );
}

function buildScheduleCandidates(tasks, now, horizonEnd, options = {}) {
  const pinnedTaskIds = options.pinnedTaskIds || new Set();
  const previousSequentialTaskById = options.previousSequentialTaskById || new Map();
  const schedulingDisabledTaskIds = options.schedulingDisabledTaskIds || new Set();
  const hierarchyRank = options.hierarchyRank || {};
  const ignored = new Set(), immediatelyUnscheduled = new Set();
  const parentIds = new Set(
    tasks
      .filter((task) => task.subtaskParentId && !isTaskInactive(task))
      .map((task) => task.subtaskParentId)
  );
  const candidates = [];
  tasks
    .filter((task) => !isTaskInactive(task))
    .forEach((task) => {
      if (parentIds.has(task.id)) {return;}
      if (schedulingDisabledTaskIds.has(task.id)) {ignored.add(task.id); return;}
      if (pinnedTaskIds.has(task.id)) {return;}
      const normalized = normalizeTask(task, now, horizonEnd);
      const occurrenceEntries = getOccurrenceEntries(task, now, horizonEnd, tasks, options.timeMapContext);
      const completedOccurrences = buildCompletedOccurrenceStore(task.completedOccurrences);
      if (!occurrenceEntries || occurrenceEntries.length === 0) {
        if (normalized.deadline < now) {
          immediatelyUnscheduled.add(task.id);
        } else {
          ignored.add(task.id);
        }
        return;
      }
      const hasExplicitDeadline = Boolean(task.deadline);
      const effectiveEntries = resolveSequentialCompletionEntries({
        task,
        occurrenceEntries,
        previousSequentialTaskById,
        now,
        horizonEnd
      });
      const pinnedOccurrenceId = getPinnedOneOffOccurrenceId(task, tasks, options.pinnedByTaskId);
      effectiveEntries.forEach((entry, index) => {
        const occurrenceId = pinnedOccurrenceId || buildCandidateOccurrenceId(task, normalized, entry, index);
        const candidate = buildScheduleCandidate({
          task, normalized, completedOccurrences, entry, occurrenceId, now, horizonEnd, hasExplicitDeadline, hierarchyRank
        });
        if (candidate) {candidates.push(candidate);}
      });
    });

  const sorted = candidates.sort(compareCandidateOrder);

  return { sorted, ignored, immediatelyUnscheduled };
}

function buildSlotSegments(slot, slotStartMs, slotEndLimitMs, chunkMs, deadlineMs) {
  const before =
    slot.start.getTime() < slotStartMs ? [{ ...slot, end: new Date(slotStartMs) }] : [];
  const afterFirst =
    slotStartMs + chunkMs < slotEndLimitMs
      ? [
          {
            ...slot,
            start: new Date(slotStartMs + chunkMs),
            end: new Date(slotEndLimitMs)
          }
        ]
      : [];
  const afterDeadline =
    deadlineMs < slot.end.getTime()
      ? [{ ...slot, start: new Date(deadlineMs), end: slot.end }]
      : [];
  return [...before, ...afterFirst, ...afterDeadline];
}

function getZoneLimitedAvailableMs(task, slotStartMs, availableMs, options = {}) {
  if (!options.zoneById || !options.zoneUsage) {return availableMs;}
  const remainingMs = getZoneRemainingMs(
    task,
    new Date(slotStartMs),
    options.zoneById,
    options.zoneUsage
  );
  return Math.min(availableMs, remainingMs);
}

function placeTaskInSingleSlot(task, freeSlots, now, options = {}) {
  let slots = [...freeSlots];
  const deadlineMs = task.deadline.getTime();
  for (let i = 0; i < slots.length; i += 1) {
    const slot = slots[i];
    if (!task.timeMapIds.includes(slot.timeMapId)) {continue;}
    const rawStartMs = Math.max(slot.start.getTime(), now.getTime(), task.startFrom.getTime());
    const slotStartMs = task.fixedCalendarPrepEnd ? deadlineMs - task.durationMs : alignStartToSchedulingStep(rawStartMs);
    if (slotStartMs < rawStartMs) {continue;}
    const slotEndLimitMs = Math.min(slot.end.getTime(), deadlineMs);
    const availableMs = slotEndLimitMs - slotStartMs;
    const cappedAvailableMs = getZoneLimitedAvailableMs(task, slotStartMs, availableMs, options);
    if (cappedAvailableMs < task.durationMs) {continue;}
    const placement = {
      taskId: task.id,
      occurrenceId: task.occurrenceId,
      timeMapId: slot.timeMapId,
      timeMapMode: slot.timeMapMode,
      start: new Date(slotStartMs),
      end: new Date(slotStartMs + task.durationMs)
    };
    const segments = buildSlotSegments(
      slot,
      slotStartMs,
      Math.min(slot.end.getTime(), deadlineMs),
      task.durationMs,
      deadlineMs
    );
    slots = replaceSlotAndRemovePlacement(slots, i, segments, placement);
    return {
      success: true,
      placements: [placement],
      nextSlots: slots,
      nextSlotsSource: freeSlots,
      nextZoneUsage: options.zoneUsage
        ? addPlacementsZoneUsage(options.zoneUsage, task, [placement], options.zoneById)
        : null
    };
  }
  return { success: false, placements: [], nextSlots: freeSlots };
}

function placeTaskInMultipleSlots(task, freeSlots, now, options = {}) {
  let remaining = task.durationMs;
  const placements = [];
  let slots = [...freeSlots];
  const zoneUsage = options.zoneUsage ? cloneZoneUsage(options.zoneUsage) : null;
  const deadlineMs = task.deadline.getTime();
  const minRequired = Math.min(task.minBlockMs, task.durationMs);

  for (let i = 0; i < slots.length && remaining > 0; i += 1) {
    const slot = slots[i];
    if (!task.timeMapIds.includes(slot.timeMapId)) {continue;}
    const rawStartMs = Math.max(slot.start.getTime(), now.getTime(), task.startFrom.getTime());
    const slotStartMs = alignStartToSchedulingStep(rawStartMs);
    const slotEndLimitMs = Math.min(slot.end.getTime(), deadlineMs);
    if (slotEndLimitMs - slotStartMs < minRequired) {continue;}

    const effectiveMin = Math.min(task.minBlockMs, remaining);
    const availableMs = slotEndLimitMs - slotStartMs;
    const cappedAvailableMs = getZoneLimitedAvailableMs(
      task,
      slotStartMs,
      availableMs,
      zoneUsage ? { ...options, zoneUsage } : options
    );
    if (cappedAvailableMs < effectiveMin) {continue;}

    const chunkMs = Math.min(remaining, cappedAvailableMs);
    const placement = {
      taskId: task.id,
      occurrenceId: task.occurrenceId,
      timeMapId: slot.timeMapId,
      timeMapMode: slot.timeMapMode,
      start: new Date(slotStartMs),
      end: new Date(slotStartMs + chunkMs)
    };
    placements.push(placement);
    remaining -= chunkMs;
    if (zoneUsage) {
      addPlacementZoneUsage(zoneUsage, task, placement, options.zoneById);
    }

    const segments = buildSlotSegments(
      slot,
      slotStartMs,
      Math.min(slot.end.getTime(), deadlineMs),
      chunkMs,
      deadlineMs
    );
    slots = replaceSlotAndRemovePlacement(slots, i, segments, placement);
    i = INDEX_NOT_FOUND; // restart scan with updated slots
  }

  if (remaining > 0) {
    return { success: false, placements: [], nextSlots: freeSlots };
  }
  return {
    success: true,
    placements,
    nextSlots: slots,
    nextSlotsSource: freeSlots,
    nextZoneUsage: zoneUsage
  };
}

function attemptPlaceTaskInSlots(task, freeSlots, now, options = {}) {
  const requireSingleBlock = options.requireSingleBlock || task.fixedCalendarPrepEnd;
  if (requireSingleBlock) {
    return placeTaskInSingleSlot(task, freeSlots, now, options);
  }
  return placeTaskInMultipleSlots(task, freeSlots, now, options);
}

function placeTaskInSlots(task, freeSlots, now, options = {}) {
  return placeTaskWithTimeMapFallback(task, freeSlots,
    (slots) => attemptPlaceTaskInSlots(task, slots, now, options));
}

function isSequentialBlocked(state, mode) {
  return state.failed || (mode === "sequential-single" && state.scheduledOne);
}

function buildSequentialState(current, mode, result) {
  const nextState = { ...current };
  if (result.success) {
    const lastEnd = result.placements.reduce(
      (latest, placement) => (placement.end > latest ? placement.end : latest),
      result.placements[0].end
    );
    nextState.lastEnd = lastEnd;
    nextState.failed = false;
    if (mode === "sequential-single") {
      nextState.scheduledOne = true;
    }
  } else {
    nextState.failed = true;
  }
  return nextState;
}

function handleSequentialTask(task, state) {
  const { parentState, slots, now, busy, sequentialInfoById, zoneById, zoneUsage } = state;
  const placeTaskInSlotsFn = state.placeTaskInSlots || placeTaskInSlots;
  const info = sequentialInfoById.get(task.id);
  const ancestors = info?.ancestors || [];
  if (!ancestors.length) {return null;}
  const stateEntries = ancestors.map((ancestor) => {
    const current = parentState.get(ancestor.id) || {
      failed: false,
      lastEnd: null,
      scheduledOne: false
    };
    return { ancestor, current };
  });
  const blockedEntry = stateEntries.find(({ ancestor, current }) =>
    isSequentialBlocked(current, ancestor.mode)
  );
  if (blockedEntry) {
    return {
      handled: true,
      success: false,
      blocked: true,
      placements: [],
      nextSlots: slots,
      nextStates: stateEntries.map(({ ancestor, current }) => ({
        ancestorId: ancestor.id,
        state: current
      }))
    };
  }
  let startFrom = task.startFrom;
  stateEntries.forEach(({ current }) => {
    if (current.lastEnd) {
      startFrom = new Date(Math.max(startFrom.getTime(), current.lastEnd.getTime()));
    }
  });
  const candidate = { ...task, startFrom };
  const effectiveBusy = state.buildTaskBusy
    ? state.buildTaskBusy(candidate, busy, state.scheduledPlacements)
    : busy;
  const availableSlots = getAvailableSlotsForTask(slots, effectiveBusy, candidate);
  const requireSingleBlock = stateEntries.some(
    ({ ancestor }) => ancestor.mode === "sequential-single"
  );
  const result = placeTaskInSlotsFn(candidate, availableSlots, now, {
    requireSingleBlock,
    allSlots: slots,
    busy: effectiveBusy,
    zoneById,
    zoneUsage
  });
  const nextSlots = resolvePlacementNextSlots(result, slots, applyPlacementsToSlots);
  const nextStates = stateEntries.map(({ ancestor, current }) => ({
    ancestorId: ancestor.id,
    state: buildSequentialState(current, ancestor.mode, result)
  }));
  return {
    handled: true,
    success: result.success,
    blocked: false,
    placements: result.placements,
    nextSlots,
    nextZoneUsage: result.nextZoneUsage || zoneUsage || null,
    nextStates
  };
}

export function scheduleTasks({
  tasks,
  timeMaps,
  busy,
  schedulingHorizonDays,
  now = new Date(),
  settings = {},
  pinnedPlacements = [],
  pinnedTaskIds = [],
  pinnedOccurrenceIds = []
}) {
  const horizonEnd = endOfDay(addDays(now, schedulingHorizonDays));
  const schedulingDisabledTaskIds = buildSchedulingDisabledTaskIdSet(tasks, settings);
  const filteredPinned = buildFilteredPinnedInputs({
    tasks, pinnedPlacements, pinnedOccurrenceIds, pinnedTaskIds, schedulingDisabledTaskIds
  });
  const { filteredPlacements, filteredOccurrenceIds, filteredTaskIds } = filteredPinned;
  const windows = buildSchedulingWindows(tasks, timeMaps, now, horizonEnd, settings);
  const freeSlots = subtractBusy(windows, busy);
  const requiresTaskSpecificCalendarAvailability = hasTaskSpecificCalendarAvailability(tasks);
  const initialSlots = requiresTaskSpecificCalendarAvailability ? windows : freeSlots;
  const effectiveBusy = requiresTaskSpecificCalendarAvailability ? busy : [];
  const pinnedState = buildPinnedSchedulingState({
    pinnedPlacements: filteredPlacements,
    pinnedOccurrenceIds: filteredOccurrenceIds,
    pinnedTaskIds: filteredTaskIds,
    windows: initialSlots
  });
  const zoneContext = buildZoneSchedulingContext(settings, tasks, pinnedState.scheduled), hierarchyRank = buildCandidateHierarchyRank(settings);
  const { sequentialInfoById, previousSequentialTaskById } = buildSchedulerSequentialContext(tasks, settings);
  const { sorted: candidates, ignored, immediatelyUnscheduled } = buildScheduleCandidates(
    tasks,
    now,
    horizonEnd,
    {
      pinnedTaskIds: pinnedState.pinnedTaskIdSet,
      pinnedByTaskId: pinnedState.pinnedByTaskId,
      schedulingDisabledTaskIds,
      previousSequentialTaskById,
      hierarchyRank,
      timeMapContext: { timeMaps, holidayDates: settings.holidayDates }
    }
  );

  const { groupedPlaceTaskInSlots, sortedCandidates } = buildScheduleGroupSchedulingState({
    candidates,
    pinnedState,
    sequentialInfoById,
    busy: effectiveBusy,
    now,
    initialUnscheduled: immediatelyUnscheduled,
    handleSequentialTask,
    placeTaskInSlots,
    getAvailableSlotsForTask,
    applyPlacementsToSlots, buildSequentialState,
    buildTaskBusy: buildTaskBusyWithMinimumGap,
    scheduleGroupWindowDays: settings.scheduleGroupWindowDays
  });
  const { scheduled, unscheduled, deferred, ignored: loopIgnored } = runSchedulingLoop({
    sortedCandidates,
    slots: pinnedState.slots,
    now,
    busy: effectiveBusy,
    sequentialInfoById,
    pinnedState,
    initialUnscheduled: immediatelyUnscheduled,
    handleSequentialTask,
    placeTaskInSlots: groupedPlaceTaskInSlots,
    getAvailableSlotsForTask,
    applyPlacementsToSlots,
    buildSequentialState,
    buildTaskBusy: buildTaskBusyWithMinimumGap,
    zoneContext
  });

  return {
    scheduled, unscheduled: Array.from(unscheduled),
    ignored: [...new Set([...ignored, ...loopIgnored])],
    deferred: Array.from(deferred),
    freeSlotsCount: freeSlots.length
  };
}
