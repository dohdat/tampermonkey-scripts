import {
  NOTIFICATION_TYPE_DUE_SOON,
  NOTIFICATION_TYPE_FIRST_UNSCHEDULED,
  NOTIFICATION_TYPE_MISSED,
  NOTIFICATION_TYPE_OVERDUE,
  NOTIFICATION_TYPE_REMINDER,
  NOTIFICATION_TYPE_STALE_ONE_OFF,
  NOTIFICATION_TYPE_STREAK,
  STALE_ONE_OFF_SUMMARY_REGEX,
  TASK_REPEAT_NONE,
  TASK_STATUS_UNSCHEDULED,
  calendarIconSvg,
  clockIconSvg,
  deferIconSvg,
  reminderIconSvg,
  streakIconSvg,
  unscheduledIconSvg
} from "./constants.js";
import { formatFirstUnscheduledTaskMessage } from "./repeat-unscheduled-message.js";
import { getRepeatStreak } from "../core/scheduler/repeat-streaks.js";
import { buildSchedulingDisabledTaskIdSet } from "../core/scheduler/subsection-scheduling-utils.js";
import { state } from "./state/page-state.js";
import { getMissedTaskRows } from "./report.js";
import { renderTaskCard } from "./tasks/task-card.js";
import { buildNotificationTaskControls } from "./notification-center-dom.js";
import { formatDueSoonDeadlineDate, getDueReminderTime, isDeadlineNotificationReminder } from "./tasks/task-reminder-notification-summary.js";
import { normalizeReminderMessage } from "./tasks/task-reminders-helpers.js";
import { buildOverdueDeadlineSummary } from "./notification-overdue-deadline.js";
import {
  getStaleOneOffAgeDays,
  getStaleOneOffNotificationEntries,
  getStaleOneOffReferenceTime,
  getStaleOneOffSummaryText,
  getStaleOneOffThresholdDays
} from "./notification-stale-one-off-rows.js";
import { normalizeTimeMap } from "./utils.js";
import { buildNotificationTimestamp } from "./notification-center-format.js";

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

function getOverdueReminderSummaryText(count) {
  return `${count} overdue reminder${count === 1 ? "" : "s"}`;
}

function getDueSoonNotificationSummaryText(count) {
  return `${count} due soon notification${count === 1 ? "" : "s"}`;
}

function getDueSoonDeadlineTime(value) {
  const time = Date.parse(value || "");
  return Number.isFinite(time) ? time : Number.POSITIVE_INFINITY;
}

function getDueSoonDeadlineSummaryText(summary) {
  const deadlineLabel = formatDueSoonDeadlineDate(summary?.dueSoonDeadline);
  return deadlineLabel
    ? `Due soon: ${deadlineLabel}`
    : getDueSoonNotificationSummaryText(Number(summary?.dueSoonNotificationCount) || 0);
}

function getReminderNotificationTotal(summary) {
  return (Number(summary?.overdueReminderCount) || 0) +
    (Number(summary?.dueSoonNotificationCount) || 0);
}

function buildReminderNotificationSummaryTexts(summary) {
  const texts = [];
  const overdueReminderCount = Number(summary?.overdueReminderCount) || 0;
  const dueSoonNotificationCount = Number(summary?.dueSoonNotificationCount) || 0;
  if (overdueReminderCount > 0) {
    texts.push(getOverdueReminderSummaryText(overdueReminderCount));
  }
  if (dueSoonNotificationCount > 0) {
    texts.push(getDueSoonDeadlineSummaryText(summary));
  }
  return texts;
}

function getStreakSummaryText(streak) {
  return streak?.isLastChance ? "Last chance" : "At risk";
}

