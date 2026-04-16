import { getAllTasks, getAllTimeMaps, saveSettings, saveTask, saveTimeMap, deleteTimeMap } from "../data/db.js";
import {
  dayOptions,
  domRefs,
  TIME_MAP_DEFAULT_END,
  TIME_MAP_DEFAULT_START,
  TIMEMAP_GROUP_GOOGLE_CALENDAR_LABEL,
  TIMEMAP_GROUP_REGULAR_LABEL
} from "./constants.js";
import { isExternalCalendarTimeMapId, normalizeTimeMap, resolveTimeMapIdsAfterDelete, uuid } from "./utils.js";
import { state } from "./state/page-state.js";
import { themeColors } from "./theme.js";
import { buildTimeMapCard } from "./time-map-card.js";
import { pickTimeMapColor } from "./time-map-colors.js";
import { appendExternalCalendarOptions, getExternalCalendarOptionNodes } from "./time-map-external-options.js";
import { buildTimeMapOptionLabel, buildTimeMapOptionSection } from "./time-map-option-groups.js";
import { setDisclosureButtonState } from "./task-templates-utils.js";
import { buildDefaultTimeMapRules, getDuplicatedRulesForAllDays, getTimeMapDayRowsList, sortTimeMapDayRows, syncTimeMapDaySelectOptions } from "./time-map-day-utils.js";
import { appendTimeMapBlockRow, removeTimeMapBlockRow } from "./time-map-row-actions.js";
import {
  minutesToTimeString,
  normalizeTimeRange,
  setupTimeMapTimelineInteractions,
  syncTimeMapTimelineHeader
} from "./time-map-timeline.js";
import { createTimeMapDayRow } from "./time-map-day-row.js";
import { initTimeMapModalInteractions, showTimeMapModal, hideTimeMapModal } from "./time-map-modal.js";
import {
  TIME_MAP_RULE_MODE_FALLBACK,
  TIME_MAP_RULE_MODE_REGULAR
} from "../constants.js";
const getTimeMapList = () => domRefs.timeMapList;
const getTimeMapDayRows = () => domRefs.timeMapDayRows;
const getTimeMapModal = () => domRefs.timeMapModal;
const getTimeMapFormWrap = () => domRefs.timeMapFormWrap;
const getTaskTimeMapOptions = () => domRefs.taskTimeMapOptions;
const getTimeMapColorInput = () => domRefs.timeMapColorInput;
const getTimeMapColorSwatch = () => domRefs.timeMapColorSwatch;
const getTimeMapColorAutoAssignBtn = () => domRefs.timeMapColorAutoAssignBtn;
const getTimeMapDaySelect = () => domRefs.timeMapDaySelect;
const getTimeMapDayAdd = () => domRefs.timeMapDayAdd;
const getTimeMapSectionContent = () => domRefs.timeMapSectionContent;
const getTimeMapSectionToggleBtn = () => domRefs.timeMapSectionToggleBtn;
const getTimeMapSetDefaultInput = () => document.getElementById("timemap-set-default");

function syncTimeMapColorSwatch(color) {
  const swatch = getTimeMapColorSwatch();
  if (!swatch) {return;}
  swatch.style.backgroundColor = color || themeColors.green500;
  swatch.style.borderColor = color || themeColors.slate500;
}
function assignAutoUnusedTimeMapColor(seed = uuid()) {
  const timeMapColorInput = getTimeMapColorInput();
  if (!timeMapColorInput) {return;}
  const current = (timeMapColorInput.value || "").trim();
  const pool = current ? [...(state.tasksTimeMapsCache || []), { color: current }] : (state.tasksTimeMapsCache || []);
  const nextColor = pickTimeMapColor(pool, seed);
  timeMapColorInput.value = nextColor;
  syncTimeMapColorSwatch(nextColor);
}
function handleTimeMapColorAutoAssignClick() {
  assignAutoUnusedTimeMapColor();
}

