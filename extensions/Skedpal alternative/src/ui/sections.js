import { DEFAULT_SETTINGS, saveSettings } from "../data/db.js";
import { deleteSectionAndReassignTasks } from "../data/sections.js";
import { getSubsectionReferenceLinks } from "../core/subsection-reference-links.js";
import { normalizeTaskCalendarPattern } from "../core/task-calendar-pattern.js";
import {
  DEFAULT_TASK_DURATION_MIN,
  DEFAULT_TASK_MIN_BLOCK_MIN,
  DEFAULT_TASK_PRIORITY,
  DEFAULT_TASK_REPEAT,
  DEFAULT_SUBSECTION_SHOW_WHEN_EMPTY_IN_FAVORITES,
  LAST_SECTION_DELETE_BLOCKED_MESSAGE,
  TASK_REPEAT_NONE,
  domRefs
} from "./constants.js";
import { getNextFavoriteOrder, toggleFavoriteById } from "./favorites.js";
import {
  applyPrioritySelectColor,
  normalizeSubtaskScheduleMode,
  toggleClearButtonVisibility,
  uuid
} from "./utils.js";
import { setMinutesInputValue } from "./duration-utils.js";
import { state } from "./state/page-state.js";
import { repeatStore, setRepeatFromSelection, syncSubsectionRepeatLabel } from "./repeat.js";
import { renderSubsectionTimeMapOptions } from "./time-maps.js";
import { renderFavoriteShortcuts } from "./sections-favorites.js";
import { getSubsectionsFor } from "./sections-data.js";
import { showNotificationBanner } from "./notifications.js";
import { renderSubsectionTaskTemplateOptions } from "./subsection-task-template-options.js";
import { renderZoneOptions } from "./task-zones.js";
import {
  setTaskDurationSyncButtonState,
  setupTaskDurationControls
} from "./tasks/task-duration-listeners.js";
import {
  applySubsectionScheduleGroupTemplate,
  getSubsectionScheduleGroupTemplateValues,
  setupSubsectionScheduleGroupListeners
} from "./sections-schedule-group.js";
import { DEFAULT_SUBSECTION_TEMPLATE, formatReminderDayValue, formatTemplateDate, getInputValue, getMinutesInputValue, getNumberInputValue, getReminderDayValues, resolveSubsectionRepeatSelection, resolveSubsectionTemplateTimeMapIds, setInputValue } from "./sections-helpers.js";
import { clearSubsectionTimeMapValidation, collectRequiredSubsectionTimeMapIds, validateSubsectionTimeMapContainer } from "./subsection-timemap-validation.js";
import { collectSubsectionTimeMapOverrides, renderSubsectionTimeMapOverrides } from "./tasks/task-timemap-overrides.js";
import { closeTaskCustomSelectMenus, syncTaskCustomSelects } from "./tasks/task-custom-select.js";
import { setCalendarPatternSelectValue } from "./tasks/task-calendar-pattern.js";
import { removeSubsectionWithUndo } from "./section-subsection-delete-undo.js";
import { closeSectionForm, renderSections } from "./sections-render.js";
import { applySubsectionGuestEmails, getSubsectionGuestEmails, hasInvalidSubsectionGuests } from "./sections-guests.js";
import { stopWatchingEditorDraft, watchEditorDraft } from "./unsaved-changes.js";
import {
  getSubsectionDeadlineTemplateValues,
  applySubsectionDeadlineTemplate,
  hasInvalidSubsectionDates,
  syncSubsectionDeadlineClearButtons
} from "./subsection-deadline-fields.js";

export {
  handleSubsectionDeadlineModeChange,
  syncSubsectionDeadlineMode
} from "./subsection-deadline-fields.js";

export { findSubsectionMatchByReferenceLink } from "./sections-data.js";
export {
  handleReleaseSubsectionInheritedHold,
  handleSetSubsectionHold
} from "./subsection-hold-actions.js";
export { closeSectionForm, openSectionForm, renderSections } from "./sections-render.js";
const {
  subsectionFormWrap,
  subsectionSectionIdInput,
  subsectionParentIdInput,
  subsectionNameInput,
  subsectionTaskTitleInput,
  subsectionTaskLinkInput,
  subsectionTaskTemplateSelect,
  subsectionTaskZoneSelect,
  subsectionTaskDurationInput,
  subsectionTaskMinBlockInput,
  subsectionTaskDurationSyncBtn,
  subsectionTaskPriorityInput,
  subsectionTaskStartFromInput,
  subsectionTaskStartFromClearBtn,
  subsectionTaskReminderDaysInput,
  subsectionTaskRepeatSelect,
  subsectionTaskSubtaskScheduleSelect,
  subsectionTaskSchedulingDisabledInput, subsectionShowEmptyFavoriteInput, subsectionTimeMapOptions
} = domRefs;

