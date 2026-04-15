import {
  HOURS_PER_DAY,
  INDEX_NOT_FOUND,
  MINUTES_PER_HOUR,
  MS_PER_MINUTE,
  ONE_HUNDRED,
  PERCENT_LABEL_CAP,
  REPORT_PRIORITY_RGB_VAR_BY_VALUE,
  REPORT_REPEAT_TASK_PREVIEW_COUNT,
  TEN,
  TWO,
  TASK_REPEAT_NONE,
  TASK_STATUS_IGNORED,
  TASK_STATUS_UNSCHEDULED,
  domRefs
} from "./constants.js";
import { PRIORITY_MAX, PRIORITY_MIN } from "../constants.js";
import { DEFAULT_SCHEDULING_HORIZON_DAYS } from "../data/db.js";
import {
  getDueOccurrenceCount,
  getExpectedOccurrenceCount
} from "../background/schedule-helpers.js";
import { state } from "./state/page-state.js";
import { buildFirstOccurrenceUnscheduledMap } from "./tasks/tasks-render-helpers.js";
import { ensureExternalEvents } from "./calendar-external.js";
import {
  addDays,
  buildAssignedTasksByTimeMap,
  buildExternalIntervalsByTimeMap,
  buildTimeMapTaskSearchSuggestions,
  buildTimeMapAssignedTasksBlock,
  buildTimeMapUsageSearchInput,
  captureReportTimeMapSearchFocus,
  getTimeMapCapacityMinutes,
  restoreReportTimeMapSearchFocus,
  buildScheduledIntervalsByTimeMap,
  endOfDay,
  getUniqueAvailabilityMinutes,
  startOfDay,
  sumIntervalsMinutes
} from "./report-timemap-helpers.js";
import {
  buildSequentialSingleNextChildMap,
  isSequentialSingleBlocked
} from "./report-sequential.js";
import { buildRepeatSummary } from "./repeat-summary.js";
import { getPriorityLabel } from "./tasks/task-priority-dropdown.js";
export { getUniqueAvailabilityMinutes };

function buildReportHorizonRange(settings) {
  const horizonDays =
    Number(settings?.schedulingHorizonDays) || DEFAULT_SCHEDULING_HORIZON_DAYS;
  const horizonStart = startOfDay(new Date());
  const horizonEnd = endOfDay(addDays(horizonStart, horizonDays));
  return { horizonStart, horizonEnd };
}

function getSectionLabel(sectionId, settings) {
  if (!sectionId) {return "No section";}
  const section = (settings?.sections || []).find((s) => s.id === sectionId);
  return section?.name || "Untitled section";
}

function getSubsectionLabel(sectionId, subsectionId, settings) {
  if (!subsectionId) {return "No subsection";}
  const list = settings?.subsections?.[sectionId] || [];
  const subsection = list.find((s) => s.id === subsectionId);
  return subsection?.name || "Untitled subsection";
}

function compareDeadlines(a, b) {
  if (!a && !b) {return 0;}
  if (!a) {return 1;}
  if (!b) {return INDEX_NOT_FOUND;}
  return new Date(a).getTime() - new Date(b).getTime();
}

function getStatusWeight(status) {
  if (status === TASK_STATUS_UNSCHEDULED) {return TWO;}
  if (status === TASK_STATUS_IGNORED) {return 1;}
  return 0;
}

function getMissedRate(row) {
  if (row.expectedCount > 0) {
    return row.missedLastRun / row.expectedCount;
  }
  return row.missedCount > 0 ? 1 : 0;
}

function shouldIncludeMissedByStatus(task) {
  const expectedCount = Number(task.expectedCount) || 0;
  const missedLastRun = Number(task.missedLastRun) || 0;
  const missedCount = Number(task.missedCount) || 0;
  if (isOutOfRangeRepeatTask(task, expectedCount)) {
    return false;
  }
  if (task.scheduleStatus === TASK_STATUS_IGNORED) {
    return missedCount > 0;
  }
  if (task.scheduleStatus === TASK_STATUS_UNSCHEDULED) {
    return expectedCount > 0 ? missedLastRun > 0 : missedCount > 0;
  }
  if (expectedCount > 0) {
    return missedLastRun > 0;
  }
  return missedCount > 0;
}