function handleRemoveBlockClick(trigger) {
  removeTimeMapBlockRow(trigger, getTimeMapDaySelect, getTimeMapDayRows, syncTimeMapDaySelectOptions);
}
function handleAddBlockClick(trigger) {
  appendTimeMapBlockRow(trigger);
}
function handleTimeMapDayAddClick() {
  const timeMapDaySelect = getTimeMapDaySelect();
  if (!timeMapDaySelect) {return;}
  addTimeMapDay(timeMapDaySelect.value);
}
function duplicateTimeMapDayRangesAcrossAllDays(dayRow) {
  if (!dayRow) {return;}
  const timeMapDayRows = getTimeMapDayRows();
  if (!timeMapDayRows) {return;}
  const sourceRules = collectTimeMapRules({ querySelectorAll: () => [dayRow] });
  if (!sourceRules.length) {return;}
  const duplicatedRules = dayOptions.flatMap((day) =>
    sourceRules.map((rule) => ({
      day: day.value,
      startTime: rule.startTime,
      endTime: rule.endTime,
      mode: rule.mode || TIME_MAP_RULE_MODE_REGULAR
    }))
  );
  renderDayRows(timeMapDayRows, duplicatedRules);
}
function handleTimeMapDayRowsClick(event) {
  const target =
    event?.target && typeof Element !== "undefined" && event.target instanceof Element
      ? event.target
      : null;
  if (!target) {return;}
  const duplicateDayBtn = target.closest?.("[data-day-duplicate]");
  if (duplicateDayBtn) {
    const dayRow = duplicateDayBtn.closest?.("[data-day-row]");
    duplicateTimeMapDayRangesAcrossAllDays(dayRow);
    return;
  }
  const addBlockBtn = target.closest?.("[data-block-add]");
  if (addBlockBtn) {
    handleAddBlockClick(addBlockBtn);
    return;
  }
  const removeBlockBtn = target.closest?.("[data-block-remove]");
  if (removeBlockBtn) {
    handleRemoveBlockClick(removeBlockBtn);
  }
}
export function renderDayRows(container, rules = []) {
  container.innerHTML = "";
  syncTimeMapTimelineHeader();
  const rulesMap = new Map();
  rules.forEach((r) => {
    const day = Number(r.day);
    if (!rulesMap.has(day)) {rulesMap.set(day, []);}
    rulesMap.get(day).push({ ...r, day });
  });
  const sortedDays = [...rulesMap.keys()].sort((a, b) => a - b);
  sortedDays.forEach((day) => {
    container.appendChild(createTimeMapDayRow(day, rulesMap.get(day)));
  });
  syncTimeMapDaySelectOptions(getTimeMapDaySelect(), getTimeMapDayRows());
}
export function renderTimeMaps(timeMaps) {
  const timeMapList = getTimeMapList();
  if (!timeMapList) {return;}
  timeMapList.innerHTML = "";
  if (timeMaps.length === 0) {
    timeMapList.innerHTML =
      '<div class="flex items-center justify-center rounded-xl border-dashed border-slate-700 bg-slate-900/60 px-3 py-4 text-sm text-slate-400">No TimeMaps yet. Add at least one availability map.</div>';
    return;
  }
  const usageCounts = timeMaps.reduce((map, tm) => {
    map.set(tm.id, Number(tm.taskCount) || 0);
    return map;
  }, new Map());
  timeMaps.forEach((tmRaw) => {
    const tm = normalizeTimeMap(tmRaw);
    const taskCount = usageCounts.get(tm.id) || 0;
    const isDefault = state.settingsCache.defaultTimeMapId === tm.id;
    const card = buildTimeMapCard(tm, { taskCount, isDefault });
    timeMapList.appendChild(card);
  });
}

