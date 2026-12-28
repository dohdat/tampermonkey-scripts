import { DEFAULT_SCHEDULING_HORIZON_DAYS } from "../../data/db.js";
import { getUpcomingOccurrences } from "../../core/scheduler.js";
import { addDays, endOfDay, startOfDay } from "../../core/scheduler/date-utils.js";
import { getOccurrenceEntries } from "../../core/scheduler/occurrences.js";
import { CALENDAR_REPEAT_IMMEDIATE_MODE, CALENDAR_REPEAT_UNIT } from "../../core/constants.js";
import { getLocalDateKey } from "../../core/scheduler/date-utils.js";
import { resolveOccurrenceDueDate } from "../../background/schedule-helpers.js";
import {
  TASK_REPEAT_NONE,
  TASK_STATUS_UNSCHEDULED,
  SUBSECTION_HOLD_UNTIL_RELEASE,
  UPCOMING_OCCURRENCE_LOOKAHEAD_DAYS,
  ICON_BUTTON_VARIANT_DEFAULT,
  LAST_SECTION_DELETE_BLOCKED_MESSAGE,
  dragHandleIconSvg
} from "../constants.js";
import { isOccurrenceWithinHorizon } from "./occurrence-horizon.js";
import { findScheduledOccurrenceMatches } from "./occurrence-instance-matches.js";
import {
  hasTaskTimeMapRuleOnDate,
  normalizeHolidayDateSet
} from "./task-timemap-day-availability.js";
import {
  buildSequentialSingleNextChildMap,
  isSequentialSingleBlocked
} from "../report-sequential.js";
import { buildIconButton } from "../icon-button.js";

export function getFocusedTaskCardId(taskList) {
  const focused = taskList.ownerDocument?.activeElement;
  return focused?.dataset?.testSkedpal === "task-card" && taskList.contains(focused)
    ? focused.dataset.taskId
    : "";
}

export function restoreTaskCardFocus(taskList, taskId) {
  const doc = taskList.ownerDocument;
  if (!taskId || doc.activeElement !== doc.body) {return;}
  const card = [...taskList.querySelectorAll('[data-test-skedpal="task-card"]')]
    .find((row) => row.dataset.taskId === taskId);
  card?.focus({ preventScroll: true });
}

export function buildParentMap(tasks) {
  return tasks.reduce((map, task) => {
    if (task.subtaskParentId) {
      map.set(task.id, task.subtaskParentId);
    }
    return map;
  }, new Map());
}

export function buildTaskDepthGetter(parentById) {
  const depthMemo = new Map();
  const getTaskDepthById = (taskId) => {
    if (!taskId) {return 0;}
    if (depthMemo.has(taskId)) {return depthMemo.get(taskId);}
    const parentId = parentById.get(taskId);
    if (!parentId) {
      depthMemo.set(taskId, 0);
      return 0;
    }
    const depth = getTaskDepthById(parentId) + 1;
    depthMemo.set(taskId, depth);
    return depth;
  };
  return getTaskDepthById;
}

export function buildCollapsedAncestorChecker(parentById, collapsedTasks) {
  const collapsedAncestorMemo = new Map();
  const hasCollapsedAncestor = (taskId) => {
    if (!taskId) {return false;}
    if (collapsedAncestorMemo.has(taskId)) {return collapsedAncestorMemo.get(taskId);}
    const parentId = parentById.get(taskId);
    if (!parentId) {
      collapsedAncestorMemo.set(taskId, false);
      return false;
    }
    if (collapsedTasks.has(parentId)) {
      collapsedAncestorMemo.set(taskId, true);
      return true;
    }
    const result = hasCollapsedAncestor(parentId);
    collapsedAncestorMemo.set(taskId, result);
    return result;
  };
  return hasCollapsedAncestor;
}

export function buildChildrenByParent(tasks) {
  return tasks.reduce((map, task) => {
    const pid = task.subtaskParentId || "";
    if (!pid) {return map;}
    if (!map.has(pid)) {map.set(pid, []);}
    map.get(pid).push(task);
    return map;
  }, new Map());
}