let editingSubsectionId = "";
let editingSectionId = "";
let sectionDeletionPending = false;
let subsectionMinuteHelperCleanup = null;
async function runLoadTasks() {
  const testOverride = globalThis?.__skedpalTestLoadTasks;
  if (typeof testOverride === "function") {
    await testOverride();
    return;
  }
  const { loadTasks } = await import("./tasks/tasks-actions.js");
  await loadTasks();
}

export async function ensureDefaultSectionsPresent() {
  const defaults = DEFAULT_SETTINGS.sections;
  const existing = state.settingsCache.sections || [];
  const sections = existing.length ? [...existing] : defaults.map((section) => ({ ...section, favorite: false }));
  const subsections = { ...(state.settingsCache.subsections || {}) };
  let changed = !existing.length;
  defaults.forEach((def) => {
    const idx = sections.findIndex((s) => s.id === def.id);
    if (idx < 0) {return;}
    if (!sections[idx].name) {
      sections[idx] = { ...sections[idx], name: def.name };
      changed = true;
    }
    if (!Array.isArray(subsections[def.id])) {
      subsections[def.id] = [];
      changed = true;
    }
  });
  if (changed) {
    state.settingsCache = { ...state.settingsCache, sections, subsections };
    await saveSettings(state.settingsCache);
  }
  return state.settingsCache.sections;
}

export function renderTaskSectionOptions(selected, options = {}) {
  const sections = [...(state.settingsCache.sections || [])];
  const defaultSection = sections.find((s) => s.name?.toLowerCase() === "work") || sections[0] || null;
  const selectedSection = selected
    ? sections.find((s) => s.id === selected) || sections.find((s) => s.name === selected) || defaultSection
    : defaultSection;
  const { taskSectionSelect } = domRefs;
  if (!taskSectionSelect) {return;}
  taskSectionSelect.innerHTML = "";
  sections.forEach((section) => {
    const opt = document.createElement("option");
    opt.value = section.id;
    opt.textContent = section.name;
    if (selectedSection) {opt.selected = selectedSection.id === section.id;}
    taskSectionSelect.appendChild(opt);
  });
  taskSectionSelect.disabled = false;
  renderTaskSubsectionOptions(options.selectedSubsection);
}

export function renderTaskSubsectionOptions(selected) {
  const { taskSectionSelect, taskSubsectionSelect } = domRefs;
  if (!taskSectionSelect || !taskSubsectionSelect) {return;}
  const section = taskSectionSelect.value;
  const subsections = section ? getSubsectionsFor(section) : [];
  const subsectionsWithChildren = new Set(subsections.map((sub) => sub.parentId || "").filter(Boolean));
  const selectedSubsection =
    selected && section
      ? subsections.find((s) => s.id === selected) || subsections.find((s) => s.name === selected)
      : null;
  taskSubsectionSelect.innerHTML = "";

  const addOptions = (parentId = "", depth = 0) => {
    const siblings = subsections.filter((s) => (s.parentId || "") === (parentId || ""));
    siblings.forEach((sub) => {
      const opt = document.createElement("option");
      opt.value = sub.id;
      const prefix = depth > 0 ? `${"-- ".repeat(depth)}` : "";
      opt.textContent = `${prefix}${sub.name}`;
      opt.disabled = subsectionsWithChildren.has(sub.id);
      opt.setAttribute("data-test-skedpal", "task-subsection-option");
      if (selectedSubsection) {opt.selected = selectedSubsection.id === sub.id;}
      taskSubsectionSelect.appendChild(opt);
      addOptions(sub.id, depth + 1);
    });
  };

  addOptions();
  if (!taskSubsectionSelect.value) {
    taskSubsectionSelect.value = "";
  }
  window.dispatchEvent?.(new CustomEvent("skedpal:task-subsection-options-updated"));
}

export function getSubsectionTemplate(sectionId, subsectionId) {
  const subs = getSubsectionsFor(sectionId);
  const sub = subs.find((s) => s.id === subsectionId);
  return sub?.template || null;
}