export function getTimeMapUsageCounts(tasks) {
  const usageCounts = new Map();
  (tasks || []).forEach((task) => {
    if (task?.subtaskParentId) {return;}
    const ids = Array.isArray(task.timeMapIds) ? task.timeMapIds : [];
    ids.forEach((id) => {
      if (isExternalCalendarTimeMapId(id)) {return;}
      usageCounts.set(id, (usageCounts.get(id) || 0) + 1);
    });
  });
  return usageCounts;
}

export function buildTimeMapsWithUsageCounts(tasks, timeMapsRaw = state.tasksTimeMapsCache || []) {
  const timeMaps = timeMapsRaw.map(normalizeTimeMap);
  const usageCounts = getTimeMapUsageCounts(tasks);
  const timeMapsWithCounts = timeMaps.map((tm) => ({
    ...tm,
    taskCount: usageCounts.get(tm.id) || 0
  }));
  timeMapsWithCounts.sort((a, b) => {
    if (b.taskCount !== a.taskCount) {return b.taskCount - a.taskCount;}
    return (a.name || "").localeCompare(b.name || "");
  });
  return timeMapsWithCounts;
}

export async function loadTimeMaps(options = {}) {
  let tasks = [];
  if (Array.isArray(options.tasks)) {
    tasks = options.tasks;
  } else if (Array.isArray(state.tasksCache)) {
    tasks = state.tasksCache;
  }
  const shouldLoadTasks = !tasks.length && Boolean(options.reloadTasks);
  const [timeMapsRaw, resolvedTasks] = await Promise.all([
    getAllTimeMaps(),
    shouldLoadTasks ? getAllTasks() : Promise.resolve(tasks)
  ]);
  const timeMaps = timeMapsRaw.map(normalizeTimeMap);
  const timeMapsWithCounts = buildTimeMapsWithUsageCounts(resolvedTasks, timeMaps);
  state.tasksTimeMapsCache = timeMaps;
  renderTimeMaps(timeMapsWithCounts);
  renderTaskTimeMapOptions(timeMaps);
}

export function renderTaskTimeMapOptions(
  timeMaps,
  selected = [],
  defaultTimeMapId = state.settingsCache.defaultTimeMapId
) {
  const taskTimeMapOptions = getTaskTimeMapOptions();
  if (!taskTimeMapOptions) {return;}
  taskTimeMapOptions.innerHTML = "";
  if (timeMaps.length === 0) {
    taskTimeMapOptions.innerHTML = `<span class="text-xs text-slate-400">Create TimeMaps first.</span>`;
    return;
  }
  const selectedIds = new Set(Array.isArray(selected) ? selected : []);
  const hasExplicitSelection = Array.isArray(selected) && selected.length > 0;
  const regularOptionNodes = timeMaps.map((tmRaw) => {
    const tm = normalizeTimeMap(tmRaw);
    const id = `task-tm-${tm.id}`;
    return buildTimeMapOptionLabel({
      className: "flex items-center gap-2 rounded-lg border-slate-700 bg-slate-800/50 px-3 py-2 text-sm text-slate-100",
      id,
      checked: hasExplicitSelection ? selectedIds.has(tm.id) : tm.id === defaultTimeMapId,
      value: tm.id,
      name: tm.name,
      color: tm.color,
      testIdPrefix: "task-timemap"
    });
  });
  const externalOptionNodes = getExternalCalendarOptionNodes(selected);
  if (!externalOptionNodes.length) {
    regularOptionNodes.forEach((node) => {
      taskTimeMapOptions.appendChild(node);
    });
    return;
  }
  taskTimeMapOptions.appendChild(
    buildTimeMapOptionSection(
      TIMEMAP_GROUP_REGULAR_LABEL,
      "task-timemap-regular",
      regularOptionNodes
    )
  );
  taskTimeMapOptions.appendChild(
    buildTimeMapOptionSection(
      TIMEMAP_GROUP_GOOGLE_CALENDAR_LABEL,
      "task-timemap-google-calendar",
      externalOptionNodes
    )
  );
}

