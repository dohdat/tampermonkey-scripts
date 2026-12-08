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
  REPEAT_COMPLETE_CONFIRM_LABEL,
  REPEAT_COMPLETE_OUT_OF_RANGE_ID,
  REPEAT_COMPLETE_PREVIEW_LIMIT,
  REPEAT_COMPLETE_UPDATE_LABEL,
  TEN,
  domRefs
} from "../constants.js";
import { getLocalDateKey } from "../utils.js";
import { state } from "../state/page-state.js";
import { isOccurrenceWithinHorizon } from "./occurrence-horizon.js";
import { buildCompletedOccurrenceEntries } from "./repeat-complete-history.js";
import {
  buildCompletedOccurrenceRow,
  buildCompletedSeparator,
  buildOccurrenceButton,
  buildOutOfRangeSeparator
} from "./repeat-complete-render.js";
const REPEAT_COMPLETE_LOOKAHEAD_LIMIT = TEN;

function getRepeatCompleteRefs() {
  return {
    repeatCompleteModal: domRefs.repeatCompleteModal,
    repeatCompleteList: domRefs.repeatCompleteList,
    repeatCompleteEmpty: domRefs.repeatCompleteEmpty,
    repeatCompleteConfirmBtn: domRefs.repeatCompleteConfirmBtn
  };
}

function collectRepeatCompleteSelectableOptions(root) {
  const options = [];
  const visit = (node) => {
    if (!node) {return;}
    if (node.dataset?.repeatCompleteSelectable) {
      options.push(node);
    }
    Array.from(node.children || []).forEach(visit);
  };
  visit(root);
  return options;
}

function resetRepeatCompleteSelection({ updateConfirm = true } = {}) {
  const { repeatCompleteModal, repeatCompleteConfirmBtn } = getRepeatCompleteRefs();
  if (repeatCompleteModal) {
    delete repeatCompleteModal.dataset.repeatCompleteSelectedTask;
    delete repeatCompleteModal.dataset.repeatCompleteSelectedDate;
    delete repeatCompleteModal.dataset.repeatCompleteSelectedOccurrenceId;
    delete repeatCompleteModal.dataset.repeatCompleteEditTask;
    delete repeatCompleteModal.dataset.repeatCompleteEditDate;
  }
  if (updateConfirm && repeatCompleteConfirmBtn) {
    repeatCompleteConfirmBtn.disabled = true;
    repeatCompleteConfirmBtn.textContent = REPEAT_COMPLETE_CONFIRM_LABEL;
  }
}

function syncRepeatCompleteSelectionUi() {
  const { repeatCompleteModal, repeatCompleteList, repeatCompleteConfirmBtn } = getRepeatCompleteRefs();
  if (!repeatCompleteModal || !repeatCompleteList) {return;}
  const selectedTask = repeatCompleteModal.dataset.repeatCompleteSelectedTask || "";
  const selectedDate = repeatCompleteModal.dataset.repeatCompleteSelectedDate || "";
  const selectedOccurrenceId = repeatCompleteModal.dataset.repeatCompleteSelectedOccurrenceId || "";
  const hasEditTarget = Boolean(
    repeatCompleteModal.dataset.repeatCompleteEditTask &&
    repeatCompleteModal.dataset.repeatCompleteEditDate
  );
  collectRepeatCompleteSelectableOptions(repeatCompleteList).forEach((option) => {
    const isSelected =
      option.dataset.repeatCompleteTask === selectedTask &&
      option.dataset.repeatCompleteDate === selectedDate &&
      (option.dataset.repeatCompleteOccurrenceId || "") === selectedOccurrenceId;
    option.classList.toggle("repeat-complete-option--selected", isSelected);
    option.setAttribute("aria-pressed", String(isSelected));
    const radio = option.children?.[0]?.children?.[0];
    if (radio?.classList) {
      radio.classList.toggle("repeat-complete-radio--selected", isSelected);
    }
  });
  if (repeatCompleteConfirmBtn) {
    repeatCompleteConfirmBtn.textContent = hasEditTarget
      ? REPEAT_COMPLETE_UPDATE_LABEL
      : REPEAT_COMPLETE_CONFIRM_LABEL;
    repeatCompleteConfirmBtn.disabled = !(selectedTask && selectedDate);
  }
}