function parseOrderValue(value) {
  if (value === null || value === undefined) {return Number.NaN;}
  if (typeof value === "string" && value.trim() === "") {return Number.NaN;}
  const numeric = Number(value);
  return Number.isFinite(numeric) ? numeric : Number.NaN;
}

function buildTaskIndexMap(tasks) {
  return tasks.reduce((map, task, index) => {
    if (task?.id) {
      map.set(task.id, index);
    }
    return map;
  }, new Map());
}

function compareSiblingOrder(a, b, indexById) {
  const aOrder = parseOrderValue(a?.order);
  const bOrder = parseOrderValue(b?.order);
  const safeAOrder = Number.isFinite(aOrder) ? aOrder : Number.MAX_SAFE_INTEGER;
  const safeBOrder = Number.isFinite(bOrder) ? bOrder : Number.MAX_SAFE_INTEGER;
  if (safeAOrder !== safeBOrder) {
    return safeAOrder - safeBOrder;
  }
  const aTitle = a?.title || "";
  const bTitle = b?.title || "";
  if (aTitle !== bTitle) {
    return aTitle.localeCompare(bTitle);
  }
  return (indexById.get(a?.id) ?? Number.MAX_SAFE_INTEGER) - (indexById.get(b?.id) ?? Number.MAX_SAFE_INTEGER);
}

function buildFirstOccurrenceEntryMap(tasks, now, horizonEnd, tasksById) {
  const entriesById = new Map();
  tasks.forEach((task) => {
    if (!task?.repeat || task.repeat.type === TASK_REPEAT_NONE) {return;}
    if (!resolveSequentialSingleParent(task, tasksById)) {return;}
    const entries = getOccurrenceEntries(task, now, horizonEnd, tasks);
    if (entries.length) {
      entriesById.set(task.id, entries[0]);
    }
  });
  return entriesById;
}

function getOccurrenceCycleKey(entry) {
  return getLocalDateKey(entry?.cycleStart || entry?.date);
}

function resolveSequentialSingleParent(task, tasksById) {
  if (!task?.subtaskParentId) {return null;}
  const parentTask = tasksById.get(task.subtaskParentId);
  if (!parentTask || parentTask.subtaskScheduleMode !== "sequential-single") {
    return null;
  }
  return parentTask;
}

function buildOrderedSiblings(parentTask, childrenByParent, indexById) {
  const siblings = [...(childrenByParent.get(parentTask.id) || [])].sort((a, b) =>
    compareSiblingOrder(a, b, indexById)
  );
  return siblings;
}

function hasEarlierSiblingInSameCycle(task, siblings, taskCycleKey, firstEntryById) {
  const taskIndex = siblings.findIndex((sibling) => sibling.id === task.id);
  if (taskIndex <= 0) {return false;}
  for (let index = 0; index < taskIndex; index += 1) {
    const sibling = siblings[index];
    const siblingEntry = firstEntryById.get(sibling.id);
    if (!siblingEntry) {continue;}
    if (getOccurrenceCycleKey(siblingEntry) === taskCycleKey) {
      return true;
    }
  }
  return false;
}

function isDeferredSequentialSingleOccurrence(
  task,
  firstEntry,
  tasksById,
  childrenByParent,
  indexById,
  firstEntryById
) {
  if (!firstEntry) {return false;}
  const parentTask = resolveSequentialSingleParent(task, tasksById);
  if (!parentTask) {return false;}
  const taskCycleKey = getOccurrenceCycleKey(firstEntry);
  if (!taskCycleKey) {return false;}
  const siblings = buildOrderedSiblings(parentTask, childrenByParent, indexById);
  return hasEarlierSiblingInSameCycle(task, siblings, taskCycleKey, firstEntryById);
}

