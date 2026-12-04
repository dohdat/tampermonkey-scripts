import {
  INDEX_NOT_FOUND,
  MINUTES_PER_HOUR,
  TASK_SCHEDULE_GROUP_MODE_SAME_DAY
} from "../../constants.js";
import { compareSequentialIndex } from "./sequential-utils.js";

function compareNumeric(aValue, bValue) {
  if (aValue < bValue) {return INDEX_NOT_FOUND;}
  if (aValue > bValue) {return 1;}
  return 0;
}

function parseOrderValue(value) {
  if (value === null || value === undefined) {return Number.NaN;}
  if (typeof value === "string" && value.trim() === "") {return Number.NaN;}
  const numeric = Number(value);
  return Number.isFinite(numeric) ? numeric : Number.NaN;
}

function resolveOrderValue(value) {
  const numeric = parseOrderValue(value);
  return Number.isFinite(numeric) ? numeric : Number.MAX_SAFE_INTEGER;
}

function resolveRankValue(value) {
  const numeric = parseOrderValue(value);
  return Number.isFinite(numeric) ? numeric : Number.MAX_SAFE_INTEGER;
}

function buildSubsectionChildrenIndex(subsections = []) {
  const childrenByParent = new Map();
  (Array.isArray(subsections) ? subsections : []).forEach((subsection) => {
    const parentId = subsection?.parentId || "";
    if (!childrenByParent.has(parentId)) {
      childrenByParent.set(parentId, []);
    }
    childrenByParent.get(parentId).push(subsection);
  });
  return childrenByParent;
}

function rankSubsectionChildren(childrenByParent, sectionId, parentId, rankState) {
  const children = childrenByParent.get(parentId || "") || [];
  children.forEach((subsection) => {
    if (!subsection?.id || rankState.seen.has(subsection.id)) {return;}
    rankState.seen.add(subsection.id);
    rankState.ranks.set(`${sectionId}:${subsection.id}`, rankState.nextRank);
    rankState.nextRank += 1;
    rankSubsectionChildren(childrenByParent, sectionId, subsection.id, rankState);
  });
}

export function buildCandidateHierarchyRank(settings = {}) {
  const sectionRank = new Map();
  const subsectionRank = new Map();
  (Array.isArray(settings?.sections) ? settings.sections : []).forEach((section, index) => {
    if (!section?.id) {return;}
    sectionRank.set(section.id, index);
  });
  Object.entries(settings?.subsections || {}).forEach(([sectionId, subsections]) => {
    const rankState = {
      nextRank: 0,
      ranks: subsectionRank,
      seen: new Set()
    };
    rankSubsectionChildren(
      buildSubsectionChildrenIndex(subsections),
      sectionId,
      "",
      rankState
    );
  });
  return { sectionRank, subsectionRank };
}

export function applyCandidateHierarchyRank(candidate, hierarchyRank = {}) {
  if (!candidate) {return candidate;}
  return {
    ...candidate,
    sectionOrderRank: hierarchyRank.sectionRank?.get(candidate.section || ""),
    subsectionOrderRank: hierarchyRank.subsectionRank?.get(`${candidate.section || ""}:${candidate.subsection || ""}`)
  };
}

function isDailyRequiredRepeat(candidate) {
  if (!candidate?.isRepeating || candidate?.repeat?.unit !== "day") {return false;}
  const interval = Number(candidate.repeat.interval) || 1;
  return interval <= 1;
}

function isWeeklyAllRequiredRepeat(candidate) {
  if (!candidate?.isRepeating || candidate?.repeat?.unit !== "week") {return false;}
  if (candidate.repeat.weeklyMode !== "all") {return false;}
  const interval = Number(candidate.repeat.interval) || 1;
  const days = Array.isArray(candidate.repeat.weeklyDays) ? candidate.repeat.weeklyDays : [];
  return interval <= 1 && days.length > 0;
}

function hasProtectedScheduleConstraint(candidate) {
  return Boolean(
    candidate?.hasExplicitDeadline ||
    isDailyRequiredRepeat(candidate) ||
    isWeeklyAllRequiredRepeat(candidate)
  );
}

function parseTimeMinutes(value) {
  const [hours, minutes] = String(value).split(":").map(Number);
  return hours * MINUTES_PER_HOUR + minutes;
}