function buildSubsectionTemplateFromInputs() {
  const timeMapIds = collectRequiredSubsectionTimeMapIds(subsectionTimeMapOptions, state.settingsCache);
  return {
    title: getInputValue(subsectionTaskTitleInput, ""),
    link: getSubsectionReferenceLinks(getInputValue(subsectionTaskLinkInput, "")).join(", "),
    taskTemplateId: getInputValue(subsectionTaskTemplateSelect, ""),
    zoneId: getInputValue(subsectionTaskZoneSelect, ""),
    calendarPattern: normalizeTaskCalendarPattern(document.getElementById("subsection-task-calendar-pattern")?.value),
    durationMin: getMinutesInputValue(subsectionTaskDurationInput, DEFAULT_TASK_DURATION_MIN),
    minBlockMin: getMinutesInputValue(subsectionTaskMinBlockInput, DEFAULT_TASK_MIN_BLOCK_MIN),
    priority: getNumberInputValue(subsectionTaskPriorityInput, DEFAULT_TASK_PRIORITY),
    ...getSubsectionDeadlineTemplateValues(),
    repeat: resolveSubsectionRepeatSelection(),
    startFrom: getInputValue(subsectionTaskStartFromInput, ""),
    reminderDays: getReminderDayValues(subsectionTaskReminderDaysInput),
    guestEmails: getSubsectionGuestEmails(),
    ...getSubsectionScheduleGroupTemplateValues(domRefs),
    timeMapIds,
    timeMapOverrides: collectSubsectionTimeMapOverrides(timeMapIds),
    subtaskScheduleMode: normalizeSubtaskScheduleMode(subsectionTaskSubtaskScheduleSelect?.value)
  };
}

function resolveSubsectionTemplate(existing) {
  return { ...DEFAULT_SUBSECTION_TEMPLATE, ...(existing?.template || {}) };
}

function applySubsectionRepeatTemplate(template) {
  const repeat = template.repeat || { ...DEFAULT_TASK_REPEAT };
  setInputValue(subsectionTaskRepeatSelect, repeat.type === "custom" ? "custom" : TASK_REPEAT_NONE);
  setRepeatFromSelection(repeat, "subsection");
  syncSubsectionRepeatLabel();
}

function applySubsectionSchedulingTemplate(template) { if (!subsectionTaskSubtaskScheduleSelect) {return;} subsectionTaskSubtaskScheduleSelect.value = normalizeSubtaskScheduleMode(template.subtaskScheduleMode); }

function shouldSyncSubsectionDuration(template) {
  const durationMin = Number(template.durationMin || DEFAULT_TASK_DURATION_MIN);
  const minBlockMin = Number(template.minBlockMin || DEFAULT_TASK_MIN_BLOCK_MIN);
  return durationMin === minBlockMin;
}

function isSubsectionSchedulingDisabledChecked() {
  return Boolean(subsectionTaskSchedulingDisabledInput?.checked);
}

function setSubsectionSchedulingDisabled(value) {
  if (!subsectionTaskSchedulingDisabledInput) {return;}
  subsectionTaskSchedulingDisabledInput.checked = Boolean(value);
}

function getSubsectionShowEmptyDefault(existing) { return existing ? existing.showWhenEmptyInFavorites : DEFAULT_SUBSECTION_SHOW_WHEN_EMPTY_IN_FAVORITES; }
function setSubsectionShowEmptyFavorite(value) { if (!subsectionShowEmptyFavoriteInput) {return;} subsectionShowEmptyFavoriteInput.checked = Boolean(value); }
function setSubsectionModalTitle(existing) { const modalTitle = document.getElementById("subsection-modal-title"); if (modalTitle) {modalTitle.textContent = existing ? "Edit subsection" : "Add subsection";} }

function notifySubsectionPriorityChange() {
  if (!subsectionTaskPriorityInput) {return;}
  if (typeof Event === "function") {
    subsectionTaskPriorityInput.dispatchEvent(new Event("change", { bubbles: true }));
    return;
  }
  const handler = subsectionTaskPriorityInput?._listeners?.change;
  if (typeof handler === "function") {
    handler();
  }
}

function cleanupSubsectionMinuteHelperListeners() { if (!subsectionMinuteHelperCleanup) {return;} subsectionMinuteHelperCleanup(); subsectionMinuteHelperCleanup = null; }

