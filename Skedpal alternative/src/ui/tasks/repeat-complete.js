import { DEFAULT_SCHEDULING_HORIZON_DAYS } from "../../data/db.js";
import { getUpcomingOccurrences } from "../../core/scheduler.js";
import {
  DAYS_PER_YEAR,
  END_OF_DAY_HOUR,
  END_OF_DAY_MINUTE,
  END_OF_DAY_MS,
  END_OF_DAY_SECOND,
  REPEAT_COMPLETE_COMPLETED_ID,
  REPEAT_COMPLETE_COMPLETED_LIMIT,
  REPEAT_COMPLETE_REMOVE_LATEST_LABEL,
  REPEAT_COMPLETE_OUT_OF_RANGE_ID,
  TEN,
  domRefs,
  removeIconSvg
} from "../constants.js";
import { formatDate, getLocalDateKey } from "../utils.js";
import { getDateParts } from "../repeat-yearly.js";
import { state } from "../state/page-state.js";
import { findScheduledOccurrenceMatches } from "./occurrence-instance-matches.js";
import { isOccurrenceWithinHorizon } from "./occurrence-horizon.js";
import { buildIconButton } from "../icon-button.js";
import { buildCompletedOccurrenceEntries } from "./repeat-complete-history.js";
const REPEAT_COMPLETE_LOOKAHEAD_LIMIT = TEN;

function getRepeatCompleteRefs() {
  return {
    repeatCompleteModal: domRefs.repeatCompleteModal,
    repeatCompleteList: domRefs.repeatCompleteList,
    repeatCompleteEmpty: domRefs.repeatCompleteEmpty
  };
}

function formatMonthRange(start, end) {
  if (!start || !end) {return "";}
  const startMonth = start.toLocaleDateString(undefined, { month: "short" });
  const endMonth = end.toLocaleDateString(undefined, { month: "short" });
  const startYear = start.getFullYear();
  const endYear = end.getFullYear();
  if (startYear === endYear) {
    if (startMonth === endMonth) {
      return `${startMonth} ${startYear}`;
    }
    return `${startMonth}-${endMonth} ${startYear}`;
  }
  return `${startMonth} ${startYear}-${endMonth} ${endYear}`;
}

function isMonthDayAfter(start, end) {
  if (start.month !== end.month) {
    return start.month > end.month;
  }
  return start.day > end.day;
}

function buildYearlyRangeLabel(task, date) {
  const repeat = task?.repeat;
  if (!repeat || repeat.unit !== "year") {return "";}
  if (!repeat.yearlyRangeStartDate || !repeat.yearlyRangeEndDate) {return "";}
  const startParts = getDateParts(repeat.yearlyRangeStartDate);
  const endParts = getDateParts(repeat.yearlyRangeEndDate);
  if (!startParts || !endParts) {return "";}
  const endYear = date.getFullYear();
  const startYear = isMonthDayAfter(startParts, endParts) ? endYear - 1 : endYear;
  const startDate = new Date(startYear, startParts.month - 1, startParts.day);
  const endDate = new Date(endYear, endParts.month - 1, endParts.day);
  const startLabel = formatDate(startDate);
  const endLabel = formatDate(endDate);
  if (!startLabel || !endLabel) {return "";}
  return `${startLabel} - ${endLabel}`;
}

function isCompletionBasedDailyRepeat(task) {
  return task?.repeat?.unit === "day" && task?.repeat?.dayMode === "completion";
}

function startOfLocalDay(date) {
  const next = new Date(date);
  next.setHours(0, 0, 0, 0);
  return next;
}

function endOfLocalDay(date) {
  const next = new Date(date);
  next.setHours(END_OF_DAY_HOUR, END_OF_DAY_MINUTE, END_OF_DAY_SECOND, END_OF_DAY_MS);
  return next;
}

function addLocalDays(date, days) {
  const next = new Date(date);
  next.setDate(next.getDate() + days);
  return next;
}

function parseRepeatCompleteAnchor(value) {
  if (!value) {return null;}
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) {return null;}
  return startOfLocalDay(date);
}