export function setRepeatCompleteSelection(taskId, occurrenceIso, occurrenceId = "") {
  const { repeatCompleteModal } = getRepeatCompleteRefs();
  if (!repeatCompleteModal) {return;}
  if (!taskId || !occurrenceIso) {
    resetRepeatCompleteSelection();
    return;
  }
  repeatCompleteModal.dataset.repeatCompleteSelectedTask = taskId;
  repeatCompleteModal.dataset.repeatCompleteSelectedDate = occurrenceIso;
  repeatCompleteModal.dataset.repeatCompleteSelectedOccurrenceId = occurrenceId || "";
  syncRepeatCompleteSelectionUi();
}

export function getRepeatCompleteSelection() {
  const { repeatCompleteModal } = getRepeatCompleteRefs();
  if (!repeatCompleteModal) {
    return { taskId: "", occurrenceIso: "", occurrenceId: "" };
  }
  return {
    taskId: repeatCompleteModal.dataset.repeatCompleteSelectedTask || "",
    occurrenceIso: repeatCompleteModal.dataset.repeatCompleteSelectedDate || "",
    occurrenceId: repeatCompleteModal.dataset.repeatCompleteSelectedOccurrenceId || ""
  };
}

export function setRepeatCompleteEditTarget(taskId, occurrenceIso) {
  const { repeatCompleteModal } = getRepeatCompleteRefs();
  if (!repeatCompleteModal) {return;}
  if (!taskId || !occurrenceIso) {
    delete repeatCompleteModal.dataset.repeatCompleteEditTask;
    delete repeatCompleteModal.dataset.repeatCompleteEditDate;
    syncRepeatCompleteSelectionUi();
    return;
  }
  repeatCompleteModal.dataset.repeatCompleteEditTask = taskId;
  repeatCompleteModal.dataset.repeatCompleteEditDate = occurrenceIso;
  syncRepeatCompleteSelectionUi();
}