function setupSubsectionMinuteHelperListeners() {
  cleanupSubsectionMinuteHelperListeners();
  function syncSubsectionReminderDaysInput() {
    if (!subsectionTaskReminderDaysInput?.value) {return;}
    subsectionTaskReminderDaysInput.value = formatReminderDayValue(getReminderDayValues(subsectionTaskReminderDaysInput));
  }
  const cleanupFns = [
    setupTaskDurationControls({
      durationInput: domRefs.subsectionTaskDurationInput,
      durationIncreaseBtn: domRefs.subsectionTaskDurationIncreaseBtn,
      durationDecreaseBtn: domRefs.subsectionTaskDurationDecreaseBtn,
      minBlockInput: domRefs.subsectionTaskMinBlockInput,
      minBlockIncreaseBtn: domRefs.subsectionTaskMinBlockIncreaseBtn,
      minBlockDecreaseBtn: domRefs.subsectionTaskMinBlockDecreaseBtn,
      syncButton: domRefs.subsectionTaskDurationSyncBtn,
      enforceMinBlockBound: false
    })
  ];
  subsectionTaskReminderDaysInput?.addEventListener("blur", syncSubsectionReminderDaysInput);
  subsectionTaskReminderDaysInput?.addEventListener("change", syncSubsectionReminderDaysInput);
  cleanupFns.push(() => subsectionTaskReminderDaysInput?.removeEventListener("blur", syncSubsectionReminderDaysInput));
  cleanupFns.push(() => subsectionTaskReminderDaysInput?.removeEventListener("change", syncSubsectionReminderDaysInput));
  setupSubsectionScheduleGroupListeners(domRefs, cleanupFns);
  syncSubsectionReminderDaysInput();
  subsectionMinuteHelperCleanup = () => cleanupFns.forEach((cleanup) => cleanup());
}

function applySubsectionTemplateFields(template, existing = null) {
  setInputValue(subsectionTaskTitleInput, template.title || "");
  setInputValue(subsectionTaskLinkInput, getSubsectionReferenceLinks(template.link).join("\n"));
  renderSubsectionTaskTemplateOptions(subsectionTaskTemplateSelect, template.taskTemplateId || "");
  renderZoneOptions(subsectionTaskZoneSelect, template.zoneId || "");
  setCalendarPatternSelectValue(document.getElementById("subsection-task-calendar-pattern"), template.calendarPattern);
  setMinutesInputValue(subsectionTaskDurationInput, template.durationMin || DEFAULT_TASK_DURATION_MIN);
  setMinutesInputValue(subsectionTaskMinBlockInput, template.minBlockMin || DEFAULT_TASK_MIN_BLOCK_MIN);
  setTaskDurationSyncButtonState(subsectionTaskDurationSyncBtn, shouldSyncSubsectionDuration(template));
  setInputValue(subsectionTaskPriorityInput, String(template.priority || DEFAULT_TASK_PRIORITY));
  applyPrioritySelectColor(subsectionTaskPriorityInput);
  notifySubsectionPriorityChange();
  applySubsectionDeadlineTemplate(template);
  setInputValue(subsectionTaskStartFromInput, formatTemplateDate(template.startFrom));
  setInputValue(subsectionTaskReminderDaysInput, formatReminderDayValue(template.reminderDays));
  applySubsectionGuestEmails(template);
  applySubsectionScheduleGroupTemplate(domRefs, template);
  applySubsectionRepeatTemplate(template);
  applySubsectionSchedulingTemplate(template);
  const timeMapIds = resolveSubsectionTemplateTimeMapIds(template, existing, state.settingsCache);
  renderSubsectionTimeMapOverrides(template.timeMapOverrides || {});
  renderSubsectionTimeMapOptions(timeMapIds, state.tasksTimeMapsCache);
  clearSubsectionTimeMapValidation(subsectionTimeMapOptions);
  syncTaskCustomSelects();
}

export function syncSubsectionDateClearButtons() {
  syncSubsectionDeadlineClearButtons();
  toggleClearButtonVisibility(subsectionTaskStartFromInput, subsectionTaskStartFromClearBtn);
}

function findDuplicateSubsectionName(list, name, ignoreId = "") {
  const normalizedName = String(name).trim().toLowerCase();
  if (!normalizedName) {return null;}
  return list.find(
    (s) =>
      s.id !== ignoreId &&
      String(s.name).trim() &&
      String(s.name).trim().toLowerCase() === normalizedName
  ) || null;
}

