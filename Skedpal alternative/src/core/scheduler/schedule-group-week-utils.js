import {
  DEFAULT_SCHEDULE_GROUP_WINDOW_DAYS,
  MS_PER_DAY,
  SCHEDULE_GROUP_WINDOW_DAYS_MAX,
  SCHEDULE_GROUP_WINDOW_DAYS_MIN,
  TASK_SCHEDULE_GROUP_MODE_SAME_DAY,
  TWO
} from "../../constants.js";
import { getLocalDateKey, startOfDay } from "./date-utils.js";
import { sortCandidates } from "./candidate-order-utils.js?v=0.1.49";
import { runSchedulingLoop } from "./schedule-loop.js?v=0.1.38";
import {
  buildScheduleGroupPlanMap,
  buildScheduleGroupPlacementFn
} from "./schedule-group-utils.js?v=0.1.49";

function getCandidateKey(candidate) {
  return candidate?.occurrenceId || candidate?.id || "";
}

function getScheduleGroupId(candidate) {
  return String(candidate?.scheduleGroupId || "").trim();
}

function shouldUseNaturalScheduleGroup(candidate) {
  const groupId = getScheduleGroupId(candidate);
  if (!groupId) {return false;}
  const mode = candidate?.scheduleGroupMode || TASK_SCHEDULE_GROUP_MODE_SAME_DAY;
  return mode === TASK_SCHEDULE_GROUP_MODE_SAME_DAY;
}

function normalizeScheduleGroupWindowDays(value) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) {return DEFAULT_SCHEDULE_GROUP_WINDOW_DAYS;}
  return Math.min(
    SCHEDULE_GROUP_WINDOW_DAYS_MAX,
    Math.max(SCHEDULE_GROUP_WINDOW_DAYS_MIN, Math.round(parsed))
  );
}

function getPlacementStartByCandidateKey(placements) {
  const placementStartByKey = new Map();
  placements.forEach((placement) => {
    const key = placement?.occurrenceId || placement?.taskId || "";
    if (!key || placementStartByKey.has(key)) {return;}
    if (!(placement.start instanceof Date) || Number.isNaN(placement.start.getTime())) {return;}
    placementStartByKey.set(key, startOfDay(placement.start));
  });
  return placementStartByKey;
}

function isWithinScheduleGroupWindow(candidateStart, windowStart, windowDays) {
  const diffDays = Math.floor((candidateStart.getTime() - windowStart.getTime()) / MS_PER_DAY);
  return diffDays >= 0 && diffDays < windowDays;
}

function assignRecurringPlanKeys(entries, groupId, planKeyByCandidateKey) {
  const entriesByDate = new Map();
  entries.forEach((entry) => {
    const dateKey = getLocalDateKey(entry.placementStart);
    if (!dateKey) {return;}
    if (!entriesByDate.has(dateKey)) {
      entriesByDate.set(dateKey, []);
    }
    entriesByDate.get(dateKey).push(entry);
  });
  entriesByDate.forEach((dateEntries, dateKey) => {
    if (dateEntries.length < TWO) {return;}
    const planKey = `${groupId}::${dateKey}::recurring`;
    dateEntries.forEach((entry) => {
      planKeyByCandidateKey.set(entry.candidateKey, planKey);
    });
  });
}

function assignWindowPlanKeys(entries, groupId, windowDays, planKeyByCandidateKey) {
  const sorted = entries
    .slice()
    .sort((a, b) => a.placementStart.getTime() - b.placementStart.getTime());
  let windowStart = null;
  let windowEntries = [];
  const flushWindow = () => {
    if (windowEntries.length < TWO || !windowStart) {return;}
    const groupWindowKey = `${groupId}::${getLocalDateKey(windowStart)}::${windowDays}`;
    windowEntries.forEach((entry) => {
      planKeyByCandidateKey.set(entry.candidateKey, groupWindowKey);
    });
  };
  sorted.forEach((entry) => {
    if (!windowStart || !isWithinScheduleGroupWindow(entry.placementStart, windowStart, windowDays)) {
      flushWindow();
      windowStart = entry.placementStart;
      windowEntries = [entry];
      return;
    }
    windowEntries.push(entry);
  });
  flushWindow();
}

function isCompletionBasedDailyRepeat(candidate) {
  const repeat = candidate?.repeat;
  return repeat?.unit === "day" && repeat.dayMode === "completion";
}

function getCompletionBasedGroupWindowStart(candidate) {
  if (!isCompletionBasedDailyRepeat(candidate)) {return null;}
  const start = candidate?.startFrom;
  if (!(start instanceof Date) || Number.isNaN(start.getTime())) {return null;}
  return startOfDay(start);
}

