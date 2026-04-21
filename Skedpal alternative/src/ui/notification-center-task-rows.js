import {
  TASK_REPEAT_NONE,
  TASK_STATUS_UNSCHEDULED,
  deferIconSvg
} from "./constants.js";
import { getRepeatStreak } from "../core/scheduler/repeat-streaks.js";
import { state } from "./state/page-state.js";
import { getMissedTaskRows } from "./report.js";
import { renderTaskCard } from "./tasks/task-card.js";
import { normalizeTimeMap } from "./utils.js";

function formatMissedTaskMessage(row) {
  if (row.expectedCount > 0) {
    return `Missed ${row.missedLastRun} of ${row.expectedCount}`;
  }
  return `Missed ${row.missedCount}`;
}

function shouldIncludeMissedTaskRow(row) {
  if (!row) {return false;}
  if (row.expectedCount > 0) {
    return Number(row.missedLastRun) > 0;
  }
  return Number(row.missedCount) > 0;
}

function shouldIncludeTaskIssueRow(row) {
  return Boolean(row?.firstOccurrenceUnscheduled) || shouldIncludeMissedTaskRow(row);
}

function buildMissedNotificationSummaryTexts(row) {
  return shouldIncludeMissedTaskRow(row) ? [formatMissedTaskMessage(row)] : [];
}

function getSectionLabel(sectionId, settings = state.settingsCache) {
  if (!sectionId) {return "No section";}
  const section = (settings?.sections || []).find((entry) => entry.id === sectionId);
  return section?.name || "Untitled section";
}

function getSubsectionLabel(sectionId, subsectionId, settings = state.settingsCache) {
  if (!subsectionId) {return "No subsection";}
  const subsection = (settings?.subsections?.[sectionId] || [])
    .find((entry) => entry.id === subsectionId);
  return subsection?.name || "Untitled subsection";
}

function getTaskTimeMapIds(task) {
  return Array.isArray(task?.timeMapIds) ? task.timeMapIds : [];
}

function toNumber(value) {
  return Number(value) || 0;
}

function toText(value, fallback = "") {
  return typeof value === "string" ? value : fallback;
}

function getReminderSummaryText(overdueCount) {
  return `${overdueCount} overdue reminder${overdueCount === 1 ? "" : "s"}`;
}

function getStreakSummaryText(streak) {
  return streak?.isLastChance ? "Last chance" : "At risk";
}

export function buildNotificationTaskRowContext(rows) {
  const timeMapById = new Map(
    (state.tasksTimeMapsCache || []).map((timeMap) => [timeMap.id, normalizeTimeMap(timeMap)])
  );
  return {
    tasks: rows,
    timeMapById,
    collapsedTasks: new Set(),
    expandedTaskDetails:
      state.expandedTaskDetails instanceof Set ? state.expandedTaskDetails : new Set(),
    hideSummaryRow: true,
    computeTotalDuration: (task) => toNumber(task?.durationMin),
    getTaskDepthById: () => 0,
    getSectionName: () => "",
    getSubsectionName: () => ""
  };
}

function buildFirstOccurrenceIssueLabel() {
  const issueText = document.createElement("span");
  issueText.className = "font-medium text-red-300";
  issueText.setAttribute("data-test-skedpal", "notification-center-task-first-unscheduled");
  issueText.textContent = "First occurrence is unscheduled";
  return issueText;
}

function buildNotificationTaskSummaryRow(row) {
  const summaryRow = document.createElement("div");
  summaryRow.className = "task-summary-row";
  summaryRow.setAttribute("data-test-skedpal", "notification-center-task-summary");
  summaryRow.style.display = "flex";
  summaryRow.style.alignItems = "center";
  summaryRow.style.marginLeft = "auto";
  summaryRow.style.gap = "0.35rem";
  if (row.firstOccurrenceUnscheduled) {
    summaryRow.appendChild(buildFirstOccurrenceIssueLabel());
  }
  const summaryTexts = Array.isArray(row.notificationSummaryTexts)
    ? row.notificationSummaryTexts.filter(Boolean)
    : [];
  summaryTexts.forEach((text, index) => {
    const summaryText = document.createElement("span");
    summaryText.textContent = text;
    summaryText.setAttribute(
      "data-test-skedpal",
      `notification-center-task-summary-text-${index}`
    );
    summaryRow.appendChild(summaryText);
  });
  if (row.repeat && row.repeat.type !== TASK_REPEAT_NONE) {
    const delayBtn = document.createElement("button");
    delayBtn.type = "button";
    delayBtn.className = "title-icon-btn";
    delayBtn.title = "Delay occurrence";
    delayBtn.setAttribute("aria-label", "Delay occurrence");
    delayBtn.setAttribute("data-test-skedpal", "notification-center-task-delay");
    delayBtn.dataset.reportDelay = row.id;
    delayBtn.innerHTML = deferIconSvg;
    summaryRow.appendChild(delayBtn);
  }
  return summaryRow;
}

function appendNotificationTaskSummary(card, row) {
  const actionsWrap = card.querySelector?.(".task-actions-wrap");
  if (!actionsWrap) {return;}
  actionsWrap.appendChild(buildNotificationTaskSummaryRow(row));
}

