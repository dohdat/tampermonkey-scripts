import {
  checkboxCheckedIconSvg,
  REPEAT_COMPLETE_EDIT_LATEST_LABEL,
  REPEAT_COMPLETE_REMOVE_LATEST_LABEL
} from "../constants.js";
import { formatDate } from "../utils.js";
import { getDateParts } from "../repeat-yearly.js";
import { buildIconButton } from "../icon-button.js";
import { findScheduledOccurrenceMatches } from "./occurrence-instance-matches.js";

function formatRepeatCompleteWeekday(date) {
  return date.toLocaleDateString(undefined, { weekday: "short" }).toUpperCase();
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

function buildRemoveLatestCompletedButton({ task, date }) {
  const button = buildIconButton({
    label: REPEAT_COMPLETE_REMOVE_LATEST_LABEL,
    preset: "delete",
    className: "title-icon-btn h-5 w-5 border-slate-700 bg-transparent text-slate-300 shrink-0",
    dataset: {
      repeatCompleteRemoveTask: task.id,
      repeatCompleteRemoveDate: date.toISOString()
    },
    testId: "repeat-complete-remove-latest"
  });
  return button;
}

function buildEditLatestCompletedButton({ task, date }) {
  return buildIconButton({
    label: REPEAT_COMPLETE_EDIT_LATEST_LABEL,
    preset: "edit",
    className: "title-icon-btn h-5 w-5 border-slate-700 bg-transparent text-slate-300 shrink-0",
    dataset: {
      repeatCompleteEditTask: task.id,
      repeatCompleteEditDate: date.toISOString()
    },
    testId: "repeat-complete-edit-latest"
  });
}

function buildOccurrenceTitle(task, displayDate) {
  const titleWrap = document.createElement("span");
  titleWrap.className = "repeat-complete-title-wrap";
  titleWrap.setAttribute("data-test-skedpal", "repeat-complete-title-wrap");

  const label = document.createElement("span");
  label.className = "repeat-complete-label";
  label.textContent =
    buildYearlyRangeLabel(task, displayDate) ||
    formatDate(displayDate) ||
    displayDate.toLocaleDateString();
  label.setAttribute("data-test-skedpal", "repeat-complete-label");

  const meta = document.createElement("span");
  meta.className = "repeat-complete-meta";
  meta.textContent = formatRepeatCompleteWeekday(displayDate);
  meta.setAttribute("data-test-skedpal", "repeat-complete-meta");

  titleWrap.appendChild(label);
  titleWrap.appendChild(meta);
  return titleWrap;
}

function buildOccurrenceTime(task, date, occurrenceId, isOutOfRange, isNext) {
  const timeWrap = document.createElement("span");
  timeWrap.className = "repeat-complete-time-wrap";
  timeWrap.setAttribute("data-test-skedpal", "repeat-complete-time-wrap");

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

  timeWrap.appendChild(time);
  return timeWrap;
}

function buildCompletedOccurrenceTime(completedAt) {
  const timeWrap = document.createElement("span");
  timeWrap.className = "repeat-complete-time-wrap";
  timeWrap.setAttribute("data-test-skedpal", "repeat-complete-time-wrap");

  const time = document.createElement("span");
  time.className = "repeat-complete-time";
  time.setAttribute("data-test-skedpal", "repeat-complete-time");
  time.textContent = completedAt
    ? `Completed ${completedAt.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}`
    : "Completion time not recorded";

  timeWrap.appendChild(time);
  return timeWrap;
}

export function buildOccurrenceButton({ task, date, occurrenceId, isNext, isOutOfRange, isSelected }) {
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
  if (isSelected) {
    btn.classList.add("repeat-complete-option--selected");
  }
  btn.dataset.repeatCompleteTask = task.id;
  btn.dataset.repeatCompleteDate = date.toISOString();
  btn.dataset.repeatCompleteOccurrenceId = occurrenceId || "";
  btn.dataset.repeatCompleteSelectable = "true";
  btn.setAttribute("data-test-skedpal", "repeat-complete-option");
  btn.setAttribute("aria-pressed", String(Boolean(isSelected)));

  const details = document.createElement("span");
  details.className = "repeat-complete-details";
  details.setAttribute("data-test-skedpal", "repeat-complete-details");

  const radio = document.createElement("span");
  radio.className = "repeat-complete-radio";
  if (isSelected) {
    radio.classList.add("repeat-complete-radio--selected");
  }
  radio.setAttribute("data-test-skedpal", "repeat-complete-radio");

  const side = document.createElement("span");
  side.className = "repeat-complete-side";
  side.setAttribute("data-test-skedpal", "repeat-complete-side");

  details.appendChild(radio);
  details.appendChild(buildOccurrenceTitle(task, displayDate));
  details.appendChild(buildOccurrenceTime(task, date, occurrenceId, isOutOfRange, isNext));
  if (isNext && !isSelected) {
    const next = document.createElement("span");
    next.className = "repeat-complete-badge";
    next.textContent = "Next";
    next.setAttribute("data-test-skedpal", "repeat-complete-next");
    side.appendChild(next);
  }
  btn.appendChild(details);
  btn.appendChild(side);
  return btn;
}

export function buildCompletedOccurrenceRow({ task, date, occurrenceId, completedAt, canRemove }) {
  const displayDate = resolveOccurrenceDisplayDate({
    task,
    date,
    occurrenceId,
    isOutOfRange: false,
    isNext: false
  });
  const row = document.createElement("div");
  row.className = "repeat-complete-option repeat-complete-option--completed";
  row.setAttribute("data-test-skedpal", "repeat-complete-completed-option");

  const details = document.createElement("span");
  details.className = "repeat-complete-details";
  details.setAttribute("data-test-skedpal", "repeat-complete-details");

  const radio = document.createElement("span");
  radio.className = "repeat-complete-radio repeat-complete-radio--completed";
  radio.innerHTML = checkboxCheckedIconSvg;
  radio.setAttribute("data-test-skedpal", "repeat-complete-radio");

  const titleWrap = document.createElement("span");
  titleWrap.className = "repeat-complete-title-wrap";
  titleWrap.setAttribute("data-test-skedpal", "repeat-complete-title-wrap");

  const label = document.createElement("span");
  label.className = "repeat-complete-label";
  label.textContent =
    buildYearlyRangeLabel(task, displayDate) ||
    formatDate(displayDate) ||
    displayDate.toLocaleDateString();
  label.setAttribute("data-test-skedpal", "repeat-complete-label");

  const meta = document.createElement("span");
  meta.className = "repeat-complete-meta";
  meta.textContent = formatRepeatCompleteWeekday(displayDate);
  meta.setAttribute("data-test-skedpal", "repeat-complete-meta");

  const status = document.createElement("span");
  status.className = "repeat-complete-status";
  status.textContent = "Completed";
  status.setAttribute("data-test-skedpal", "repeat-complete-status");

  const side = document.createElement("span");
  side.className = "repeat-complete-side";
  side.setAttribute("data-test-skedpal", "repeat-complete-side");

  details.appendChild(radio);
  titleWrap.appendChild(label);
  titleWrap.appendChild(meta);
  details.appendChild(titleWrap);
  details.appendChild(buildCompletedOccurrenceTime(completedAt));
  side.appendChild(status);
  if (canRemove) {
    side.appendChild(buildEditLatestCompletedButton({ task, date }));
    side.appendChild(buildRemoveLatestCompletedButton({ task, date }));
  }
  row.appendChild(details);
  row.appendChild(side);
  return row;
}

function buildRepeatCompleteSeparator({ text, testId, isCollapsed, controlsId }) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "repeat-complete-separator";
  button.classList.toggle("repeat-complete-separator--open", !isCollapsed);
  button.setAttribute("data-test-skedpal", testId);
  button.dataset.repeatCompleteSeparator = "true";
  button.setAttribute("aria-expanded", String(!isCollapsed));
  button.setAttribute("aria-controls", controlsId);
  const copy = document.createElement("span");
  copy.className = "repeat-complete-separator-copy";
  copy.textContent = text;
  button.appendChild(copy);
  return button;
}

export function buildOutOfRangeSeparator({ label, count, isCollapsed, controlsId }) {
  const suffix = count === 1 ? "occurrence" : "occurrences";
  return buildRepeatCompleteSeparator({
    text: `Outside horizon ${label} (${count} ${suffix})`,
    testId: "repeat-complete-separator",
    isCollapsed,
    controlsId
  });
}

export function buildCompletedSeparator({ label, count, isCollapsed, controlsId }) {
  const suffix = count === 1 ? "occurrence" : "occurrences";
  return buildRepeatCompleteSeparator({
    text: `Completed ${label} (${count} ${suffix})`,
    testId: "repeat-complete-completed-separator",
    isCollapsed,
    controlsId
  });
}