export function getRepeatCompleteEditTarget() {
  const { repeatCompleteModal } = getRepeatCompleteRefs();
  if (!repeatCompleteModal) {
    return { taskId: "", occurrenceIso: "" };
  }
  return {
    taskId: repeatCompleteModal.dataset.repeatCompleteEditTask || "",
    occurrenceIso: repeatCompleteModal.dataset.repeatCompleteEditDate || ""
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

function buildFirstProjectedCompletionOccurrence(task, completedEntries, interval) {
  return buildProjectedCompletionOccurrence(
    task,
    resolveProjectedCompletionStart(task, completedEntries, interval),
    0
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
  outOfRange.slice(0, REPEAT_COMPLETE_PREVIEW_LIMIT).forEach(({ date, occurrenceId }) => {
    const btn = buildOccurrenceButton({
      task,
      date,
      occurrenceId,
      isNext: false,
      isOutOfRange: true,
      isSelected: false
    });
    outOfRangeWrap.appendChild(btn);
  });
  repeatCompleteList.appendChild(outOfRangeWrap);
}

function appendCompletedSection({ task, completedEntries, expandCompleted }) {
  const { repeatCompleteList } = getRepeatCompleteRefs();
  if (!completedEntries.length || !repeatCompleteList) {return;}
  const limited = completedEntries.slice(0, REPEAT_COMPLETE_COMPLETED_LIMIT);
  const first = limited[limited.length - 1]?.date || limited[0]?.date;
  const last = limited[0]?.date || limited[limited.length - 1]?.date;
  const label = formatMonthRange(first, last) || "Previous";
  const isCollapsed = !expandCompleted;
  const completedWrap = document.createElement("div");
  completedWrap.id = REPEAT_COMPLETE_COMPLETED_ID;
  completedWrap.className = `repeat-complete-out-of-range${isCollapsed ? " hidden" : ""}`;
  completedWrap.setAttribute("data-test-skedpal", "repeat-complete-completed-wrap");
  const separator = buildCompletedSeparator({
    label,
    count: completedEntries.length,
    isCollapsed,
    controlsId: REPEAT_COMPLETE_COMPLETED_ID
  });
  repeatCompleteList.appendChild(separator);
  limited.forEach(({ date, key, completedAt }, index) => {
    const occurrenceId = task?.id && key ? `${task.id}-${key}` : "";
    const row = buildCompletedOccurrenceRow({
      task,
      date,
      occurrenceId,
      completedAt,
      canRemove: index === 0
    });
    completedWrap.appendChild(row);
  });
  repeatCompleteList.appendChild(completedWrap);
}

function isCompletedSectionExpanded() {
  const { repeatCompleteList } = getRepeatCompleteRefs();
  const completedWrap = document.getElementById(REPEAT_COMPLETE_COMPLETED_ID);
  if (completedWrap) {
    return !completedWrap.classList.contains("hidden");
  }
  const separator = repeatCompleteList?.querySelector?.("[data-repeat-complete-separator]");
  return separator?.getAttribute("aria-expanded") === "true";
}

function setRepeatCompleteOpenAnimationState(repeatCompleteModal, options = {}) {
  if (!repeatCompleteModal?.dataset) {return;}
  const isOpeningHidden = repeatCompleteModal.classList?.contains?.("hidden");
  if (!isOpeningHidden) {return;}
  if (options.skipOpenAnimation === true) {
    repeatCompleteModal.dataset.repeatCompleteSkipOpenAnimation = "true";
    return;
  }
  delete repeatCompleteModal.dataset.repeatCompleteSkipOpenAnimation;
}

function setRepeatCompleteBodyLockState(repeatCompleteModal, options = {}) {
  if (!repeatCompleteModal?.dataset) {return;}
  if (options.skipBodyScrollLock === true) {
    repeatCompleteModal.dataset.repeatCompleteSkipBodyScrollLock = "true";
    return;
  }
  delete repeatCompleteModal.dataset.repeatCompleteSkipBodyScrollLock;
  document.body.classList.add("modal-open");
}

export function closeRepeatCompleteModal() {
  const { repeatCompleteModal } = getRepeatCompleteRefs();
  const skippedBodyLock = repeatCompleteModal?.dataset?.repeatCompleteSkipBodyScrollLock === "true";
  if (repeatCompleteModal) {
    repeatCompleteModal.classList.add("hidden");
    delete repeatCompleteModal.dataset.repeatCompleteTaskId;
    delete repeatCompleteModal.dataset.repeatCompleteSkipOpenAnimation;
    delete repeatCompleteModal.dataset.repeatCompleteSkipBodyScrollLock;
  }
  resetRepeatCompleteSelection({ updateConfirm: false });
  if (!skippedBodyLock) {
    document.body.classList.remove("modal-open");
  }
}

function showRepeatCompleteModal(modal, list) {
  const opening = modal.classList.contains("hidden");
  modal.classList.remove("hidden");
  if (opening && list.parentElement) {list.parentElement.scrollTop = 0;}
}

export function openRepeatCompleteModal(task, options = {}) {
  const { repeatCompleteModal, repeatCompleteList, repeatCompleteEmpty } = getRepeatCompleteRefs();
  if (!repeatCompleteModal || !repeatCompleteList) {return;}
  if (!task?.id) {return;}
  setRepeatCompleteOpenAnimationState(repeatCompleteModal, options);
  setRepeatCompleteBodyLockState(repeatCompleteModal, options);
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
  const appendCompleted = () => appendCompletedSection({
    task,
    completedEntries,
    expandCompleted: options.expandCompleted !== false
  });
  let defaultSelection = null;
  if (!occurrences.length) {
    repeatCompleteEmpty?.classList.remove("hidden");
    appendCompleted();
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
    inRange.slice(0, REPEAT_COMPLETE_PREVIEW_LIMIT).forEach(({ date, occurrenceId }, index) => {
      if (!defaultSelection) {
        defaultSelection = { taskId: task.id, occurrenceIso: date.toISOString(), occurrenceId };
      }
      const btn = buildOccurrenceButton({
        task,
        date,
        occurrenceId,
        isNext: index === 0,
        isOutOfRange: false,
        isSelected: index === 0
      });
      repeatCompleteList.appendChild(btn);
    });
    if (!defaultSelection && outOfRange[0]) {
      defaultSelection = {
        taskId: task.id,
        occurrenceIso: outOfRange[0].date.toISOString(),
        occurrenceId: outOfRange[0].occurrenceId || ""
      };
    }
    appendCompleted();
    appendOutOfRangeSection({ task, outOfRange });
  }
  if (defaultSelection) {
    setRepeatCompleteSelection(
      defaultSelection.taskId,
      defaultSelection.occurrenceIso,
      defaultSelection.occurrenceId
    );
  } else {
    resetRepeatCompleteSelection();
  }
  showRepeatCompleteModal(repeatCompleteModal, repeatCompleteList);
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
  openRepeatCompleteModal(task, {
    expandCompleted: isCompletedSectionExpanded(),
    skipOpenAnimation: repeatCompleteModal.dataset.repeatCompleteSkipOpenAnimation === "true",
    skipBodyScrollLock: repeatCompleteModal.dataset.repeatCompleteSkipBodyScrollLock === "true"
  });
}
