import { CALENDAR_DEFAULT_VIEW_MODE } from "../core/constants.js";
import {
  DEFAULT_TASK_REPEAT,
  ELEVEN,
  EXTERNAL_CALENDAR_TIMEMAP_PREFIX,
  FORTY,
  FOUR,
  GOOGLE_CALENDAR_SYNC_MIN_DAYS,
  INDEX_NOT_FOUND,
  ONE_HUNDRED,
  SEVEN,
  SIXTY,
  SUBTASK_ORDER_OFFSET,
  SUBTASK_SCHEDULE_PARALLEL,
  SUBTASK_SCHEDULE_SEQUENTIAL,
  SUBTASK_SCHEDULE_SEQUENTIAL_SINGLE,
  TEN,
  THIRTEEN,
  THIRTY_ONE,
  THIRTY_SIX,
  THREE,
  THREE_SIXTY,
  TWELVE,
  TWENTY_NINE,
  TWO,
  TASK_STATUS_UNSCHEDULED,
  TASK_REPEAT_NONE,
  TIME_MAP_RULE_MODE_FALLBACK,
  TIME_MAP_RULE_MODE_REGULAR,
  openInNewTabIconSvg
} from "./constants.js";
import { DEFAULT_SCHEDULING_HORIZON_DAYS } from "../data/db.js";
import { normalizeTimeMapOverrides } from "../core/scheduler/availability-utils.js";
import { parseLocalDateOnlyInput, parseReadableDateTimeInput } from "./date-time-input.js";

function buildZoomParam(filter) {
  if (!filter) {return "";}
  const byType = {
    section: ["section", filter.sectionId || ""],
    subsection: ["subsection", filter.sectionId || "", filter.subsectionId || ""],
    task: ["task", filter.taskId || "", filter.sectionId || "", filter.subsectionId || ""]
  };
  const parts = byType[filter.type] || byType.task;
  return parts.join(":");
}

export function updateUrlWithZoom(filter, options = {}) {
  const { replace = true, historyState = {} } = options;
  const url = new URL(window.location.href);
  const zoomValue = buildZoomParam(filter);
  if (zoomValue) {
    url.searchParams.set("zoom", zoomValue);
  } else {
    url.searchParams.delete("zoom");
  }
  const action = replace ? "replaceState" : "pushState";
  history[action](historyState, "", url.toString());
}

export function parseZoomFromUrl() {
  const url = new URL(window.location.href);
  const zoom = url.searchParams.get("zoom");
  if (!zoom) {return null;}
  const [type, a, b, c] = zoom.split(":");
  const handlers = {
    section: () => ({ type, sectionId: a || "" }),
    subsection: () => ({ type, sectionId: a || "", subsectionId: b || "" }),
    task: () => ({ type, taskId: a || "", sectionId: b || "", subsectionId: c || "" })
  };
  return handlers[type] ? handlers[type]() : null;
}

export function updateUrlWithView(view, options = {}) {
  const { replace = true } = options;
  const url = new URL(window.location.href);
  if (view) {
    url.searchParams.set("view", view);
    if (view !== "tasks") {
      url.searchParams.delete("zoom");
    }
  } else {
    url.searchParams.delete("view");
  }
  const action = replace ? "replaceState" : "pushState";
  history[action]({}, "", url.toString());
}

export function parseViewFromUrl(defaultView = "tasks") {
  const url = new URL(window.location.href);
  return url.searchParams.get("view") || defaultView;
}

export function parseNewTaskFromUrl() {
  const url = new URL(window.location.href);
  const shouldOpen = url.searchParams.get("newTask");
  if (shouldOpen !== "1") {return null;}
  return {
    title: url.searchParams.get("title") || "",
    link: url.searchParams.get("url") || ""
  };
}

export function updateUrlWithCalendarView(viewMode, options = {}) {
  const { replace = true } = options;
  const url = new URL(window.location.href);
  if (viewMode) {
    url.searchParams.set("calendarView", viewMode);
  } else {
    url.searchParams.delete("calendarView");
  }
  const action = replace ? "replaceState" : "pushState";
  history[action]({}, "", url.toString());
}