function getReportHorizonDays(settings) {
  const horizonDays = Number(settings?.schedulingHorizonDays);
  return Number.isFinite(horizonDays) && horizonDays > 0
    ? horizonDays
    : DEFAULT_SCHEDULING_HORIZON_DAYS;
}

function isOutOfRangeRepeatTask(task, expectedCount) {
  const isRepeating = Boolean(task?.repeat && task.repeat.type !== TASK_REPEAT_NONE);
  return isRepeating && expectedCount === 0;
}

function isRepeatOutsideHorizon(task) {
  const repeat = task?.repeat;
  if (!repeat || repeat.type === TASK_REPEAT_NONE) {return false;}
  return (Number(task.expectedCount) || 0) === 0;
}

function shouldIncludeMissedTask(task, parentIds, nextChildByParent, now) {
  if (task.completed) {return false;}
  if (isStartFromInFuture(task, now)) {return false;}
  if (parentIds.has(task.id)) {return false;}
  if (isSequentialSingleBlocked(task, nextChildByParent)) {return false;}
  if (isRepeatOutsideHorizon(task)) {return false;}
  const hasScheduledInstances =
    Array.isArray(task.scheduledInstances) && task.scheduledInstances.length > 0;
  if (
    task.firstOccurrenceUnscheduled &&
    (task.scheduleStatus === TASK_STATUS_UNSCHEDULED || hasScheduledInstances)
  ) {
    return true;
  }
  return shouldIncludeMissedByStatus(task);
}

function compareMissedTaskRows(a, b) {
  const rateDiff = getMissedRate(b) - getMissedRate(a);
  if (rateDiff) {return rateDiff;}
  if (a.missedCount !== b.missedCount) {return b.missedCount - a.missedCount;}
  const statusDiff = getStatusWeight(b.status) - getStatusWeight(a.status);
  if (statusDiff) {return statusDiff;}
  if (a.priority !== b.priority) {return b.priority - a.priority;}
  const deadlineDiff = compareDeadlines(a.deadline, b.deadline);
  if (deadlineDiff) {return deadlineDiff;}
  return a.title.localeCompare(b.title);
}

function getTaskTitle(task) { return task.title || "Untitled task"; } function getTaskStatus(task) { return task.scheduleStatus || TASK_STATUS_UNSCHEDULED; }
function getTaskNumber(value) { return Number(value) || 0; } function getTaskDeadline(task) { return task.deadline || ""; } function getTaskSection(task) { return task.section || ""; }
function getTaskSubsection(task) { return task.subsection || ""; } function getTaskTimeMapIds(task) { return Array.isArray(task.timeMapIds) ? task.timeMapIds : []; }

function getRepeatTypeLabel(repeat) {
  if (!repeat || repeat.type === TASK_REPEAT_NONE) {return "";}
  const unit = repeat.unit || "week";
  if (unit === "day" && repeat.dayMode === "completion") {
    return "From last completed day";
  }
  if (unit === "day") {return "Daily";}
  if (unit === "week") {return "Weekly";}
  if (unit === "month") {return "Monthly";}
  if (unit === "year") {return "Yearly";}
  return "Custom repeat";
}

function buildTaskReportMetrics(task, now, settings) {
  const isRepeating = Boolean(task?.repeat && task.repeat.type !== TASK_REPEAT_NONE);
  if (!isRepeating) {
    return {
      expectedCount: Number(task.expectedCount) || 0,
      missedLastRun: Number(task.missedLastRun) || 0
    };
  }
  const horizonDays = getReportHorizonDays(settings);
  return {
    expectedCount: getExpectedOccurrenceCount(task, now, horizonDays),
    missedLastRun: getDueOccurrenceCount(task, now, horizonDays)
  };
}

function isStartFromInFuture(task, now) {
  if (!task?.startFrom) {return false;}
  const startFrom = new Date(task.startFrom);
  if (Number.isNaN(startFrom.getTime())) {return false;}
  return startFrom > now;
}