export function renderTimeMapOptions(
  container,
  selectedIds = [],
  timeMaps = state.tasksTimeMapsCache || []
) {
  if (!container) {return;}
  container.innerHTML = "";
  const normalized = timeMaps.map(normalizeTimeMap);
  const selection = new Set(Array.isArray(selectedIds) ? selectedIds : []);
  const regularOptionNodes = normalized.map((tm) => {
    const id = `tm-option-${tm.id}`;
    return buildTimeMapOptionLabel({
      className: "flex items-center gap-2 rounded-lg border-slate-800 bg-slate-950/80 px-3 py-2 text-xs text-slate-200",
      id,
      checked: selection.has(tm.id),
      value: tm.id,
      name: tm.name || "Unnamed TimeMap",
      color: tm.color || themeColors.green500,
      testIdPrefix: "timemap"
    });
  });
  const externalOptionNodes = getExternalCalendarOptionNodes(selectedIds);
  if (!externalOptionNodes.length || !regularOptionNodes.length) {
    regularOptionNodes.forEach((node) => {
      container.appendChild(node);
    });
    if (externalOptionNodes.length) {
      appendExternalCalendarOptions(container, selectedIds);
    }
    return;
  }
  container.appendChild(
    buildTimeMapOptionSection(TIMEMAP_GROUP_REGULAR_LABEL, "timemap-regular", regularOptionNodes)
  );
  container.appendChild(
    buildTimeMapOptionSection(
      TIMEMAP_GROUP_GOOGLE_CALENDAR_LABEL,
      "timemap-google-calendar",
      externalOptionNodes
    )
  );
}

export function refreshOpenTimeMapOptionUIs(timeMaps = state.tasksTimeMapsCache || []) {
  renderTaskTimeMapOptions(timeMaps, collectSelectedValues(getTaskTimeMapOptions()));
  renderTimeMapOptions(
    domRefs.taskBulkEditTimeMapOptions,
    collectSelectedValues(domRefs.taskBulkEditTimeMapOptions),
    timeMaps
  );
  renderTimeMapOptions(
    domRefs.subsectionTimeMapOptions,
    collectSelectedValues(domRefs.subsectionTimeMapOptions),
    timeMaps
  );
}

export function collectSelectedValues(container) {
  if (!container?.querySelectorAll) {return [];}
  return [...container.querySelectorAll("input[type='checkbox']:checked")].map((el) => {
    const val = el.value;
    return /^\d+$/.test(val) ? Number(val) : val;
  });
}

export function collectTimeMapRules(container) {
  const rules = [];
  container.querySelectorAll("[data-day-row]").forEach((row) => {
    const day = Number(row.dataset.dayRow);
    row.querySelectorAll("[data-block]").forEach((blockRow) => {
      const mode = blockRow?.dataset?.blockMode === TIME_MAP_RULE_MODE_FALLBACK
        ? TIME_MAP_RULE_MODE_FALLBACK
        : TIME_MAP_RULE_MODE_REGULAR;
      const startMinutes = Number(blockRow.dataset.startMinute);
      const endMinutes = Number(blockRow.dataset.endMinute);
      let startTime = "";
      let endTime = "";
      if (Number.isFinite(startMinutes) && Number.isFinite(endMinutes)) {
        if (startMinutes >= endMinutes) {return;}
        const normalized = normalizeTimeRange(startMinutes, endMinutes);
        startTime = minutesToTimeString(normalized.start);
        endTime = minutesToTimeString(normalized.end);
      } else {
        const start = blockRow.querySelector("input[data-start-for]");
        const end = blockRow.querySelector("input[data-end-for]");
        startTime = start?.value || TIME_MAP_DEFAULT_START;
        endTime = end?.value || TIME_MAP_DEFAULT_END;
      }
      if (startTime && endTime && startTime < endTime) {
        rules.push({ day, startTime, endTime, mode });
      }
    });
  });
  return rules.sort((a, b) => a.day - b.day);
}

