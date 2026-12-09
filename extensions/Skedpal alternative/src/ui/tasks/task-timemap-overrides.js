import { HOURS_PER_DAY, ONE, ONE_HUNDRED, TIME_MAP_MINUTES_IN_DAY, TIME_MAP_LABEL_HOURS, TASK_TIMEMAP_OVERRIDE_EMPTY_MESSAGE, TWO, domRefs } from "../constants.js";
import { saveTimeMap } from "../../data/db.js";
import { normalizeTimeMap, uuid } from "../utils.js";
import { state } from "../state/page-state.js";
import { pickTimeMapColor } from "../time-map-colors.js";
import { collectSelectedValues, collectTimeMapRules, renderTimeMapOptions, renderDayRows, renderTaskTimeMapOptions, renderSubsectionTimeMapOptions } from "../time-maps.js";
import { buildBulkEditTimeMapOverrideAction } from "../time-map-task-option-action.js";
import { setupTimeMapTimelineInteractions, setupTimeMapTimelineRowReorderInteractions, timeStringToMinutes } from "../time-map-timeline.js";
import { closeTimeMapInlineEditor } from "../time-map-timeline-interactions.js";
import { handleTimeMapRangePickerClick } from "../time-map-range-picker.js";
import { getTimeMapRuleKey } from "../time-map-rules.js";
import { appendTimeMapBlockRow, removeTimeMapBlockRow } from "../time-map-row-actions.js";
import { getDuplicatedRulesForSelectedDays, removeTimeMapDay, sortTimeMapDayRows, syncTimeMapDayChips } from "../time-map-day-utils.js";
import { createTimeMapDayRow } from "../time-map-day-row.js";
import { handleDuplicateDayPickerClick, setupDuplicateDayPickerOutsideDismiss } from "../time-map-day-duplicate-actions.js";
import { showTimeMapModal, hideTimeMapModal, initTimeMapModalInteractions } from "../time-map-modal.js";
import { hideActiveTooltip } from "../tooltip.js";
import { getTimeMapRuleContentOverrides, normalizeTimeMapOverrides } from "../../core/scheduler/availability-utils.js";
import { getBulkEditNodes } from "./task-bulk-edit-form.js";
import { getTaskNotesEditorValue } from "./task-notes.js";
import { closeBulkEditNestedFieldPopovers } from "./task-bulk-edit-popovers.js";
import { filterTaskTimeMapOverrides, readBulkEditTimeMapOverrides, readSubsectionTimeMapOverrides, readTaskTimeMapOverrides, writeBulkEditTimeMapOverrides, writeSubsectionTimeMapOverrides, writeTaskTimeMapOverrides } from "./task-timemap-overrides-state.js";

let activeTimeMapId = "";
let activeOverrideContext = "task";
let activeOverrideTask = null, activeOverrideSaveTaskFn = null, activeOverrideSession = null;

function getOverrideNodes() {
  return {
    modal: document.getElementById("task-timemap-override-modal"),
    panel: document.getElementById("task-timemap-override-panel"),
    title: document.getElementById("task-timemap-override-title"),
    subtitle: document.getElementById("task-timemap-override-subtitle"),
    rows: document.getElementById("task-timemap-override-day-rows"),
    dayChips: document.getElementById("task-timemap-override-day-chips"),
    closeButtons: document.querySelectorAll("[data-task-timemap-override-close]"),
    saveBtn: document.getElementById("task-timemap-override-save"),
    createTimeMapBtn: document.getElementById("task-timemap-override-create-timemap"),
    resetBtn: document.getElementById("task-timemap-override-reset")
  };
}

function getActiveTimeMap() {
  return (state.tasksTimeMapsCache || [])
    .map(normalizeTimeMap)
    .find((timeMap) => String(timeMap.id) === String(activeTimeMapId)) || null;
}