export function getTimeMapUsageRows(tasks = [], timeMaps = [], settings = state.settingsCache) {
  const { horizonStart, horizonEnd } = buildReportHorizonRange(settings);
  const scheduledIntervalsByTimeMap =
    buildScheduledIntervalsByTimeMap(tasks, horizonStart, horizonEnd);
  const externalIntervalsByTimeMap =
    buildExternalIntervalsByTimeMap(timeMaps, horizonStart, horizonEnd);
  const taskSearch = String(state.reportTimeMapTaskSearch || "").trim().toLowerCase();
  const assignedTasksByTimeMap = buildAssignedTasksByTimeMap(tasks);
  return (timeMaps || []).map((timeMap) => {
    const capacityMinutes = getTimeMapCapacityMinutes(timeMap, horizonStart, horizonEnd);
    const scheduledIntervals = scheduledIntervalsByTimeMap.get(timeMap.id) || [];
    const externalIntervals = externalIntervalsByTimeMap.get(timeMap.id) || [];
    const scheduledMinutes =
      sumIntervalsMinutes([...scheduledIntervals, ...externalIntervals]);
    const assignedTasks = (assignedTasksByTimeMap.get(timeMap.id) || []).filter((task) =>
      !taskSearch || task.title.toLowerCase().includes(taskSearch)
    );
    const percent = capacityMinutes > 0
      ? Math.round((scheduledMinutes / capacityMinutes) * ONE_HUNDRED)
      : 0;
    return {
      id: timeMap.id,
      name: timeMap.name || "Untitled TimeMap",
      color: timeMap.color || "",
      scheduledMinutes,
      capacityMinutes,
      percent,
      assignedTasks,
      assignedTaskCount: assignedTasks.length,
      isOverSubscribed: capacityMinutes > 0 && scheduledMinutes > capacityMinutes
    };
  }).sort((a, b) => {
    if (a.isOverSubscribed !== b.isOverSubscribed) {
      return a.isOverSubscribed ? INDEX_NOT_FOUND : 1;
    }
    if (b.percent !== a.percent) {return b.percent - a.percent;}
    return a.name.localeCompare(b.name);
  });
}

export function getMissedTaskRows(
  tasks = [],
  settings = state.settingsCache,
  now = new Date()
) {
  const firstOccurrenceUnscheduledByTaskId = buildFirstOccurrenceUnscheduledMap(
    tasks,
    settings,
    now
  );
  const tasksWithMetrics = (tasks || []).map((task) => {
    const metrics = buildTaskReportMetrics(task, now, settings);
    return {
      ...task,
      firstOccurrenceUnscheduled: firstOccurrenceUnscheduledByTaskId.has(task.id),
      expectedCount: metrics.expectedCount,
      missedLastRun: metrics.missedLastRun
    };
  });
  const parentIds = new Set(
    tasksWithMetrics.filter((task) => task.subtaskParentId).map((task) => task.subtaskParentId)
  );
  const nextChildByParent = buildSequentialSingleNextChildMap(tasksWithMetrics, now);
  return tasksWithMetrics
    .filter((task) => shouldIncludeMissedTask(task, parentIds, nextChildByParent, now))
    .map((task) => {
      const missedCount = getTaskNumber(task.missedCount);
      return {
        id: task.id,
        title: getTaskTitle(task),
        status: getTaskStatus(task),
        missedCount,
        expectedCount: getTaskNumber(task.expectedCount),
        missedLastRun: getTaskNumber(task.missedLastRun),
        priority: getTaskNumber(task.priority),
        durationMin: getTaskNumber(task.durationMin),
        minBlockMin: getTaskNumber(task.minBlockMin),
        deadline: getTaskDeadline(task),
        startFrom: task.startFrom || "",
        section: getTaskSection(task),
        subsection: getTaskSubsection(task),
        subtaskParentId: task.subtaskParentId || "",
        link: task.link || "",
        repeat: task.repeat || null,
        scheduledStart: task.scheduledStart || "",
        scheduledEnd: task.scheduledEnd || "",
        completed: Boolean(task.completed),
        firstOccurrenceUnscheduled: Boolean(task.firstOccurrenceUnscheduled),
        sectionLabel: getSectionLabel(task.section, settings),
        subsectionLabel: getSubsectionLabel(task.section, task.subsection, settings),
        timeMapIds: getTaskTimeMapIds(task)
      };
    })
    .sort(compareMissedTaskRows);
}