function buildScheduleGroupPlanKeyMap(
  candidates,
  naturalScheduled,
  scheduleGroupWindowDays
) {
  const windowDays = normalizeScheduleGroupWindowDays(scheduleGroupWindowDays);
  const placementStartByKey = getPlacementStartByCandidateKey(naturalScheduled);
  const candidatesByGroup = new Map();
  candidates.forEach((candidate) => {
    if (!shouldUseNaturalScheduleGroup(candidate)) {return;}
    const candidateKey = getCandidateKey(candidate);
    const placementStart = getCompletionBasedGroupWindowStart(candidate) ||
      placementStartByKey.get(candidateKey);
    if (!placementStart) {return;}
    const groupId = getScheduleGroupId(candidate);
    if (!candidatesByGroup.has(groupId)) {
      candidatesByGroup.set(groupId, []);
    }
    candidatesByGroup.get(groupId).push({ candidate, candidateKey, placementStart });
  });
  const planKeyByCandidateKey = new Map();
  candidatesByGroup.forEach((entries, groupId) => {
    if (entries.every((entry) => isCompletionBasedDailyRepeat(entry.candidate))) {
      assignWindowPlanKeys(entries, groupId, windowDays, planKeyByCandidateKey);
      return;
    }
    if (entries.some((entry) => entry.candidate?.isRepeating)) {
      assignRecurringPlanKeys(entries, groupId, planKeyByCandidateKey);
      return;
    }
    assignWindowPlanKeys(entries, groupId, windowDays, planKeyByCandidateKey);
  });
  return planKeyByCandidateKey;
}

export function buildNaturalScheduleGroupPlanKeyMap({
  candidates,
  pinnedState,
  sequentialInfoById,
  busy,
  now,
  initialUnscheduled,
  handleSequentialTask,
  placeTaskInSlots,
  getAvailableSlotsForTask,
  applyPlacementsToSlots,
  buildSequentialState,
  buildTaskBusy,
  scheduleGroupWindowDays
}) {
  const naturalOrder = sortCandidates(candidates, sequentialInfoById, {
    disableScheduleGroupOrdering: true
  });
  const { scheduled } = runSchedulingLoop({
    sortedCandidates: naturalOrder,
    slots: pinnedState.slots,
    now,
    busy,
    sequentialInfoById,
    pinnedState,
    initialUnscheduled,
    handleSequentialTask,
    placeTaskInSlots,
    getAvailableSlotsForTask,
    applyPlacementsToSlots,
    buildSequentialState,
    buildTaskBusy
  });
  return buildScheduleGroupPlanKeyMap(
    candidates,
    scheduled,
    scheduleGroupWindowDays
  );
}

function buildScheduleGroupDates({
  sortedCandidates,
  pinnedState,
  context,
  placeTaskInSlots,
  getAvailableSlotsForTask,
  applyPlacementsToSlots
}) {
  const scheduleGroupPlanById = buildScheduleGroupPlanMap(
    sortedCandidates,
    pinnedState.slots,
    {
      ...context,
      placeTaskInSlots,
      getAvailableSlotsForTask,
      applyPlacementsToSlots
    }
  );
  const scheduleGroupDateById = new Map([...scheduleGroupPlanById].map(([groupId, plan]) => [groupId, plan.dateKey]));
  return { scheduleGroupDateById, scheduleGroupPlanById };
}

export function buildScheduleGroupSchedulingState({
  candidates,
  pinnedState,
  sequentialInfoById,
  busy,
  now,
  initialUnscheduled,
  handleSequentialTask,
  placeTaskInSlots,
  getAvailableSlotsForTask,
  applyPlacementsToSlots,
  buildSequentialState,
  buildTaskBusy,
  scheduleGroupWindowDays
}) {
  const scheduleGroupPlanKeyByCandidateKey = buildNaturalScheduleGroupPlanKeyMap({
    candidates,
    pinnedState,
    sequentialInfoById,
    busy,
    now,
    initialUnscheduled,
    handleSequentialTask,
    placeTaskInSlots,
    getAvailableSlotsForTask,
    applyPlacementsToSlots,
    buildSequentialState,
    buildTaskBusy,
    scheduleGroupWindowDays
  });
  const sortedCandidates = sortCandidates(candidates, sequentialInfoById, {
    scheduleGroupPlanKeyByCandidateKey
  });
  const context = { sequentialInfoById, busy, now, scheduleGroupPlanKeyByCandidateKey };
  const { scheduleGroupDateById, scheduleGroupPlanById } = buildScheduleGroupDates({
    sortedCandidates,
    pinnedState,
    context,
    placeTaskInSlots,
    getAvailableSlotsForTask,
    applyPlacementsToSlots
  });
  const groupedPlaceTaskInSlots = buildScheduleGroupPlacementFn(
    placeTaskInSlots,
    scheduleGroupDateById,
    scheduleGroupPlanById,
    { ...context, getAvailableSlotsForTask, applyPlacementsToSlots }
  );
  return { groupedPlaceTaskInSlots, sortedCandidates };
}