export function buildDurationCalculator(childrenByParent) {
  const durationMemo = new Map();
  const computeTotalDuration = (task) => {
    if (!task?.id) {return 0;}
    if (durationMemo.has(task.id)) {return durationMemo.get(task.id);}
    const children = childrenByParent.get(task.id) || [];
    if (children.length === 0) {
      const own = Number(task.durationMin) || 0;
      durationMemo.set(task.id, own);
      return own;
    }
    const total = children.reduce((sum, child) => sum + computeTotalDuration(child), 0);
    durationMemo.set(task.id, total);
    return total;
  };
  return computeTotalDuration;
}

function formatCollapsedSubsectionTaskCount(taskCount) {
  const count = Math.max(0, Number(taskCount) || 0);
  return `${count} task${count === 1 ? "" : "s"}`;
}

export function buildCollapsedSubsectionTaskCount(taskCount) {
  const count = Math.max(0, Number(taskCount) || 0);
  const countLabel = formatCollapsedSubsectionTaskCount(count);
  const countBadge = document.createElement("span");
  countBadge.className = "subsection-collapsed-task-count";
  countBadge.textContent = `(${count})`;
  countBadge.setAttribute("aria-label", countLabel);
  countBadge.setAttribute("data-skedpal-tooltip", `${countLabel} hidden in this collapsed subsection`);
  countBadge.setAttribute("data-test-skedpal", "subsection-collapsed-task-count");
  return countBadge;
}

export function countSubsectionTasks(subsectionId, sectionTasks, buildChildren) {
  const ownCount = sectionTasks.filter(
    (task) => (task.subsection || "") === subsectionId && !task.subtaskParentId
  ).length;
  return buildChildren(subsectionId).reduce(
    (total, child) => total + countSubsectionTasks(child.id, sectionTasks, buildChildren),
    ownCount
  );
}

export function buildFirstOccurrenceOutOfRangeMap(tasks, settings, candidateTasks = tasks) {
  const now = new Date();
  const horizonDays =
    Number(settings?.schedulingHorizonDays) || DEFAULT_SCHEDULING_HORIZON_DAYS;
  const horizonEnd = endOfDay(addDays(now, horizonDays));
  const outOfRangeById = new Map();
  candidateTasks.forEach((task) => {
    if (!task?.repeat || task.repeat.type === TASK_REPEAT_NONE) {return;}
    const occurrences = getUpcomingOccurrences(
      task,
      now,
      1,
      UPCOMING_OCCURRENCE_LOOKAHEAD_DAYS,
      tasks
    );
    if (!occurrences.length) {return;}
    if (!isOccurrenceWithinHorizon(task, occurrences[0].date, horizonEnd)) {
      outOfRangeById.set(task.id, true);
    }
  });
  return outOfRangeById;
}

export function buildFirstOccurrenceUnscheduledMap(
  tasks,
  settings,
  now = new Date(),
  timeMaps = []
) {
  return buildFirstOccurrenceUnscheduledMaps(tasks, settings, now, timeMaps).unscheduledById;
}

export function buildFirstOccurrenceUnscheduledMaps(
  tasks,
  settings,
  now = new Date(),
  timeMaps = [],
  candidateTasks = tasks
) {
  const horizonDays =
    Number(settings?.schedulingHorizonDays) || DEFAULT_SCHEDULING_HORIZON_DAYS;
  const horizonEnd = endOfDay(addDays(now, horizonDays));
  const occurrenceHorizonEnd = endOfDay(addDays(now, UPCOMING_OCCURRENCE_LOOKAHEAD_DAYS));
  const tasksById = new Map(tasks.map((task) => [task.id, task]));
  const childrenByParent = buildChildrenByParent(tasks);
  const indexById = buildTaskIndexMap(tasks);
  const firstEntryById = buildFirstOccurrenceEntryMap(tasks, now, occurrenceHorizonEnd, tasksById);
  const nextChildByParent = buildSequentialSingleNextChildMap(tasks, now);
  const holidayDateSet = normalizeHolidayDateSet(settings?.holidayDates);
  const unscheduledById = new Map();
  const unscheduledOccurrenceDateById = new Map();
  const context = {
    childrenByParent,
    firstEntryById,
    horizonEnd,
    indexById,
    nextChildByParent,
    now,
    tasks,
    timeMaps,
    tasksById,
    holidayDateSet,
    timeMapContext: timeMaps?.length && holidayDateSet.size
      ? { timeMaps, holidayDates: settings.holidayDates }
      : undefined
  };
  candidateTasks.forEach((task) => {
    const occurrenceDate = getFirstUnscheduledOccurrenceDate(task, context);
    if (occurrenceDate) {
      unscheduledById.set(task.id, true);
      unscheduledOccurrenceDateById.set(task.id, occurrenceDate);
    }
  });
  return { unscheduledById, unscheduledOccurrenceDateById };
}