function getRepeatTaskInterval(task) { const interval = Number(task?.repeatInterval); return Number.isFinite(interval) && interval > 0 ? interval : 1; }

function compareRepeatScheduleTasks(a, b) {
  const intervalDiff = getRepeatTaskInterval(b) - getRepeatTaskInterval(a);
  if (intervalDiff) {return intervalDiff;}
  const priorityDiff = (Number(b?.priority) || 0) - (Number(a?.priority) || 0);
  if (priorityDiff) {return priorityDiff;}
  return getTaskTitle(a).localeCompare(getTaskTitle(b));
}

function compareRepeatScheduleRows(a, b) {
  if (b.taskCount !== a.taskCount) {return b.taskCount - a.taskCount;}
  return a.scheduleLabel.localeCompare(b.scheduleLabel);
}

function shouldIncludeRepeatScheduleTask(task) {
  if (!task) {return false;}
  if (task.completed) {return false;}
  if (!task.repeat || task.repeat.type === TASK_REPEAT_NONE) {return false;}
  return true;
}

export function getRepeatScheduleRows(tasks = []) {
  const rowsBySchedule = new Map();
  (tasks || []).forEach((task) => {
    if (!shouldIncludeRepeatScheduleTask(task)) {return;}
    const scheduleLabel = getRepeatTypeLabel(task.repeat);
    if (!rowsBySchedule.has(scheduleLabel)) {
      rowsBySchedule.set(scheduleLabel, {
        scheduleLabel,
        taskCount: 0,
        tasks: []
      });
    }
    const row = rowsBySchedule.get(scheduleLabel);
    row.tasks.push({
      id: task.id || "",
      title: getTaskTitle(task),
      priority: Number(task.priority) || 0,
      repeatInterval: Number(task.repeat?.interval) || 1,
      repeatSummary: buildRepeatSummary(task.repeat, [])
    });
    row.taskCount += 1;
  });
  return Array.from(rowsBySchedule.values())
    .map((row) => ({
      ...row,
      tasks: row.tasks.sort(compareRepeatScheduleTasks)
    }))
    .sort(compareRepeatScheduleRows);
}

function formatMinutesSummary(scheduledMinutes, capacityMinutes) {
  if (!capacityMinutes) {
    return `Used: ${scheduledMinutes} min`;
  }
  return `Used: ${scheduledMinutes} of ${capacityMinutes} min`;
}

function formatHoursPerDay(hours) {
  if (!Number.isFinite(hours)) {return "0h";}
  const rounded = Math.round(hours * TEN) / TEN;
  if (Number.isInteger(rounded)) {return `${rounded}h`;}
  return `${rounded.toFixed(1)}h`;
}

function buildTimeMapUsageSummary(uniqueAvailabilityMinutes, horizonStart, horizonEnd) {
  if (!Number.isFinite(uniqueAvailabilityMinutes)) {return null;}
  if (!horizonStart || !horizonEnd) {return null;}
  const msPerDay = HOURS_PER_DAY * MINUTES_PER_HOUR * MS_PER_MINUTE;
  const totalDays =
    Math.max(1, Math.round((horizonEnd.getTime() - horizonStart.getTime()) / msPerDay) + 1);
  const hoursPerDay = uniqueAvailabilityMinutes / (totalDays * MINUTES_PER_HOUR);
  const hoursLabel = formatHoursPerDay(hoursPerDay);
  const summary = document.createElement("div");
  summary.className = "mt-2 text-xs text-slate-400";
  summary.setAttribute("data-test-skedpal", "report-timemap-unique-availability");
  summary.textContent =
    `Unique availability: ${hoursLabel}/day over ${totalDays} days (${uniqueAvailabilityMinutes} min)`;
  return summary;
}