function getTaskTimeMapOverrideMinutes(candidate) {
  let total = 0;
  Object.values(candidate?.timeMapOverrides || {}).forEach((override) => {
    if (override?.contentOnly === true) {return;}
    (Array.isArray(override?.rules) ? override.rules : []).forEach((rule) => {
      const start = parseTimeMinutes(rule?.startTime);
      const end = parseTimeMinutes(rule?.endTime);
      total += end - start;
    });
  });
  return total || Number.POSITIVE_INFINITY;
}

function compareConstrainedAvailability(a, b) {
  return compareNumeric(getTaskTimeMapOverrideMinutes(a), getTaskTimeMapOverrideMinutes(b));
}

function compareProtectedDeadline(a, b) {
  if (!hasProtectedScheduleConstraint(a) || !hasProtectedScheduleConstraint(b)) {
    return 0;
  }
  return compareNumeric(a.deadline, b.deadline);
}

export function compareCandidateOrder(a, b) {
  const comparisons = [
    // Calendar prep with a fixed end has one usable slot. Reserve it before movable work.
    () => compareNumeric(Number(Boolean(b.fixedCalendarPrepEnd)), Number(Boolean(a.fixedCalendarPrepEnd))),
    // A task-specific TimeMap is a hard availability constraint. Keep work
    // with less usable time ahead of flexible, movable work.
    () => compareConstrainedAvailability(a, b),
    () => compareNumeric(
      Number(hasProtectedScheduleConstraint(b)),
      Number(hasProtectedScheduleConstraint(a))
    ),
    () => compareProtectedDeadline(a, b),
    () => compareNumeric(b.priority, a.priority),
    () => compareNumeric(Number(Boolean(b.isOverdue)), Number(Boolean(a.isOverdue))),
    () => compareNumeric(
      Number(!(a.hasExplicitDeadline || a.isRepeating)),
      Number(!(b.hasExplicitDeadline || b.isRepeating))
    ),
    () => compareNumeric(a.deadline, b.deadline),
    () => compareNumeric(a.startFrom, b.startFrom),
    () => compareNumeric(resolveRankValue(a.sectionOrderRank), resolveRankValue(b.sectionOrderRank)),
    () => compareNumeric(resolveRankValue(a.subsectionOrderRank), resolveRankValue(b.subsectionOrderRank)),
    () => compareNumeric(resolveOrderValue(a.order), resolveOrderValue(b.order)),
    () => (a.section || "").localeCompare(b.section || ""),
    () => (a.subsection || "").localeCompare(b.subsection || ""),
    () => (a.title || "").localeCompare(b.title || "")
  ];
  for (const compare of comparisons) {
    const result = compare();
    if (result !== 0) {return result;}
  }
  return 0;
}

function compareSequentialGroupEntries(a, b) {
  const aCycle = a.candidate?.occurrenceCycleStart;
  const bCycle = b.candidate?.occurrenceCycleStart;
  if (aCycle instanceof Date && bCycle instanceof Date) {
    const cycleComparison = compareNumeric(aCycle.getTime(), bCycle.getTime());
    if (cycleComparison !== 0) {
      return cycleComparison;
    }
  }
  const indexComparison = compareSequentialIndex(a.flatIndex, b.flatIndex);
  if (indexComparison !== 0) {
    return indexComparison;
  }
  return compareCandidateOrder(a.candidate, b.candidate);
}

function applySequentialCandidateOrdering(sortedCandidates, sequentialInfoById) {
  const groups = new Map();
  sortedCandidates.forEach((candidate) => {
    const info = sequentialInfoById.get(candidate.id);
    if (!info?.groupId || !Number.isFinite(info.flatIndex)) {return;}
    if (!groups.has(info.groupId)) {
      groups.set(info.groupId, []);
    }
    groups.get(info.groupId).push({ candidate, flatIndex: info.flatIndex });
  });
  groups.forEach((group, groupId) => {
    group.sort(compareSequentialGroupEntries);
    groups.set(groupId, {
      queue: group.map((entry) => entry.candidate),
      cursor: 0
    });
  });
  const ordered = [...sortedCandidates];
  ordered.forEach((candidate, index) => {
    const info = sequentialInfoById.get(candidate.id);
    if (!info?.groupId || !Number.isFinite(info.flatIndex)) {return;}
    const group = groups.get(info.groupId);
    if (!group) {return;}
    const replacement = group.queue[group.cursor];
    if (!replacement) {return;}
    ordered[index] = replacement;
    group.cursor += 1;
  });
  return ordered;
}