function getFirstUnscheduledOccurrenceDate(task, context) {
  if (!isFirstOccurrenceCheckEligible(task, context.now)) {return null;}
  if (isSequentialSingleBlocked(task, context.nextChildByParent)) {return null;}
  const occurrences = getUpcomingOccurrences(
    task,
    context.now,
    UPCOMING_OCCURRENCE_LOOKAHEAD_DAYS,
    UPCOMING_OCCURRENCE_LOOKAHEAD_DAYS,
    context.tasks,
    context.timeMapContext
  );
  if (!occurrences.length) {return null;}
  const first = occurrences[0];
  if (!isOccurrenceWithinHorizon(task, first.date, context.horizonEnd)) {return null;}
  if (
    shouldDelayForUnavailableTimeMapDay(
      task,
      first.date,
      occurrences,
      context.timeMaps,
      context.holidayDateSet
    )
  ) {
    return null;
  }
  if (
    shouldDelayFirstOccurrenceUnscheduledWarning(
      task,
      first.date,
      context.now,
      context.horizonEnd
    )
  ) {
    return null;
  }
  if (isDeferredSequentialSingleOccurrence(
    task,
    context.firstEntryById.get(task.id),
    context.tasksById,
    context.childrenByParent,
    context.indexById,
    context.firstEntryById
  )) {
    return null;
  }
  const matchingInstances = findScheduledOccurrenceMatches(task, first.date, first.occurrenceId, {
    allowCompletionFallback: true
  });
  return matchingInstances.length ? null : first.date;
}

function shouldDelayForUnavailableTimeMapDay(
  task,
  firstDate,
  occurrences,
  timeMaps,
  holidayDateSet = new Set()
) {
  if (!Array.isArray(timeMaps) || !timeMaps.length) {return false;}
  if (task.repeat?.unit === CALENDAR_REPEAT_UNIT && task.repeat.timing !== CALENDAR_REPEAT_IMMEDIATE_MODE) {
    return false;
  }
  if (hasTaskTimeMapRuleOnDate(task, firstDate, timeMaps, holidayDateSet)) {return false;}
  return occurrences
    .slice(1)
    .some((occurrence) => hasTaskTimeMapRuleOnDate(
      task,
      occurrence.date,
      timeMaps,
      holidayDateSet
    ));
}

function isFirstOccurrenceCheckEligible(task, now) {
  if (!task?.id) {return false;}
  if (!task?.repeat || task.repeat.type === TASK_REPEAT_NONE) {return false;}
  if (!hasSchedulableFirstOccurrenceStatus(task)) {return false;}
  return !shouldDelayForFutureStartFrom(task, now);
}

function hasSchedulableFirstOccurrenceStatus(task) {
  if (task?.scheduleStatus === TASK_STATUS_UNSCHEDULED) {return true;}
  return Array.isArray(task?.scheduledInstances) && task.scheduledInstances.length > 0;
}

function shouldDelayForFutureStartFrom(task, now) {
  if (!task?.startFrom) {return false;}
  const startFrom = new Date(task.startFrom);
  if (Number.isNaN(startFrom.getTime())) {return false;}
  return startFrom > now;
}