function getNotificationTypeLabel(type) {
  if (type === NOTIFICATION_TYPE_FIRST_UNSCHEDULED) {return "Unscheduled occurrence";}
  if (type === NOTIFICATION_TYPE_MISSED) {return "Missed task";}
  if (type === NOTIFICATION_TYPE_OVERDUE) {return "Overdue deadline";}
  if (type === NOTIFICATION_TYPE_DUE_SOON) {return "Due soon";}
  if (type === NOTIFICATION_TYPE_REMINDER) {return "Reminder";}
  if (type === NOTIFICATION_TYPE_STALE_ONE_OFF) {return "Backlog review";}
  if (type === NOTIFICATION_TYPE_STREAK) {return "Streak risk";}
  return "Task notification";
}

function getNotificationTypeIconSvg(type) {
  if (type === NOTIFICATION_TYPE_FIRST_UNSCHEDULED) {return unscheduledIconSvg;}
  if (type === NOTIFICATION_TYPE_MISSED) {return clockIconSvg;}
  if (type === NOTIFICATION_TYPE_OVERDUE) {return calendarIconSvg;}
  if (type === NOTIFICATION_TYPE_DUE_SOON) {return calendarIconSvg;}
  if (type === NOTIFICATION_TYPE_STREAK) {return streakIconSvg;}
  if (type === NOTIFICATION_TYPE_STALE_ONE_OFF) {return clockIconSvg;}
  return reminderIconSvg;
}

function appendNotificationType(row, type) {
  if (!row || !type) {return;}
  const types = Array.isArray(row.notificationTypes) ? row.notificationTypes : [];
  if (types.includes(type)) {return;}
  row.notificationTypes = [...types, type];
}

function appendNotificationTypes(row, types = []) {
  types.forEach((type) => appendNotificationType(row, type));
}

function getMissedNotificationTypes(row) {
  const types = [];
  if (row?.firstOccurrenceUnscheduled) {
    types.push(NOTIFICATION_TYPE_FIRST_UNSCHEDULED);
  }
  if (shouldIncludeMissedTaskRow(row)) {
    types.push(NOTIFICATION_TYPE_MISSED);
  }
  return types;
}

function getReminderNotificationTypes(summary) {
  const types = [];
  if (Number(summary?.overdueReminderCount) > 0) {
    types.push(NOTIFICATION_TYPE_REMINDER);
  }
  if (Number(summary?.dueSoonNotificationCount) > 0) {
    types.push(NOTIFICATION_TYPE_DUE_SOON);
  }
  return types;
}

function isStaleOneOffSummaryText(summary) {
  return STALE_ONE_OFF_SUMMARY_REGEX.test(summary);
}

const SUMMARY_NOTIFICATION_TYPE_MATCHERS = Object.freeze([
  { type: NOTIFICATION_TYPE_MISSED, matches: (summary) => summary.startsWith("Missed ") },
  {
    type: NOTIFICATION_TYPE_OVERDUE,
    matches: (summary) => summary.startsWith("Overdue:") || summary === "Overdue deadline"
  },
  { type: NOTIFICATION_TYPE_REMINDER, matches: (summary) => summary.includes("overdue reminder") },
  {
    type: NOTIFICATION_TYPE_DUE_SOON,
    matches: (summary) => summary.startsWith("Due soon:") || summary.includes("due soon notification")
  },
  { type: NOTIFICATION_TYPE_STALE_ONE_OFF, matches: isStaleOneOffSummaryText },
  {
    type: NOTIFICATION_TYPE_STREAK,
    matches: (summary) => summary === "At risk" || summary === "Last chance"
  }
]);

function getNotificationTypeFromSummaryText(text) {
  const summary = String(text || "");
  return SUMMARY_NOTIFICATION_TYPE_MATCHERS.find((entry) => entry.matches(summary))?.type || "";
}

function getNotificationTypesFromSummaryTexts(summaryTexts = []) {
  return summaryTexts.map(getNotificationTypeFromSummaryText).filter(Boolean);
}

function getPrimaryNotificationType(row) {
  if (Array.isArray(row?.notificationTypes) && row.notificationTypes.length) {
    return row.notificationTypes[0];
  }
  const inferredTypes = [
    ...getMissedNotificationTypes(row),
    ...getNotificationTypesFromSummaryTexts(row?.notificationSummaryTexts)
  ];
  return inferredTypes[0] || NOTIFICATION_TYPE_REMINDER;
}