export function getTimeMapFormData() {
  const id = document.getElementById("timemap-id").value || uuid();
  const name = document.getElementById("timemap-name").value.trim();
  const timeMapColorInput = getTimeMapColorInput();
  const timeMapDayRows = getTimeMapDayRows();
  const timeMapSetDefaultInput = getTimeMapSetDefaultInput();
  if (!timeMapColorInput || !timeMapDayRows) {return null;}
  let color = (timeMapColorInput.value || "").trim();
  const isPlaceholder = color.toLowerCase() === "#000000";
  const rules = collectTimeMapRules(timeMapDayRows);
  if (rules.length === 0) {
    alert("Select at least one day and a valid time window.");
    return null;
  }
  if (!name) {
    alert("Name is required.");
    return null;
  }
  document.getElementById("timemap-id").value = id;
  if (!color || isPlaceholder) {
    color = pickTimeMapColor(state.tasksTimeMapsCache || [], `${id}:${name}`);
    timeMapColorInput.value = color;
  }
  syncTimeMapColorSwatch(color);
  return { id, name, rules, color, setAsDefault: Boolean(timeMapSetDefaultInput?.checked) };
}

export function addTimeMapDay(day) {
  const timeMapDayRows = getTimeMapDayRows();
  if (!timeMapDayRows) {return;}
  const parsedDay = Number(day);
  if (!Number.isFinite(parsedDay)) {return;}
  const exists = [...timeMapDayRows.children].some(
    (row) => String(row.dataset?.dayRow) === String(parsedDay)
  );
  if (exists) {return;}
  timeMapDayRows.appendChild(createTimeMapDayRow(parsedDay, []));
  sortTimeMapDayRows(timeMapDayRows);
  syncTimeMapDaySelectOptions(getTimeMapDaySelect(), getTimeMapDayRows());
}

export function duplicateCurrentTimeMapRangesAcrossAllDays() {
  const timeMapDayRows = getTimeMapDayRows();
  if (!timeMapDayRows) {return;}
  const activeElement = typeof document !== "undefined" ? document.activeElement : null;
  const duplicatedRules = getDuplicatedRulesForAllDays(
    timeMapDayRows,
    activeElement,
    collectTimeMapRules
  );
  if (!duplicatedRules.length) {return;}
  renderDayRows(timeMapDayRows, duplicatedRules);
}

export async function handleTimeMapSubmit(event) {
  event.preventDefault();
  const timeMap = getTimeMapFormData();
  if (!timeMap) {return;}
  const { setAsDefault, ...timeMapPayload } = timeMap;
  await saveTimeMap(timeMapPayload);
  const currentDefaultTimeMapId = state.settingsCache.defaultTimeMapId;
  let nextDefaultTimeMapId = currentDefaultTimeMapId;
  if (setAsDefault) {
    nextDefaultTimeMapId = timeMapPayload.id;
  } else if (currentDefaultTimeMapId === timeMapPayload.id) {
    nextDefaultTimeMapId = null;
  }
  const defaultChanged = nextDefaultTimeMapId !== currentDefaultTimeMapId;
  if (defaultChanged) {
    state.settingsCache = {
      ...state.settingsCache,
      defaultTimeMapId: nextDefaultTimeMapId
    };
    await saveSettings(state.settingsCache);
  }
  resetTimeMapForm();
  closeTimeMapForm();
  const { loadTasks } = await import("./tasks/tasks-actions.js");
  if (!defaultChanged) {
    await loadTasks({ reloadTimeMaps: true, renderTimeMapList: true });
    return;
  }
  await loadTasks({ reloadTimeMaps: true, renderTimeMapList: true });
}

export function resetTimeMapForm() {
  document.getElementById("timemap-id").value = "";
  document.getElementById("timemap-name").value = "";
  const timeMapColorInput = getTimeMapColorInput();
  const timeMapDayRows = getTimeMapDayRows();
  const timeMapSetDefaultInput = getTimeMapSetDefaultInput();
  if (timeMapColorInput) {
    assignAutoUnusedTimeMapColor();
  }
  if (timeMapDayRows) {
    renderDayRows(timeMapDayRows, buildDefaultTimeMapRules());
  }
  if (timeMapSetDefaultInput) {
    timeMapSetDefaultInput.checked = false;
  }
}