function resolveProjectedCompletionLimitDate(task) {
  const endDate =
    task?.repeat?.end?.type === "on" && task?.repeat?.end?.date
      ? new Date(task.repeat.end.date)
      : null;
  return endDate && !Number.isNaN(endDate.getTime()) ? endOfLocalDay(endDate) : null;
}

function resolveProjectedCompletionMaxCount(task) {
  if (!(task?.repeat?.end?.type === "after" && task?.repeat?.end?.count)) {
    return Number.POSITIVE_INFINITY;
  }
  return Math.max(0, Number(task.repeat.end.count) || 0);
}

function normalizeRepeatSignature(repeat) {
  if (!repeat || typeof repeat !== "object") {return "";}
  return JSON.stringify(repeat);
}

function canSearchRepeatingAncestor(task, allTasks) {
  return Boolean(task?.subtaskParentId && Array.isArray(allTasks) && allTasks.length);
}

function isMatchingCompletionAncestor(parentTask, targetRepeat) {
  return Boolean(
    parentTask &&
    normalizeRepeatSignature(parentTask.repeat) === targetRepeat &&
    parentTask.repeat?.unit === "day" &&
    parentTask.repeat?.dayMode === "completion"
  );
}

function findMatchingRepeatingAncestorTask(task, allTasks) {
  if (!canSearchRepeatingAncestor(task, allTasks)) {return null;}
  const targetRepeat = normalizeRepeatSignature(task.repeat);
  if (!targetRepeat) {return null;}
  const tasksById = new Map(allTasks.map((entry) => [entry?.id, entry]));
  let parentId = task.subtaskParentId;
  while (parentId) {
    const parentTask = tasksById.get(parentId);
    if (!parentTask) {return null;}
    if (isMatchingCompletionAncestor(parentTask, targetRepeat)) {
      return parentTask;
    }
    parentId = parentTask.subtaskParentId || "";
  }
  return null;
}

function hasCompletionRecordedInCycle(completedEntries, cycleStart, occurrenceDate) {
  return completedEntries.some(({ date }) => date >= cycleStart && date <= occurrenceDate);
}

function resolveProjectedAncestorAnchor(task) {
  return (
    parseRepeatCompleteAnchor(task?.repeatAnchor) ||
    parseRepeatCompleteAnchor(task?.startFrom) ||
    parseRepeatCompleteAnchor(task?.deadline) ||
    startOfLocalDay(new Date())
  );
}

function buildAncestorProjectedOccurrence(task, cycleStart, today) {
  const occurrenceDay = cycleStart < today ? today : cycleStart;
  return {
    occurrenceDay,
    occurrenceDate: endOfLocalDay(occurrenceDay)
  };
}

function resolveAncestorDrivenProjectedOccurrence(task, completedEntries, projectionTasks) {
  const ancestorTask = findMatchingRepeatingAncestorTask(task, projectionTasks);
  if (!ancestorTask) {return null;}
  const interval = Math.max(1, Number(ancestorTask?.repeat?.interval) || 1);
  const maxCount = resolveProjectedCompletionMaxCount(task);
  if (completedEntries.length >= maxCount) {return null;}
  const anchor = resolveProjectedAncestorAnchor(ancestorTask);
  const limitDate = resolveProjectedCompletionLimitDate(task);
  const today = startOfLocalDay(new Date());
  for (let cycleStart = new Date(anchor); ; cycleStart = addLocalDays(cycleStart, interval)) {
    const { occurrenceDay, occurrenceDate } =
      buildAncestorProjectedOccurrence(task, cycleStart, today);
    if (limitDate && occurrenceDate > limitDate) {return null;}
    if (!hasCompletionRecordedInCycle(completedEntries, cycleStart, occurrenceDate)) {
      return buildProjectedCompletionOccurrence(task, occurrenceDay, 0);
    }
  }
}

function resolveProjectedCompletionStart(task, completedEntries, interval) {
  const anchor =
    parseRepeatCompleteAnchor(task?.repeatAnchor) ||
    parseRepeatCompleteAnchor(task?.startFrom) ||
    parseRepeatCompleteAnchor(task?.deadline) ||
    startOfLocalDay(new Date());
  const lastCompleted = completedEntries[0]?.date ? startOfLocalDay(completedEntries[0].date) : null;
  const next = lastCompleted ? addLocalDays(lastCompleted, interval) : new Date(anchor);
  const today = startOfLocalDay(new Date());
  return next < today ? today : next;
}

