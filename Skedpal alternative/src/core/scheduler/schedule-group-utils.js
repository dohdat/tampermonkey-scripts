import { TASK_SCHEDULE_GROUP_MODE_SAME_DAY, TWO } from "../../constants.js";
import { getLocalDateKey } from "./date-utils.js";

function getScheduleGroupId(task) {
  return String(task?.scheduleGroupId || "").trim();
}

function getCandidateKey(task) {
  return task?.occurrenceId || task?.id || "";
}

function getEffectiveScheduleGroupId(task, scheduleGroupPlanKeyByCandidateKey) {
  const candidateKey = getCandidateKey(task);
  return scheduleGroupPlanKeyByCandidateKey?.get?.(candidateKey) || getScheduleGroupId(task);
}

function shouldUseScheduleGroupPreference(task) {
  const groupId = getScheduleGroupId(task);
  if (!groupId) {return false;}
  const mode = task?.scheduleGroupMode || TASK_SCHEDULE_GROUP_MODE_SAME_DAY;
  return mode === TASK_SCHEDULE_GROUP_MODE_SAME_DAY;
}

function shouldUseScheduleGroupPlan(task, scheduleGroupPlanKeyByCandidateKey) {
  if (!shouldUseScheduleGroupPreference(task)) {return false;}
  if (!scheduleGroupPlanKeyByCandidateKey) {return true;}
  return scheduleGroupPlanKeyByCandidateKey.has(getCandidateKey(task));
}

function isSequentialCandidate(task, sequentialInfoById) {
  const info = sequentialInfoById?.get?.(task?.id);
  return Boolean(info?.groupId);
}

function getFirstPlacementDateKey(result) {
  const firstPlacement = Array.isArray(result?.placements) ? result.placements[0] : null;
  return firstPlacement ? getLocalDateKey(firstPlacement.start) : "";
}

function recordScheduleGroupDate(task, result, scheduleGroupDateById, scheduleGroupPlanKeyByCandidateKey) {
  if (!result?.success || !shouldUseScheduleGroupPlan(task, scheduleGroupPlanKeyByCandidateKey)) {return;}
  const groupId = getEffectiveScheduleGroupId(task, scheduleGroupPlanKeyByCandidateKey);
  if (scheduleGroupDateById.has(groupId)) {return;}
  const dateKey = getFirstPlacementDateKey(result);
  if (dateKey) {
    scheduleGroupDateById.set(groupId, dateKey);
  }
}

function getSlotsForScheduleGroupDate(slots, dateKey) {
  if (!dateKey) {return [];}
  return slots.filter((slot) => getLocalDateKey(slot?.start) === dateKey);
}

function getDateKeysFromSlots(slots) {
  return [...new Set(slots.map((slot) => getLocalDateKey(slot?.start)).filter(Boolean))];
}

function getTaskDurationMs(task) {
  const durationMs = Number(task?.durationMs);
  return Number.isFinite(durationMs) && durationMs > 0 ? durationMs : 0;
}

function isValidDate(value) {
  return value instanceof Date && !Number.isNaN(value.getTime());
}

function dateAfter(value, comparison) {
  return isValidDate(value) && value > comparison;
}

function dateBefore(value, comparison) {
  return isValidDate(value) && value < comparison;
}

function sumDurationsBefore(group, index) {
  return group.slice(0, index).reduce((total, task) => total + getTaskDurationMs(task), 0);
}

function sumDurationsThrough(group, index) {
  return sumDurationsBefore(group, index) + getTaskDurationMs(group[index]);
}

function dateMatches(date, dateKey) {
  return date instanceof Date && !Number.isNaN(date.getTime()) && getLocalDateKey(date) === dateKey;
}

function groupScheduleCandidates(candidates, sequentialInfoById, scheduleGroupPlanKeyByCandidateKey) {
  const groups = new Map();
  (Array.isArray(candidates) ? candidates : []).forEach((candidate) => {
    if (!shouldUseScheduleGroupPlan(candidate, scheduleGroupPlanKeyByCandidateKey)) {return;}
    if (isSequentialCandidate(candidate, sequentialInfoById)) {return;}
    const groupId = getEffectiveScheduleGroupId(candidate, scheduleGroupPlanKeyByCandidateKey);
    if (!groups.has(groupId)) {
      groups.set(groupId, []);
    }
    groups.get(groupId).push(candidate);
  });
  return groups;
}