export function parseCalendarViewFromUrl(defaultView = CALENDAR_DEFAULT_VIEW_MODE) {
  const url = new URL(window.location.href);
  const view = url.searchParams.get("calendarView") || "";
  const allowed = new Set(["day", "three", "week", "month"]);
  return allowed.has(view) ? view : defaultView;
}

export function uuid() {
  return globalThis.crypto?.randomUUID
    ? globalThis.crypto.randomUUID()
    : Math.random().toString(THIRTY_SIX).slice(TWO);
}

export function normalizeTimeMap(timeMap) {
  const normalizeRuleMode = (mode) =>
    mode === TIME_MAP_RULE_MODE_FALLBACK
      ? TIME_MAP_RULE_MODE_FALLBACK
      : TIME_MAP_RULE_MODE_REGULAR;
  if (Array.isArray(timeMap.rules) && timeMap.rules.length > 0) {
    return {
      ...timeMap,
      rules: timeMap.rules.map((r) => ({
        ...r,
        day: Number(r.day),
        mode: normalizeRuleMode(r?.mode)
      }))
    };
  }
  const days = timeMap.days || [];
  const startTime = timeMap.startTime || "09:00";
  const endTime = timeMap.endTime || "12:00";
  return {
    ...timeMap,
    rules: days.map((day) => ({
      day: Number(day),
      startTime,
      endTime,
      mode: TIME_MAP_RULE_MODE_REGULAR
    }))
  };
}

export function isExternalCalendarTimeMapId(value) {
  return typeof value === "string" && value.startsWith(EXTERNAL_CALENDAR_TIMEMAP_PREFIX);
}

export function splitTimeMapIds(timeMapIds) {
  const normalized = Array.isArray(timeMapIds) ? timeMapIds : [];
  const externalCalendarIds = [];
  const taskTimeMapIds = [];
  normalized.forEach((id) => {
    if (isExternalCalendarTimeMapId(id)) {
      const calendarId = id.slice(EXTERNAL_CALENDAR_TIMEMAP_PREFIX.length);
      if (calendarId) {
        externalCalendarIds.push(calendarId);
      }
      return;
    }
    taskTimeMapIds.push(id);
  });
  return { timeMapIds: taskTimeMapIds, externalCalendarIds };
}

export function formatDateTime(value) {
  const date = value ? new Date(value) : null;
  return date && !Number.isNaN(date) ? date.toLocaleString() : "No date";
}

export function formatDate(value) {
  if (!value) {return "";}
  if (typeof value === "string") {
    const dateOnlyMatch = value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (dateOnlyMatch) {
      const year = Number(dateOnlyMatch[1]);
      const month = Number(dateOnlyMatch[2]);
      const day = Number(dateOnlyMatch[3]);
      const localDate = new Date(year, month - 1, day, 0, 0, 0, 0);
      return Number.isNaN(localDate.getTime()) ? "Invalid Date" : localDate.toLocaleDateString();
    }
  }
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Invalid Date" : date.toLocaleDateString();
}

export function normalizeHorizonDays(
  value,
  min = 1,
  max = SIXTY,
  fallback = DEFAULT_SCHEDULING_HORIZON_DAYS
) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) {return fallback;}
  return Math.min(max, Math.max(min, parsed));
}

export function getCalendarSyncSettings(settings = {}) {
  const map = settings?.googleCalendarTaskSettings;
  if (!map || typeof map !== "object") {return {};}
  const maxDays = Number(settings?.schedulingHorizonDays) || DEFAULT_SCHEDULING_HORIZON_DAYS;
  return Object.entries(map).reduce((acc, [calendarId, entry]) => {
    if (!calendarId || !entry || typeof entry !== "object") {return acc;}
    const syncScheduledEvents = Boolean(entry.syncScheduledEvents);
    const syncDays = normalizeHorizonDays(
      entry.syncDays,
      GOOGLE_CALENDAR_SYNC_MIN_DAYS,
      maxDays,
      maxDays
    );
    acc[calendarId] = { syncScheduledEvents, syncDays };
    return acc;
  }, {});
}