function isSubsectionOverrideContext() { return activeOverrideContext === "subsection"; }
function isBulkEditOverrideContext() { return activeOverrideContext === "bulk-edit"; }
function isTaskRecordOverrideContext() { return activeOverrideContext === "task-record"; }

function getOverrideSaveErrorMessage(error) {
  return String(error?.message || error);
}

function readActiveTimeMapOverrides() {
  if (isTaskRecordOverrideContext()) {return normalizeTimeMapOverrides(activeOverrideTask?.timeMapOverrides);}
  if (isBulkEditOverrideContext()) {return readBulkEditTimeMapOverrides();}
  if (isSubsectionOverrideContext()) {return readSubsectionTimeMapOverrides();}
  return readTaskTimeMapOverrides();
}

async function saveTaskRecordOverrides(overrides, options = {}) {
  const task = activeOverrideTask;
  if (!task?.id) {return;}
  const normalized = normalizeTimeMapOverrides(overrides);
  const updates = { timeMapOverrides: normalized };
  if (Array.isArray(options.selectedIds)) {updates.timeMapIds = options.selectedIds;}
  if (typeof activeOverrideSaveTaskFn === "function") {
    await activeOverrideSaveTaskFn(task, updates);
  } else {
    const { updateTaskDetailField } = await import("./task-detail-updates.js");
    await updateTaskDetailField(task, updates);
  }
  Object.assign(task, updates);
}

async function writeActiveTimeMapOverrides(overrides, options = {}) {
  if (isTaskRecordOverrideContext()) {
    await saveTaskRecordOverrides(overrides, options);
    return;
  }
  if (isBulkEditOverrideContext()) {
    writeBulkEditTimeMapOverrides(overrides);
    return;
  }
  if (isSubsectionOverrideContext()) {
    writeSubsectionTimeMapOverrides(overrides);
    return;
  }
  writeTaskTimeMapOverrides(overrides);
}

function syncOverrideTimelineHeader() {
  const track = document.getElementById("task-timemap-override-timeline-header-track");
  if (!track) {return;}
  track.innerHTML = "";
  TIME_MAP_LABEL_HOURS.forEach((hour) => {
    const tick = document.createElement("span");
    tick.className = "timemap-timeline-tick";
    tick.style.left = `${(hour / HOURS_PER_DAY) * ONE_HUNDRED}%`;
    tick.textContent = String(hour).padStart(TWO, "0");
    tick.setAttribute("data-test-skedpal", "task-timemap-override-timeline-tick");
    track.appendChild(tick);
  });
}

function getEditableRules(timeMap) {
  const override = readActiveTimeMapOverrides()[timeMap.id];
  if (!override?.rules?.length) {return timeMap.rules;}
  if (!override.contentOnly) {return override.rules;}
  const rangeKey = (rule) => getTimeMapRuleKey([rule], { includeContent: false, includeMode: false });
  const contentByRange = new Map(override.rules.map((rule) => [rangeKey(rule), getTimeMapRuleContentOverrides(rule)]));
  return timeMap.rules.map((rule) => ({ ...rule, ...contentByRange.get(rangeKey(rule)) }));
}

function createGlobalRangeBlock(rule) {
  const start = timeStringToMinutes(rule.startTime, 0);
  const end = timeStringToMinutes(rule.endTime, start);
  const duration = Math.max(end - start, 0);
  const block = document.createElement("div");
  block.className = "task-timemap-global-block";
  block.style.left = `${(start / TIME_MAP_MINUTES_IN_DAY) * ONE_HUNDRED}%`;
  block.style.width = `${(duration / TIME_MAP_MINUTES_IN_DAY) * ONE_HUNDRED}%`;
  block.setAttribute("role", "img");
  block.setAttribute("aria-label", `Global hours ${rule.startTime} to ${rule.endTime}`);
  block.setAttribute("data-test-skedpal", "task-timemap-global-block");
  return block;
}

