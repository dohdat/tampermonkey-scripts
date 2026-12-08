import {
  MS_PER_DAY,
  TASK_CARD_DEADLINE_REMINDER_DAYS,
  TASK_CARD_MISSED_COLOR,
  TASK_CARD_WARNING_COLOR,
  TASK_REPEAT_NONE,
  calendarIconSvg,
  holdIconSvg,
  outOfRangeIconSvg,
  streakIconSvg,
  unscheduledIconSvg
} from "../constants.js";
import { formatFirstUnscheduledTaskMessage } from "../repeat-unscheduled-message.js";
import { formatEventStartTime } from "../calendar-event-formatting.js";
import { themeColors } from "../theme.js";
import { state } from "../state/page-state.js";
import { getLocalDateKey } from "../utils.js";
import { isTaskInactive } from "../../core/task-state.js";
import { getTaskCalendarRepeatStatus } from "./task-card-calendar-repeat.js";

const taskSummaryDateFormatter = new Intl.DateTimeFormat(undefined, {
  weekday: "short", month: "short", day: "numeric"
});

function getFutureStartDate(task, now, { ignoreScheduled = false } = {}) {
  if (!task || task.completed) {return false;}
  if (!ignoreScheduled && task.scheduledStart) {return false;}
  if (!task.startFrom) {return false;}
  const startFrom = new Date(task.startFrom);
  if (Number.isNaN(startFrom.getTime())) {return false;}
  return startFrom > now ? startFrom : null;
}

function formatFutureStartTooltipDate(date) {
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) {
    return "";
  }
  return taskSummaryDateFormatter.format(date);
}

function resolveChildFutureStartSummary(childTasks = [], now) {
  const activeChildren = childTasks.filter((child) => child?.id && !isTaskInactive(child));
  if (!activeChildren.length) {return null;}
  const childStartDates = [];
  for (const child of activeChildren) {
    const childStart = getFutureStartDate(child, now, { ignoreScheduled: true });
    if (childStart) {
      childStartDates.push(childStart);
    }
  }
  if (!childStartDates.length) {return null;}
  const earliestStart = childStartDates.reduce(
    (earliest, childStart) => (childStart < earliest ? childStart : earliest),
    childStartDates[0]
  );
  const distinctStartDays = new Set(childStartDates.map((childStart) => getLocalDateKey(childStart)));
  const dateLabel = formatFutureStartTooltipDate(earliestStart);
  const allActiveChildrenStartLater = childStartDates.length === activeChildren.length;
  let tooltip = `Subtasks start in the future: ${dateLabel}`;
  if (!allActiveChildrenStartLater) {
    tooltip = `Some subtasks start later. Earliest: ${dateLabel}`;
  } else if (distinctStartDays.size > 1) {
    tooltip = `Subtasks start on different dates. Earliest: ${dateLabel}`;
  }
  return { date: earliestStart, tooltip, derived: true };
}

export function resolveFutureStartSummary(task, { childTasks = [], now = new Date() } = {}) {
  const ownStart = getFutureStartDate(task, now);
  if (ownStart) {
    return {
      date: ownStart,
      tooltip: "Starts in the future",
      derived: false
    };
  }
  return resolveChildFutureStartSummary(childTasks, now);
}

function shouldSuppressRepeatAlertIcons(task) {
  const isRepeating = task?.repeat && task.repeat.type !== TASK_REPEAT_NONE;
  return Boolean(isRepeating && task?.suppressMissedRepeatNotifications);
}

