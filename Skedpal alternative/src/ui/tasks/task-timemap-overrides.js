import {
  HOURS_PER_DAY,
  ONE_HUNDRED,
  TIME_MAP_MINUTES_IN_DAY,
  TIME_MAP_LABEL_HOURS,
  TWO,
  domRefs
} from "../constants.js";
import { normalizeTimeMap } from "../utils.js";
import { state } from "../state/page-state.js";
import {
  collectSelectedValues,
  collectTimeMapRules,
  renderTimeMapOptions,
  renderDayRows,
  renderTaskTimeMapOptions
} from "../time-maps.js";
import {
  buildBulkEditTimeMapOverrideAction,
  buildSubsectionTimeMapOverrideAction
} from "../time-map-task-option-action.js";
import {
  setupTimeMapTimelineInteractions,
  setupTimeMapTimelineRowReorderInteractions,
  timeStringToMinutes
} from "../time-map-timeline.js";
import { appendTimeMapBlockRow, removeTimeMapBlockRow } from "../time-map-row-actions.js";
import {
  getDuplicatedRulesForSelectedDays,
  sortTimeMapDayRows,
  syncTimeMapDaySelectOptions
} from "../time-map-day-utils.js";
import { createTimeMapDayRow } from "../time-map-day-row.js";
import { handleDuplicateDayPickerClick, setupDuplicateDayPickerOutsideDismiss } from "../time-map-day-duplicate-actions.js";
import { showTimeMapModal, hideTimeMapModal, initTimeMapModalInteractions } from "../time-map-modal.js";
import { hideActiveTooltip } from "../tooltip.js";
import {
  filterTaskTimeMapOverrides,
  readBulkEditTimeMapOverrides,
  readSubsectionTimeMapOverrides,
  readTaskTimeMapOverrides,
  writeBulkEditTimeMapOverrides,
  writeSubsectionTimeMapOverrides,
  writeTaskTimeMapOverrides
} from "./task-timemap-overrides-state.js";

let activeTimeMapId = "";
let activeOverrideContext = "task";

function getOverrideNodes() {
  return {
    modal: document.getElementById("task-timemap-override-modal"),
    panel: document.getElementById("task-timemap-override-panel"),
    title: document.getElementById("task-timemap-override-title"),
    subtitle: document.getElementById("task-timemap-override-subtitle"),
    rows: document.getElementById("task-timemap-override-day-rows"),
    daySelect: document.getElementById("task-timemap-override-day-select"),
    dayAdd: document.getElementById("task-timemap-override-day-add"),
    closeButtons: document.querySelectorAll("[data-task-timemap-override-close]"),
    saveBtn: document.getElementById("task-timemap-override-save"),
    resetBtn: document.getElementById("task-timemap-override-reset")
  };
}

function getActiveTimeMap() {
  return (state.tasksTimeMapsCache || [])
    .map(normalizeTimeMap)
    .find((timeMap) => String(timeMap.id) === String(activeTimeMapId)) || null;
}

function isSubsectionOverrideContext() {
  return activeOverrideContext === "subsection";
}

function isBulkEditOverrideContext() {
  return activeOverrideContext === "bulk-edit";
}

function readActiveTimeMapOverrides() {
  if (isBulkEditOverrideContext()) {return readBulkEditTimeMapOverrides();}
  if (isSubsectionOverrideContext()) {return readSubsectionTimeMapOverrides();}
  return readTaskTimeMapOverrides();
}