function buildGroupStartCandidates(group, dateSlots, dateKey, now) {
  const starts = new Set();
  dateSlots.forEach((slot) => {
    if (dateMatches(slot?.start, dateKey)) {starts.add(slot.start.getTime());}
    const latestStart = slot?.end?.getTime?.() - sumDurationsBefore(group, group.length);
    if (Number.isFinite(latestStart)) {starts.add(latestStart);}
  });
  if (dateMatches(now, dateKey)) {starts.add(now.getTime());}
  group.forEach((task, index) => {
    const beforeMs = sumDurationsBefore(group, index);
    const throughMs = sumDurationsThrough(group, index);
    if (dateMatches(task?.startFrom, dateKey)) {starts.add(task.startFrom.getTime() - beforeMs);}
    if (dateMatches(task?.deadline, dateKey)) {starts.add(task.deadline.getTime() - throughMs);}
  });
  return [...starts].filter(Number.isFinite).sort((a, b) => a - b);
}

function getSlotsContainingInterval(slots, start, end) {
  return slots.filter((slot) => (
    slot?.start?.getTime?.() <= start.getTime() &&
    slot?.end?.getTime?.() >= end.getTime()
  ));
}

function placementMatchesInterval(result, start, end) {
  const placement = result?.placements?.[0];
  return Boolean(
    result?.success &&
    result.placements.length === 1 &&
    placement?.start?.getTime?.() === start.getTime() &&
    placement?.end?.getTime?.() === end.getTime()
  );
}

function canPlaceTaskAtExactTime(candidate, trialSlots, expectedStart, context) {
  const durationMs = getTaskDurationMs(candidate);
  if (!durationMs) {return null;}
  const expectedEnd = new Date(expectedStart.getTime() + durationMs);
  if (
    expectedStart < context.now ||
    dateAfter(candidate.startFrom, expectedStart) ||
    dateBefore(candidate.deadline, expectedEnd)
  ) {
    return null;
  }
  const availableSlots = context.getAvailableSlotsForTask(trialSlots, context.busy, candidate);
  const exactSlots = getSlotsContainingInterval(availableSlots, expectedStart, expectedEnd);
  const result = context.placeTaskInSlots(
    { ...candidate, startFrom: expectedStart },
    exactSlots,
    context.now,
    { requireSingleBlock: true }
  );
  return placementMatchesInterval(result, expectedStart, expectedEnd) ? result : null;
}

function tryPlaceGroupConsecutively(group, dateSlots, startMs, context) {
  let trialSlots = dateSlots;
  let nextStart = new Date(startMs);
  for (const candidate of group) {
    const result = canPlaceTaskAtExactTime(candidate, trialSlots, nextStart, context);
    if (!result) {return null;}
    trialSlots = context.applyPlacementsToSlots(trialSlots, result.placements);
    nextStart = result.placements[0].end;
  }
  return { start: new Date(startMs) };
}

function findConsecutiveGroupPlanOnDate(group, dateSlots, dateKey, context) {
  const startCandidates = buildGroupStartCandidates(group, dateSlots, dateKey, context.now);
  const startMs = startCandidates.find((candidateStartMs) => (
    tryPlaceGroupConsecutively(group, dateSlots, candidateStartMs, context)
  ));
  return Number.isFinite(startMs) ? { dateKey, start: new Date(startMs) } : null;
}

export function buildScheduleGroupPlanMap(candidates, slots, context = {}) {
  const {
    sequentialInfoById,
    busy = [],
    now,
    placeTaskInSlots,
    getAvailableSlotsForTask,
    applyPlacementsToSlots
  } = context;
  const scheduleGroupPlanKeyByCandidateKey = context.scheduleGroupPlanKeyByCandidateKey || null;
  if (
    typeof placeTaskInSlots !== "function" ||
    typeof getAvailableSlotsForTask !== "function" ||
    typeof applyPlacementsToSlots !== "function"
  ) {
    return new Map();
  }
  const dateKeys = getDateKeysFromSlots(Array.isArray(slots) ? slots : []);
  const groupPlans = new Map();
  groupScheduleCandidates(candidates, sequentialInfoById, scheduleGroupPlanKeyByCandidateKey).forEach((group, groupId) => {
    if (group.length < TWO) {return;}
    const plan = dateKeys.map((key) => (
      findConsecutiveGroupPlanOnDate(group, getSlotsForScheduleGroupDate(slots, key), key, {
        busy,
        now,
        placeTaskInSlots,
        getAvailableSlotsForTask,
        applyPlacementsToSlots
      })
    )).find(Boolean);
    if (plan) {
      groupPlans.set(groupId, { ...plan, candidates: group });
    }
  });
  return groupPlans;
}

