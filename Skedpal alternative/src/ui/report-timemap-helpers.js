import {
  END_OF_DAY_HOUR,
  END_OF_DAY_MINUTE,
  END_OF_DAY_MS,
  END_OF_DAY_SECOND,
  HOURS_PER_DAY,
  MINUTES_PER_HOUR,
  MS_PER_MINUTE,
  PRIORITY_MAX,
  PRIORITY_MIN,
  REPORT_TIMEMAP_ASSIGNED_PREVIEW_COUNT,
  REPORT_PRIORITY_RGB_VAR_BY_VALUE,
  REPORT_TIMEMAP_SEARCH_IGNORED_WORDS,
  REPORT_TIMEMAP_TASK_SEARCH_PLACEHOLDER,
  TASK_STATUS_COMPLETED,
  TWO,
  caretRightIconSvg,
  clockIconSvg
} from "./constants.js";
import { getExternalEventsForRange } from "./calendar-external.js";
import { formatDurationLong } from "./duration-utils.js";
import { normalizeTimeMapOverrides } from "../core/scheduler/availability-utils.js";
import { getPriorityLabel } from "./tasks/task-priority-dropdown.js";

const REPORT_TIMEMAP_SEARCH_NORMALIZE_REGEX = /[^a-z0-9]+/gi;
const reportTimeMapIgnoredSearchWordSet = new Set(REPORT_TIMEMAP_SEARCH_IGNORED_WORDS);

export function parseTimeToMinutes(value) {
  if (!value || typeof value !== "string") {return 0;}
  const parts = value.split(":").map((part) => Number(part));
  if (parts.length !== TWO || parts.some((part) => !Number.isFinite(part))) {return 0;}
  const [hours, minutes] = parts;
  return Math.max(
    0,
    Math.min(HOURS_PER_DAY * MINUTES_PER_HOUR, hours * MINUTES_PER_HOUR + minutes)
  );
}

export function startOfDay(date) {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  return d;
}

export function endOfDay(date) {
  const d = new Date(date);
  d.setHours(END_OF_DAY_HOUR, END_OF_DAY_MINUTE, END_OF_DAY_SECOND, END_OF_DAY_MS);
  return d;
}

export function addDays(date, days) {
  const d = new Date(date);
  d.setDate(d.getDate() + days);
  return d;
}

export function captureReportTimeMapSearchFocus(reportList) {
  if (!reportList?.querySelector || typeof document === "undefined") {return null;}
  const searchInput = reportList.querySelector("[data-report-timemap-search='true']");
  if (!searchInput || searchInput.tagName !== "INPUT") {return null;}
  if (document.activeElement !== searchInput) {return null;}
  return {
    selectionStart: Number.isInteger(searchInput.selectionStart)
      ? searchInput.selectionStart
      : null,
    selectionEnd: Number.isInteger(searchInput.selectionEnd)
      ? searchInput.selectionEnd
      : null
  };
}

export function restoreReportTimeMapSearchFocus(reportList, focusState) {
  if (!focusState || !reportList?.querySelector) {return;}
  const searchInput = reportList.querySelector("[data-report-timemap-search='true']");
  if (!searchInput || searchInput.tagName !== "INPUT") {return;}
  if (typeof searchInput.focus === "function") {
    searchInput.focus({ preventScroll: true });
  }
  if (
    Number.isInteger(focusState.selectionStart) &&
    Number.isInteger(focusState.selectionEnd) &&
    typeof searchInput.setSelectionRange === "function"
  ) {
    searchInput.setSelectionRange(focusState.selectionStart, focusState.selectionEnd);
  }
}

export function normalizeReportTimeMapSearchText(value = "") {
  return String(value || "")
    .toLowerCase()
    .replace(REPORT_TIMEMAP_SEARCH_NORMALIZE_REGEX, " ")
    .trim();
}

export function tokenizeReportTimeMapSearchText(value = "") {
  const normalized = normalizeReportTimeMapSearchText(value);
  if (!normalized) {return [];}
  return normalized
    .split(/\s+/)
    .filter((token) => token && !reportTimeMapIgnoredSearchWordSet.has(token));
}

