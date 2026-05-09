import {
  HOURS_PER_DAY,
  INDEX_NOT_FOUND,
  MINUTES_PER_HOUR,
  MS_PER_MINUTE,
  REPORT_SECTION_REMINDERS,
  REPORT_SECTION_OPTIONS,
  REPORT_SECTION_REPEATS,
  REPORT_SECTION_TIMEMAPS,
  TEN,
  TWO,
  TASK_REPEAT_NONE,
  TASK_STATUS_SCHEDULED,
  TASK_STATUS_IGNORED,
  TASK_STATUS_UNSCHEDULED,
  domRefs
} from "./constants.js";
import { DEFAULT_SCHEDULING_HORIZON_DAYS } from "../data/db.js";
import { getDueOccurrenceCount, getExpectedOccurrenceCount } from "../background/schedule-helpers.js";
import { state } from "./state/page-state.js";
import { buildFirstOccurrenceUnscheduledMap } from "./tasks/tasks-render-helpers.js";
import { ensureExternalEvents } from "./calendar-external.js";
import { filterTimeMapUsageRowsByTaskSearch, getCachedTimeMapUsageData } from "./report-timemap-cache.js";
import {
  buildTimeMapUsageLoadingCard,
  cacheRenderedTimeMapReport,
  canReuseRenderedTimeMapReport,
  clearReportTimeMapRenderCache,
  shouldWaitForInitialReportExternalEvents
} from "./report-timemap-render-cache.js";
import {
  addDays,
  buildTimeMapAssignedTasksBlock,
  buildTimeMapUsageSearchInput,
  captureReportTimeMapSearchFocus,
  restoreReportTimeMapSearchFocus,
  endOfDay,
  getUniqueAvailabilityMinutes,
  startOfDay
} from "./report-timemap-helpers.js";
import { buildSequentialSingleNextChildMap, isSequentialSingleBlocked } from "./report-sequential.js";
import { buildRepeatScheduleCard } from "./report-repeat-card.js";
import { buildReminderScheduleCard } from "./report-reminder-card.js";
import { getReminderScheduleRows } from "./report-reminder-helpers.js";
import { buildRepeatSummary } from "./repeat-summary.js";
export { getUniqueAvailabilityMinutes };

function getActiveReportSection() {
  if (state.reportActiveSection === REPORT_SECTION_REPEATS) {
    return REPORT_SECTION_REPEATS;
  }
  if (state.reportActiveSection === REPORT_SECTION_REMINDERS) {
    return REPORT_SECTION_REMINDERS;
  }
  return REPORT_SECTION_TIMEMAPS;
}

export function setActiveReportSection(sectionId) {
  const nextSection = REPORT_SECTION_OPTIONS.some((option) => option.id === sectionId)
    ? sectionId
    : REPORT_SECTION_TIMEMAPS;
  const didChange = getActiveReportSection() !== nextSection;
  state.reportActiveSection = nextSection;
  return didChange;
}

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