function normalizeInheritedString(value) {return value || "";}
function normalizeInheritedNumber(value) {return Number(value) || 0;}
function normalizeInheritedDate(value) {return value || null;}
function cloneInheritedTimeMapIds(value) {return Array.isArray(value) ? [...value] : [];}
function cloneInheritedAvailabilityRules(value) {
  return Array.isArray(value) ? value.map((rule) => ({ ...rule })) : [];
}
function normalizeInheritedRepeat(value) {return value || { ...DEFAULT_TASK_REPEAT };}

export function getInheritedSubtaskFields(parentTask) {
  if (!parentTask) {return {};}
  return {
    section: normalizeInheritedString(parentTask.section),
    subsection: normalizeInheritedString(parentTask.subsection),
    durationMin: normalizeInheritedNumber(parentTask.durationMin),
    timeMapIds: cloneInheritedTimeMapIds(parentTask.timeMapIds), zoneId: normalizeInheritedString(parentTask.zoneId),
    availabilityRules: cloneInheritedAvailabilityRules(parentTask.availabilityRules),
    timeMapOverrides: normalizeTimeMapOverrides(parentTask.timeMapOverrides),
    priority: normalizeInheritedNumber(parentTask.priority),
    minBlockMin: normalizeInheritedNumber(parentTask.minBlockMin),
    deadline: normalizeInheritedDate(parentTask.deadline),
    startFrom: normalizeInheritedDate(parentTask.startFrom),
    streakEnabled: Boolean(parentTask.streakEnabled),
    repeat: normalizeInheritedRepeat(parentTask.repeat),
    subtaskScheduleMode: normalizeSubtaskScheduleMode(parentTask.subtaskScheduleMode)
  };
}

export function buildInheritedSubtaskUpdate(childTask, parentTask) {
  if (!childTask || !parentTask) {return null;}
  const inherited = getInheritedSubtaskFields(parentTask);
  return {
    ...childTask,
    ...inherited,
    subtaskParentId: parentTask.id,
    scheduleStatus: TASK_STATUS_UNSCHEDULED,
    scheduledStart: null,
    scheduledEnd: null,
    scheduledTimeMapId: null,
    scheduledInstances: []
  };
}

export function applyPrioritySelectColor(select) {
  if (!select) {return;}
  const value = Number(select.value);
  if (!Number.isFinite(value)) {
    select.dataset.priority = "";
    return;
  }
  select.dataset.priority = String(value);
}

export function getLocalDateKey(value) {
  const date = value ? new Date(value) : null;
  if (!date || Number.isNaN(date.getTime())) {return "";}
  const year = date.getFullYear();
  const month = `${date.getMonth() + 1}`.padStart(TWO, "0");
  const day = `${date.getDate()}`.padStart(TWO, "0");
  return `${year}-${month}-${day}`;
}

export function isStartFromNotToday(startFrom, now) {
  if (!startFrom) {return false;}
  const startKey = getLocalDateKey(startFrom);
  if (!startKey) {return false;}
  const todayKey = getLocalDateKey(now || new Date());
  if (!todayKey) {return false;}
  return startKey > todayKey;
}

export function isStartFromInFuture(startFrom, now = new Date()) {
  if (!startFrom) {return false;}
  const start = new Date(startFrom);
  const reference = new Date(now);
  if (Number.isNaN(start.getTime()) || Number.isNaN(reference.getTime())) {return false;}
  return start.getTime() > reference.getTime();
}

function parseDateTimeInput(value) {
  const readableDateTime = parseReadableDateTimeInput(value);
  if (readableDateTime) {return readableDateTime.toISOString();}
  if (!/^\d{4}-\d{2}-\d{2}T/.test(value)) {return null;}
  const dateTime = new Date(value); return Number.isNaN(dateTime.getTime()) ? null : value;
}
export function parseLocalDateInput(value) { const date = value ? parseLocalDateOnlyInput(value) : null; return value ? (parseDateTimeInput(value) || date?.toISOString() || null) : null; }