export function doesReportTimeMapTaskMatchSearch(taskTitle = "", searchQuery = "") {
  const queryTokens = tokenizeReportTimeMapSearchText(searchQuery);
  if (!queryTokens.length) {return true;}
  const titleTokens = tokenizeReportTimeMapSearchText(taskTitle);
  if (!titleTokens.length) {return false;}
  return queryTokens.every((queryToken) =>
    titleTokens.some((titleToken) => titleToken.includes(queryToken))
  );
}

export function buildTimeMapRulesByDay(timeMap) {
  const rules = Array.isArray(timeMap?.rules) ? timeMap.rules : [];
  return rules.reduce((map, rule) => {
    const day = Number(rule.day);
    if (!Number.isFinite(day)) {return map;}
    if (!map.has(day)) {map.set(day, []);}
    map.get(day).push(rule);
    return map;
  }, new Map());
}

export function getTimeMapCapacityMinutes(timeMap, horizonStart, horizonEnd) {
  const rulesByDay = buildTimeMapRulesByDay(timeMap);
  if (!rulesByDay.size) {return 0;}
  let totalMinutes = 0;
  for (let cursor = new Date(horizonStart); cursor <= horizonEnd; cursor = addDays(cursor, 1)) {
    const dayRules = rulesByDay.get(cursor.getDay());
    if (!dayRules) {continue;}
    for (const rule of dayRules) {
      const startMinutes = parseTimeToMinutes(rule.startTime);
      const endMinutes = parseTimeToMinutes(rule.endTime);
      if (endMinutes > startMinutes) {
        totalMinutes += endMinutes - startMinutes;
      }
    }
  }
  return totalMinutes;
}

function clampRangeMs(startMs, endMs, horizonStartMs, horizonEndMs) {
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs)) {return null;}
  const clampedStart = startMs < horizonStartMs ? horizonStartMs : startMs;
  const clampedEnd = endMs > horizonEndMs ? horizonEndMs : endMs;
  if (clampedEnd <= clampedStart) {return null;}
  return { startMs: clampedStart, endMs: clampedEnd };
}

function getDayStartMs(valueMs) {
  const date = new Date(valueMs);
  date.setHours(0, 0, 0, 0);
  return date.getTime();
}

function addInterval(map, key, startMs, endMs) {
  if (!map.has(key)) {map.set(key, []);}
  map.get(key).push([startMs, endMs]);
}

function buildAvailabilityIntervals(timeMaps, horizonStart, horizonEnd) {
  const intervals = [];
  const horizonStartMs = horizonStart.getTime();
  const horizonEndMs = horizonEnd.getTime();
  for (let cursor = startOfDay(horizonStart); cursor <= horizonEnd; cursor = addDays(cursor, 1)) {
    const dayStartMs = cursor.getTime();
    const dayOfWeek = cursor.getDay();
    (timeMaps || []).forEach((timeMap) => {
      const rulesByDay = buildTimeMapRulesByDay(timeMap);
      const dayRules = rulesByDay.get(dayOfWeek);
      if (!dayRules) {return;}
      dayRules.forEach((rule) => {
        const startMinutes = parseTimeToMinutes(rule.startTime);
        const endMinutes = parseTimeToMinutes(rule.endTime);
        if (endMinutes <= startMinutes) {return;}
        const startMs = dayStartMs + startMinutes * MS_PER_MINUTE;
        const endMs = dayStartMs + endMinutes * MS_PER_MINUTE;
        const clamped = clampRangeMs(startMs, endMs, horizonStartMs, horizonEndMs);
        if (!clamped) {return;}
        intervals.push([clamped.startMs, clamped.endMs]);
      });
    });
  }
  return intervals;
}

export function getUniqueAvailabilityMinutes(timeMaps, horizonStart, horizonEnd) {
  const intervals = buildAvailabilityIntervals(timeMaps, horizonStart, horizonEnd);
  return sumIntervalsMinutes(intervals);
}