export function buildNotificationTaskRowContext(rows) {
  const timeMapById = new Map(
    (state.tasksTimeMapsCache || []).map((timeMap) => [timeMap.id, normalizeTimeMap(timeMap)])
  );
  return {
    tasks: rows,
    suppressZoomTaskHandleIds: new Set(rows.map((row) => row.id)),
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

function buildFirstOccurrenceIssueLabel(row) {
  const issueText = document.createElement("span");
  issueText.className = "font-medium text-red-300";
  issueText.setAttribute("data-test-skedpal", "notification-center-task-first-unscheduled");
  issueText.textContent = formatFirstUnscheduledTaskMessage(
    row?.firstOccurrenceUnscheduledOccurrenceDate,
    row?.repeat
  );
  return issueText;
}

function buildNotificationTaskSummaryRow(row) {
  const summaryRow = document.createElement("div");
  summaryRow.className = "task-summary-row";
  summaryRow.setAttribute("data-test-skedpal", "notification-center-task-summary");
  if (row.firstOccurrenceUnscheduled) {
    summaryRow.appendChild(buildFirstOccurrenceIssueLabel(row));
  }
  // Keep the hidden reminder summary in the read ID for compatibility with existing alerts.
  const overdueReminderSummary = getOverdueReminderSummaryText(row.notificationReminderCount);
  const summaryTexts = Array.isArray(row.notificationSummaryTexts)
    ? row.notificationSummaryTexts.filter((text) => text && text !== overdueReminderSummary)
    : [];
  summaryTexts.forEach((text, index) => {
    const summaryText = document.createElement("span");
    summaryText.textContent = text.replace(/^Overdue: /u, "Was due ").replace(/^Due soon: /u, "Due ");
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
  insertNotificationReminderMessages(actionsWrap, row.notificationReminderMessages);
  const summary = buildNotificationTaskSummaryRow(row);
  if (summary.children.length) {actionsWrap.appendChild(summary);}
}

function insertNotificationTaskMeta(card, label, createdAt) {
  const header = card.querySelector('[data-test-skedpal="task-title-row"]');
  const surface = header?.parentElement;
  if (!surface) {return;}
  const meta = document.createElement("div");
  meta.className = "notification-center__task-meta";
  meta.setAttribute("data-test-skedpal", "notification-center-task-meta");
  const reason = document.createElement("span");
  reason.className = "notification-center__reason";
  reason.textContent = label;
  reason.setAttribute("data-test-skedpal", "notification-center-task-reason");
  meta.appendChild(reason);
  const time = buildNotificationTimestamp(createdAt, "notification-center-task-time");
  if (time) {meta.appendChild(time);}
  surface.insertBefore(meta, header);
}

function insertNotificationReminderMessages(summarySlot, messages = []) {
  const header = summarySlot.parentElement;
  if (!header || !messages.length) {return;}
  messages.forEach((message) => {
    const detail = document.createElement("p");
    detail.className = "notification-center__reminder-message";
    detail.setAttribute("data-test-skedpal", "notification-center-reminder-message");
    detail.textContent = message;
    header.insertBefore(detail, summarySlot);
  });
}

function buildReminderNotificationRow(task, summary = {}) {
  const taskId = toText(task?.id, `reminder-task-${Date.now()}`);
  const earliestTime = Number(summary.earliestTime);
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
    notificationTypes: getReminderNotificationTypes(summary),
    notificationSummaryTexts: buildReminderNotificationSummaryTexts(summary),
    notificationReminderMessages: summary.reminderMessages,
    notificationReminderCount: Number(summary.overdueReminderCount) || 0,
    notificationDeadlineNotificationCount: Number(summary.dueSoonNotificationCount) || 0,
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

function appendReminderSummary(existing, summary) {
  if (!existing || getReminderNotificationTotal(summary) <= 0) {return;}
  appendNotificationTypes(existing, getReminderNotificationTypes(summary));
  buildReminderNotificationSummaryTexts(summary).forEach((summaryText) => {
    appendNotificationSummary(existing, summaryText);
  });
  existing.notificationReminderMessages = summary.reminderMessages;
  existing.notificationReminderCount =
    (Number(existing.notificationReminderCount) || 0) +
    (Number(summary.overdueReminderCount) || 0);
  existing.notificationDeadlineNotificationCount =
    (Number(existing.notificationDeadlineNotificationCount) || 0) +
    (Number(summary.dueSoonNotificationCount) || 0);
}

function appendStaleOneOffSummary(existing, task, nowTime, thresholdDays, ageTask = task) {
  const ageDays = getStaleOneOffAgeDays(ageTask, nowTime);
  appendNotificationType(existing, NOTIFICATION_TYPE_STALE_ONE_OFF);
  appendNotificationSummary(existing, getStaleOneOffSummaryText(task, thresholdDays));
  existing.staleOneOffTask = true;
  existing.staleOneOffTaskAgeDays = ageDays;
  existing.staleOneOffTaskSnoozeDays = thresholdDays;
  setEarlierNotificationCreatedAt(
    existing,
    Number.isFinite(getStaleOneOffReferenceTime(ageTask))
      ? new Date(getStaleOneOffReferenceTime(ageTask)).toISOString()
      : ""
  );
}

function buildStaleOneOffNotificationRow(task, nowTime, thresholdDays, ageTask = task) {
  const ageDays = getStaleOneOffAgeDays(ageTask, nowTime);
  const referenceTime = getStaleOneOffReferenceTime(ageTask);
  return {
    ...buildReminderNotificationRow(task, { earliestTime: referenceTime }),
    notificationTypes: [NOTIFICATION_TYPE_STALE_ONE_OFF],
    notificationSummaryTexts: [getStaleOneOffSummaryText(task, thresholdDays)],
    staleOneOffTask: true,
    staleOneOffTaskAgeDays: ageDays,
    staleOneOffTaskSnoozeDays: thresholdDays,
    notificationCreatedAt: Number.isFinite(referenceTime)
      ? new Date(referenceTime).toISOString()
      : ""
  };
}

function buildTaskReminderNotificationSummary(task, nowTime) {
  const reminders = Array.isArray(task?.reminders) ? task.reminders : [];
  const messages = new Set();
  const summary = {
    overdueReminderCount: 0,
    dueSoonNotificationCount: 0,
    dueSoonDeadline: "",
    dueSoonDeadlineTime: Number.POSITIVE_INFINITY,
    earliestTime: Number.POSITIVE_INFINITY
  };
  reminders.forEach((entry) => {
    const remindTime = getDueReminderTime(entry, nowTime);
    if (!Number.isFinite(remindTime)) {return;}
    if (isDeadlineNotificationReminder(entry)) {
      summary.dueSoonNotificationCount += 1;
      const deadline = entry.deadline || task?.deadline || "";
      const deadlineTime = getDueSoonDeadlineTime(deadline);
      if (deadlineTime < summary.dueSoonDeadlineTime) {
        summary.dueSoonDeadline = deadline;
        summary.dueSoonDeadlineTime = deadlineTime;
      }
    } else {
      summary.overdueReminderCount += 1;
      const message = normalizeReminderMessage(entry.message);
      if (message) {messages.add(message);}
    }
    summary.earliestTime = Math.min(summary.earliestTime, remindTime);
  });
  return { ...summary, reminderMessages: [...messages] };
}

function appendOverdueDeadlineSummary(existing, summary) {
  if (!existing || !summary) {return;}
  appendNotificationType(existing, NOTIFICATION_TYPE_OVERDUE);
  appendNotificationSummary(existing, summary.summaryText);
  setEarlierNotificationCreatedAt(
    existing,
    Number.isFinite(summary.deadlineTime) ? new Date(summary.deadlineTime).toISOString() : ""
  );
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

function appendStaleOneOffRows(tasks, rows, rowsById, nowTime, thresholdDays, settings) {
  getStaleOneOffNotificationEntries(tasks, nowTime, thresholdDays, settings)
    .forEach(({ task, notificationTask }) => {
    const existing = rowsById.get(notificationTask?.id || "");
    if (existing) {
      appendStaleOneOffSummary(existing, notificationTask, nowTime, thresholdDays, task);
      return;
    }
    const staleRow = buildStaleOneOffNotificationRow(
      notificationTask,
      nowTime,
      thresholdDays,
      task
    );
    rows.push(staleRow);
    if (notificationTask?.id) {
      rowsById.set(notificationTask.id, staleRow);
    }
  });
}

function isSchedulingDisabledTask(task, schedulingDisabledTaskIds) {
  return Boolean(task?.id && schedulingDisabledTaskIds?.has(task.id));
}

function getOverdueDeadlineNotificationTask(task, tasksById) {
  let notificationTask = task;
  const visited = new Set([task?.id]);
  let parentId = task?.subtaskParentId;
  while (parentId && !visited.has(parentId)) {
    visited.add(parentId);
    const parent = tasksById.get(parentId);
    if (!parent || parent.completed) {break;}
    notificationTask = parent;
    parentId = parent.subtaskParentId;
  }
  return notificationTask;
}

function appendOverdueDeadlineRows(tasks, rows, rowsById, nowTime) {
  const tasksById = new Map(
    (tasks || []).filter((task) => task?.id).map((task) => [task.id, task])
  );
  (tasks || []).forEach((task) => {
    const overdueDeadlineSummary = buildOverdueDeadlineSummary(task, nowTime);
    if (!overdueDeadlineSummary) {return;}
    const notificationTask = getOverdueDeadlineNotificationTask(task, tasksById);
    const existing = rowsById.get(notificationTask?.id || "");
    if (existing) {
      appendOverdueDeadlineSummary(existing, overdueDeadlineSummary);
      return;
    }
    const overdueRow = buildReminderNotificationRow(notificationTask, {
      earliestTime: overdueDeadlineSummary.deadlineTime
    });
    overdueRow.notificationTypes = [NOTIFICATION_TYPE_OVERDUE];
    overdueRow.notificationSummaryTexts = [overdueDeadlineSummary.summaryText];
    overdueRow.notificationCreatedAt =
      Number.isFinite(overdueDeadlineSummary.deadlineTime)
        ? new Date(overdueDeadlineSummary.deadlineTime).toISOString()
        : "";
    rows.push(overdueRow);
    if (notificationTask?.id) {
      rowsById.set(notificationTask.id, overdueRow);
    }
  });
}

export function getNotificationTaskRows(tasks = state.tasksCache, options = {}) {
  const rows = [];
  const rowsById = new Map();
  const settings = options.settings || state.settingsCache;
  const now = options.now instanceof Date ? options.now : new Date(options.now || Date.now());
  const nowTime = now.getTime();
  const showScheduleIssues = typeof options.scheduleIssueNotificationsEnabled === "boolean"
    ? options.scheduleIssueNotificationsEnabled
    : Boolean(state.scheduleIssueNotificationsEnabled);
  const staleOneOffThresholdDays = getStaleOneOffThresholdDays(settings);
  const schedulingDisabledTaskIds = buildSchedulingDisabledTaskIdSet(tasks, settings);
  getMissedTaskRows(tasks, settings, now).forEach((row) => {
    const issueRow = showScheduleIssues ? row : { ...row, firstOccurrenceUnscheduled: false };
    const task = (tasks || []).find((entry) => entry?.id && entry.id === row.id) || null;
    if (isSchedulingDisabledTask(issueRow, schedulingDisabledTaskIds)) {return;}
    if (shouldSuppressMissedSummaryForTask(task, now)) {return;}
    if (!shouldIncludeTaskIssueRow(issueRow)) {return;}
    const entry = {
      ...issueRow,
      notes: task?.notes,
      checklistTitleEnabled: task?.checklistTitleEnabled,
      checklistTitleOptOut: task?.checklistTitleOptOut,
      notificationTypes: getMissedNotificationTypes(issueRow),
      notificationSummaryTexts: buildMissedNotificationSummaryTexts(issueRow),
      notificationCreatedAt: issueRow.deadline || issueRow.startFrom || ""
    };
    rows.push(entry);
    rowsById.set(entry.id, entry);
  });
  (tasks || []).forEach((task) => {
    if (task?.completed) {return;}
    const reminderSummary = buildTaskReminderNotificationSummary(task, nowTime);
    if (getReminderNotificationTotal(reminderSummary) <= 0) {return;}
    const existing = rowsById.get(task?.id || "");
    if (existing) {
      appendReminderSummary(existing, reminderSummary);
      setEarlierNotificationCreatedAt(
        existing,
        Number.isFinite(reminderSummary.earliestTime)
          ? new Date(reminderSummary.earliestTime).toISOString()
          : ""
      );
      return;
    }
    const reminderRow = buildReminderNotificationRow(task, reminderSummary);
    rows.push(reminderRow);
    rowsById.set(reminderRow.id, reminderRow);
  });
  appendOverdueDeadlineRows(tasks, rows, rowsById, nowTime);
  (tasks || []).forEach((task) => {
    if (task?.completed) {return;}
    if (isSchedulingDisabledTask(task, schedulingDisabledTaskIds)) {return;}
    const streak = getRepeatStreak(task, { now });
    if (!streak.isAtRisk) {return;}
    const summaryText = getStreakSummaryText(streak);
    const createdAt = streak.dueAt instanceof Date ? streak.dueAt.toISOString() : "";
    const existing = rowsById.get(task?.id || "");
    if (existing) {
      appendNotificationType(existing, NOTIFICATION_TYPE_STREAK);
      appendNotificationSummary(existing, summaryText);
      setEarlierNotificationCreatedAt(existing, createdAt);
      return;
    }
    const streakRow = {
      ...buildReminderNotificationRow(task, { earliestTime: Number.NaN }),
      notificationTypes: [NOTIFICATION_TYPE_STREAK],
      notificationSummaryTexts: [summaryText],
      notificationCreatedAt: createdAt
    };
    rows.push(streakRow);
    if (task?.id) {
      rowsById.set(task.id, streakRow);
    }
  });
  appendStaleOneOffRows((tasks || []).filter((task) => !isSchedulingDisabledTask(task, schedulingDisabledTaskIds)), rows, rowsById, nowTime, staleOneOffThresholdDays, settings);
  return rows;
}

export function buildNotificationCenterTaskRow(row, context) {
  const wrap = document.createElement("div");
  wrap.className = "notification-center__task-row";
  wrap.setAttribute("data-test-skedpal", "notification-center-task-row");
  const type = getPrimaryNotificationType(row);
  const label = getNotificationTypeLabel(type);
  const icon = document.createElement("span");
  icon.className = `notification-center__type-icon notification-center__type-icon--${type}`;
  icon.innerHTML = getNotificationTypeIconSvg(type);
  icon.setAttribute("aria-label", label);
  icon.setAttribute("data-skedpal-tooltip", label);
  icon.setAttribute("data-test-skedpal", "notification-center-task-type-icon");
  icon.dataset.notificationType = type;
  const card = renderTaskCard(row, context);
  const includesReminder = type !== NOTIFICATION_TYPE_REMINDER && row.notificationReminderCount > 0;
  const reminderTime = type === NOTIFICATION_TYPE_REMINDER || type === NOTIFICATION_TYPE_DUE_SOON;
  insertNotificationTaskMeta(card, includesReminder ? `${label} · Reminder` : label,
    reminderTime ? row.notificationCreatedAt : "");
  appendNotificationTaskSummary(card, row);
  wrap.appendChild(buildNotificationTaskControls(icon, row));
  wrap.appendChild(card);
  return wrap;
}