function normalizeRepeatAnchorValue(value) {
  if (!value) {return null;}
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) {return null;}
  return date.toISOString();
}

export function resolveRepeatAnchor({ repeat, startFrom, deadline, existingAnchor }) {
  if (!repeat || repeat.type === TASK_REPEAT_NONE || repeat.unit === TASK_REPEAT_NONE) {return null;}
  const normalized =
    normalizeRepeatAnchorValue(existingAnchor) ||
    normalizeRepeatAnchorValue(startFrom) ||
    normalizeRepeatAnchorValue(deadline);
  return normalized || new Date().toISOString();
}

export function isStartAfterDeadline(startFrom, deadline) {
  const startIso = parseLocalDateInput(startFrom);
  const deadlineIso = parseLocalDateInput(deadline);
  if (!startIso || !deadlineIso) {return false;}
  return new Date(startIso) > new Date(deadlineIso);
}

export function renderInBatches({
  items = [],
  batchSize = FORTY,
  renderBatch,
  onComplete,
  shouldCancel
} = {}) {
  if (!Array.isArray(items) || typeof renderBatch !== "function") {return;}
  const raf = typeof requestAnimationFrame === "function"
    ? requestAnimationFrame
    : (callback) => setTimeout(callback, 0);
  let index = 0;
  const step = () => {
    if (shouldCancel?.()) {return;}
    const end = Math.min(index + batchSize, items.length);
    if (end <= index) {
      onComplete?.();
      return;
    }
    renderBatch(items.slice(index, end), index, end);
    index = end;
    if (index < items.length) {
      raf(step);
    } else {
      onComplete?.();
    }
  };
  step();
}

export function debounce(callback, wait = 0) {
  let timeoutId = null;
  const debounced = function debouncedCallback(...args) {
    const context = this;
    if (timeoutId) {
      clearTimeout(timeoutId);
    }
    timeoutId = setTimeout(() => {
      timeoutId = null;
      callback.apply(context, args);
    }, wait);
  };
  debounced.cancel = () => {
    if (!timeoutId) {return;}
    clearTimeout(timeoutId);
    timeoutId = null;
  };
  return debounced;
}

export function toggleClearButtonVisibility(input, button) {
  if (!input || !button) {return false;}
  const hasValue = Boolean((input.value || "").trim());
  button.classList.toggle("hidden", !hasValue);
  return hasValue;
}

export function buildOpenInNewTabIcon(testId = "open-in-new-tab-icon") {
  const icon = document.createElement("span");
  icon.className = "open-in-new-tab-icon inline-flex shrink-0 items-center";
  icon.innerHTML = openInNewTabIconSvg;
  icon.setAttribute("aria-hidden", "true");
  icon.setAttribute("data-test-skedpal", testId);
  return icon;
}

export function getWeekdayShortLabel(day) {
  return ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][day] || "Sun";
}

export function getNthWeekday(date) {
  const day = date.getDay();
  const dayOfMonth = date.getDate();
  const nth = Math.ceil(dayOfMonth / SEVEN);
  return { nth: nth > FOUR ? INDEX_NOT_FOUND : nth, weekday: day };
}

export function formatOrdinal(n) {
  if (n === INDEX_NOT_FOUND) {return "last";}
  const mod10 = n % TEN;
  const mod100 = n % ONE_HUNDRED;
  if (mod10 === 1 && mod100 !== ELEVEN) {return `${n}st`;}
  if (mod10 === TWO && mod100 !== TWELVE) {return `${n}nd`;}
  if (mod10 === THREE && mod100 !== THIRTEEN) {return `${n}rd`;}
  return `${n}th`;
}

export function formatRRuleDate(dateStr) {
  if (!dateStr) {return "";}
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) {return "";}
  const y = d.getFullYear();
  const m = `${d.getMonth() + 1}`.padStart(TWO, "0");
  const day = `${d.getDate()}`.padStart(TWO, "0");
  return `${y}${m}${day}`;
}