export function buildScheduledIntervalsByTimeMap(tasks, horizonStart, horizonEnd) {
  const usage = new Map();
  const horizonStartMs = horizonStart.getTime();
  const horizonEndMs = horizonEnd.getTime();
  (tasks || []).forEach((task) => {
    const instances = Array.isArray(task.scheduledInstances) ? task.scheduledInstances : [];
    instances.forEach((instance) => {
      if (!instance?.timeMapId) {return;}
      const startMs = new Date(instance.start).getTime();
      const endMs = new Date(instance.end).getTime();
      const clamped = clampRangeMs(startMs, endMs, horizonStartMs, horizonEndMs);
      if (!clamped) {return;}
      addInterval(usage, instance.timeMapId, clamped.startMs, clamped.endMs);
    });
  });
  return usage;
}

export function buildExternalIntervalsByTimeMap(timeMaps, horizonStart, horizonEnd) {
  const externalEvents = getExternalEventsForRange(
    { start: horizonStart, end: horizonEnd },
    "report"
  );
  if (!externalEvents.length) {return new Map();}
  const usage = new Map();
  const horizonStartMs = horizonStart.getTime();
  const horizonEndMs = horizonEnd.getTime();
  const dayMs = HOURS_PER_DAY * MINUTES_PER_HOUR * MS_PER_MINUTE;
  (timeMaps || []).forEach((timeMap) => {
    const rulesByDay = buildTimeMapRulesByDay(timeMap);
    if (!rulesByDay.size) {return;}
    externalEvents.forEach((event) => {
      const startMs = new Date(event.start).getTime();
      const endMs = new Date(event.end).getTime();
      const clamped = clampRangeMs(startMs, endMs, horizonStartMs, horizonEndMs);
      if (!clamped) {return;}
      for (
        let cursorMs = getDayStartMs(clamped.startMs);
        cursorMs <= clamped.endMs;
        cursorMs += dayMs
      ) {
        const dayRules = rulesByDay.get(new Date(cursorMs).getDay());
        if (!dayRules) {continue;}
        const dayEventStart = Math.max(clamped.startMs, cursorMs);
        const dayEventEnd = Math.min(clamped.endMs, cursorMs + dayMs);
        if (dayEventEnd <= dayEventStart) {continue;}
        dayRules.forEach((rule) => {
          const startMinutes = parseTimeToMinutes(rule.startTime);
          const endMinutes = parseTimeToMinutes(rule.endTime);
          if (endMinutes <= startMinutes) {return;}
          const ruleStartMs = cursorMs + startMinutes * MS_PER_MINUTE;
          const ruleEndMs = cursorMs + endMinutes * MS_PER_MINUTE;
          const overlapStart = Math.max(dayEventStart, ruleStartMs);
          const overlapEnd = Math.min(dayEventEnd, ruleEndMs);
          if (overlapEnd <= overlapStart) {return;}
          addInterval(usage, timeMap.id, overlapStart, overlapEnd);
        });
      }
    });
  });
  return usage;
}

export function sumIntervalsMinutes(intervals) {
  if (!intervals.length) {return 0;}
  const sorted = [...intervals].sort((a, b) => a[0] - b[0]);
  let totalMs = 0;
  let [currentStart, currentEnd] = sorted[0];
  for (let i = 1; i < sorted.length; i += 1) {
    const [start, end] = sorted[i];
    if (start <= currentEnd) {
      currentEnd = Math.max(currentEnd, end);
    } else {
      totalMs += currentEnd - currentStart;
      currentStart = start;
      currentEnd = end;
    }
  }
  totalMs += currentEnd - currentStart;
  return Math.round(totalMs / MS_PER_MINUTE);
}

function getTaskTitleForAssignment(task) {
  return task?.title || "Untitled task";
}

function getTaskTimeMapIdsForAssignment(task) {
  return Array.isArray(task?.timeMapIds) ? task.timeMapIds.filter(Boolean) : [];
}

function hasTimeMapOverrideForAssignment(task, timeMapId) {
  return Boolean(normalizeTimeMapOverrides(task?.timeMapOverrides)[timeMapId]?.rules?.length);
}