export function buildSummaryIconFlags(task, options) {
  const { childTasks = [], hasChildren, now, context } = options;
  const isRepeating = task.repeat && task.repeat.type !== TASK_REPEAT_NONE;
  const suppressSummaryIcons = isRepeating && hasChildren;
  const suppressRepeatAlertIcons = shouldSuppressRepeatAlertIcons(task);
  const futureStartSummary = suppressSummaryIcons
    ? null
    : resolveFutureStartSummary(task, { childTasks, now });
  return {
    showFutureStartIcon: Boolean(futureStartSummary),
    futureStartTooltip: futureStartSummary?.tooltip || "",
    futureStartDate: futureStartSummary?.date || null,
    futureStartDerived: Boolean(futureStartSummary?.derived),
    showOutOfRangeIcon: suppressSummaryIcons
      ? false
      : Boolean(context.firstOccurrenceOutOfRangeByTaskId?.get(task.id)),
    showUnscheduledIcon: suppressSummaryIcons || suppressRepeatAlertIcons
      ? false
      : Boolean(context.firstOccurrenceUnscheduledByTaskId?.get(task.id)),
    unscheduledOccurrenceDate:
      context.firstOccurrenceUnscheduledOccurrenceDateByTaskId?.get(task.id) || null
  };
}

function buildTaskSummaryRowElement() {
  const summaryRow = document.createElement("div");
  summaryRow.className = "task-summary-row";
  summaryRow.setAttribute("data-test-skedpal", "task-summary-row");
  summaryRow.style.display = "flex";
  summaryRow.style.alignItems = "center";
  summaryRow.style.marginTop = "0";
  summaryRow.style.marginLeft = state.tasksCalendarSplit ? "0" : "auto";
  summaryRow.style.gap = "0.35rem";
  if (state.tasksCalendarSplit) {
    summaryRow.classList.add("task-summary-row--stacked");
  }
  return summaryRow;
}

function buildSummaryIcon({ tooltip, testId, iconSvg, color, ariaLabel = "", dataset = null }) {
  const icon = dataset ? document.createElement("button") : document.createElement("span");
  if (dataset) {
    icon.type = "button";
    Object.entries(dataset).forEach(([key, value]) => {
      icon.dataset[key] = value;
    });
  }
  icon.className = `title-icon-btn task-summary-status-icon${dataset ? " task-summary-status-icon--action" : ""}`;
  if (ariaLabel) {
    if (!dataset) {
      icon.setAttribute("role", "img");
    }
    icon.setAttribute("aria-label", ariaLabel);
  }
  icon.setAttribute("data-skedpal-tooltip", tooltip);
  icon.setAttribute("data-test-skedpal", testId);
  icon.innerHTML = iconSvg;
  icon.style.borderColor = color;
  icon.style.color = color;
  icon.style.cursor = dataset ? "pointer" : "default";
  return icon;
}

function appendScheduledTime(summaryRow, scheduledTimeLabel, tooltip = "") {
  const scheduledTime = document.createElement("span");
  scheduledTime.setAttribute("data-test-skedpal", "task-summary-scheduled-time");
  if (tooltip) {scheduledTime.setAttribute("data-skedpal-tooltip", tooltip);}
  scheduledTime.textContent = scheduledTimeLabel;
  summaryRow.appendChild(scheduledTime);
}

function formatViewCalendarTooltipDate(date) {
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) {
    return "";
  }
  const dateLabel = taskSummaryDateFormatter.format(date);
  const timeLabel = formatEventStartTime(date);
  return `${dateLabel}, ${timeLabel}`;
}

function buildViewCalendarLabels(scheduledDate) {
  const dateLabel = formatViewCalendarTooltipDate(scheduledDate);
  return {
    tooltip: dateLabel || "View on calendar",
    ariaLabel: dateLabel ? `View on calendar: ${dateLabel}` : "View on calendar"
  };
}

function findScheduledInstanceForStart(task, scheduledDate) {
  const targetMs = scheduledDate instanceof Date ? scheduledDate.getTime() : Number.NaN;
  if (!Number.isFinite(targetMs)) {return null;}
  const instances = Array.isArray(task?.scheduledInstances) ? task.scheduledInstances : [];
  return instances.find((instance) => {
    const start = new Date(instance?.start || "");
    return !Number.isNaN(start.getTime()) && start.getTime() === targetMs;
  }) || null;
}