function clearGlobalRangeBlocks(rows) {
  rows.querySelectorAll("[data-test-skedpal='task-timemap-global-block']").forEach((block) => {
    block.remove();
  });
}

function applyGlobalRangeBlocks(rows, globalRules) {
  clearGlobalRangeBlocks(rows);
  rows.querySelectorAll("[data-day-row]").forEach((dayRow) => {
    const day = Number(dayRow.dataset.dayRow);
    const rules = globalRules.filter((rule) => Number(rule.day) === day);
    dayRow.querySelectorAll("[data-test-skedpal='timemap-timeline']").forEach((timeline) => {
      rules.forEach((rule) => {
        timeline.prepend(createGlobalRangeBlock(rule));
      });
    });
  });
}

function syncOverrideRows(rows, dayChips, timeMap) {
  removeOverrideRowsWithoutEditableBlocks(rows);
  applyGlobalRangeBlocks(rows, timeMap.rules || []);
  syncOverrideDayChips(dayChips, rows);
  syncOverrideEmptyState(rows);
}

function removeOverrideRowsWithoutEditableBlocks(rows) {
  rows?.querySelectorAll?.("[data-day-row]").forEach((dayRow) => {
    if (dayRow.querySelector?.("[data-block]")) {return;}
    dayRow.remove?.();
  });
}

function createOverrideEmptyState() {
  const empty = document.createElement("div");
  empty.className = "task-timemap-override-empty";
  empty.textContent = TASK_TIMEMAP_OVERRIDE_EMPTY_MESSAGE;
  empty.setAttribute("data-test-skedpal", "task-timemap-override-empty");
  return empty;
}

function syncOverrideEmptyState(rows) {
  rows.querySelectorAll?.("[data-test-skedpal='task-timemap-override-empty']")
    .forEach((empty) => empty.remove?.());
  if (getEditableOverrideDays(rows).size > 0) {return;}
  rows.appendChild(createOverrideEmptyState());
}

function getEditableOverrideDays(rows) {
  return new Set(
    [...(rows?.querySelectorAll?.("[data-day-row]") || [])]
      .filter((dayRow) => dayRow.querySelector?.("[data-block]"))
      .map((dayRow) => Number(dayRow.dataset?.dayRow))
      .filter((day) => Number.isFinite(day))
  );
}

function syncOverrideDayChips(dayChips, rows) {
  syncTimeMapDayChips(dayChips, rows, {
    getUsedDays: getEditableOverrideDays,
    testIdPrefix: "task-timemap-override"
  });
}

function setActiveOverrideContext(context = "task", options = {}) {
  activeOverrideContext = ["subsection", "bulk-edit", "task-record"].includes(context) ? context : "task";
  activeOverrideTask = isTaskRecordOverrideContext() ? options.task || null : null;
  activeOverrideSaveTaskFn = isTaskRecordOverrideContext() ? options.saveTaskOverridesFn || null : null;
}

function getOverrideSubtitle() {
  if (isBulkEditOverrideContext()) {
    return "Changes apply to the selected tasks.";
  }
  if (isSubsectionOverrideContext()) {
    return "Changes apply to tasks created in this subsection.";
  }
  return "Changes apply to this task.";
}

function getActiveOverrideTaskTitle() {
  const title = isTaskRecordOverrideContext()
    ? activeOverrideTask?.title
    : domRefs.taskTitleInput?.value;
  return String(title || "").trim();
}

function getActiveOverrideTaskLinks() {
  if (isTaskRecordOverrideContext()) {return activeOverrideTask?.link || "";}
  return activeOverrideContext === "task" ? domRefs.taskLinkInput?.value || "" : "";
}

function getActiveOverrideTaskNotes() {
  if (isTaskRecordOverrideContext()) {return activeOverrideTask?.notes || "";}
  return activeOverrideContext === "task" ? getTaskNotesEditorValue() : "";
}