export function buildAssignedTasksByTimeMap(tasks = []) {
  const assignedTasksByTimeMap = new Map();
  (tasks || []).forEach((task, taskIndex) => {
    if (!task || task.subtaskParentId) {return;}
    if (task.completed || task.scheduleStatus === TASK_STATUS_COMPLETED) {return;}
    const rawTimeMapIds = getTaskTimeMapIdsForAssignment(task);
    if (!rawTimeMapIds.length) {return;}
    const assignment = {
      id: task.id || `task-${taskIndex}`,
      title: getTaskTitleForAssignment(task),
      priority: Number(task.priority) || 0,
      sectionId: task.section || "",
      subsectionId: task.subsection || ""
    };
    const uniqueTimeMapIds = new Set(rawTimeMapIds);
    uniqueTimeMapIds.forEach((timeMapId) => {
      if (!assignedTasksByTimeMap.has(timeMapId)) {
        assignedTasksByTimeMap.set(timeMapId, []);
      }
      assignedTasksByTimeMap.get(timeMapId).push({
        ...assignment,
        hasTimeMapOverride: hasTimeMapOverrideForAssignment(task, timeMapId)
      });
    });
  });
  assignedTasksByTimeMap.forEach((assignedTasks) => {
    assignedTasks.sort((a, b) => {
      if (b.priority !== a.priority) {return b.priority - a.priority;}
      return a.title.localeCompare(b.title);
    });
  });
  return assignedTasksByTimeMap;
}

export function buildTimeMapTaskSearchSuggestions(tasks = []) {
  const assignedTasksByTimeMap = buildAssignedTasksByTimeMap(tasks);
  const suggestions = [];
  assignedTasksByTimeMap.forEach((assignedTasks) => {
    assignedTasks.forEach((task) => {
      suggestions.push(task?.title || "");
    });
  });
  return suggestions;
}

export function buildTimeMapUsageSearchInput(value = "") {
  const wrap = document.createElement("div");
  wrap.className = "mt-2";
  wrap.setAttribute("data-test-skedpal", "report-timemap-search");
  const input = document.createElement("input");
  input.type = "search";
  input.value = value || "";
  input.placeholder = REPORT_TIMEMAP_TASK_SEARCH_PLACEHOLDER;
  input.className =
    "w-full rounded-lg border-slate-800 bg-slate-950/80 px-2 py-1 text-xs text-slate-100 placeholder:text-slate-500 focus:border-lime-400 focus:outline-none";
  input.setAttribute("data-test-skedpal", "report-timemap-search-input");
  input.setAttribute("data-report-timemap-search", "true");
  wrap.appendChild(input);
  return wrap;
}

function appendAssignedTaskOverrideIndicator(taskBtn) {
  const overrideIcon = document.createElement("span");
  overrideIcon.className =
    "ml-1 inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full border border-lime-200/90 bg-slate-950 text-lime-200 shadow-[0_0_0_1px_rgba(15,23,42,.85)]";
  overrideIcon.innerHTML = clockIconSvg;
  overrideIcon.setAttribute("aria-hidden", "true");
  overrideIcon.setAttribute("data-skedpal-tooltip", "This task uses a custom TimeMap");
  overrideIcon.setAttribute("data-test-skedpal", "report-timemap-assigned-task-override");
  taskBtn.appendChild(overrideIcon);
  const overrideText = document.createElement("span");
  overrideText.className = "sr-only";
  overrideText.textContent = "Modified TimeMap";
  overrideText.setAttribute("data-test-skedpal", "report-timemap-assigned-task-override-label");
  taskBtn.appendChild(overrideText);
}

function appendAssignedTaskLabel(taskBtn, task) {
  const taskLabel = document.createElement("span");
  taskLabel.className = "truncate";
  taskLabel.setAttribute("data-test-skedpal", "report-timemap-assigned-task-label");
  taskLabel.textContent = task.title || "Untitled task";
  taskBtn.appendChild(taskLabel);
  if (task.hasTimeMapOverride) {
    appendAssignedTaskOverrideIndicator(taskBtn);
  }
}