function buildProjectedCompletionOccurrence(task, cursor, index) {
  const occurrenceDate = endOfLocalDay(cursor);
  if (Number.isNaN(occurrenceDate.getTime())) {return null;}
  return {
    date: occurrenceDate,
    occurrenceId: `${task?.id || "repeat"}-${getLocalDateKey(occurrenceDate) || index}`
  };
}

function shouldStopProjectedCompletion(occurrenceDate, limitDate, totalCount, maxCount) {
  if (totalCount >= maxCount) {return true;}
  return Boolean(limitDate && occurrenceDate > limitDate);
}

function buildProjectionTasks(task) {
  const tasks = Array.isArray(state.tasksCache) ? state.tasksCache : [];
  if (!tasks.length) {return [task];}
  if (tasks.some((entry) => entry?.id === task?.id)) {return tasks;}
  return [task, ...tasks];
}

function buildFirstProjectedCompletionOccurrence(task, completedEntries, projectionTasks, interval) {
  return (
    resolveAncestorDrivenProjectedOccurrence(task, completedEntries, projectionTasks) ||
    buildProjectedCompletionOccurrence(
      task,
      resolveProjectedCompletionStart(task, completedEntries, interval),
      0
    )
  );
}

function shouldSkipFirstProjectedOccurrence(firstUpcoming, completedEntriesLength, maxCount, limitDate) {
  if (!firstUpcoming) {return true;}
  if (completedEntriesLength >= maxCount) {return true;}
  return Boolean(limitDate && firstUpcoming.date > limitDate);
}

function buildProjectedCompletionOccurrences(task, completedEntries) {
  const projectionTasks = buildProjectionTasks(task);
  if (!isCompletionBasedDailyRepeat(task)) {
    return getUpcomingOccurrences(
      task,
      new Date(),
      REPEAT_COMPLETE_LOOKAHEAD_LIMIT,
      DAYS_PER_YEAR,
      projectionTasks
    );
  }
  const interval = Math.max(1, Number(task?.repeat?.interval) || 1);
  const limitDate = resolveProjectedCompletionLimitDate(task);
  const maxCount = resolveProjectedCompletionMaxCount(task);
  const firstUpcoming = buildFirstProjectedCompletionOccurrence(
    task,
    completedEntries,
    projectionTasks,
    interval
  );
  if (shouldSkipFirstProjectedOccurrence(firstUpcoming, completedEntries.length, maxCount, limitDate)) {
    return [];
  }
  const projected = [firstUpcoming];
  let totalCount = completedEntries.length + 1;
  let cursor = addLocalDays(startOfLocalDay(firstUpcoming.date), interval);
  while (projected.length < REPEAT_COMPLETE_LOOKAHEAD_LIMIT) {
    const projectedOccurrence = buildProjectedCompletionOccurrence(task, cursor, projected.length);
    if (!projectedOccurrence) {break;}
    if (shouldStopProjectedCompletion(projectedOccurrence.date, limitDate, totalCount, maxCount)) {
      break;
    }
    projected.push(projectedOccurrence);
    totalCount += 1;
    cursor = addLocalDays(cursor, interval);
  }
  return projected;
}

function resolveOccurrenceTimeLabel({ task, date, occurrenceId, fallbackLabel, isOutOfRange, isNext }) {
  if (isOutOfRange) {
    return "Out of range";
  }
  const matches = findScheduledOccurrenceMatches(task, date, occurrenceId, {
    allowCompletionFallback: Boolean(isNext)
  });
  if (!matches.length) {
    return fallbackLabel;
  }
  const starts = matches.map((m) => new Date(m.start));
  const ends = matches.map((m) => new Date(m.end));
  const minStart = new Date(Math.min(...starts.map((d) => d.getTime())));
  const maxEnd = new Date(Math.max(...ends.map((d) => d.getTime())));
  const startLabel = minStart.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  const endLabel = maxEnd.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  return `${startLabel} - ${endLabel}`;
}

