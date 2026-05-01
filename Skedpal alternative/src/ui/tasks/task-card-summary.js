import {
  FIRST_UNSCHEDULED_TASK_MESSAGE,
  TASK_REPEAT_NONE,
  calendarIconSvg,
  outOfRangeIconSvg,
  streakIconSvg,
  unscheduledIconSvg
} from "../constants.js";
import { themeColors } from "../theme.js";
import { state } from "../state/page-state.js";

function shouldShowFutureStartIcon(task, now) {
  if (!task || task.completed) {return false;}
  if (task.scheduledStart) {return false;}
  if (!task.startFrom) {return false;}
  const startFrom = new Date(task.startFrom);
  if (Number.isNaN(startFrom.getTime())) {return false;}
  return startFrom > now;
}

export function buildSummaryIconFlags(task, options) {
  const { hasChildren, now, context } = options;
  const isRepeating = task.repeat && task.repeat.type !== TASK_REPEAT_NONE;
  const suppressSummaryIcons = isRepeating && hasChildren;
  return {
    showFutureStartIcon: suppressSummaryIcons ? false : shouldShowFutureStartIcon(task, now),
    showOutOfRangeIcon: suppressSummaryIcons
      ? false
      : Boolean(context.firstOccurrenceOutOfRangeByTaskId?.get(task.id)),
    showUnscheduledIcon: suppressSummaryIcons
      ? false
      : Boolean(context.firstOccurrenceUnscheduledByTaskId?.get(task.id))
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

function buildSummaryIcon({ tooltip, testId, iconSvg, color, ariaLabel = "" }) {
  const icon = document.createElement("span");
  icon.className = "title-icon-btn task-summary-status-icon";
  if (ariaLabel) {
    icon.setAttribute("role", "img");
    icon.setAttribute("aria-label", ariaLabel);
  }
  icon.setAttribute("data-skedpal-tooltip", tooltip);
  icon.setAttribute("data-test-skedpal", testId);
  icon.innerHTML = iconSvg;
  icon.style.borderColor = color;
  icon.style.color = color;
  icon.style.cursor = "default";
  return icon;
}

function appendScheduledTime(summaryRow, scheduledTimeLabel) {
  const scheduledTime = document.createElement("span");
  scheduledTime.setAttribute("data-test-skedpal", "task-summary-scheduled-time");
  scheduledTime.textContent = scheduledTimeLabel;
  summaryRow.appendChild(scheduledTime);
}

function buildViewCalendarButton(task) {
  const viewCalendarBtn = document.createElement("button");
  viewCalendarBtn.type = "button";
  viewCalendarBtn.className = "title-icon-btn task-summary-calendar";
  viewCalendarBtn.setAttribute("data-skedpal-tooltip", "View on calendar");
  viewCalendarBtn.setAttribute("aria-label", "View on calendar");
  viewCalendarBtn.dataset.viewCalendarTask = task.id;
  viewCalendarBtn.setAttribute("data-test-skedpal", "task-summary-view-calendar");
  viewCalendarBtn.innerHTML = calendarIconSvg;
  return viewCalendarBtn;
}

function appendScheduleSummary(summaryRow, task) {
  if (!task.scheduledStart) {return null;}
  const scheduledDate = new Date(task.scheduledStart);
  if (Number.isNaN(scheduledDate.getTime())) {return null;}
  appendScheduledTime(summaryRow, scheduledDate.toLocaleTimeString([], {
    hour: "numeric",
    minute: "2-digit"
  }));
  return buildViewCalendarButton(task);
}

function appendOccurrenceStatusIcon(summaryRow, options) {
  if (options.showOutOfRangeIcon) {
    summaryRow.appendChild(buildSummaryIcon({
      tooltip: "First occurrence is outside the scheduling horizon",
      testId: "task-summary-out-of-range",
      iconSvg: outOfRangeIconSvg,
      color: themeColors.amber400
    }));
    return true;
  }
  if (options.showFutureStartIcon) {
    summaryRow.appendChild(buildSummaryIcon({
      tooltip: "Starts in the future",
      testId: "task-summary-future-start",
      iconSvg: outOfRangeIconSvg,
      color: themeColors.lime400
    }));
    return true;
  }
  if (options.showUnscheduledIcon) {
    summaryRow.appendChild(buildSummaryIcon({
      tooltip: FIRST_UNSCHEDULED_TASK_MESSAGE,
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
  let hasContent = false;
  const viewCalendarBtn = appendScheduleSummary(summaryRow, task);
  if (task.scheduledStart) {
    hasContent = Boolean(viewCalendarBtn) || hasContent;
  }
  hasContent = appendOccurrenceStatusIcon(summaryRow, options) || hasContent;
  if (viewCalendarBtn) {
    summaryRow.appendChild(viewCalendarBtn);
  }
  return hasContent ? summaryRow : null;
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