function buildTimeMapUsageRow(row) {
  const item = document.createElement("div");
  item.className =
    "relative overflow-hidden rounded-xl border-slate-800 bg-slate-950/50 px-3 py-2 text-xs text-slate-200";
  item.setAttribute("data-test-skedpal", "report-timemap-row");
  if (row.color) {
    item.style.borderColor = row.color;
  }
  const fillPercent = Math.min(ONE_HUNDRED, Math.max(0, row.percent || 0));
  const fillColor = row.color || "var(--color-green-500)";
  const name = document.createElement("div");
  name.className = "relative flex items-center gap-2 text-sm font-semibold text-slate-100";
  name.setAttribute("data-test-skedpal", "report-timemap-name");
  name.textContent = row.name;
  if (row.color) {
    name.style.color = row.color;
  }
  const meterWrap = document.createElement("div");
  meterWrap.className = "relative mt-2 h-2 w-full overflow-hidden rounded-full";
  meterWrap.setAttribute("data-test-skedpal", "report-timemap-meter");
  const meterFill = document.createElement("div");
  meterFill.className = "h-full rounded-full";
  meterFill.setAttribute("data-test-skedpal", "report-timemap-meter-fill");
  meterFill.style.width = `${fillPercent}%`;
  const trackColor = row.color ? `${row.color}33` : "rgba(148, 163, 184, 0.3)";
  meterWrap.style.backgroundColor = trackColor;
  meterFill.style.backgroundColor = fillColor;
  const meta = document.createElement("div");
  meta.className = "relative mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-400";
  meta.setAttribute("data-test-skedpal", "report-timemap-meta");
  const percentLabel = row.capacityMinutes
    ? `${Math.min(PERCENT_LABEL_CAP, Math.max(0, row.percent))}%`
    : "No availability";
  meta.innerHTML = `
    <span data-test-skedpal="report-timemap-percent">Used: ${percentLabel}</span>
    <span data-test-skedpal="report-timemap-minutes">${formatMinutesSummary(
      row.scheduledMinutes,
      row.capacityMinutes
    )}</span>
    ${row.isOverSubscribed ? '<span class="text-orange-400" data-test-skedpal="report-timemap-over">Over-subscribed</span>' : ""}
  `;
  item.appendChild(name);
  meterWrap.appendChild(meterFill);
  item.appendChild(meterWrap);
  item.appendChild(meta);
  item.appendChild(buildTimeMapAssignedTasksBlock(row));
  return item;
}

function buildTimeMapUsageCard(rows, options = {}) {
  const visibleRows = (rows || []).filter((row) => {
    const assignedTaskCount = Number(row?.assignedTaskCount);
    if (Number.isFinite(assignedTaskCount)) {return assignedTaskCount > 0;}
    return Array.isArray(row?.assignedTasks) && row.assignedTasks.length > 0;
  });
  const card = document.createElement("div");
  card.className = "rounded-2xl border-slate-800 bg-slate-900/70 p-4 shadow";
  card.setAttribute("data-test-skedpal", "report-timemap-card");
  const header = document.createElement("div");
  header.className = "text-base font-semibold text-slate-100";
  header.setAttribute("data-test-skedpal", "report-timemap-title");
  header.textContent = "TimeMap usage";
  const subtitle = document.createElement("div");
  subtitle.className = "mt-1 text-xs text-slate-400";
  subtitle.setAttribute("data-test-skedpal", "report-timemap-subtitle");
  subtitle.textContent =
    "Scheduled minutes vs availability, including Google Calendar events in the current horizon.";
  card.appendChild(header);
  card.appendChild(subtitle);
  card.appendChild(
    buildTimeMapUsageSearchInput(
      options.taskSearchQuery || "",
      options.taskSearchSuggestions || []
    )
  );
  const summary = buildTimeMapUsageSummary(
    options.uniqueAvailabilityMinutes,
    options.horizonStart,
    options.horizonEnd
  );
  if (summary) {card.appendChild(summary);}
  if (!visibleRows.length) {
    const empty = document.createElement("div");
    empty.className = "mt-3 text-sm text-slate-400";
    empty.setAttribute("data-test-skedpal", "report-timemap-empty");
    empty.textContent = "No TimeMaps with assigned tasks.";
    card.appendChild(empty);
    return card;
  }
  const list = document.createElement("div");
  list.className = "mt-3 grid gap-2";
  list.setAttribute("data-test-skedpal", "report-timemap-list");
  visibleRows.forEach((row) => {
    list.appendChild(buildTimeMapUsageRow(row));
  });
  card.appendChild(list);
  return card;
}