function resolveOccurrenceDisplayDate({ task, date, occurrenceId, isOutOfRange, isNext }) {
  if (isOutOfRange) {
    return date;
  }
  const matches = findScheduledOccurrenceMatches(task, date, occurrenceId, {
    allowCompletionFallback: Boolean(isNext)
  });
  if (!matches.length) {
    return date;
  }
  const starts = matches
    .map((match) => new Date(match.start))
    .filter((start) => !Number.isNaN(start.getTime()));
  if (!starts.length) {
    return date;
  }
  return new Date(Math.min(...starts.map((start) => start.getTime())));
}

function buildOccurrenceButton({
  task,
  date,
  occurrenceId,
  isNext,
  isOutOfRange
}) {
  const displayDate = resolveOccurrenceDisplayDate({
    task,
    date,
    occurrenceId,
    isOutOfRange,
    isNext
  });
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "repeat-complete-option";
  if (isOutOfRange) {
    btn.classList.add("repeat-complete-option--out-of-range");
  }
  btn.dataset.repeatCompleteTask = task.id;
  btn.dataset.repeatCompleteDate = date.toISOString();
  btn.setAttribute("data-test-skedpal", "repeat-complete-option");
  const details = document.createElement("span");
  details.className = "repeat-complete-details";
  details.setAttribute("data-test-skedpal", "repeat-complete-details");
  const radio = document.createElement("span");
  radio.className = "repeat-complete-radio";
  if (isNext) {
    radio.classList.add("repeat-complete-radio--next");
  }
  radio.setAttribute("data-test-skedpal", "repeat-complete-radio");
  const label = document.createElement("span");
  label.className = "repeat-complete-label";
  label.textContent =
    buildYearlyRangeLabel(task, displayDate) ||
    formatDate(displayDate) ||
    displayDate.toLocaleDateString();
  label.setAttribute("data-test-skedpal", "repeat-complete-label");
  const time = document.createElement("span");
  time.className = "repeat-complete-time";
  time.setAttribute("data-test-skedpal", "repeat-complete-time");
  time.textContent = resolveOccurrenceTimeLabel({
    task,
    date,
    occurrenceId,
    fallbackLabel: "Unscheduled",
    isOutOfRange,
    isNext
  });
  const meta = document.createElement("span");
  meta.className = "repeat-complete-meta";
  meta.textContent = displayDate.toLocaleDateString(undefined, { weekday: "short" });
  meta.setAttribute("data-test-skedpal", "repeat-complete-meta");
  const side = document.createElement("span");
  side.className = "flex items-center gap-2 shrink-0";
  side.setAttribute("data-test-skedpal", "repeat-complete-side");
  details.appendChild(radio);
  details.appendChild(label);
  details.appendChild(time);
  if (isNext) {
    const next = document.createElement("span");
    next.className = "repeat-complete-badge";
    next.textContent = "Next";
    next.setAttribute("data-test-skedpal", "repeat-complete-next");
    details.appendChild(next);
  }
  side.appendChild(meta);
  btn.appendChild(details);
  btn.appendChild(side);
  return btn;
}

function buildRemoveLatestCompletedButton({ task, date }) {
  const button = buildIconButton({
    label: REPEAT_COMPLETE_REMOVE_LATEST_LABEL,
    iconSvg: removeIconSvg,
    className:
      "title-icon-btn h-5 w-5 border-slate-700 bg-transparent text-slate-300 hover:border-orange-400 hover:text-orange-300 shrink-0",
    dataset: {
      repeatCompleteRemoveTask: task.id,
      repeatCompleteRemoveDate: date.toISOString()
    },
    testId: "repeat-complete-remove-latest"
  });
  return button;
}