function buildViewCalendarButton(task, scheduledDate) {
  const viewCalendarBtn = document.createElement("button");
  const { tooltip, ariaLabel } = buildViewCalendarLabels(scheduledDate);
  const scheduledInstance = findScheduledInstanceForStart(task, scheduledDate);
  viewCalendarBtn.type = "button";
  viewCalendarBtn.className = "title-icon-btn task-summary-calendar";
  viewCalendarBtn.setAttribute("data-skedpal-tooltip", tooltip);
  viewCalendarBtn.setAttribute("aria-label", ariaLabel);
  viewCalendarBtn.dataset.viewCalendarTask = task.id;
  viewCalendarBtn.dataset.viewCalendarStart = scheduledDate.toISOString();
  viewCalendarBtn.dataset.viewCalendarOccurrenceId = scheduledInstance?.occurrenceId || "";
  viewCalendarBtn.setAttribute("data-test-skedpal", "task-summary-view-calendar");
  viewCalendarBtn.innerHTML = calendarIconSvg;
  return viewCalendarBtn;
}

function appendCalendarRepeatSummary(summaryRow, task, status) {
  if (status.scheduledStart) {
    appendScheduledTime(summaryRow, status.label, status.tooltip);
    return buildViewCalendarButton(task, status.scheduledStart);
  }
  if (status.variant === "no-match") {
    summaryRow.appendChild(buildSummaryIcon({
      tooltip: status.tooltip,
      testId: "task-summary-calendar-repeat",
      iconSvg: `<svg aria-hidden="true" data-test-skedpal="calendar-no-match-icon" viewBox="0 0 14 14"
        width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round">
        <rect data-test-skedpal="calendar-no-match-frame" x="1.5" y="2.5" width="11" height="10" rx="2"></rect>
        <path data-test-skedpal="calendar-no-match-header" d="M4 1.5v2M10 1.5v2M1.5 5h11"></path>
        <path data-test-skedpal="calendar-no-match-cross" d="M5 7l4 3.5M9 7l-4 3.5"></path>
      </svg>`,
      color: TASK_CARD_WARNING_COLOR,
      ariaLabel: status.label
    }));
    return null;
  }
  const label = document.createElement("span");
  label.className = "task-summary-calendar-repeat";
  label.setAttribute("data-test-skedpal", "task-summary-calendar-repeat");
  label.setAttribute("data-skedpal-tooltip", status.tooltip);
  label.dataset.status = status.variant;
  label.textContent = status.label;
  summaryRow.appendChild(label);
  return null;
}

function appendScheduleSummary(summaryRow, task) {
  if (!task.scheduledStart) {return null;}
  const scheduledDate = new Date(task.scheduledStart);
  if (Number.isNaN(scheduledDate.getTime())) {return null;}
  appendScheduledTime(summaryRow, formatEventStartTime(scheduledDate));
  return buildViewCalendarButton(task, scheduledDate);
}

function getOnHoldReleaseDataset(options) {
  if (options.onHoldReleaseTaskId) {
    return {
      setTaskHold: options.onHoldReleaseTaskId,
      taskHoldActive: "true"
    };
  }
  if (options.onHoldReleaseSectionId && options.onHoldReleaseSubsectionId) {
    return {
      parentSection: options.onHoldReleaseSectionId,
      holdSubsection: options.onHoldReleaseSubsectionId,
      holdActive: "true"
    };
  }
  return null;
}

function appendOccurrenceStatusIcon(summaryRow, options, task) {
  if (options.showOnHoldIcon) {
    const releaseDataset = getOnHoldReleaseDataset(options);
    const canReleaseHold = Boolean(releaseDataset);
    const holdLabel = options.onHoldLabel || "On hold";
    summaryRow.appendChild(buildSummaryIcon({
      tooltip: holdLabel,
      testId: "task-summary-on-hold",
      iconSvg: holdIconSvg,
      color: themeColors.amber400,
      ariaLabel: canReleaseHold ? `Release hold: ${holdLabel}` : holdLabel,
      dataset: canReleaseHold ? releaseDataset : null
    }));
    return true;
  }
  if (options.showOutOfRangeIcon) {
    summaryRow.appendChild(buildSummaryIcon({
      tooltip: "First occurrence is outside the planning window",
      testId: "task-summary-out-of-range",
      iconSvg: outOfRangeIconSvg,
      color: TASK_CARD_WARNING_COLOR
    }));
    return true;
  }
  if (options.showFutureStartIcon) {
    summaryRow.appendChild(buildSummaryIcon({
      tooltip: options.futureStartTooltip || "Starts in the future",
      testId: "task-summary-future-start",
      iconSvg: outOfRangeIconSvg,
      color: themeColors.lime400
    }));
    return true;
  }
  if (options.showUnscheduledIcon) {
    summaryRow.appendChild(buildSummaryIcon({
      tooltip: formatFirstUnscheduledTaskMessage(options.unscheduledOccurrenceDate, task.repeat),
      testId: "task-summary-unscheduled",
      iconSvg: unscheduledIconSvg,
      color: themeColors.red400
    }));
    return true;
  }
  return false;
}