export function buildScheduleGroupDateMap(candidates, slots, context = {}) {
  const groupDates = new Map();
  buildScheduleGroupPlanMap(candidates, slots, context).forEach((plan, groupId) => {
    groupDates.set(groupId, plan.dateKey);
  });
  return groupDates;
}

function placeTaskFromGroupPlan(task, freeSlots, now, options, plan, nextStartById, groupId, placeTaskInSlots) {
  const expectedStart = nextStartById.get(groupId) || plan.start;
  const durationMs = getTaskDurationMs(task);
  const expectedEnd = durationMs ? new Date(expectedStart.getTime() + durationMs) : null;
  if (
    !expectedEnd ||
    dateAfter(task.startFrom, expectedStart) ||
    dateBefore(task.deadline, expectedEnd)
  ) {return null;}
  const exactSlots = getSlotsContainingInterval(freeSlots, expectedStart, expectedEnd);
  const result = placeTaskInSlots(
    { ...task, startFrom: expectedStart },
    exactSlots,
    now,
    { ...options, requireSingleBlock: true }
  );
  if (!placementMatchesInterval(result, expectedStart, expectedEnd)) {return null;}
  nextStartById.set(groupId, expectedEnd);
  return result;
}

function isFirstGroupPlanCandidate(task, plan) {
  const candidates = Array.isArray(plan?.candidates) ? plan.candidates : [];
  if (!candidates.length) {return false;}
  return getCandidateKey(candidates[0]) === getCandidateKey(task);
}

function findDynamicGroupPlan(task, groupId, allSlots, now, plan, context) {
  if (!isFirstGroupPlanCandidate(task, plan)) {return null;}
  if (!Array.isArray(allSlots) || !allSlots.length) {return null;}
  const candidates = Array.isArray(plan?.candidates) ? plan.candidates : [];
  const dynamicPlans = buildScheduleGroupPlanMap(candidates, allSlots, {
    ...context,
    now
  });
  return dynamicPlans.get(groupId) || null;
}

function placeExistingGroupPlan(task, preferredSlots, now, options, plan, state) {
  if (!plan) {return null;}
  return placeTaskFromGroupPlan(
    task,
    preferredSlots,
    now,
    options,
    plan,
    state.nextStartById,
    state.groupId,
    state.placeTaskInSlots
  );
}

function placeScheduleGroupTaskInSingleBlock(task, slots, now, options, placeTaskInSlots) {
  return placeTaskInSlots(task, slots, now, { ...options, requireSingleBlock: true });
}

function placeDynamicGroupPlan(task, freeSlots, now, options, plan, state) {
  if (!plan || state.nextStartById.has(state.groupId)) {return null;}
  const dynamicPlan = findDynamicGroupPlan(
    task,
    state.groupId,
    options.allSlots,
    now,
    plan,
    {
      ...state.context,
      placeTaskInSlots: state.placeTaskInSlots,
      busy: options.busy || state.context.busy || []
    }
  );
  if (!dynamicPlan) {return null;}
  state.scheduleGroupPlanById.set(state.groupId, dynamicPlan);
  state.scheduleGroupDateById.set(state.groupId, dynamicPlan.dateKey);
  return placeExistingGroupPlan(
    task,
    getSlotsForScheduleGroupDate(freeSlots, dynamicPlan.dateKey),
    now,
    options,
    dynamicPlan,
    state
  );
}

function replaceScheduleGroupPlan(state, dynamicPlan) {
  state.scheduleGroupPlanById.set(state.groupId, dynamicPlan);
  state.scheduleGroupDateById.set(state.groupId, dynamicPlan.dateKey);
}

function resolveCurrentGroupPlan(task, now, options, plan, state) {
  if (!plan) {return null;}
  if (!isFirstGroupPlanCandidate(task, plan) || !Array.isArray(options.allSlots) || !options.allSlots.length) {
    return plan;
  }
  const dynamicPlan = findDynamicGroupPlan(
    task,
    state.groupId,
    options.allSlots,
    now,
    plan,
    {
      ...state.context,
      placeTaskInSlots: state.placeTaskInSlots,
      busy: options.busy || state.context.busy || []
    }
  );
  if (!dynamicPlan) {return null;}
  replaceScheduleGroupPlan(state, dynamicPlan);
  return dynamicPlan;
}

function placeCurrentGroupPlan(task, freeSlots, preferredSlots, now, options, plan, state) {
  const currentPlan = resolveCurrentGroupPlan(task, now, options, plan, state);
  if (!currentPlan) {return null;}
  const currentSlots = currentPlan === plan ? preferredSlots : getSlotsForScheduleGroupDate(freeSlots, currentPlan.dateKey);
  return placeExistingGroupPlan(task, currentSlots, now, options, currentPlan, state);
}