function buildCompletedOccurrenceRow({ task, date, canRemove }) {
  const row = document.createElement("div");
  row.className = "repeat-complete-option";
  row.setAttribute("data-test-skedpal", "repeat-complete-completed-option");
  const details = document.createElement("span");
  details.className = "repeat-complete-details";
  details.setAttribute("data-test-skedpal", "repeat-complete-details");
  const radio = document.createElement("span");
  radio.className = "repeat-complete-radio";
  radio.setAttribute("data-test-skedpal", "repeat-complete-radio");
  const label = document.createElement("span");
  label.className = "repeat-complete-label";
  label.textContent =
    buildYearlyRangeLabel(task, date) || formatDate(date) || date.toLocaleDateString();
  label.setAttribute("data-test-skedpal", "repeat-complete-label");
  const time = document.createElement("span");
  time.className = "repeat-complete-time";
  time.textContent = resolveOccurrenceTimeLabel({
    task,
    date,
    occurrenceId: "",
    fallbackLabel: "Completed",
    isOutOfRange: false
  });
  time.setAttribute("data-test-skedpal", "repeat-complete-time");
  const meta = document.createElement("span");
  meta.className = "repeat-complete-meta";
  meta.textContent = date.toLocaleDateString(undefined, { weekday: "short" });
  meta.setAttribute("data-test-skedpal", "repeat-complete-meta");
  const side = document.createElement("span");
  side.className = "flex items-center gap-2 shrink-0";
  side.setAttribute("data-test-skedpal", "repeat-complete-side");
  details.appendChild(radio);
  details.appendChild(label);
  details.appendChild(time);
  side.appendChild(meta);
  if (canRemove) {
    side.appendChild(buildRemoveLatestCompletedButton({ task, date }));
  }
  row.appendChild(details);
  row.appendChild(side);
  return row;
}

function buildOutOfRangeSeparator({ label, count, isCollapsed, controlsId }) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "repeat-complete-separator";
  button.classList.toggle("repeat-complete-separator--open", !isCollapsed);
  button.setAttribute("data-test-skedpal", "repeat-complete-separator");
  button.dataset.repeatCompleteSeparator = "true";
  button.setAttribute("aria-expanded", String(!isCollapsed));
  button.setAttribute("aria-controls", controlsId);
  const suffix = count === 1 ? "occurrence" : "occurrences";
  button.textContent = `${label} - Out of range (${count} ${suffix})`;
  return button;
}

function buildCompletedSeparator({ label, count, isCollapsed, controlsId }) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "repeat-complete-separator";
  button.classList.toggle("repeat-complete-separator--open", !isCollapsed);
  button.setAttribute("data-test-skedpal", "repeat-complete-completed-separator");
  button.dataset.repeatCompleteSeparator = "true";
  button.setAttribute("aria-expanded", String(!isCollapsed));
  button.setAttribute("aria-controls", controlsId);
  const suffix = count === 1 ? "occurrence" : "occurrences";
  button.textContent = `${label} - Completed (${count} ${suffix})`;
  return button;
}

function appendOutOfRangeSection({ task, outOfRange }) {
  const { repeatCompleteList } = getRepeatCompleteRefs();
  if (!outOfRange.length || !repeatCompleteList) {return;}
  const firstOut = outOfRange[0].date;
  const lastOut = outOfRange[outOfRange.length - 1].date;
  const label = formatMonthRange(firstOut, lastOut);
  const separator = buildOutOfRangeSeparator({
    label,
    count: outOfRange.length,
    isCollapsed: true,
    controlsId: REPEAT_COMPLETE_OUT_OF_RANGE_ID
  });
  const outOfRangeWrap = document.createElement("div");
  outOfRangeWrap.id = REPEAT_COMPLETE_OUT_OF_RANGE_ID;
  outOfRangeWrap.className = "repeat-complete-out-of-range hidden";
  outOfRangeWrap.setAttribute("data-test-skedpal", "repeat-complete-out-of-range");
  repeatCompleteList.appendChild(separator);
  outOfRange.forEach(({ date, occurrenceId }) => {
    const btn = buildOccurrenceButton({
      task,
      date,
      occurrenceId,
      isNext: false,
      isOutOfRange: true
    });
    outOfRangeWrap.appendChild(btn);
  });
  repeatCompleteList.appendChild(outOfRangeWrap);
}