function openOverrideModal(timeMapId, context = "task", options = {}) {
  hideActiveTooltip();
  activeTimeMapId = String(timeMapId || "");
  setActiveOverrideContext(context, options);
  const nodes = getOverrideNodes();
  const timeMap = getActiveTimeMap();
  if (!nodes.rows || !timeMap) {return false;}
  activeOverrideSession = {};
  nodes.title.textContent = `${timeMap.name || "TimeMap"} override`;
  nodes.subtitle.textContent = getOverrideSubtitle();
  nodes.rows.dataset.titleOverrideBaseTaskTitle = getActiveOverrideTaskTitle();
  nodes.rows.dataset.linkOverrideBaseTaskLinks = getActiveOverrideTaskLinks();
  nodes.rows.dataset.notesOverrideBaseTaskNotes = getActiveOverrideTaskNotes();
  syncOverrideTimelineHeader();
  renderDayRows(nodes.rows, getEditableRules(timeMap), { allowTitleOverride: true, removeWholeDay: true });
  syncOverrideRows(nodes.rows, nodes.dayChips, timeMap);
  showTimeMapModal(nodes.modal, nodes.panel);
  return true;
}

export function openTaskTimeMapOverrideModal(timeMapId) { return openOverrideModal(timeMapId, "task"); }

export function openTaskRecordTimeMapOverrideModal(task, timeMapId, options = {}) {
  if (!task?.id) {return false;}
  return openOverrideModal(timeMapId, "task-record", { ...options, task });
}

function closeOverrideModal() {
  const nodes = getOverrideNodes();
  closeTimeMapInlineEditor(nodes.rows);
  activeTimeMapId = "";
  activeOverrideContext = "task";
  activeOverrideTask = null;
  activeOverrideSaveTaskFn = null;
  activeOverrideSession = null;
  hideTimeMapModal(nodes.modal, nodes.panel);
}

function refreshTaskTimeMapOptions() {
  const selected = collectSelectedValues(domRefs.taskTimeMapOptions);
  renderTaskTimeMapOptions(state.tasksTimeMapsCache || [], selected);
}

function refreshSubsectionTimeMapOptions(selectedOverride = null) {
  const selected = selectedOverride || collectSelectedValues(domRefs.subsectionTimeMapOptions);
  renderSubsectionTimeMapOptions(selected, state.tasksTimeMapsCache);
}

function refreshBulkEditTimeMapOptions(selectedOverride = null) {
  const selected = selectedOverride || collectSelectedValues(domRefs.taskBulkEditTimeMapOptions);
  renderTimeMapOptions(domRefs.taskBulkEditTimeMapOptions, selected, state.tasksTimeMapsCache || [], {
    buildActionNode: buildBulkEditTimeMapOverrideAction
  });
}

function refreshActiveTimeMapOptions(selectedOverride = null) {
  if (isTaskRecordOverrideContext()) {return;}
  if (isBulkEditOverrideContext()) {
    refreshBulkEditTimeMapOptions(selectedOverride);
    return;
  }
  if (isSubsectionOverrideContext()) {
    refreshSubsectionTimeMapOptions(selectedOverride);
    return;
  }
  if (selectedOverride) {
    renderTaskTimeMapOptions(state.tasksTimeMapsCache || [], selectedOverride);
    return;
  }
  refreshTaskTimeMapOptions();
}

function getActiveTimeMapOptionsContainer() {
  if (isBulkEditOverrideContext()) {return domRefs.taskBulkEditTimeMapOptions;}
  if (isSubsectionOverrideContext()) {return domRefs.subsectionTimeMapOptions;}
  return domRefs.taskTimeMapOptions;
}

function replaceActiveSelectionWithTimeMapId(nextTimeMapId) {
  const selected = collectSelectedValues(getActiveTimeMapOptionsContainer())
    .map((id) => String(id));
  const nextSelected = selected.length ? selected : [activeTimeMapId];
  const replaced = nextSelected.map((id) => (id === activeTimeMapId ? nextTimeMapId : id));
  if (!replaced.includes(nextTimeMapId)) {
    replaced.push(nextTimeMapId);
  }
  return [...new Set(replaced)];
}