function buildRepeatScheduleRow(row) {
  const item = document.createElement("div");
  item.className = "rounded-xl border-slate-800 bg-slate-950/50 p-3";
  item.setAttribute("data-test-skedpal", "report-repeat-row");

  const header = document.createElement("div");
  header.className = "flex flex-wrap items-center justify-between gap-2";
  header.setAttribute("data-test-skedpal", "report-repeat-row-header");

  const scheduler = document.createElement("div");
  scheduler.className = "text-sm font-semibold text-slate-100";
  scheduler.setAttribute("data-test-skedpal", "report-repeat-scheduler");
  scheduler.textContent = row.scheduleLabel;

  const count = document.createElement("div");
  count.className = "text-xs text-slate-400";
  count.setAttribute("data-test-skedpal", "report-repeat-count");
  count.textContent = `${row.taskCount} task${row.taskCount === 1 ? "" : "s"}`;

  const buildRepeatTaskButton = (task) => {
    const rawPriority = Number(task.priority) || 0;
    const boundedPriority = Math.min(PRIORITY_MAX, Math.max(PRIORITY_MIN, rawPriority));
    const repeatSummary = task.repeatSummary || "Repeat schedule";
    const priorityRgbVar =
      REPORT_PRIORITY_RGB_VAR_BY_VALUE[boundedPriority] || "--color-slate-400-rgb";
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className =
      "inline-flex max-w-full items-center rounded px-2 py-1 text-xs text-slate-100 transition-colors hover:brightness-110";
    btn.setAttribute("data-test-skedpal", "report-repeat-task");
    btn.setAttribute("data-report-repeat-task", task.id || "");
    btn.setAttribute("data-skedpal-tooltip", repeatSummary);
    btn.dataset.repeatTaskId = task.id || "";
    btn.dataset.priority = String(rawPriority);
    btn.title = repeatSummary;
    btn.setAttribute("aria-label", `${task.title} - ${repeatSummary} - Priority: ${getPriorityLabel(boundedPriority)}`);
    btn.style.backgroundColor = `rgba(var(${priorityRgbVar}), .30)`;
    btn.style.border = `1px solid rgba(var(${priorityRgbVar}), .78)`;
    const label = document.createElement("span");
    label.className = "truncate";
    label.setAttribute("data-test-skedpal", "report-repeat-task-label");
    label.textContent = task.title;
    btn.appendChild(label);
    return btn;
  };

  const tasks = document.createElement("div");
  tasks.className = "mt-2 flex flex-wrap items-center gap-2 text-xs text-slate-300";
  tasks.setAttribute("data-test-skedpal", "report-repeat-tasks");
  const previewTasks = row.tasks.slice(0, REPORT_REPEAT_TASK_PREVIEW_COUNT);
  const hiddenTasks = row.tasks.slice(REPORT_REPEAT_TASK_PREVIEW_COUNT);
  previewTasks.forEach((task) => {
    tasks.appendChild(buildRepeatTaskButton(task));
  });
  if (hiddenTasks.length) {
    const moreWrap = document.createElement("div");
    moreWrap.className = "inline-block";
    moreWrap.setAttribute("data-test-skedpal", "report-repeat-more");
    const toggleBtn = document.createElement("button");
    toggleBtn.type = "button";
    toggleBtn.className =
      "rounded border-slate-700 bg-slate-900/50 px-1.5 py-0.5 text-xs text-slate-300 hover:border-lime-400/70";
    toggleBtn.setAttribute("data-test-skedpal", "report-repeat-more-toggle");
    toggleBtn.setAttribute("data-report-repeat-more-toggle", "true");
    toggleBtn.setAttribute("aria-expanded", "false");
    toggleBtn.dataset.hiddenCount = String(hiddenTasks.length);
    toggleBtn.textContent = `+${hiddenTasks.length} more`;
    const moreList = document.createElement("div");
    moreList.className = "mt-2 hidden flex flex-wrap items-center gap-2";
    moreList.setAttribute("data-test-skedpal", "report-repeat-more-list");
    hiddenTasks.forEach((task) => {
      moreList.appendChild(buildRepeatTaskButton(task));
    });
    moreWrap.appendChild(toggleBtn);
    moreWrap.appendChild(moreList);
    tasks.appendChild(moreWrap);
  }

  header.appendChild(scheduler);
  header.appendChild(count);
  item.appendChild(header);
  item.appendChild(tasks);
  return item;
}

