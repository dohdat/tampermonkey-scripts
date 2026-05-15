import { getAllTasks, getAllTimeMaps, saveSettings, saveTask, saveTimeMap, deleteTimeMap } from "../data/db.js";
import { domRefs, TIME_MAP_DEFAULT_END, TIME_MAP_DEFAULT_START, TIMEMAP_GROUP_GOOGLE_CALENDAR_LABEL, TIMEMAP_GROUP_REGULAR_LABEL } from "./constants.js";
import { isExternalCalendarTimeMapId, normalizeTimeMap, resolveTimeMapIdsAfterDelete, uuid } from "./utils.js";
import { state } from "./state/page-state.js";
import { themeColors } from "./theme.js";
import { buildTimeMapCard } from "./time-map-card.js";
import { pickTimeMapColor } from "./time-map-colors.js";
import { appendExternalCalendarOptions, getExternalCalendarOptionNodes } from "./time-map-external-options.js";
import { buildTimeMapOptionLabel, buildTimeMapOptionSection } from "./time-map-option-groups.js";
import { buildTaskTimeMapOverrideAction } from "./time-map-task-option-action.js";
import { buildDefaultTimeMapRules, getDuplicatedRulesForAllDays, getTimeMapDayRowsList, sortTimeMapDayRows, syncTimeMapDaySelectOptions } from "./time-map-day-utils.js";
import { appendTimeMapBlockRow, removeTimeMapBlockRow } from "./time-map-row-actions.js";
import { ensureTimeMapSectionExpanded, portalTimeMapModalToBody, registerClickListener, restoreTimeMapModalParent } from "./time-map-modal-portal.js";
import { minutesToTimeString, normalizeTimeRange, setupTimeMapTimelineInteractions, setupTimeMapTimelineRowReorderInteractions, syncTimeMapTimelineHeader } from "./time-map-timeline.js";
import { createTimeMapDayRow } from "./time-map-day-row.js";
import { initTimeMapModalInteractions, showTimeMapModal, hideTimeMapModal } from "./time-map-modal.js";
import { buildTimeMapDeletePlan, buildTimeMapEditModel, buildValidatedTimeMapFormData, resolveTimeMapSubmitDefaultState } from "./time-map-data.js";
import { setupTimeMapHolidayFallbackVisibility, syncTimeMapHolidayFallbackOptions, syncTimeMapHolidayFallbackVisibility } from "./time-map-holiday-fallback.js";
import { TIME_MAP_RULE_MODE_FALLBACK, TIME_MAP_RULE_MODE_REGULAR } from "../constants.js";
const getTimeMapList = () => domRefs.timeMapList, getTimeMapDayRows = () => domRefs.timeMapDayRows;
const getTimeMapModal = () => domRefs.timeMapModal, getTimeMapFormWrap = () => domRefs.timeMapFormWrap;
const getTaskTimeMapOptions = () => domRefs.taskTimeMapOptions, getTimeMapColorInput = () => domRefs.timeMapColorInput;
const getTimeMapColorSwatch = () => domRefs.timeMapColorSwatch, getTimeMapColorAutoAssignBtn = () => domRefs.timeMapColorAutoAssignBtn;
const getTimeMapDaySelect = () => domRefs.timeMapDaySelect, getTimeMapDayAdd = () => domRefs.timeMapDayAdd;
const getTimeMapSectionContent = () => domRefs.timeMapSectionContent, getTimeMapSectionToggleBtn = () => domRefs.timeMapSectionToggleBtn;
const getTimeMapSetDefaultInput = () => document.getElementById("timemap-set-default");
const getTimeMapSkipHolidaysInput = () => document.getElementById("timemap-skip-holidays");
const getTimeMapHolidayFallbackOptions = () => document.getElementById("timemap-holiday-fallback-options");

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
function handleTimeMapColorAutoAssignClick() { assignAutoUnusedTimeMapColor(); }
function handleRemoveBlockClick(trigger) {
  removeTimeMapBlockRow(trigger, getTimeMapDaySelect, getTimeMapDayRows, syncTimeMapDaySelectOptions);
}
function handleAddBlockClick(trigger) { appendTimeMapBlockRow(trigger); }
function handleTimeMapDayAddClick() {
  const timeMapDaySelect = getTimeMapDaySelect();
  if (!timeMapDaySelect) {return;}
  addTimeMapDay(timeMapDaySelect.value);
}
function duplicateTimeMapDayRangesAcrossAllDays(dayRow) {
  if (!dayRow) {return;}
  const timeMapDayRows = getTimeMapDayRows();
  if (!timeMapDayRows) {return;}
  const duplicatedRules = getDuplicatedRulesForAllDays(
    timeMapDayRows,
    dayRow,
    collectTimeMapRules
  );
  if (!duplicatedRules.length) {return;}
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
    const isSelected = hasExplicitSelection ? selectedIds.has(tm.id) : tm.id === defaultTimeMapId;
    return buildTimeMapOptionLabel({
      className: "flex items-center gap-2 rounded-lg border-slate-700 bg-slate-800/50 px-3 py-2 text-sm text-slate-100",
      id,
      checked: isSelected,
      value: tm.id,
      name: tm.name,
      color: tm.color,
      testIdPrefix: "task-timemap",
      actionNode: buildTaskTimeMapOverrideAction(tm, isSelected)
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
  const timeMapSkipHolidaysInput = getTimeMapSkipHolidaysInput();
  const timeMapHolidayFallbackOptions = getTimeMapHolidayFallbackOptions();
  if (!timeMapColorInput || !timeMapDayRows) {return null;}
  const rules = collectTimeMapRules(timeMapDayRows);
  const result = buildValidatedTimeMapFormData({
    id,
    name,
    color: (timeMapColorInput.value || "").trim(),
    rules,
    skipHolidays: Boolean(timeMapSkipHolidaysInput?.checked),
    holidayFallbackTimeMapIds: collectSelectedValues(timeMapHolidayFallbackOptions),
    setAsDefault: Boolean(timeMapSetDefaultInput?.checked),
    timeMaps: state.tasksTimeMapsCache || [],
    createId: uuid,
    pickColor: pickTimeMapColor,
    colorSeed: `${id}:${name}`
  });
  if (!result.ok) {
    alert(result.error);
    return null;
  }
  document.getElementById("timemap-id").value = result.value.id;
  timeMapColorInput.value = result.value.color;
  syncTimeMapColorSwatch(result.value.color);
  return result.value;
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

export async function handleTimeMapSubmit(event, options = {}) {
  event.preventDefault();
  const timeMap = getTimeMapFormData();
  if (!timeMap) {return;}
  const { setAsDefault, ...timeMapPayload } = timeMap;
  const saveTimeMapFn = options.saveTimeMapFn || saveTimeMap;
  const saveSettingsFn = options.saveSettingsFn || saveSettings;
  await saveTimeMapFn(timeMapPayload);
  const {
    nextDefaultTimeMapId,
    defaultChanged
  } = resolveTimeMapSubmitDefaultState(
    state.settingsCache.defaultTimeMapId,
    timeMapPayload.id,
    setAsDefault
  );
  if (defaultChanged) {
    state.settingsCache = {
      ...state.settingsCache,
      defaultTimeMapId: nextDefaultTimeMapId
    };
    await saveSettingsFn(state.settingsCache);
  }
  resetTimeMapForm();
  closeTimeMapForm();
  const loadTasksFn = options.loadTasksFn || (await import("./tasks/tasks-actions.js")).loadTasks;
  await loadTasksFn({ reloadTimeMaps: true, renderTimeMapList: true });
}

function applyTimeMapEditModel(model, timeMaps = state.tasksTimeMapsCache || []) {
  if (!model) {return;}
  document.getElementById("timemap-id").value = model.id;
  document.getElementById("timemap-name").value = model.name;
  const timeMapColorInput = getTimeMapColorInput();
  const timeMapDayRows = getTimeMapDayRows();
  const timeMapSetDefaultInput = getTimeMapSetDefaultInput();
  const timeMapSkipHolidaysInput = getTimeMapSkipHolidaysInput();
  const timeMapHolidayFallbackOptions = getTimeMapHolidayFallbackOptions();
  if (timeMapColorInput) {
    timeMapColorInput.value = model.color;
    syncTimeMapColorSwatch(model.color);
  }
  if (timeMapDayRows) {
    renderDayRows(timeMapDayRows, model.rules);
  }
  if (timeMapSetDefaultInput) {
    timeMapSetDefaultInput.checked = model.setAsDefault;
  }
  if (timeMapSkipHolidaysInput) {
    timeMapSkipHolidaysInput.checked = model.skipHolidays;
  }
  if (timeMapHolidayFallbackOptions) {
    syncTimeMapHolidayFallbackOptions({
      container: timeMapHolidayFallbackOptions,
      timeMaps,
      currentTimeMapId: model.id,
      selectedIds: model.holidayFallbackTimeMapIds
    });
  }
  syncTimeMapHolidayFallbackVisibility();
}

function resolveTimeMapEditModel(editId, timeMaps) {
  const timeMap = timeMaps.map(normalizeTimeMap).find((entry) => entry.id === editId);
  if (!timeMap) {return null;}
  const normalizedTimeMaps = timeMaps.map(normalizeTimeMap);
  return buildTimeMapEditModel(timeMap, {
    timeMaps: normalizedTimeMaps,
    defaultTimeMapId: state.settingsCache.defaultTimeMapId,
    pickColor: pickTimeMapColor
  });
}

export function resetTimeMapForm() {
  document.getElementById("timemap-id").value = "";
  document.getElementById("timemap-name").value = "";
  const timeMapColorInput = getTimeMapColorInput();
  const timeMapDayRows = getTimeMapDayRows();
  const timeMapSetDefaultInput = getTimeMapSetDefaultInput();
  const timeMapSkipHolidaysInput = getTimeMapSkipHolidaysInput();
  const timeMapHolidayFallbackOptions = getTimeMapHolidayFallbackOptions();
  if (timeMapColorInput) {
    assignAutoUnusedTimeMapColor();
  }
  if (timeMapDayRows) {
    renderDayRows(timeMapDayRows, buildDefaultTimeMapRules());
  }
  if (timeMapSetDefaultInput) {
    timeMapSetDefaultInput.checked = false;
  }
  if (timeMapSkipHolidaysInput) {
    timeMapSkipHolidaysInput.checked = false;
  }
  if (timeMapHolidayFallbackOptions) {
    syncTimeMapHolidayFallbackOptions({
      container: timeMapHolidayFallbackOptions,
      timeMaps: state.tasksTimeMapsCache || []
    });
  }
  syncTimeMapHolidayFallbackVisibility();
}

function setupTimeMapDayRowsInteractions(timeMapDayRows, cleanupFns) {
  if (!timeMapDayRows) {return;}
  timeMapDayRows.addEventListener("click", handleTimeMapDayRowsClick);
  cleanupFns.push(() => timeMapDayRows.removeEventListener("click", handleTimeMapDayRowsClick));
  cleanupFns.push(setupTimeMapTimelineInteractions(timeMapDayRows));
  cleanupFns.push(setupTimeMapTimelineRowReorderInteractions(timeMapDayRows));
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

export function initTimeMapFormInteractions() {
  const cleanupFns = [];
  const timeMapDayAdd = getTimeMapDayAdd();
  const timeMapColorAutoAssignBtn = getTimeMapColorAutoAssignBtn();
  const timeMapDayRows = getTimeMapDayRows();
  registerClickListener(timeMapDayAdd, handleTimeMapDayAddClick, cleanupFns);
  registerClickListener(timeMapColorAutoAssignBtn, handleTimeMapColorAutoAssignClick, cleanupFns);
  setupTimeMapDayRowsInteractions(timeMapDayRows, cleanupFns);
  setupTimeMapHolidayFallbackVisibility(getTimeMapSkipHolidaysInput(), cleanupFns);
  cleanupFns.push(initTimeMapModalInteractions({
    getModal: getTimeMapModal,
    onDismiss: dismissTimeMapForm,
    onPrimaryAction: () => handleTimeMapSubmit({ preventDefault() {} })
  }));
  ensureTimeMapColorInitialized(getTimeMapColorInput());
  ensureDefaultTimeMapDayRows(timeMapDayRows);
  syncTimeMapHolidayFallbackOptions({
    container: getTimeMapHolidayFallbackOptions(),
    timeMaps: state.tasksTimeMapsCache || [],
    selectedIds: collectSelectedValues(getTimeMapHolidayFallbackOptions())
  });
  syncTimeMapHolidayFallbackVisibility();
  syncTimeMapTimelineHeader();
  return () => {
    cleanupFns.forEach((cleanup) => cleanup?.());
  };
}

export function openTimeMapForm(options = {}) {
  ensureDefaultTimeMapDayRows(getTimeMapDayRows());
  ensureTimeMapSectionExpanded(getTimeMapSectionContent(), getTimeMapSectionToggleBtn());
  if (options.portalToBody) {
    portalTimeMapModalToBody(getTimeMapModal());
  }
  showTimeMapModal(getTimeMapModal(), getTimeMapFormWrap());
}
export function closeTimeMapForm() {
  hideTimeMapModal(getTimeMapModal(), getTimeMapFormWrap());
  restoreTimeMapModalParent();
}

async function handleTimeMapEdit(editId, timeMaps, options = {}) {
  const model = resolveTimeMapEditModel(editId, timeMaps);
  if (!model) {return;}
  applyTimeMapEditModel(model, timeMaps.map(normalizeTimeMap));
  openTimeMapForm({ portalToBody: Boolean(options.openInPlace) });
  if (options.openInPlace) {return;}
  const switchView = options.switchViewFn || (await import("./navigation.js")).switchView;
  switchView("settings");
}

export async function openTimeMapEditById(
  timeMapId,
  timeMaps = state.tasksTimeMapsCache || [],
  options = {}
) {
  if (!timeMapId) {return;}
  await handleTimeMapEdit(timeMapId, timeMaps, options);
}

function resolveTimeMapDeleteDependencies(options = {}) {
  return {
    confirmFn: options.confirmFn || confirm,
    deleteTimeMapFn: options.deleteTimeMapFn || deleteTimeMap,
    getAllTimeMapsFn: options.getAllTimeMapsFn || getAllTimeMaps,
    getAllTasksFn: options.getAllTasksFn || getAllTasks,
    saveSettingsFn: options.saveSettingsFn || saveSettings,
    saveTaskFn: options.saveTaskFn || saveTask,
    loadTasksFn: options.loadTasksFn
  };
}

async function handleTimeMapDelete(deleteId, options = {}) {
  const {
    confirmFn,
    deleteTimeMapFn,
    getAllTimeMapsFn,
    getAllTasksFn,
    saveSettingsFn,
    saveTaskFn,
    loadTasksFn
  } = resolveTimeMapDeleteDependencies(options);
  const confirmRemove = confirmFn("Delete this TimeMap? Tasks using it will be updated.");
  if (!confirmRemove) {return;}
  await deleteTimeMapFn(deleteId);
  const timeMapsRaw = await getAllTimeMapsFn();
  const remainingTimeMaps = timeMapsRaw.map(normalizeTimeMap);
  const tasks = await getAllTasksFn();
  const deletePlan = buildTimeMapDeletePlan({
    settings: state.settingsCache,
    remainingTimeMaps,
    tasks,
    deletedId: deleteId,
    resolveTimeMapIds: resolveTimeMapIdsAfterDelete
  });
  if (deletePlan.settingsChanged) {
    state.settingsCache = deletePlan.nextSettings;
    await saveSettingsFn(deletePlan.nextSettings);
  }
  if (deletePlan.taskUpdates.length) {
    await Promise.all(deletePlan.taskUpdates.map((task) => saveTaskFn(task)));
  }
  const loadTasks = loadTasksFn || (await import("./tasks/tasks-actions.js")).loadTasks;
  await loadTasks({ reloadTimeMaps: true, renderTimeMapList: true });
}

export async function handleTimeMapListClick(event, timeMaps, options = {}) {
  const btn = event.target.closest("button");
  if (!btn) {return;}
  const editId = btn.dataset.edit;
  const deleteId = btn.dataset.delete;
  if (editId) {
    await handleTimeMapEdit(editId, timeMaps, options);
  } else if (deleteId) {
    await handleTimeMapDelete(deleteId, options);
  }
}