export function normalizeSubtaskScheduleMode(value) {
  const valid = new Set([
    SUBTASK_SCHEDULE_PARALLEL,
    SUBTASK_SCHEDULE_SEQUENTIAL,
    SUBTASK_SCHEDULE_SEQUENTIAL_SINGLE
  ]);
  return valid.has(value) ? value : SUBTASK_SCHEDULE_PARALLEL;
}

export function sortTasksByOrder(list = []) {
  return [...list].sort((a, b) => {
    const aOrder = Number.isFinite(a.order) ? a.order : Number.MAX_SAFE_INTEGER;
    const bOrder = Number.isFinite(b.order) ? b.order : Number.MAX_SAFE_INTEGER;
    if (aOrder === bOrder) {
      return (a.title || "").localeCompare(b.title || "");
    }
    return aOrder - bOrder;
  });
}

export function sortTasksByHierarchy(list = []) {
  const tasks = Array.isArray(list) ? list : [];
  if (tasks.length <= 1) {return [...tasks];}
  const ids = new Set(tasks.map((task) => task.id).filter(Boolean));
  const childrenByParent = tasks.reduce((map, task) => {
    const parentId =
      task.subtaskParentId && ids.has(task.subtaskParentId) ? task.subtaskParentId : "";
    if (!map.has(parentId)) {map.set(parentId, []);}
    map.get(parentId).push(task);
    return map;
  }, new Map());
  const ordered = [];
  const visited = new Set();
  const pushChildren = (parentId) => {
    const children = sortTasksByOrder(childrenByParent.get(parentId) || []);
    children.forEach((child) => {
      if (!child?.id || visited.has(child.id)) {return;}
      visited.add(child.id);
      ordered.push(child);
      pushChildren(child.id);
    });
  };
  pushChildren("");
  tasks.forEach((task) => {
    if (!task?.id || visited.has(task.id)) {return;}
    visited.add(task.id);
    ordered.push(task);
    pushChildren(task.id);
  });
  return ordered;
}

export function getContainerKey(section, subsection) {
  return `${section || ""}__${subsection || ""}`;
}

export function getNextOrder(section, subsection, tasks = []) {
  const key = getContainerKey(section, subsection);
  const maxOrder = (tasks || []).reduce((max, task) => {
    if (getContainerKey(task.section, task.subsection) !== key) {return max;}
    const orderValue = Number(task.order);
    if (!Number.isFinite(orderValue)) {return max;}
    return Math.max(max, orderValue);
  }, 0);
  return maxOrder + 1;
}

export function getNextSubtaskOrder(parentTask, section, subsection, tasks = []) {
  if (!parentTask) {return getNextOrder(section, subsection, tasks);}
  const targetKey = getContainerKey(section, subsection);
  const siblings = sortTasksByOrder(
    (tasks || []).filter(
      (t) =>
        getContainerKey(t.section, t.subsection) === targetKey &&
        t.subtaskParentId === parentTask.id
    )
  );
  const baseline = siblings.length > 0 ? siblings[siblings.length - 1] : parentTask;
  const baseOrder = Number.isFinite(baseline.order) ? baseline.order : 0;
  return baseOrder + SUBTASK_ORDER_OFFSET;
}

export function getTaskDepth(taskId, tasks = []) {
  if (!taskId) {return 0;}
  const byId = new Map((tasks || []).map((t) => [t.id, t]));
  const memo = new Map();
  const compute = (id) => {
    if (!id) {return 0;}
    if (memo.has(id)) {return memo.get(id);}
    const task = byId.get(id);
    if (!task?.subtaskParentId) {
      memo.set(id, 0);
      return 0;
    }
    const depth = compute(task.subtaskParentId) + 1;
    memo.set(id, depth);
    return depth;
  };
  return compute(taskId);
}