function promptForName(title, currentValue) {
  const next = prompt(title, currentValue || "");
  if (next === null) {return null;}
  return next.trim();
}

function isValidRename(name, currentName, list, subsectionId) {
  if (!name) {return false;}
  if (name.toLowerCase() === (currentName || "").toLowerCase()) {return false;}
  return !findDuplicateSubsectionName(list, name, subsectionId);
}

function setSubsectionNameValidity(message = "") {
  subsectionNameInput?.setCustomValidity?.(message);
  if (!message) {return;}
  subsectionNameInput?.reportValidity?.();
  subsectionNameInput?.focus?.();
  subsectionNameInput?.select?.();
}

function validateUniqueSubsectionName(sectionId, name, ignoreId = "") {
  const list = (state.settingsCache.subsections || {})[sectionId] || [];
  if (!findDuplicateSubsectionName(list, name, ignoreId)) {
    setSubsectionNameValidity("");
    return true;
  }
  const message = "A subsection with this name already exists.";
  setSubsectionNameValidity(message);
  showNotificationBanner(message, { autoHideMs: 3500 });
  return false;
}

function canSubmitSubsectionForm(sectionId, name) {
  if (!sectionId || !name) {return false;}
  if (hasInvalidSubsectionDates()) {return false;}
  if (hasInvalidSubsectionGuests()) {return false;}
  if (!validateSubsectionTimeMapContainer(subsectionTimeMapOptions)) {return false;}
  return validateUniqueSubsectionName(sectionId, name, editingSubsectionId);
}

function focusSubsectionNameInput() {
  if (!subsectionNameInput) {return;}
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      if (subsectionFormWrap?.classList.contains("hidden")) {return;}
      subsectionNameInput.focus();
      subsectionNameInput.select();
    });
  });
}

export function openSubsectionModal(sectionId, parentId = "", existingSubsectionId = "") {
  const { subsectionFormWrap } = domRefs;
  if (!subsectionFormWrap) {return;}
  repeatStore.repeatTarget = "subsection";
  const subs = getSubsectionsFor(sectionId);
  const existing = subs.find((s) => s.id === existingSubsectionId);
  const parent = !existing && parentId ? subs.find((s) => s.id === parentId) : null;
  editingSubsectionId = existing ? existing.id : "";
  editingSectionId = sectionId;
  setSubsectionNameValidity("");
  setSubsectionModalTitle(existing);
  subsectionSectionIdInput.value = sectionId || "";
  subsectionParentIdInput.value = parentId || existing?.parentId || "";
  subsectionNameInput.value = existing?.name || "";
  const template = resolveSubsectionTemplate(existing || parent);
  applySubsectionTemplateFields(template, existing);
  setSubsectionSchedulingDisabled(existing?.schedulingDisabled);
  setSubsectionShowEmptyFavorite(getSubsectionShowEmptyDefault(existing));
  subsectionFormWrap.classList.remove("hidden");
  setupSubsectionMinuteHelperListeners();
  syncSubsectionDateClearButtons();
  watchEditorDraft(subsectionFormWrap, () => ({
    name: subsectionNameInput.value.trim(),
    guestEntry: domRefs.subsectionTaskGuestsEntry?.value,
    schedulingDisabled: isSubsectionSchedulingDisabledChecked(),
    showWhenEmptyInFavorites: Boolean(subsectionShowEmptyFavoriteInput?.checked),
    template: buildSubsectionTemplateFromInputs()
  }));
  focusSubsectionNameInput();
}

export async function handleAddSection(event) {
  event?.preventDefault();
  const { sectionInput, sectionAddBtn, sectionModal } = domRefs;
  if (!sectionInput || !sectionAddBtn || sectionAddBtn.disabled || sectionDeletionPending) {return;}
  const sectionId = sectionModal?.dataset.editSectionId;
  const name = sectionInput.value.trim();
  const errorMessage = validateSectionName(name, sectionId);
  if (errorMessage) {
    sectionInput.setCustomValidity?.(errorMessage);
    sectionInput.reportValidity?.();
    return;
  }
  sectionAddBtn.disabled = true;
  let saved = false;
  try {
    const savedId = await persistSectionName(name, sectionId);
    saved = true;
    renderSections();
    renderFavoriteShortcuts();
    renderTaskSectionOptions(savedId);
    await runLoadTasks();
  } catch (error) {
    console.warn("Failed to save section.", error);
    showNotificationBanner(saved ? "Saved the section. Refresh to see the change." : "Couldn't save the section.");
  } finally {
    sectionAddBtn.disabled = false;
    if (saved) {closeSectionForm();}
  }
}