function getScheduleGroupId(candidate) {
  return String(candidate?.scheduleGroupId || "").trim();
}

function getCandidateKey(candidate) {
  return candidate?.occurrenceId || candidate?.id || "";
}

function getEffectiveScheduleGroupId(candidate, scheduleGroupPlanKeyByCandidateKey) {
  const candidateKey = getCandidateKey(candidate);
  return scheduleGroupPlanKeyByCandidateKey?.get?.(candidateKey) || getScheduleGroupId(candidate);
}

function shouldClusterScheduleGroupCandidate(candidate, scheduleGroupPlanKeyByCandidateKey) {
  const groupId = getScheduleGroupId(candidate);
  if (!groupId) {return false;}
  if (scheduleGroupPlanKeyByCandidateKey && !scheduleGroupPlanKeyByCandidateKey.has(getCandidateKey(candidate))) {
    return false;
  }
  const mode = candidate?.scheduleGroupMode || TASK_SCHEDULE_GROUP_MODE_SAME_DAY;
  return mode === TASK_SCHEDULE_GROUP_MODE_SAME_DAY;
}

function isPlannedScheduleGroupCandidate(candidate, scheduleGroupPlanKeyByCandidateKey) {
  return Boolean(scheduleGroupPlanKeyByCandidateKey?.has(getCandidateKey(candidate)));
}

function canMoveScheduleGroupEntryAheadOfInterveningCandidates(
  entry,
  entryIndex,
  anchorIndex,
  groupId,
  sortedCandidates,
  scheduleGroupPlanKeyByCandidateKey
) {
  if (isPlannedScheduleGroupCandidate(entry, scheduleGroupPlanKeyByCandidateKey)) {
    return true;
  }
  for (let index = anchorIndex + 1; index < entryIndex; index += 1) {
    const interveningCandidate = sortedCandidates[index];
    if (getEffectiveScheduleGroupId(interveningCandidate, scheduleGroupPlanKeyByCandidateKey) === groupId) {
      continue;
    }
    if (getTaskTimeMapOverrideMinutes(interveningCandidate) < getTaskTimeMapOverrideMinutes(entry)) {
      return false;
    }
  }
  return true;
}

function applyScheduleGroupCandidateOrdering(sortedCandidates, options = {}) {
  if (options.disableScheduleGroupOrdering) {
    return sortedCandidates;
  }
  const { scheduleGroupPlanKeyByCandidateKey } = options;
  const emittedGroupIds = new Set();
  const emittedOccurrenceIds = new Set();
  const ordered = [];
  sortedCandidates.forEach((candidate, anchorIndex) => {
    const candidateKey = getCandidateKey(candidate);
    if (emittedOccurrenceIds.has(candidateKey)) {return;}
    if (!shouldClusterScheduleGroupCandidate(candidate, scheduleGroupPlanKeyByCandidateKey)) {
      ordered.push(candidate);
      emittedOccurrenceIds.add(candidateKey);
      return;
    }
    const groupId = getEffectiveScheduleGroupId(candidate, scheduleGroupPlanKeyByCandidateKey);
    if (emittedGroupIds.has(groupId)) {
      ordered.push(candidate);
      emittedOccurrenceIds.add(candidateKey);
      return;
    }
    sortedCandidates.forEach((entry, entryIndex) => {
      const entryKey = getCandidateKey(entry);
      if (emittedOccurrenceIds.has(entryKey)) {return;}
      if (getEffectiveScheduleGroupId(entry, scheduleGroupPlanKeyByCandidateKey) !== groupId) {return;}
      if (!shouldClusterScheduleGroupCandidate(entry, scheduleGroupPlanKeyByCandidateKey)) {return;}
      if (!canMoveScheduleGroupEntryAheadOfInterveningCandidates(
        entry,
        entryIndex,
        anchorIndex,
        groupId,
        sortedCandidates,
        scheduleGroupPlanKeyByCandidateKey
      )) {return;}
      ordered.push(entry);
      emittedOccurrenceIds.add(entryKey);
    });
    emittedGroupIds.add(groupId);
  });
  return ordered;
}

export function sortCandidates(candidates, sequentialInfoById, options = {}) {
  const baseOrder = [...candidates].sort(compareCandidateOrder);
  const sequentialOrder = applySequentialCandidateOrdering(baseOrder, sequentialInfoById);
  return applyScheduleGroupCandidateOrdering(sequentialOrder, options);
}