function resolveCreatedTimeMapName(sourceTimeMap, timeMaps = state.tasksTimeMapsCache || []) {
  const baseName = `${sourceTimeMap?.name || "TimeMap"} override`;
  const names = new Set((timeMaps || []).map((timeMap) => String(timeMap?.name || "").toLowerCase()));
  if (!names.has(baseName.toLowerCase())) {return baseName;}
  let suffix = TWO;
  let candidate = `${baseName} ${suffix}`;
  while (names.has(candidate.toLowerCase())) {
    suffix += ONE;
    candidate = `${baseName} ${suffix}`;
  }
  return candidate;
}

function buildTimeMapFromOverride(timeMap, rules, options = {}) {
  const createId = options.createId || uuid;
  const existingTimeMaps = state.tasksTimeMapsCache || [];
  const id = createId();
  return {
    id,
    name: resolveCreatedTimeMapName(timeMap, existingTimeMaps),
    color: (options.pickColor || pickTimeMapColor)(existingTimeMaps, `${id}:${timeMap?.name || ""}`),
    rules: rules.map(({ linkOverride: _linkOverride, notesOverride: _notesOverride, ...rule }) => rule),
    skipHolidays: Boolean(timeMap?.skipHolidays),
    holidayFallbackTimeMapIds: Array.isArray(timeMap?.holidayFallbackTimeMapIds)
      ? [...timeMap.holidayFallbackTimeMapIds]
      : []
  };
}

function handleTaskTimeMapOptionClick(event) {
  const button = event.target?.closest?.("[data-task-timemap-override]");
  if (!button) {return;}
  event.preventDefault();
  event.stopPropagation();
  openOverrideModal(button.dataset.taskTimemapOverride, "task");
}

function handleTaskTimeMapOptionChange(event) {
  if (!event.target?.matches?.("input[type='checkbox']")) {return;}
  refreshTaskTimeMapOptions();
}

function handleSubsectionTimeMapOptionClick(event) {
  const button = event.target?.closest?.("[data-subsection-timemap-override]");
  if (!button) {return;}
  event.preventDefault();
  event.stopPropagation();
  openOverrideModal(button.dataset.subsectionTimemapOverride, "subsection");
}

function handleSubsectionTimeMapOptionChange(event) {
  if (!event.target?.matches?.("input[type='checkbox']")) {return;}
  refreshSubsectionTimeMapOptions();
}

function handleBulkEditTimeMapOptionClick(event) {
  const button = event.target?.closest?.("[data-task-bulk-edit-timemap-override]");
  if (!button) {return;}
  event.preventDefault();
  event.stopPropagation();
  if (openOverrideModal(button.dataset.taskBulkEditTimemapOverride, "bulk-edit")) {
    closeBulkEditNestedFieldPopovers(getBulkEditNodes());
  }
}

function handleBulkEditTimeMapOptionChange(event) {
  if (!event.target?.matches?.("input[type='checkbox']")) {return;}
  refreshBulkEditTimeMapOptions();
}

function handleOverrideDayRowsClick(event) {
  const target = event.target;
  const rows = event.currentTarget;
  const timeMap = getActiveTimeMap();
  if (!timeMap) {return;}
  if (handleTimeMapRangePickerClick(target, rows)) {return;}
  if (handleDuplicateDayPickerClick(target, rows, (payload) =>
    applyOverrideDuplicateSelection(payload, rows, timeMap)
  )) {
    return;
  }
  const addBlockBtn = target?.closest?.("[data-block-add]");
  if (addBlockBtn) {
    appendTimeMapBlockRow(addBlockBtn);
    syncOverrideRows(rows, getOverrideNodes().dayChips, timeMap);
    return;
  }
  const removeBlockBtn = target?.closest?.("[data-block-remove]");
  if (removeBlockBtn) {
    removeTimeMapBlockRow(
      removeBlockBtn,
      () => getOverrideNodes().dayChips,
      () => rows,
      syncOverrideDayChips
    );
    syncOverrideRows(rows, getOverrideNodes().dayChips, timeMap);
    return;
  }
}