function validateSectionName(name, sectionId) {
  const sections = state.settingsCache.sections || [];
  if (!name) {return "Enter a section name.";}
  if (sectionId && !sections.some((section) => section.id === sectionId)) {return "This section no longer exists.";}
  const duplicate = sections.some((section) => section.id !== sectionId && section.name.toLowerCase() === name.toLowerCase());
  return duplicate ? "A section with this name already exists." : "";
}

async function persistSectionName(name, sectionId) {
  const id = sectionId || uuid();
  const sections = state.settingsCache.sections || [];
  const updated = sectionId
    ? sections.map((section) => (section.id === id ? { ...section, name } : section))
    : [...sections, { id, name, favorite: false }];
  const subsections = { ...state.settingsCache.subsections };
  if (!sectionId) {subsections[id] = [];}
  await saveSettings({ ...state.settingsCache, sections: updated, subsections });
  state.settingsCache = { ...state.settingsCache, sections: updated, subsections };
  return id;
}

export async function handleRemoveSection(id) {
  if (sectionDeletionPending || domRefs.sectionAddBtn?.disabled) {return;}
  const sections = state.settingsCache.sections || [];
  const target = sections.find((s) => s.id === id);
  if (!target || sections.length <= 1) {return;}
  if (!confirm(`Delete "${target.name || "Untitled section"}" and its subsections? Its tasks will move to the first remaining section.`)) {return;}
  sectionDeletionPending = true;
  try {
    const { settings, deleted } = await deleteSectionAndReassignTasks(id);
    state.settingsCache = settings;
    if (!deleted) {showNotificationBanner(LAST_SECTION_DELETE_BLOCKED_MESSAGE);}
    renderSections();
    renderFavoriteShortcuts();
    renderTaskSectionOptions();
    await runLoadTasks();
  } catch (error) {
    console.warn("Failed to delete section.", error);
    showNotificationBanner("Couldn't update the section list.");
  } finally {
    sectionDeletionPending = false;
  }
}

export async function handleAddSubsection(sectionId, value, parentSubsectionId = "", options = {}) {
  const name = value.trim();
  if (!sectionId || !name) {return null;}
  if (hasInvalidSubsectionDates()) {return null;}
  const subsections = { ...(state.settingsCache.subsections || {}) };
  const list = subsections[sectionId] || [];
  const parentId = parentSubsectionId || "";
  const existing = findDuplicateSubsectionName(list, name);
  if (existing) {return existing;}
  const entry = {
    id: uuid(),
    name,
    favorite: false,
    showWhenEmptyInFavorites: Boolean(options.showWhenEmptyInFavorites ?? DEFAULT_SUBSECTION_SHOW_WHEN_EMPTY_IN_FAVORITES), parentId,
    schedulingDisabled: Boolean(options.schedulingDisabled),
    template: buildSubsectionTemplateFromInputs()
  };
  subsections[sectionId] = [...list, entry];
  state.settingsCache = { ...state.settingsCache, subsections };
  await saveSettings(state.settingsCache);
  renderTaskSectionOptions(sectionId);
  await runLoadTasks();
  return entry;
}

export async function handleRenameSection(sectionId) {
  if (sectionDeletionPending || domRefs.sectionAddBtn?.disabled) {return;}
  const sections = state.settingsCache.sections || [];
  const section = sections.find((s) => s.id === sectionId);
  if (!section) {return;}
  const next = prompt("Rename section", section.name || "");
  if (next === null) {return;}
  const name = next.trim();
  if (validateSectionName(name, sectionId) || name.toLowerCase() === section.name.toLowerCase()) {return;}
  await persistSectionName(name, sectionId);
  renderSections();
  renderTaskSectionOptions(sectionId);
  await runLoadTasks();
}

export async function handleRenameSubsection(sectionId, subsectionId) {
  if (!sectionId || !subsectionId) {return;}
  const subsections = { ...(state.settingsCache.subsections || {}) };
  const list = subsections[sectionId] || [];
  const target = list.find((s) => s.id === subsectionId);
  if (!target) {return;}
  const name = promptForName("Rename subsection", target.name || "");
  if (name === null) {return;}
  if (!isValidRename(name, target.name, list, subsectionId)) {return;}
  const updatedList = list.map((s) => (s.id === subsectionId ? { ...s, name } : s));
  subsections[sectionId] = updatedList;
  state.settingsCache = { ...state.settingsCache, subsections };
  await saveSettings(state.settingsCache);
  renderTaskSectionOptions(sectionId);
  await runLoadTasks();
}