function writeActiveTimeMapOverrides(overrides) {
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

function getRuleKey(rules = []) {
  return collectComparableRules(rules)
    .map((rule) => `${rule.day}:${rule.startTime}:${rule.endTime}`)
    .join("|");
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

function collectComparableRules(rules = []) {
  return (Array.isArray(rules) ? rules : [])
    .map((rule) => ({
      day: Number(rule.day),
      startTime: rule.startTime,
      endTime: rule.endTime
    }))
    .filter((rule) => Number.isInteger(rule.day) && rule.startTime && rule.endTime)
    .sort((a, b) => a.day - b.day || a.startTime.localeCompare(b.startTime));
}

function getEditableRules(timeMap) {
  const override = readActiveTimeMapOverrides()[timeMap.id];
  return override?.rules?.length ? override.rules : timeMap.rules;
}

function createGlobalRangeBlock(rule) {
  const start = timeStringToMinutes(rule.startTime, 0);
  const end = timeStringToMinutes(rule.endTime, start);
  const duration = Math.max(end - start, 0);
  const block = document.createElement("div");
  block.className = "task-timemap-global-block";
  block.style.left = `${(start / TIME_MAP_MINUTES_IN_DAY) * ONE_HUNDRED}%`;
  block.style.width = `${(duration / TIME_MAP_MINUTES_IN_DAY) * ONE_HUNDRED}%`;
  block.textContent = `Global: ${rule.startTime} - ${rule.endTime}`;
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

function syncOverrideRows(rows, daySelect, timeMap) {
  applyGlobalRangeBlocks(rows, timeMap.rules || []);
  syncTimeMapDaySelectOptions(daySelect, rows);
}

function openOverrideModal(timeMapId, context = "task") {
  hideActiveTooltip();
  activeTimeMapId = String(timeMapId || "");
  activeOverrideContext = ["subsection", "bulk-edit"].includes(context) ? context : "task";
  const nodes = getOverrideNodes();
  const timeMap = getActiveTimeMap();
  if (!nodes.rows || !timeMap) {return;}
  nodes.title.textContent = `${timeMap.name || "TimeMap"} override`;
  if (isBulkEditOverrideContext()) {
    nodes.subtitle.textContent = "Gray ranges use the global TimeMap. Bright ranges override it for tasks updated in this bulk edit.";
  } else if (isSubsectionOverrideContext()) {
    nodes.subtitle.textContent = "Gray ranges use the global TimeMap. Bright ranges override it for tasks created in this subsection.";
  } else {
    nodes.subtitle.textContent = "Gray ranges use the global TimeMap. Bright ranges override it for this task.";
  }
  syncOverrideTimelineHeader();
  renderDayRows(nodes.rows, getEditableRules(timeMap));
  syncOverrideRows(nodes.rows, nodes.daySelect, timeMap);
  showTimeMapModal(nodes.modal, nodes.panel);
}

function closeOverrideModal() {
  const nodes = getOverrideNodes();
  activeTimeMapId = "";
  activeOverrideContext = "task";
  hideTimeMapModal(nodes.modal, nodes.panel);
}

function refreshTaskTimeMapOptions() {
  const selected = collectSelectedValues(domRefs.taskTimeMapOptions);
  renderTaskTimeMapOptions(state.tasksTimeMapsCache || [], selected);
}

function refreshSubsectionTimeMapOptions() {
  const selected = collectSelectedValues(domRefs.subsectionTimeMapOptions);
  renderTimeMapOptions(domRefs.subsectionTimeMapOptions, selected, state.tasksTimeMapsCache || [], {
    buildActionNode: buildSubsectionTimeMapOverrideAction
  });
}

function refreshBulkEditTimeMapOptions() {
  const selected = collectSelectedValues(domRefs.taskBulkEditTimeMapOptions);
  renderTimeMapOptions(domRefs.taskBulkEditTimeMapOptions, selected, state.tasksTimeMapsCache || [], {
    buildActionNode: buildBulkEditTimeMapOverrideAction
  });
}

function refreshActiveTimeMapOptions() {
  if (isBulkEditOverrideContext()) {
    refreshBulkEditTimeMapOptions();
    return;
  }
  if (isSubsectionOverrideContext()) {
    refreshSubsectionTimeMapOptions();
    return;
  }
  refreshTaskTimeMapOptions();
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
  openOverrideModal(button.dataset.taskBulkEditTimemapOverride, "bulk-edit");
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
  if (handleDuplicateDayPickerClick(target, rows, (payload) =>
    applyOverrideDuplicateSelection(payload, rows, timeMap)
  )) {
    return;
  }
  const addBlockBtn = target?.closest?.("[data-block-add]");
  if (addBlockBtn) {
    appendTimeMapBlockRow(addBlockBtn);
    syncOverrideRows(rows, getOverrideNodes().daySelect, timeMap);
    return;
  }
  const removeBlockBtn = target?.closest?.("[data-block-remove]");
  if (removeBlockBtn) {
    removeTimeMapBlockRow(
      removeBlockBtn,
      () => getOverrideNodes().daySelect,
      () => rows,
      syncTimeMapDaySelectOptions
    );
    syncOverrideRows(rows, getOverrideNodes().daySelect, timeMap);
    return;
  }
}

function applyOverrideDuplicateSelection({ dayRow, selectedDays }, rows, timeMap) {
  const duplicated = getDuplicatedRulesForSelectedDays(
    rows,
    dayRow,
    selectedDays,
    collectTimeMapRules
  );
  if (!duplicated.length) {return false;}
  renderDayRows(rows, duplicated);
  syncOverrideRows(rows, getOverrideNodes().daySelect, timeMap);
  return true;
}

function handleOverrideDayAddClick() {
  const nodes = getOverrideNodes();
  const timeMap = getActiveTimeMap();
  const day = nodes.daySelect?.value;
  if (!nodes.rows || !day || !timeMap) {return;}
  nodes.rows.appendChild(createTimeMapDayRow(day, []));
  sortTimeMapDayRows(nodes.rows);
  syncOverrideRows(nodes.rows, nodes.daySelect, timeMap);
}

function handleOverrideSaveClick() {
  const nodes = getOverrideNodes();
  const timeMap = getActiveTimeMap();
  if (!nodes.rows || !timeMap) {return;}
  const nextRules = collectTimeMapRules(nodes.rows);
  const overrides = readActiveTimeMapOverrides();
  if (getRuleKey(nextRules) === getRuleKey(timeMap.rules)) {
    delete overrides[timeMap.id];
  } else {
    overrides[timeMap.id] = { rules: nextRules };
  }
  writeActiveTimeMapOverrides(overrides);
  refreshActiveTimeMapOptions();
  closeOverrideModal();
}

function handleOverrideResetClick() {
  const timeMap = getActiveTimeMap();
  if (!timeMap) {return;}
  const overrides = readActiveTimeMapOverrides();
  delete overrides[timeMap.id];
  writeActiveTimeMapOverrides(overrides);
  refreshActiveTimeMapOptions();
  closeOverrideModal();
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
    setupDuplicateDayPickerOutsideDismiss(nodes.rows, cleanupFns);
    cleanupFns.push(setupTimeMapTimelineInteractions(nodes.rows));
    cleanupFns.push(setupTimeMapTimelineRowReorderInteractions(nodes.rows));
  }
  if (nodes.dayAdd) {
    nodes.dayAdd.addEventListener("click", handleOverrideDayAddClick);
    cleanupFns.push(() => nodes.dayAdd.removeEventListener("click", handleOverrideDayAddClick));
  }
  nodes.closeButtons.forEach((button) => {
    button.addEventListener("click", closeOverrideModal);
    cleanupFns.push(() => button.removeEventListener("click", closeOverrideModal));
  });
  if (nodes.saveBtn) {
    nodes.saveBtn.addEventListener("click", handleOverrideSaveClick);
    cleanupFns.push(() => nodes.saveBtn.removeEventListener("click", handleOverrideSaveClick));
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