function buildAssignedTaskButton(task, timeMapId) {
  const rawPriority = Number(task.priority) || 0;
  const boundedPriority = Math.min(PRIORITY_MAX, Math.max(PRIORITY_MIN, rawPriority));
  const priorityRgbVar =
    REPORT_PRIORITY_RGB_VAR_BY_VALUE[boundedPriority] || "--color-slate-400-rgb";
  const taskBtn = document.createElement("button");
  taskBtn.type = "button";
  taskBtn.draggable = Boolean(task.id && timeMapId);
  taskBtn.className =
    "inline-flex max-w-full cursor-grab items-center rounded px-1.5 py-0.5 text-xs text-slate-100 transition-colors hover:brightness-110 active:cursor-grabbing";
  taskBtn.setAttribute("data-test-skedpal", "report-timemap-assigned-task");
  taskBtn.setAttribute("data-report-timemap-task", task.id || "");
  taskBtn.setAttribute("data-report-timemap-source-id", timeMapId);
  taskBtn.dataset.reportTimemapTask = task.id || "";
  taskBtn.dataset.reportTimemapSourceId = timeMapId;
  taskBtn.dataset.sectionId = task.sectionId || "";
  taskBtn.dataset.subsectionId = task.subsectionId || "";
  taskBtn.dataset.priority = String(rawPriority);
  taskBtn.setAttribute(
    "aria-label",
    `${task.title || "Untitled task"} - Priority: ${getPriorityLabel(boundedPriority)} - Open task in Tasks view`
  );
  taskBtn.style.backgroundColor = `rgba(var(${priorityRgbVar}), .30)`;
  taskBtn.style.border = `1px solid rgba(var(${priorityRgbVar}), .78)`;
  appendAssignedTaskLabel(taskBtn, task);
  return taskBtn;
}

export function buildTimeMapAssignedTasksBlock(row) {
  const timeMapId = String(row?.id || "");
  const wrap = document.createElement("div");
  wrap.className = "relative mt-2";
  wrap.setAttribute("data-test-skedpal", "report-timemap-assigned");
  if (!Array.isArray(row?.assignedTasks) || row.assignedTasks.length === 0) {
    const empty = document.createElement("span");
    empty.className = "text-slate-400";
    empty.setAttribute("data-test-skedpal", "report-timemap-assigned-empty");
    empty.textContent = "Tasks: None assigned";
    wrap.appendChild(empty);
    return wrap;
  }
  const title = document.createElement("span");
  title.className = "text-slate-400 text-[11px]";
  title.setAttribute("data-test-skedpal", "report-timemap-assigned-title");
  title.textContent = `Tasks (${row.assignedTaskCount}):`;
  wrap.appendChild(title);

  const list = document.createElement("div");
  list.className = "mt-1 flex flex-wrap items-center gap-1.5";
  list.setAttribute("data-test-skedpal", "report-timemap-assigned-list");
  const previewTasks = row.assignedTasks.slice(0, REPORT_TIMEMAP_ASSIGNED_PREVIEW_COUNT);
  const hiddenTasks = row.assignedTasks.slice(REPORT_TIMEMAP_ASSIGNED_PREVIEW_COUNT);
  previewTasks.forEach((task) => {
    list.appendChild(buildAssignedTaskButton(task, timeMapId));
  });
  if (hiddenTasks.length) {
    const moreWrap = document.createElement("div");
    moreWrap.className = "mt-1 grid gap-1";
    moreWrap.setAttribute("data-test-skedpal", "report-timemap-assigned-more");
    const toggleBtn = document.createElement("button");
    toggleBtn.type = "button";
    toggleBtn.className =
      "justify-self-start rounded border-slate-700 bg-slate-900/50 px-1.5 py-0.5 text-xs text-slate-300 hover:border-lime-400/70";
    toggleBtn.setAttribute("data-test-skedpal", "report-timemap-assigned-more-toggle");
    toggleBtn.setAttribute("data-report-timemap-more-toggle", "true");
    toggleBtn.setAttribute("aria-expanded", "false");
    toggleBtn.dataset.hiddenCount = String(hiddenTasks.length);
    toggleBtn.textContent = `+${hiddenTasks.length} more`;
    const moreList = document.createElement("div");
    moreList.className = "mt-1 hidden flex flex-wrap items-center gap-1.5";
    moreList.setAttribute("data-test-skedpal", "report-timemap-assigned-more-list");
    hiddenTasks.forEach((task) => {
      moreList.appendChild(buildAssignedTaskButton(task, timeMapId));
    });
    moreWrap.appendChild(moreList);
    moreWrap.appendChild(toggleBtn);
    wrap.appendChild(list);
    wrap.appendChild(moreWrap);
    return wrap;
  }
  wrap.appendChild(list);
  return wrap;
}