function applyOverrideDuplicateSelection({ dayRow, selectedDays }, rows, timeMap) {
  const pending = closeTimeMapInlineEditor(rows);
  if (pending) {
    const session = activeOverrideSession;
    void pending.then(() => {
      if (session === activeOverrideSession && rows.contains(dayRow)) {
        duplicateOverrideRules(dayRow, selectedDays, rows, timeMap);
      }
    });
    return true;
  }
  return duplicateOverrideRules(dayRow, selectedDays, rows, timeMap);
}

function duplicateOverrideRules(dayRow, selectedDays, rows, timeMap) {
  const duplicated = getDuplicatedRulesForSelectedDays(
    rows,
    dayRow,
    selectedDays,
    collectTimeMapRules
  );
  if (!duplicated.length) {return false;}
  renderDayRows(rows, duplicated, { allowTitleOverride: true, removeWholeDay: true });
  syncOverrideRows(rows, getOverrideNodes().dayChips, timeMap);
  return true;
}

function handleOverrideDayChipsClick(event) {
  const nodes = getOverrideNodes();
  const timeMap = getActiveTimeMap();
  const button = event?.target?.closest?.("[data-timemap-day-add]");
  const day = button?.dataset?.timemapDayAdd;
  if (!button) {return;}
  if (!nodes.rows || !day || !timeMap) {return;}
  const hasExistingOverrideDay = [...(nodes.rows.querySelectorAll?.(`[data-day-row="${day}"]`) || [])]
    .some((dayRow) => dayRow.querySelector?.("[data-block]"));
  if (hasExistingOverrideDay) {
    closeTimeMapInlineEditor(nodes.rows);
    removeTimeMapDay(nodes.rows, day);
    syncOverrideRows(nodes.rows, nodes.dayChips, timeMap);
    return;
  }
  nodes.rows.appendChild(createTimeMapDayRow(day, [], { allowTitleOverride: true, removeWholeDay: true }));
  sortTimeMapDayRows(nodes.rows);
  syncOverrideRows(nodes.rows, nodes.dayChips, timeMap);
}

async function handleOverrideSaveClick() {
  const nodes = getOverrideNodes();
  const timeMap = getActiveTimeMap();
  if (!nodes.rows || !timeMap) {return;}
  const session = activeOverrideSession;
  if (nodes.saveBtn) {nodes.saveBtn.disabled = true;}
  try {
    const pending = closeTimeMapInlineEditor(nodes.rows);
    if (pending) {await pending;}
    if (session !== activeOverrideSession) {return;}
    const nextRules = collectTimeMapRules(nodes.rows);
    const overrides = readActiveTimeMapOverrides();
    if (getTimeMapRuleKey(nextRules) === getTimeMapRuleKey(timeMap.rules)) {
      delete overrides[timeMap.id];
    } else {
      const availabilityOnly = { includeContent: false };
      const contentOnly = getTimeMapRuleKey(nextRules, availabilityOnly) === getTimeMapRuleKey(timeMap.rules, availabilityOnly);
      overrides[timeMap.id] = contentOnly ? { rules: nextRules, contentOnly } : { rules: nextRules };
    }
    await writeActiveTimeMapOverrides(overrides);
    refreshActiveTimeMapOptions();
    closeOverrideModal();
  } catch (error) {
    console.error("Failed to save TimeMap override.", error);
    alert(`Could not save TimeMap override: ${getOverrideSaveErrorMessage(error)}`);
  } finally {
    if (nodes.saveBtn) {nodes.saveBtn.disabled = false;}
  }
}

