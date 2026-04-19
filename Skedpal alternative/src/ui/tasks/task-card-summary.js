import {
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

export function buildTaskSummaryRow(task, options = {}) {
  const {
    showOutOfRangeIcon = false,
    showUnscheduledIcon = false,
    showFutureStartIcon = false
  } = options;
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
  let hasContent = false;
  let viewCalendarBtn = null;
  if (task.scheduledStart) {
    const scheduledDate = new Date(task.scheduledStart);
    if (!Number.isNaN(scheduledDate)) {
      summaryRow.textContent = scheduledDate.toLocaleTimeString([], {
        hour: "numeric",
        minute: "2-digit"
      });
      hasContent = true;
      viewCalendarBtn = document.createElement("button");
      viewCalendarBtn.type = "button";
      viewCalendarBtn.className = "title-icon-btn task-summary-calendar";
      viewCalendarBtn.setAttribute("data-skedpal-tooltip", "View on calendar");
      viewCalendarBtn.setAttribute("aria-label", "View on calendar");
      viewCalendarBtn.dataset.viewCalendarTask = task.id;
      viewCalendarBtn.setAttribute("data-test-skedpal", "task-summary-view-calendar");
      viewCalendarBtn.innerHTML = calendarIconSvg;
    }
  }
  if (showOutOfRangeIcon) {
    const outOfRangeIcon = document.createElement("span");
    outOfRangeIcon.className = "title-icon-btn";
    outOfRangeIcon.setAttribute(
      "data-skedpal-tooltip",
      "First occurrence is outside the scheduling horizon"
    );
    outOfRangeIcon.setAttribute("data-test-skedpal", "task-summary-out-of-range");
    outOfRangeIcon.innerHTML = outOfRangeIconSvg;
    outOfRangeIcon.style.borderColor = themeColors.amber400;
    outOfRangeIcon.style.color = themeColors.amber400;
    outOfRangeIcon.style.cursor = "default";
    summaryRow.appendChild(outOfRangeIcon);
    hasContent = true;
  } else if (showFutureStartIcon) {
    const futureStartIcon = document.createElement("span");
    futureStartIcon.className = "title-icon-btn";
    futureStartIcon.setAttribute("data-skedpal-tooltip", "Starts in the future");
    futureStartIcon.setAttribute("data-test-skedpal", "task-summary-future-start");
    futureStartIcon.innerHTML = outOfRangeIconSvg;
    futureStartIcon.style.borderColor = themeColors.lime400;
    futureStartIcon.style.color = themeColors.lime400;
    futureStartIcon.style.cursor = "default";
    summaryRow.appendChild(futureStartIcon);
    hasContent = true;
  } else if (showUnscheduledIcon) {
    const unscheduledIcon = document.createElement("span");
    unscheduledIcon.className = "title-icon-btn";
    unscheduledIcon.setAttribute("data-skedpal-tooltip", "First occurrence is unscheduled");
    unscheduledIcon.setAttribute("data-test-skedpal", "task-summary-unscheduled");
    unscheduledIcon.innerHTML = unscheduledIconSvg;
    unscheduledIcon.style.borderColor = themeColors.red400;
    unscheduledIcon.style.color = themeColors.red400;
    unscheduledIcon.style.cursor = "default";
    summaryRow.appendChild(unscheduledIcon);
    hasContent = true;
  }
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
    "inline-flex items-center gap-1 rounded-full border px-2 py-1 text-xs font-semibold";
  badge.setAttribute("data-test-skedpal", "task-repeat-streak");
  badge.setAttribute("data-skedpal-tooltip", buildRepeatStreakTitle(streak));
  const accentColor = streak.isLastChance
    ? themeColors.red400
    : themeColors.amber400;
  badge.style.borderColor = accentColor;
  badge.style.color = accentColor;
  badge.style.backgroundColor = `${accentColor}1a`;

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