function buildFailedPlacementResult() {
  return { success: false, placements: [] };
}

function shouldRequireConsecutiveGroupPlan(task, scheduleGroupPlanKeyByCandidateKey) {
  return Boolean(scheduleGroupPlanKeyByCandidateKey?.has?.(getCandidateKey(task)));
}

function buildScheduleGroupPlacementState({
  context,
  groupId,
  nextStartById,
  placeTaskInSlots,
  scheduleGroupDateById,
  scheduleGroupPlanById
}) {
  return { context, groupId, nextStartById, placeTaskInSlots, scheduleGroupDateById, scheduleGroupPlanById };
}

function placeTaskOnPreferredScheduleGroupDate({
  task,
  freeSlots,
  now,
  options,
  plan,
  state,
  preferredSlots,
  requiresConsecutiveGroupPlan,
  scheduleGroupDateById,
  scheduleGroupPlanKeyByCandidateKey
}) {
  if (!preferredSlots.length) {return null;}
  const planResult = placeCurrentGroupPlan(task, freeSlots, preferredSlots, now, options, plan, state) ||
    placeDynamicGroupPlan(task, freeSlots, now, options, plan, state);
  if (requiresConsecutiveGroupPlan && !planResult?.success) {
    return buildFailedPlacementResult();
  }
  const preferredResult = planResult || placeScheduleGroupTaskInSingleBlock(
    task,
    preferredSlots,
    now,
    options,
    state.placeTaskInSlots
  );
  if (!preferredResult.success) {return null;}
  recordScheduleGroupDate(task, preferredResult, scheduleGroupDateById, scheduleGroupPlanKeyByCandidateKey);
  return preferredResult;
}

function placeScheduleGroupTaskWithPreference({
  task,
  freeSlots,
  now,
  options,
  state,
  plan,
  requiresConsecutiveGroupPlan,
  scheduleGroupDateById,
  scheduleGroupPlanKeyByCandidateKey
}) {
  if (requiresConsecutiveGroupPlan && !plan) {
    return buildFailedPlacementResult();
  }
  const preferredDateKey = scheduleGroupDateById.get(state.groupId) || "";
  const preferredResult = placeTaskOnPreferredScheduleGroupDate({
    task,
    freeSlots,
    now,
    options,
    plan,
    state,
    preferredSlots: getSlotsForScheduleGroupDate(freeSlots, preferredDateKey),
    requiresConsecutiveGroupPlan,
    scheduleGroupDateById,
    scheduleGroupPlanKeyByCandidateKey
  });
  if (preferredResult) {return preferredResult;}
  if (requiresConsecutiveGroupPlan) {
    return buildFailedPlacementResult();
  }
  const result = placeScheduleGroupTaskInSingleBlock(task, freeSlots, now, options, state.placeTaskInSlots);
  recordScheduleGroupDate(task, result, scheduleGroupDateById, scheduleGroupPlanKeyByCandidateKey);
  return result;
}

export function buildScheduleGroupPlacementFn(
  placeTaskInSlots,
  scheduleGroupDateById,
  scheduleGroupPlanById = new Map(),
  context = {}
) {
  const nextStartById = new Map();
  return (task, freeSlots, now, options = {}) => {
    const scheduleGroupPlanKeyByCandidateKey = context.scheduleGroupPlanKeyByCandidateKey || null;
    if (!shouldUseScheduleGroupPreference(task)) {
      return placeTaskInSlots(task, freeSlots, now, options);
    }
    if (!shouldUseScheduleGroupPlan(task, scheduleGroupPlanKeyByCandidateKey)) {
      return placeScheduleGroupTaskInSingleBlock(task, freeSlots, now, options, placeTaskInSlots);
    }
    const groupId = getEffectiveScheduleGroupId(task, scheduleGroupPlanKeyByCandidateKey);
    const requiresConsecutiveGroupPlan = shouldRequireConsecutiveGroupPlan(task, scheduleGroupPlanKeyByCandidateKey);
    const plan = scheduleGroupPlanById.get(groupId) || null;
    const state = buildScheduleGroupPlacementState({
      context,
      groupId,
      nextStartById,
      placeTaskInSlots,
      scheduleGroupDateById,
      scheduleGroupPlanById
    });
    return placeScheduleGroupTaskWithPreference({
      task,
      freeSlots,
      now,
      options,
      state,
      plan,
      requiresConsecutiveGroupPlan,
      scheduleGroupDateById,
      scheduleGroupPlanKeyByCandidateKey
    });
  };
}