async function handleOverrideResetClick() {
  const timeMap = getActiveTimeMap();
  if (!timeMap) {return;}
  const overrides = readActiveTimeMapOverrides();
  delete overrides[timeMap.id];
  await writeActiveTimeMapOverrides(overrides);
  refreshActiveTimeMapOptions();
  closeOverrideModal();
}

export async function createTimeMapFromActiveOverride(options = {}) {
  const nodes = getOverrideNodes();
  const timeMap = getActiveTimeMap();
  if (!nodes.rows || !timeMap) {return null;}
  const session = activeOverrideSession;
  const pending = closeTimeMapInlineEditor(nodes.rows);
  if (pending) {await pending;}
  if (session !== activeOverrideSession) {return null;}
  const rules = collectTimeMapRules(nodes.rows);
  if (!rules.length) {
    alert("Add at least one TimeMap range before creating a TimeMap.");
    return null;
  }
  const createdTimeMap = buildTimeMapFromOverride(timeMap, rules, options);
  const saveTimeMapFn = options.saveTimeMapFn || saveTimeMap;
  await saveTimeMapFn(createdTimeMap);
  state.tasksTimeMapsCache = [
    ...(state.tasksTimeMapsCache || []).filter((entry) => entry.id !== createdTimeMap.id),
    createdTimeMap
  ];
  const loadTasksFn =
    options.loadTasksFn || (await import("./tasks-actions.js")).loadTasks;
  await loadTasksFn({ reloadTimeMaps: true, renderTimeMapList: true });
  const overrides = readActiveTimeMapOverrides();
  delete overrides[timeMap.id];
  if (rules.some((rule) => rule.linkOverride !== undefined || rule.notesOverride !== undefined)) {
    overrides[createdTimeMap.id] = { rules, contentOnly: true };
  }
  const selectedIds = replaceActiveSelectionWithTimeMapId(createdTimeMap.id);
  await writeActiveTimeMapOverrides(overrides, { selectedIds });
  refreshActiveTimeMapOptions(selectedIds);
  closeOverrideModal();
  return createdTimeMap;
}

async function handleOverrideCreateTimeMapClick(event) {
  const button = event.currentTarget;
  button.disabled = true;
  try {
    await createTimeMapFromActiveOverride();
  } catch (error) {
    console.error("Failed to create TimeMap from override.", error);
    alert("Could not create TimeMap from override.");
  } finally {
    button.disabled = false;
  }
}

export function renderTaskTimeMapOverrides(overrides = {}) {
  writeTaskTimeMapOverrides(overrides);
}

export function resetTaskTimeMapOverrides() {
  writeTaskTimeMapOverrides({});
}

export function collectTaskTimeMapOverrides(selectedTimeMapIds = []) {
  return filterTaskTimeMapOverrides(readTaskTimeMapOverrides(), selectedTimeMapIds);
}

export function renderSubsectionTimeMapOverrides(overrides = {}) {
  writeSubsectionTimeMapOverrides(overrides);
}

export function collectSubsectionTimeMapOverrides(selectedTimeMapIds = []) {
  return filterTaskTimeMapOverrides(readSubsectionTimeMapOverrides(), selectedTimeMapIds);
}

export function renderBulkEditTimeMapOverrides(overrides = {}) {
  writeBulkEditTimeMapOverrides(overrides);
}

export function resetBulkEditTimeMapOverrides() {
  writeBulkEditTimeMapOverrides({});
}

export function collectBulkEditTimeMapOverrides(selectedTimeMapIds = []) {
  return filterTaskTimeMapOverrides(readBulkEditTimeMapOverrides(), selectedTimeMapIds);
}