function buildReminderNotificationRow(task, overdueCount, earliestTime) {
  const taskId = toText(task?.id, `reminder-task-${Date.now()}`);
  return {
    ...task,
    id: taskId,
    title: toText(task?.title, "Untitled task"),
    status: toText(task?.scheduleStatus, TASK_STATUS_UNSCHEDULED),
    priority: toNumber(task?.priority),
    durationMin: toNumber(task?.durationMin),
    minBlockMin: toNumber(task?.minBlockMin),
    deadline: toText(task?.deadline),
    startFrom: toText(task?.startFrom),
    section: toText(task?.section),
    subsection: toText(task?.subsection),
    subtaskParentId: toText(task?.subtaskParentId),
    link: toText(task?.link),
    repeat: task?.repeat || null,
    scheduledStart: toText(task?.scheduledStart),
    scheduledEnd: toText(task?.scheduledEnd),
    completed: Boolean(task?.completed),
    timeMapIds: getTaskTimeMapIds(task),
    sectionLabel: getSectionLabel(task?.section, state.settingsCache),
    subsectionLabel: getSubsectionLabel(task?.section, task?.subsection, state.settingsCache),
    notificationSummaryTexts: [getReminderSummaryText(overdueCount)],
    notificationCreatedAt:
      Number.isFinite(earliestTime) ? new Date(earliestTime).toISOString() : ""
  };
}

function appendNotificationSummary(existing, summaryText) {
  if (!existing || !summaryText) {return;}
  const summaries = Array.isArray(existing.notificationSummaryTexts)
    ? existing.notificationSummaryTexts
    : [];
  if (summaries.includes(summaryText)) {return;}
  existing.notificationSummaryTexts = [...summaries, summaryText];
}

function setEarlierNotificationCreatedAt(existing, createdAt) {
  if (!existing || !createdAt) {return;}
  const nextTime = Date.parse(createdAt);
  const currentTime = Date.parse(existing.notificationCreatedAt || "");
  if (!Number.isFinite(nextTime)) {return;}
  if (!Number.isFinite(currentTime) || nextTime < currentTime) {
    existing.notificationCreatedAt = createdAt;
  }
}

export function getAtRiskStreakCount(tasks = state.tasksCache, options = {}) {
  const now = options.now instanceof Date ? options.now : new Date(options.now || Date.now());
  return (tasks || []).reduce((count, task) => {
    if (task?.completed) {return count;}
    const streak = getRepeatStreak(task, { now });
    return streak.isAtRisk ? count + 1 : count;
  }, 0);
}

function shouldSuppressMissedSummaryForTask(task, now) {
  if (!task || task.completed) {return false;}
  const streak = getRepeatStreak(task, { now });
  return streak.isAtRisk;
}

export function getNotificationTaskRows(tasks = state.tasksCache, options = {}) {
  const rows = [];
  const rowsById = new Map();
  const now = options.now instanceof Date ? options.now : new Date(options.now || Date.now());
  const nowTime = now.getTime();
  getMissedTaskRows(tasks, state.settingsCache, now).forEach((row) => {
    const task = (tasks || []).find((entry) => entry?.id && entry.id === row.id) || null;
    if (shouldSuppressMissedSummaryForTask(task, now)) {return;}
    if (!shouldIncludeTaskIssueRow(row)) {return;}
    const entry = {
      ...row,
      notificationSummaryTexts: buildMissedNotificationSummaryTexts(row),
      notificationCreatedAt: row.deadline || row.startFrom || ""
    };
    rows.push(entry);
    rowsById.set(entry.id, entry);
  });
  (tasks || []).forEach((task) => {
    if (task?.completed) {return;}
    const reminders = Array.isArray(task?.reminders) ? task.reminders : [];
    let overdueCount = 0;
    let earliestTime = Number.POSITIVE_INFINITY;
    reminders.forEach((entry) => {
      if (!entry || entry.dismissedAt) {return;}
      const remindTime = Date.parse(entry.remindAt);
      if (!Number.isFinite(remindTime) || remindTime > nowTime) {return;}
      overdueCount += 1;
      earliestTime = Math.min(earliestTime, remindTime);
    });
    if (overdueCount <= 0) {return;}
    const existing = rowsById.get(task?.id || "");
    if (existing) {
      appendNotificationSummary(existing, getReminderSummaryText(overdueCount));
      setEarlierNotificationCreatedAt(
        existing,
        Number.isFinite(earliestTime) ? new Date(earliestTime).toISOString() : ""
      );
      return;
    }
    const reminderRow = buildReminderNotificationRow(task, overdueCount, earliestTime);
    rows.push(reminderRow);
    rowsById.set(reminderRow.id, reminderRow);
  });
  (tasks || []).forEach((task) => {
    if (task?.completed) {return;}
    const streak = getRepeatStreak(task, { now });
    if (!streak.isAtRisk) {return;}
    const summaryText = getStreakSummaryText(streak);
    const createdAt = streak.dueAt instanceof Date ? streak.dueAt.toISOString() : "";
    const existing = rowsById.get(task?.id || "");
    if (existing) {
      appendNotificationSummary(existing, summaryText);
      setEarlierNotificationCreatedAt(existing, createdAt);
      return;
    }
    const streakRow = {
      ...buildReminderNotificationRow(task, 0, Number.NaN),
      notificationSummaryTexts: [summaryText],
      notificationCreatedAt: createdAt
    };
    rows.push(streakRow);
    if (task?.id) {
      rowsById.set(task.id, streakRow);
    }
  });
  return rows;
}

export function buildNotificationCenterTaskRow(row, context) {
  const wrap = document.createElement("div");
  wrap.setAttribute("data-test-skedpal", "notification-center-task-row");
  const card = renderTaskCard(row, context);
  appendNotificationTaskSummary(card, row);
  wrap.appendChild(card);
  return wrap;
}