function appendCompletedSection({ task, completedEntries }) {
  const { repeatCompleteList } = getRepeatCompleteRefs();
  if (!completedEntries.length || !repeatCompleteList) {return;}
  const limited = completedEntries.slice(0, REPEAT_COMPLETE_COMPLETED_LIMIT);
  const first = limited[limited.length - 1]?.date || limited[0]?.date;
  const last = limited[0]?.date || limited[limited.length - 1]?.date;
  const label = formatMonthRange(first, last) || "Previous";
  const completedWrap = document.createElement("div");
  completedWrap.id = REPEAT_COMPLETE_COMPLETED_ID;
  completedWrap.className = "repeat-complete-out-of-range hidden";
  completedWrap.setAttribute("data-test-skedpal", "repeat-complete-completed-wrap");
  const separator = buildCompletedSeparator({
    label,
    count: completedEntries.length,
    isCollapsed: true,
    controlsId: REPEAT_COMPLETE_COMPLETED_ID
  });
  repeatCompleteList.appendChild(separator);
  limited.forEach(({ date }, index) => {
    const row = buildCompletedOccurrenceRow({ task, date, canRemove: index === 0 });
    completedWrap.appendChild(row);
  });
  repeatCompleteList.appendChild(completedWrap);
}

export function closeRepeatCompleteModal() {
  const { repeatCompleteModal } = getRepeatCompleteRefs();
  if (repeatCompleteModal) {
    repeatCompleteModal.classList.add("hidden");
    delete repeatCompleteModal.dataset.repeatCompleteTaskId;
  }
  document.body.classList.remove("modal-open");
}

export function openRepeatCompleteModal(task) {
  const { repeatCompleteModal, repeatCompleteList, repeatCompleteEmpty } = getRepeatCompleteRefs();
  if (!repeatCompleteModal || !repeatCompleteList) {return;}
  if (!task?.id) {return;}
  repeatCompleteModal.dataset.repeatCompleteTaskId = task.id;
  repeatCompleteList.innerHTML = "";
  const horizonDays =
    Number(state.settingsCache?.schedulingHorizonDays) || DEFAULT_SCHEDULING_HORIZON_DAYS;
  const now = new Date();
  const horizonEnd = new Date(now.getTime());
  horizonEnd.setDate(horizonEnd.getDate() + horizonDays);
  horizonEnd.setHours(END_OF_DAY_HOUR, END_OF_DAY_MINUTE, END_OF_DAY_SECOND, END_OF_DAY_MS);
  const completedEntries = buildCompletedOccurrenceEntries(task);
  const occurrences = buildProjectedCompletionOccurrences(task, completedEntries);
  if (!occurrences.length) {
    repeatCompleteEmpty?.classList.remove("hidden");
  } else {
    repeatCompleteEmpty?.classList.add("hidden");
    const inRange = [];
    const outOfRange = [];
    occurrences.forEach(({ date, occurrenceId }) => {
      const entry = { date, occurrenceId };
      if (!isOccurrenceWithinHorizon(task, date, horizonEnd)) {
        outOfRange.push(entry);
      } else {
        inRange.push(entry);
      }
    });
    inRange.forEach(({ date, occurrenceId }, index) => {
      const btn = buildOccurrenceButton({
        task,
        date,
        occurrenceId,
        isNext: index === 0,
        isOutOfRange: false
      });
      repeatCompleteList.appendChild(btn);
    });
    appendOutOfRangeSection({ task, outOfRange });
  }
  appendCompletedSection({ task, completedEntries });
  repeatCompleteModal.classList.remove("hidden");
  document.body.classList.add("modal-open");
}

export function refreshOpenRepeatCompleteModal() {
  const { repeatCompleteModal } = getRepeatCompleteRefs();
  if (!repeatCompleteModal || repeatCompleteModal.classList.contains("hidden")) {return;}
  const taskId = repeatCompleteModal.dataset.repeatCompleteTaskId || "";
  if (!taskId) {return;}
  const task = (state.tasksCache || []).find((entry) => entry.id === taskId);
  if (!task) {
    closeRepeatCompleteModal();
    return;
  }
  openRepeatCompleteModal(task);
}