export function getTaskAndDescendants(taskId, tasks = []) {
  if (!taskId) {return [];}
  const byParent = (tasks || []).reduce((map, task) => {
    const pid = task.subtaskParentId || "";
    if (!map.has(pid)) {map.set(pid, []);}
    map.get(pid).push(task);
    return map;
  }, new Map());
  const byId = new Map((tasks || []).map((t) => [t.id, t]));
  const result = [];
  const stack = [taskId];
  while (stack.length) {
    const current = stack.pop();
    const children = byParent.get(current) || [];
    children.forEach((child) => {
      result.push(child);
      stack.push(child.id);
    });
  }
  const root = byId.get(taskId);
  return root ? [root, ...result] : result;
}

export function getSubsectionDescendantIds(subsections = [], rootId = "") {
  if (!rootId) {return new Set();}
  const childrenByParent = (subsections || []).reduce((map, sub) => {
    const pid = sub.parentId || "";
    if (!map.has(pid)) {map.set(pid, []);}
    map.get(pid).push(sub.id);
    return map;
  }, new Map());
  const visited = new Set();
  const stack = [rootId];
  while (stack.length) {
    const current = stack.pop();
    if (!current || visited.has(current)) {continue;}
    visited.add(current);
    const children = childrenByParent.get(current) || [];
    children.forEach((childId) => {
      if (!visited.has(childId)) {stack.push(childId);}
    });
  }
  return visited;
}

export function hashString(value) {
  let hash = 0;
  for (let i = 0; i < value.length; i += 1) {
    hash = (hash * THIRTY_ONE + value.charCodeAt(i)) >>> 0;
  }
  return hash;
}

export function getSectionColorMap(sections = []) {
  const map = new Map();
  const usedHues = new Set();
  sections.forEach((section, index) => {
    const seed = String(section.id || section.name || index);
    let hue = hashString(seed) % THREE_SIXTY;
    let attempts = 0;
    while (usedHues.has(hue) && attempts < THREE_SIXTY) {
      hue = (hue + TWENTY_NINE) % THREE_SIXTY;
      attempts += 1;
    }
    usedHues.add(hue);
    map.set(section.id, {
      dot: `hsl(${hue}, 75%, 55%)`,
      glow: `hsla(${hue}, 75%, 55%, 0.18)`
    });
  });
  return map;
}

function dedupeIds(list) {
  return [...new Set(list)];
}

function filterExistingTimeMapIds(ids, remainingIds, deletedId = "") {
  return (ids || []).filter((id) => {
    if (isExternalCalendarTimeMapId(id)) {return true;}
    return id !== deletedId && remainingIds.has(id);
  });
}

function getTemplateTimeMapIds(task, settings) {
  const sectionId = task?.section || "";
  const subsectionId = task?.subsection || "";
  const subsectionList = settings?.subsections?.[sectionId] || [];
  const subsection = subsectionList.find((sub) => sub.id === subsectionId);
  return Array.isArray(subsection?.template?.timeMapIds) ? subsection.template.timeMapIds : [];
}

function getDefaultTimeMapIds(settings, remainingIds) {
  const defaultId = settings?.defaultTimeMapId;
  if (defaultId && remainingIds.has(defaultId)) {
    return [defaultId];
  }
  return [];
}

function getFirstAvailableTimeMapIds(remainingIds) {
  const firstAvailable = remainingIds.values().next().value;
  return firstAvailable ? [firstAvailable] : [];
}

export function resolveTimeMapIdsAfterDelete(task, settings, timeMaps, deletedId) {
  const remainingIds = new Set((timeMaps || []).map((tm) => tm.id));
  const initialIds = Array.isArray(task?.timeMapIds) ? task.timeMapIds : [];
  const filtered = filterExistingTimeMapIds(initialIds, remainingIds, deletedId);
  if (filtered.length) {return dedupeIds(filtered);}

  const templateIds = filterExistingTimeMapIds(getTemplateTimeMapIds(task, settings), remainingIds);
  if (templateIds.length) {return dedupeIds(templateIds);}

  const defaults = getDefaultTimeMapIds(settings, remainingIds);
  if (defaults.length) {return defaults;}

  return getFirstAvailableTimeMapIds(remainingIds);
}