export function buildTaskSummaryRow(task, options = {}) {
  const summaryRow = buildTaskSummaryRowElement();
  const status = getTaskCalendarRepeatStatus(task, options.now);
  const viewCalendarBtn = status
    ? appendCalendarRepeatSummary(summaryRow, task, status)
    : appendScheduleSummary(summaryRow, task);
  let hasContent = Boolean(status || viewCalendarBtn);
  hasContent = appendOccurrenceStatusIcon(summaryRow, options, task) || hasContent;
  if (viewCalendarBtn) {
    summaryRow.appendChild(viewCalendarBtn);
  }
  return hasContent ? summaryRow : null;
}

function localDateKeyToDate(key) {
  const match = String(key || "").match(/^(\d{4})-(\d{2})-(\d{2})$/u);
  if (!match) {return null;}
  const [year, month, day] = match.slice(1).map(Number);
  const date = new Date(year, month - 1, day);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function getTaskDueReminderLabel(task, now = new Date()) {
  if (!task?.deadline || task.completed) {return "";}
  const deadlineKey = getLocalDateKey(task.deadline);
  const todayKey = getLocalDateKey(now);
  const deadlineDate = localDateKeyToDate(deadlineKey);
  const todayDate = localDateKeyToDate(todayKey);
  if (!deadlineDate || !todayDate) {return "";}
  const daysUntilDue = Math.round((deadlineDate.getTime() - todayDate.getTime()) / MS_PER_DAY);
  if (daysUntilDue < 0 || daysUntilDue > TASK_CARD_DEADLINE_REMINDER_DAYS) {return "";}
  if (daysUntilDue === 0) {return "Due today";}
  if (daysUntilDue === 1) {return "Due tomorrow";}
  return `Due in ${daysUntilDue} days`;
}

export function buildTaskDueReminderBadge(task, now = new Date()) {
  const labelText = getTaskDueReminderLabel(task, now);
  if (!labelText) {return null;}
  const badge = document.createElement("span");
  badge.className = "task-due-reminder inline-flex items-center gap-1 text-xs font-semibold";
  badge.setAttribute("data-test-skedpal", "task-due-reminder");
  badge.setAttribute("data-skedpal-tooltip", labelText);
  badge.style.color = TASK_CARD_WARNING_COLOR;

  const dot = document.createElement("span");
  dot.className = "task-due-reminder-dot";
  dot.setAttribute("data-test-skedpal", "task-due-reminder-dot");
  dot.setAttribute("aria-hidden", "true");
  dot.style.width = "4px";
  dot.style.height = "4px";
  dot.style.borderRadius = "var(--radius-ui-pill)";
  dot.style.backgroundColor = TASK_CARD_WARNING_COLOR;

  const label = document.createElement("span");
  label.setAttribute("data-test-skedpal", "task-due-reminder-label");
  label.textContent = labelText;

  badge.appendChild(dot);
  badge.appendChild(label);
  return badge;
}

export function buildTaskScheduleGroupBadge(task) {
  const name = String(task?.scheduleGroupName || "").trim();
  const groupId = String(task?.scheduleGroupId || "").trim();
  if (!groupId || !name) {return null;}
  const badge = document.createElement("span");
  badge.className = "task-schedule-group-badge inline-flex items-center gap-1 text-xs font-semibold";
  badge.setAttribute("data-test-skedpal", "task-schedule-group-badge");
  badge.setAttribute("data-skedpal-tooltip", `Same-day group: ${name}`);
  badge.style.color = themeColors.sky400;

  const dot = document.createElement("span");
  dot.className = "task-schedule-group-badge-dot";
  dot.setAttribute("data-test-skedpal", "task-schedule-group-badge-dot");
  dot.setAttribute("aria-hidden", "true");
  dot.style.width = "4px";
  dot.style.height = "4px";
  dot.style.borderRadius = "var(--radius-ui-pill)";
  dot.style.backgroundColor = themeColors.sky400;

  const label = document.createElement("span");
  label.setAttribute("data-test-skedpal", "task-schedule-group-badge-label");
  label.textContent = name;

  badge.appendChild(dot);
  badge.appendChild(label);
  return badge;
}

export function getTaskMissedBadgeLabel(row) {
  if (!row) {return "";}
  const expectedCount = Number(row.expectedCount) || 0;
  const missedLastRun = Number(row.missedLastRun) || 0;
  const missedCount = Number(row.missedCount) || 0;
  if (expectedCount > 0 && missedLastRun > 0) {
    return `Missed ${missedLastRun} of ${expectedCount}`;
  }
  if (missedCount > 0) {
    return `Missed ${missedCount}`;
  }
  return "";
}

export function buildTaskMissedBadge(row) {
  const labelText = getTaskMissedBadgeLabel(row);
  if (!labelText) {return null;}
  const badge = document.createElement("span");
  badge.className = "task-missed-badge inline-flex items-center gap-1 text-xs font-semibold";
  badge.setAttribute("data-test-skedpal", "task-missed-badge");
  badge.setAttribute("data-skedpal-tooltip", labelText);
  badge.style.color = TASK_CARD_MISSED_COLOR;

  const dot = document.createElement("span");
  dot.className = "task-missed-badge-dot";
  dot.setAttribute("data-test-skedpal", "task-missed-badge-dot");
  dot.setAttribute("aria-hidden", "true");
  dot.style.width = "4px";
  dot.style.height = "4px";
  dot.style.borderRadius = "var(--radius-ui-pill)";
  dot.style.backgroundColor = TASK_CARD_MISSED_COLOR;

  const label = document.createElement("span");
  label.setAttribute("data-test-skedpal", "task-missed-badge-label");
  label.textContent = labelText;

  badge.appendChild(dot);
  badge.appendChild(label);
  return badge;
}

function buildRepeatStreakTitle(streak) {
  if (!streak?.current) {return "";}
  if (streak.isLastChance) {
    return `Streak ${streak.current}. Last chance.`;
  }
  if (streak.isAtRisk) {
    return `Streak ${streak.current}. At risk.`;
  }
  if (streak.hasOpenCycle && streak.dueAt) {
    return `Streak ${streak.current}. Due ${new Date(streak.dueAt).toLocaleDateString()}.`;
  }
  return `Streak ${streak.current}.`;
}

export function buildRepeatStreakBadge(streak) {
  if (!streak?.shouldDisplay || !streak?.current) {return null;}
  const badge = document.createElement("span");
  badge.className =
    "task-repeat-streak-badge inline-flex items-center gap-1 border px-2 py-1 text-xs font-semibold";
  badge.setAttribute("data-test-skedpal", "task-repeat-streak");
  badge.setAttribute("data-skedpal-tooltip", buildRepeatStreakTitle(streak));
  const accentColor = streak.isLastChance
    ? themeColors.red400
    : themeColors.amber400;
  badge.style.borderColor = accentColor;
  badge.style.color = accentColor;
  badge.style.setProperty?.("--task-repeat-streak-fill", `${accentColor}1a`);
  badge.style["--task-repeat-streak-fill"] = `${accentColor}1a`;
  badge.style.borderRadius = "var(--radius-ui-sm)";

  const icon = document.createElement("span");
  icon.setAttribute("data-test-skedpal", "task-repeat-streak-icon");
  icon.innerHTML = streakIconSvg;

  const label = document.createElement("span");
  label.setAttribute("data-test-skedpal", "task-repeat-streak-value");
  label.textContent = String(streak.current);

  badge.appendChild(icon);
  badge.appendChild(label);
  return badge;
}