export async function handleRemoveSubsection(sectionId, subsectionId) {
  await removeSubsectionWithUndo({
    sectionId,
    subsectionId,
    confirmFn: confirm,
    renderAfterDelete: async () => {
      renderTaskSectionOptions(sectionId);
      renderFavoriteShortcuts();
      await runLoadTasks();
    },
    renderAfterRestore: async () => {
      renderTaskSectionOptions(sectionId);
      renderFavoriteShortcuts();
      await runLoadTasks();
    }
  });
}

export async function handleToggleSectionFavorite(sectionId) {
  const sections = state.settingsCache.sections || [];
  const nextOrder = getNextFavoriteOrder(state.settingsCache, state.tasksCache || []);
  const updatedSections = toggleFavoriteById(sections, sectionId, nextOrder);
  state.settingsCache = { ...state.settingsCache, sections: updatedSections };
  await saveSettings(state.settingsCache);
  renderSections();
  renderFavoriteShortcuts();
  await runLoadTasks();
}

export async function handleToggleSubsectionFavorite(sectionId, subsectionId) {
  if (!sectionId || !subsectionId) {return;}
  const subsections = { ...(state.settingsCache.subsections || {}) };
  const list = subsections[sectionId] || [];
  const nextOrder = getNextFavoriteOrder(state.settingsCache, state.tasksCache || []);
  const updatedList = toggleFavoriteById(list, subsectionId, nextOrder);
  subsections[sectionId] = updatedList;
  state.settingsCache = { ...state.settingsCache, subsections };
  await saveSettings(state.settingsCache);
  renderTaskSectionOptions(sectionId);
  renderFavoriteShortcuts();
  await runLoadTasks();
}

export function closeSubsectionModal() {
  stopWatchingEditorDraft(subsectionFormWrap);
  closeTaskCustomSelectMenus();
  if (subsectionFormWrap) {subsectionFormWrap.classList.add("hidden");}
  setSubsectionNameValidity("");
  cleanupSubsectionMinuteHelperListeners();
  syncSubsectionDateClearButtons();
  editingSubsectionId = "";
  editingSectionId = "";
  repeatStore.subsectionRepeatSelection = { ...DEFAULT_TASK_REPEAT };
  repeatStore.repeatTarget = "task";
}

export function getEditingSubsectionId() {
  return editingSubsectionId;
}

export function getEditingSectionId() {
  return editingSectionId;
}

export async function handleSubsectionFormSubmit() {
  const sectionId = subsectionSectionIdInput.value || editingSectionId || "";
  const parentId = subsectionParentIdInput.value || "";
  const name = (subsectionNameInput.value || "").trim();
  if (!canSubmitSubsectionForm(sectionId, name)) {return;}
  if (editingSubsectionId) {
    await saveEditedSubsection(sectionId, editingSubsectionId, name, parentId);
  } else {
    await handleAddSubsection(sectionId, name, parentId, {
      schedulingDisabled: isSubsectionSchedulingDisabledChecked(), showWhenEmptyInFavorites: Boolean(subsectionShowEmptyFavoriteInput?.checked)
    });
  }
  closeSubsectionModal();
}

async function saveEditedSubsection(sectionId, subsectionId, name, parentId) {
  const subsections = { ...(state.settingsCache.subsections || {}) };
  const list = subsections[sectionId] || [];
  const idx = list.findIndex((s) => s.id === subsectionId);
  if (idx < 0) {return;}
  const updated = {
    ...list[idx],
    name,
    parentId,
    schedulingDisabled: isSubsectionSchedulingDisabledChecked(), showWhenEmptyInFavorites: Boolean(subsectionShowEmptyFavoriteInput?.checked),
    template: buildSubsectionTemplateFromInputs()
  };
  list[idx] = updated;
  subsections[sectionId] = list;
  state.settingsCache = { ...state.settingsCache, subsections };
  await saveSettings(state.settingsCache);
  renderTaskSectionOptions(sectionId);
  renderFavoriteShortcuts();
  await runLoadTasks();
}