function registerClickListener(target, handler, cleanupFns) {
  if (!target) {return;}
  target.addEventListener("click", handler);
  cleanupFns.push(() => target.removeEventListener("click", handler));
}

function setupTimeMapDayRowsInteractions(timeMapDayRows, cleanupFns) {
  if (!timeMapDayRows) {return;}
  timeMapDayRows.addEventListener("click", handleTimeMapDayRowsClick);
  cleanupFns.push(() => timeMapDayRows.removeEventListener("click", handleTimeMapDayRowsClick));
  cleanupFns.push(setupTimeMapTimelineInteractions(timeMapDayRows));
}

function dismissTimeMapForm() {
  resetTimeMapForm();
  closeTimeMapForm();
}

function ensureTimeMapColorInitialized(timeMapColorInput) {
  if (!timeMapColorInput) {return;}
  const current = timeMapColorInput.value || "";
  if (!current || current.toLowerCase() === "#000000") {
    assignAutoUnusedTimeMapColor();
    return;
  }
  syncTimeMapColorSwatch(timeMapColorInput.value);
}

function ensureDefaultTimeMapDayRows(timeMapDayRows) {
  if (!timeMapDayRows) {return;}
  if (getTimeMapDayRowsList(timeMapDayRows).length !== 0) {return;}
  renderDayRows(timeMapDayRows, buildDefaultTimeMapRules());
}

function ensureTimeMapSectionExpanded() {
  const timeMapSectionContent = getTimeMapSectionContent();
  const timeMapSectionToggleBtn = getTimeMapSectionToggleBtn();
  if (!timeMapSectionContent) {return;}
  timeMapSectionContent.classList.remove("hidden");
  if (!timeMapSectionToggleBtn) {return;}
  timeMapSectionToggleBtn.dataset.collapsed = "false";
  setDisclosureButtonState(timeMapSectionToggleBtn, true, {
    expandedLabel: "Collapse TimeMaps",
    collapsedLabel: "Expand TimeMaps"
  });
}

export function initTimeMapFormInteractions() {
  const cleanupFns = [];
  const timeMapDayAdd = getTimeMapDayAdd();
  const timeMapColorAutoAssignBtn = getTimeMapColorAutoAssignBtn();
  const timeMapDayRows = getTimeMapDayRows();
  registerClickListener(timeMapDayAdd, handleTimeMapDayAddClick, cleanupFns);
  registerClickListener(timeMapColorAutoAssignBtn, handleTimeMapColorAutoAssignClick, cleanupFns);
  setupTimeMapDayRowsInteractions(timeMapDayRows, cleanupFns);
  cleanupFns.push(initTimeMapModalInteractions({ getModal: getTimeMapModal, onDismiss: dismissTimeMapForm }));
  ensureTimeMapColorInitialized(getTimeMapColorInput());
  ensureDefaultTimeMapDayRows(timeMapDayRows);
  syncTimeMapTimelineHeader();
  return () => {
    cleanupFns.forEach((cleanup) => cleanup?.());
  };
}

export function openTimeMapForm() {
  const timeMapModal = getTimeMapModal();
  const timeMapFormWrap = getTimeMapFormWrap();
  ensureDefaultTimeMapDayRows(getTimeMapDayRows());
  ensureTimeMapSectionExpanded();
  showTimeMapModal(timeMapModal, timeMapFormWrap);
}

export function closeTimeMapForm() {
  const timeMapModal = getTimeMapModal();
  const timeMapFormWrap = getTimeMapFormWrap();
  hideTimeMapModal(timeMapModal, timeMapFormWrap);
}