function shouldDelayFirstOccurrenceUnscheduledWarning(task, occurrenceDate, now, horizonEnd) {
  if (
    task?.repeat?.repeatSubtasksInOrder &&
    startOfDay(occurrenceDate) > startOfDay(now)
  ) {
    return true;
  }
  const repeat = task?.repeat;
  // Completion-based repeats have an eligible start date, not a fixed due
  // date. They remain available until the task is completed again.
  if (repeat?.unit === "day" && repeat.dayMode === "completion") {
    return true;
  }
  if (!repeat || repeat.unit !== "week" || repeat.weeklyMode !== "any") {
    return false;
  }
  const dueDate = resolveOccurrenceDueDate(repeat, occurrenceDate, horizonEnd);
  if (!(dueDate instanceof Date) || Number.isNaN(dueDate.getTime())) {
    return false;
  }
  return dueDate > now;
}

const DATE_ONLY_VALUE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

function formatHoldUntilTooltip(holdUntil) {
  if (!holdUntil) {return "Remove hold";}
  if (holdUntil === SUBSECTION_HOLD_UNTIL_RELEASE) {return "Release hold";}
  if (DATE_ONLY_VALUE_PATTERN.test(holdUntil)) {
    return `Remove hold until ${holdUntil}`;
  }
  const date = new Date(holdUntil);
  if (!Number.isNaN(date.getTime())) {
    return `Remove hold until ${date.toLocaleString(undefined, {
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit"
    })}`;
  }
  return `Remove hold until ${holdUntil}`;
}

function buildSubsectionHoldButton({
  sub,
  sectionId,
  holdSubsectionId = sub.id,
  holdSourceSubsectionId = holdSubsectionId,
  isHoldInherited = false,
  isSchedulingOnHold,
  icons
}) {
  let holdUntil = "";
  if (typeof sub.schedulingHoldUntil === "string") {
    holdUntil = sub.schedulingHoldUntil;
  } else if (typeof sub.schedulingPausedUntil === "string") {
    holdUntil = sub.schedulingPausedUntil;
  }
  const label = isSchedulingOnHold ? formatHoldUntilTooltip(holdUntil) : "Put subsection on hold";
  return buildIconButton({
    label,
    iconSvg: isSchedulingOnHold ? icons.releaseHoldIconSvg : icons.holdIconSvg,
    className: isSchedulingOnHold ? "title-icon-btn subsection-hold-active" : "title-icon-btn",
    dataset: {
      holdSubsection: holdSubsectionId,
      holdSourceSubsection: holdSourceSubsectionId,
      holdInherited: isHoldInherited,
      parentSection: sectionId,
      holdActive: isSchedulingOnHold,
      holdUntil
    },
    testId: "subsection-hold-btn"
  });
}

export function buildSubsectionActionButtons({
  sub,
  sectionId,
  isNoSection,
  icons,
  holdSubsectionId = sub.id,
  holdSourceSubsectionId = holdSubsectionId,
  isHoldInherited = false,
  isSchedulingOnHold = false
}) {
  const sortSubBtn = buildIconButton({
    label: "Sort tasks by priority",
    iconSvg: icons.sortIconSvg,
    dataset: { sortSubsectionPriority: sub.id, parentSection: sectionId },
    testId: "subsection-sort-priority-btn"
  });
  const holdSubBtn = buildSubsectionHoldButton({
    sub,
    sectionId,
    holdSubsectionId,
    holdSourceSubsectionId,
    isHoldInherited,
    isSchedulingOnHold,
    icons
  });
  const editSubBtn = buildIconButton({
    label: "Edit subsection",
    preset: "edit",
    variant: ICON_BUTTON_VARIANT_DEFAULT,
    dataset: { editSubsection: sub.id, parentSection: sectionId },
    testId: "subsection-edit-btn"
  });

  const favoriteSubBtn = buildIconButton({
    label: sub.favorite ? "Remove subsection from favorites" : "Add subsection to favorites",
    iconSvg: icons.favoriteIconSvg,
    className: sub.favorite ? "title-icon-btn favorite-active" : "title-icon-btn",
    dataset: { favoriteSubsection: sub.id, parentSection: sectionId },
    testId: "subsection-favorite-btn"
  });

  const removeSubBtn = buildIconButton({
    label: "Delete subsection",
    preset: "delete",
    variant: ICON_BUTTON_VARIANT_DEFAULT,
    dataset: { removeSubsection: sub.id, parentSection: sectionId },
    testId: "subsection-remove-btn"
  });

  const addChildSubBtn = buildIconButton({
    label: "Add subsection",
    preset: "add",
    variant: ICON_BUTTON_VARIANT_DEFAULT,
    dataset: { addChildSubsection: sub.id, sectionId: isNoSection ? "" : sectionId },
    testId: "subsection-add-child"
  });

  return {
    sortSubBtn,
    holdSubBtn,
    editSubBtn,
    favoriteSubBtn,
    removeSubBtn,
    addChildSubBtn
  };
}