export function initTaskTimeMapOverrides() {
  const cleanupFns = [];
  const nodes = getOverrideNodes();
  if (domRefs.taskTimeMapOptions) {
    domRefs.taskTimeMapOptions.addEventListener("click", handleTaskTimeMapOptionClick);
    domRefs.taskTimeMapOptions.addEventListener("change", handleTaskTimeMapOptionChange);
    cleanupFns.push(() =>
      domRefs.taskTimeMapOptions.removeEventListener("click", handleTaskTimeMapOptionClick)
    );
    cleanupFns.push(() =>
      domRefs.taskTimeMapOptions.removeEventListener("change", handleTaskTimeMapOptionChange)
    );
  }
  if (domRefs.subsectionTimeMapOptions) {
    domRefs.subsectionTimeMapOptions.addEventListener("click", handleSubsectionTimeMapOptionClick);
    domRefs.subsectionTimeMapOptions.addEventListener("change", handleSubsectionTimeMapOptionChange);
    cleanupFns.push(() =>
      domRefs.subsectionTimeMapOptions.removeEventListener("click", handleSubsectionTimeMapOptionClick)
    );
    cleanupFns.push(() =>
      domRefs.subsectionTimeMapOptions.removeEventListener("change", handleSubsectionTimeMapOptionChange)
    );
  }
  if (domRefs.taskBulkEditTimeMapOptions) {
    domRefs.taskBulkEditTimeMapOptions.addEventListener("click", handleBulkEditTimeMapOptionClick);
    domRefs.taskBulkEditTimeMapOptions.addEventListener("change", handleBulkEditTimeMapOptionChange);
    cleanupFns.push(() =>
      domRefs.taskBulkEditTimeMapOptions.removeEventListener("click", handleBulkEditTimeMapOptionClick)
    );
    cleanupFns.push(() =>
      domRefs.taskBulkEditTimeMapOptions.removeEventListener("change", handleBulkEditTimeMapOptionChange)
    );
  }
  if (nodes.rows) {
    nodes.rows.addEventListener("click", handleOverrideDayRowsClick);
    cleanupFns.push(() => nodes.rows.removeEventListener("click", handleOverrideDayRowsClick));
    setupDuplicateDayPickerOutsideDismiss(nodes.rows, cleanupFns, (payload) =>
      applyOverrideDuplicateSelection(payload, nodes.rows, getActiveTimeMap())
    );
    cleanupFns.push(setupTimeMapTimelineInteractions(nodes.rows));
    cleanupFns.push(setupTimeMapTimelineRowReorderInteractions(nodes.rows));
  }
  if (nodes.dayChips) {
    nodes.dayChips.addEventListener("click", handleOverrideDayChipsClick);
    cleanupFns.push(() => nodes.dayChips.removeEventListener("click", handleOverrideDayChipsClick));
  }
  nodes.closeButtons.forEach((button) => {
    button.addEventListener("click", closeOverrideModal);
    cleanupFns.push(() => button.removeEventListener("click", closeOverrideModal));
  });
  if (nodes.saveBtn) {
    nodes.saveBtn.addEventListener("click", handleOverrideSaveClick);
    cleanupFns.push(() => nodes.saveBtn.removeEventListener("click", handleOverrideSaveClick));
  }
  if (nodes.createTimeMapBtn) {
    nodes.createTimeMapBtn.addEventListener("click", handleOverrideCreateTimeMapClick);
    cleanupFns.push(() =>
      nodes.createTimeMapBtn.removeEventListener("click", handleOverrideCreateTimeMapClick)
    );
  }
  if (nodes.resetBtn) {
    nodes.resetBtn.addEventListener("click", handleOverrideResetClick);
    cleanupFns.push(() => nodes.resetBtn.removeEventListener("click", handleOverrideResetClick));
  }
  cleanupFns.push(initTimeMapModalInteractions({
    getModal: () => getOverrideNodes().modal,
    onDismiss: closeOverrideModal,
    onPrimaryAction: handleOverrideSaveClick
  }));
  return () => {
    cleanupFns.forEach((cleanup) => cleanup?.());
  };
}