function buildTimeMapUsageMetric(key, label, value) {
  const metric = document.createElement("span");
  metric.className = "report-timemap-metric";
  metric.setAttribute("data-test-skedpal", `report-timemap-${key}`);
  const caption = document.createElement("span");
  caption.setAttribute("data-test-skedpal", `report-timemap-${key}-label`);
  caption.textContent = label;
  const number = document.createElement("strong");
  number.setAttribute("data-test-skedpal", `report-timemap-${key}-value`);
  number.textContent = value;
  metric.appendChild(caption);
  metric.appendChild(number);
  return metric;
}

function buildTimeMapUsageName(row) {
  const identity = document.createElement("span");
  identity.className = "report-timemap-identity";
  identity.setAttribute("data-test-skedpal", "report-timemap-identity");
  const dot = document.createElement("span");
  dot.className = "report-timemap-dot";
  dot.setAttribute("data-test-skedpal", "report-timemap-color");
  dot.setAttribute("aria-hidden", "true");
  if (row.color) {dot.style.backgroundColor = row.color;}
  const name = document.createElement("span");
  name.className = "report-timemap-name";
  name.setAttribute("data-test-skedpal", "report-timemap-name");
  name.textContent = row.name;
  identity.appendChild(dot);
  identity.appendChild(name);
  if (row.isOverSubscribed) {
    const meta = document.createElement("span");
    meta.className = "report-timemap-over";
    meta.setAttribute("data-test-skedpal", "report-timemap-meta");
    const over = document.createElement("span");
    over.setAttribute("data-test-skedpal", "report-timemap-over");
    over.textContent = "Over capacity";
    meta.appendChild(over);
    identity.appendChild(meta);
  }
  return identity;
}

export function buildTimeMapUsageRow(row, open = false) {
  const item = document.createElement("details");
  item.className = "report-timemap-usage-row";
  item.open = open;
  item.setAttribute("data-test-skedpal", "report-timemap-row");
  item.setAttribute("data-report-timemap-drop", "true");
  item.dataset.reportTimemapId = row.id || "";
  const summary = document.createElement("summary");
  summary.className = "report-timemap-usage-summary";
  summary.setAttribute("data-test-skedpal", "report-timemap-row-summary");
  summary.appendChild(buildTimeMapUsageName(row));
  summary.appendChild(buildTimeMapUsageMetric("scheduled", "Scheduled", formatDurationLong(row.scheduledMinutes)));
  summary.appendChild(buildTimeMapUsageMetric("capacity", "Capacity", formatDurationLong(row.capacityMinutes)));
  summary.appendChild(buildTimeMapUsageMetric("task-count", "Tasks", String(row.assignedTaskCount ?? row.assignedTasks?.length ?? 0)));
  const caret = document.createElement("span");
  caret.className = "report-timemap-caret";
  caret.setAttribute("data-test-skedpal", "report-timemap-caret");
  caret.setAttribute("aria-hidden", "true");
  caret.innerHTML = caretRightIconSvg;
  summary.appendChild(caret);
  item.appendChild(summary);
  item.appendChild(buildTimeMapAssignedTasksBlock(row));
  return item;
}