function buildRepeatScheduleCard(rows) {
  const card = document.createElement("div");
  card.className = "rounded-2xl border-slate-800 bg-slate-900/70 p-4 shadow";
  card.setAttribute("data-test-skedpal", "report-repeat-card");

  const header = document.createElement("div");
  header.className = "text-base font-semibold text-slate-100";
  header.setAttribute("data-test-skedpal", "report-repeat-title");
  header.textContent = "Repeat schedules";

  const subtitle = document.createElement("div");
  subtitle.className = "mt-1 text-xs text-slate-400";
  subtitle.setAttribute("data-test-skedpal", "report-repeat-subtitle");
  subtitle.textContent = "Grouped by repeat type so similar schedulers stay together.";

  card.appendChild(header);
  card.appendChild(subtitle);

  if (!(rows || []).length) {
    const empty = document.createElement("div");
    empty.className = "mt-3 text-sm text-slate-400";
    empty.setAttribute("data-test-skedpal", "report-repeat-empty");
    empty.textContent = "No repeating tasks.";
    card.appendChild(empty);
    return card;
  }

  const list = document.createElement("div");
  list.className = "mt-3 grid gap-2";
  list.setAttribute("data-test-skedpal", "report-repeat-list");
  rows.forEach((row) => {
    list.appendChild(buildRepeatScheduleRow(row));
  });
  card.appendChild(list);
  return card;
}

export function renderReport(tasks = state.tasksCache) {
  const { reportList, reportBadge } = domRefs;
  if (!reportList) {return;}
  const searchFocusState = captureReportTimeMapSearchFocus(reportList);
  const { horizonStart, horizonEnd } = buildReportHorizonRange(state.settingsCache);
  ensureExternalEvents({ start: horizonStart, end: horizonEnd }, "report").then((didFetch) => {
    if (didFetch) {
      renderReport(state.tasksCache);
    }
  });
  reportList.innerHTML = "";
  const usageRows = getTimeMapUsageRows(
    tasks,
    state.tasksTimeMapsCache,
    state.settingsCache
  );
  const taskSearchSuggestions = buildTimeMapTaskSearchSuggestions(tasks);
  const uniqueAvailabilityMinutes = getUniqueAvailabilityMinutes(
    state.tasksTimeMapsCache,
    horizonStart,
    horizonEnd
  );
  const repeatScheduleRows = getRepeatScheduleRows(tasks);
  reportList.appendChild(
    buildTimeMapUsageCard(usageRows, {
      uniqueAvailabilityMinutes,
      horizonStart,
      horizonEnd,
      taskSearchQuery: state.reportTimeMapTaskSearch || "",
      taskSearchSuggestions
    })
  );
  reportList.appendChild(buildRepeatScheduleCard(repeatScheduleRows));
  restoreReportTimeMapSearchFocus(reportList, searchFocusState);
  if (reportBadge) {
    reportBadge.textContent = "";
    reportBadge.classList.toggle("hidden", true);
  }
}

export function isReportViewActive() {
  return domRefs.appShell?.dataset?.activeView === "report";
}

export function renderReportIfVisible(tasks = state.tasksCache) {
  if (!isReportViewActive()) {return false;}
  renderReport(tasks);
  return true;
}