export function buildDragHandleButton({ label, datasetKey, datasetValue, testId }) {
  const dragHandle = document.createElement("button");
  dragHandle.type = "button";
  dragHandle.className = "title-icon-btn cursor-all-scroll";
  dragHandle.dataset[datasetKey] = datasetValue;
  dragHandle.setAttribute("data-skedpal-tooltip", label);
  dragHandle.setAttribute("aria-label", label);
  dragHandle.innerHTML = dragHandleIconSvg;
  dragHandle.setAttribute("data-test-skedpal", testId);
  return dragHandle;
}

export function buildSectionActionButtons({ section, isCollapsed, canDelete = true, icons }) {
  const dragHandle = buildDragHandleButton({
    label: "Drag section",
    datasetKey: "sectionDragHandle",
    datasetValue: section.id,
    testId: "section-drag-handle"
  });
  const collapseBtn = document.createElement("button");
  collapseBtn.type = "button";
  collapseBtn.dataset.toggleSectionCollapse = section.id;
  collapseBtn.className = "title-icon-btn";
  collapseBtn.setAttribute("data-skedpal-tooltip", "Show or hide section tasks");
  collapseBtn.setAttribute("aria-label", "Show or hide section tasks");
  collapseBtn.innerHTML = isCollapsed ? icons.caretRightIconSvg : icons.caretDownIconSvg;
  collapseBtn.setAttribute("data-test-skedpal", "section-collapse-btn");
  const isDefaultSection =
    section.id === "section-work-default" || section.id === "section-personal-default";
  const editSectionBtn = buildIconButton({
    label: "Edit section",
    preset: "edit",
    variant: ICON_BUTTON_VARIANT_DEFAULT,
    dataset: { editSection: section.id },
    testId: "section-edit-btn"
  });
  const favoriteSectionBtn = isDefaultSection ? null : buildIconButton({
    label: section.favorite ? "Remove section from favorites" : "Add section to favorites",
    iconSvg: icons.favoriteIconSvg,
    className: section.favorite ? "title-icon-btn favorite-active" : "title-icon-btn",
    dataset: { favoriteSection: section.id },
    testId: "section-favorite-btn"
  });
  const removeSectionBtn = buildIconButton({
    label: "Delete section",
    preset: "delete",
    variant: ICON_BUTTON_VARIANT_DEFAULT,
    dataset: { removeSection: section.id },
    testId: "section-remove-btn"
  });
  if (!canDelete) {
    removeSectionBtn.disabled = true;
    removeSectionBtn.setAttribute("data-skedpal-tooltip", LAST_SECTION_DELETE_BLOCKED_MESSAGE);
    removeSectionBtn.classList.add("opacity-50", "cursor-not-allowed");
  }
  const addSubsectionToggle = buildIconButton({
    label: "Add subsection",
    preset: "add",
    variant: ICON_BUTTON_VARIANT_DEFAULT,
    dataset: { toggleSubsection: section.id },
    testId: "section-add-subsection-btn"
  });
  return {
    addSubsectionToggle,
    collapseBtn,
    dragHandle,
    editSectionBtn,
    favoriteSectionBtn,
    removeSectionBtn
  };
}