function shouldIncludeStoredMissCount(task, expectedCount, missedCount) {
  if (task.scheduleStatus === TASK_STATUS_SCHEDULED && expectedCount === 0) {
    return false;
  }
  return missedCount > 0;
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
  return shouldIncludeStoredMissCount(task, expectedCount, missedCount);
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
  if (task.firstOccurrenceUnscheduled) {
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
  const reportTimeMapData = getCachedTimeMapUsageData(
    tasks,
    timeMaps,
    horizonStart,
    horizonEnd
  );
  return filterTimeMapUsageRowsByTaskSearch(
    reportTimeMapData.usageRows,
    state.reportTimeMapTaskSearch || ""
  );
}

export function getCachedTimeMapReportData(
  tasks = state.tasksCache,
  timeMaps = state.tasksTimeMapsCache,
  settings = state.settingsCache
) {
  const { horizonStart, horizonEnd } = buildReportHorizonRange(settings);
  return getCachedTimeMapUsageData(tasks, timeMaps, horizonStart, horizonEnd);
}

export function prewarmReportView(settings = state.settingsCache) {
  const { horizonStart, horizonEnd } = buildReportHorizonRange(settings);
  ensureExternalEvents({ start: horizonStart, end: horizonEnd }, "report")
    .then(handleReportPrewarmExternalResult)
    .catch((error) => {
      console.warn("Failed to prewarm report external events.", error);
    });
  return true;
}

export function handleReportPrewarmExternalResult(didFetch) {
  if (!didFetch) {return false;}
  getCachedTimeMapReportData(state.tasksCache, state.tasksTimeMapsCache, state.settingsCache);
  renderReportIfVisible(state.tasksCache);
  return true;
}

export function getMissedTaskRows(
  tasks = [],
  settings = state.settingsCache,
  now = new Date()
) {
  const firstOccurrenceUnscheduledByTaskId = buildFirstOccurrenceUnscheduledMap(
    tasks,
    settings,
    now,
    state.tasksTimeMapsCache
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
  if (task.subtaskParentId) {return false;}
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
  const name = document.createElement("div");
  name.className = "relative flex items-center gap-2 text-sm font-semibold text-slate-100";
  name.setAttribute("data-test-skedpal", "report-timemap-name");
  name.textContent = row.name;
  if (row.color) {
    name.style.color = row.color;
  }
  item.appendChild(name);
  if (row.isOverSubscribed) {
    const meta = document.createElement("div");
    meta.className = "relative mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-400";
    meta.setAttribute("data-test-skedpal", "report-timemap-meta");
    const over = document.createElement("span");
    over.className = "text-orange-400";
    over.setAttribute("data-test-skedpal", "report-timemap-over");
    over.textContent = "Over-subscribed";
    meta.appendChild(over);
    item.appendChild(meta);
  }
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

function buildReportSectionButton(option, activeSectionId) {
  const isActive = option.id === activeSectionId;
  const button = document.createElement("button");
  button.type = "button";
  button.className = isActive
    ? "w-full rounded-xl border-lime-400/60 bg-lime-400/10 px-3 py-2 text-left text-sm text-lime-200"
    : "w-full rounded-xl border-slate-800 bg-slate-950/40 px-3 py-2 text-left text-sm text-slate-300 hover:border-lime-400/60 hover:bg-slate-800 hover:text-slate-100";
  button.setAttribute("data-test-skedpal", "report-section-button");
  button.setAttribute("data-report-section", option.id);
  button.setAttribute("aria-pressed", isActive ? "true" : "false");
  button.dataset.reportSection = option.id;

  const label = document.createElement("div");
  label.className = "font-semibold";
  label.setAttribute("data-test-skedpal", "report-section-label");
  label.textContent = option.label;

  button.appendChild(label);
  return button;
}

function buildReportSectionNav(activeSectionId) {
  const nav = document.createElement("div");
  nav.className = "grid gap-2";
  nav.setAttribute("data-test-skedpal", "report-section-nav");
  REPORT_SECTION_OPTIONS.forEach((option) => {
    nav.appendChild(buildReportSectionButton(option, activeSectionId));
  });
  return nav;
}

function buildReportSectionLayout(activeSectionId, sectionCard) {
  const wrap = document.createElement("div");
  wrap.className = "grid gap-3 pt-3 md:grid-cols-[160px_1fr] md:items-start";
  wrap.setAttribute("data-test-skedpal", "report-section-layout");

  const sidebar = document.createElement("div");
  sidebar.className = "rounded-2xl border-slate-800 bg-slate-900/50 p-2";
  sidebar.setAttribute("data-test-skedpal", "report-section-sidebar");
  sidebar.appendChild(buildReportSectionNav(activeSectionId));

  const content = document.createElement("div");
  content.className = "min-w-0";
  content.setAttribute("data-test-skedpal", "report-section-content");
  content.appendChild(sectionCard);

  wrap.appendChild(sidebar);
  wrap.appendChild(content);
  return wrap;
}

export function renderReport(tasks = state.tasksCache) {
  const { reportList, reportBadge } = domRefs;
  if (!reportList) {return;}
  const searchFocusState = captureReportTimeMapSearchFocus(reportList);
  const { horizonStart, horizonEnd } = buildReportHorizonRange(state.settingsCache);
  ensureExternalEvents({ start: horizonStart, end: horizonEnd }, "report").then((didFetch) => {
    if (didFetch) {
      renderReportIfVisible(state.tasksCache);
    }
  });
  const repeatScheduleRows = getRepeatScheduleRows(tasks);
  const reminderScheduleRows = getReminderScheduleRows(tasks);
  const activeSectionId = getActiveReportSection();
  let sectionCard = null;
  if (activeSectionId === REPORT_SECTION_REPEATS) {
    clearReportTimeMapRenderCache();
    sectionCard = buildRepeatScheduleCard(repeatScheduleRows, {
      expandedSchedules: state.reportExpandedRepeatSchedules
    });
  } else if (activeSectionId === REPORT_SECTION_REMINDERS) {
    clearReportTimeMapRenderCache();
    sectionCard = buildReminderScheduleCard(reminderScheduleRows, {
      expandedSchedules: state.reportExpandedReminderSchedules
    });
  } else if (
    shouldWaitForInitialReportExternalEvents(
      tasks,
      state.tasksTimeMapsCache,
      horizonStart,
      horizonEnd
    )
  ) {
    clearReportTimeMapRenderCache();
    sectionCard = buildTimeMapUsageLoadingCard();
  } else {
    const reportTimeMapData = getCachedTimeMapReportData(
      tasks,
      state.tasksTimeMapsCache,
      state.settingsCache
    );
    const usageRows = filterTimeMapUsageRowsByTaskSearch(
      reportTimeMapData.usageRows,
      state.reportTimeMapTaskSearch || ""
    );
    if (canReuseRenderedTimeMapReport(reportList, reportTimeMapData, usageRows)) {
      if (reportBadge) {
        reportBadge.textContent = "";
        reportBadge.classList.toggle("hidden", true);
      }
      return;
    }
    sectionCard = buildTimeMapUsageCard(usageRows, {
      uniqueAvailabilityMinutes: reportTimeMapData.uniqueAvailabilityMinutes,
      horizonStart: reportTimeMapData.horizonStart,
      horizonEnd: reportTimeMapData.horizonEnd,
      taskSearchQuery: state.reportTimeMapTaskSearch || "",
      taskSearchSuggestions: reportTimeMapData.taskSearchSuggestions
    });
    cacheRenderedTimeMapReport(reportTimeMapData, usageRows);
  }
  reportList.innerHTML = "";
  reportList.appendChild(buildReportSectionLayout(activeSectionId, sectionCard));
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