async function handleTimeMapEdit(editId, timeMaps) {
  const tm = timeMaps.map(normalizeTimeMap).find((t) => t.id === editId);
  if (!tm) {return;}
  document.getElementById("timemap-id").value = tm.id;
  document.getElementById("timemap-name").value = tm.name;
  const timeMapColorInput = getTimeMapColorInput();
  const timeMapDayRows = getTimeMapDayRows();
  const timeMapSetDefaultInput = getTimeMapSetDefaultInput();
  if (timeMapColorInput) {
    const color = tm.color || pickTimeMapColor(timeMaps, `${tm.id}:${tm.name}`);
    timeMapColorInput.value = color;
    syncTimeMapColorSwatch(color);
  }
  if (timeMapDayRows) {
    renderDayRows(timeMapDayRows, tm.rules);
  }
  if (timeMapSetDefaultInput) {
    timeMapSetDefaultInput.checked = state.settingsCache.defaultTimeMapId === tm.id;
  }
  openTimeMapForm();
  const { switchView } = await import("./navigation.js");
  switchView("settings");
}

export async function openTimeMapEditById(timeMapId, timeMaps = state.tasksTimeMapsCache || []) {
  if (!timeMapId) {return;}
  await handleTimeMapEdit(timeMapId, timeMaps);
}

async function handleTimeMapDelete(deleteId) {
  const confirmRemove = confirm("Delete this TimeMap? Tasks using it will be updated.");
  if (!confirmRemove) {return;}
  await deleteTimeMap(deleteId);
  const timeMapsRaw = await getAllTimeMaps();
  const remainingTimeMaps = timeMapsRaw.map(normalizeTimeMap);
  const remainingIds = new Set(remainingTimeMaps.map((tm) => tm.id));
  let nextSettings = { ...state.settingsCache };
  let settingsChanged = false;
  if (nextSettings.defaultTimeMapId === deleteId) {
    nextSettings = {
      ...nextSettings,
      defaultTimeMapId: remainingTimeMaps[0]?.id || null
    };
    settingsChanged = true;
  }
  const subsections = { ...(nextSettings.subsections || {}) };
  Object.entries(subsections).forEach(([sectionId, list]) => {
    const updatedList = (list || []).map((sub) => {
      if (!Array.isArray(sub?.template?.timeMapIds)) {return sub;}
      const filtered = sub.template.timeMapIds.filter((id) => remainingIds.has(id));
      if (filtered.length === sub.template.timeMapIds.length) {return sub;}
      settingsChanged = true;
      return {
        ...sub,
        template: {
          ...sub.template,
          timeMapIds: filtered
        }
      };
    });
    subsections[sectionId] = updatedList;
  });
  if (settingsChanged) {
    nextSettings = { ...nextSettings, subsections };
    state.settingsCache = nextSettings;
    await saveSettings(nextSettings);
  }
  const tasks = await getAllTasks();
  const updates = tasks
    .filter((task) => Array.isArray(task.timeMapIds) && task.timeMapIds.includes(deleteId))
    .map((task) => {
      const timeMapIds = resolveTimeMapIdsAfterDelete(
        task,
        nextSettings,
        remainingTimeMaps,
        deleteId
      );
      if (timeMapIds.length === task.timeMapIds.length && timeMapIds.every((id) => task.timeMapIds.includes(id))) {
        return null;
      }
      return saveTask({ ...task, timeMapIds });
    })
    .filter(Boolean);
  if (updates.length) {
    await Promise.all(updates);
  }
  const { loadTasks } = await import("./tasks/tasks-actions.js");
  await loadTasks({ reloadTimeMaps: true, renderTimeMapList: true });
}

export async function handleTimeMapListClick(event, timeMaps) {
  const btn = event.target.closest("button");
  if (!btn) {return;}
  const editId = btn.dataset.edit;
  const deleteId = btn.dataset.delete;
  if (editId) {
    await handleTimeMapEdit(editId, timeMaps);
  } else if (deleteId) {
    await handleTimeMapDelete(deleteId);
  }
}
