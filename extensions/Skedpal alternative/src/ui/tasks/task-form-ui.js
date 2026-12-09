import {
  DEFAULT_TASK_DURATION_MIN,
  DEFAULT_TASK_MIN_BLOCK_MIN,
  DEFAULT_TASK_PRIORITY,
  DEFAULT_TASK_REPEAT,
  DEFAULT_TASK_STREAK_ENABLED,
  SUBTASK_SCHEDULE_PARALLEL,
  TASK_TITLE_MAX_LENGTH,
  TEN,
  domRefs
} from "../constants.js";
import {
  applyPrioritySelectColor,
  normalizeSubtaskScheduleMode,
  toggleClearButtonVisibility,
  uuid
} from "../utils.js";
import { formatMinutesInputValue, setMinutesInputValue } from "../duration-utils.js";
import { state } from "../state/page-state.js";
import {
  renderTaskSectionOptions,
  renderTaskSubsectionOptions,
  findSubsectionMatchByReferenceLink,
  getSubsectionTemplate
} from "../sections.js";
import { renderTaskTimeMapOptions } from "../time-maps.js";
import { renderTaskZoneOptions } from "../task-zones.js";
import { repeatStore, setRepeatFromSelection } from "../repeat.js";
import {
  buildSubtaskFormValues,
  buildTemplateFormValues,
  resolveInheritedSubtaskScheduleMode,
  shouldShowSubtaskSchedule
} from "./task-form-helpers.js";
import { renderTaskAvailabilityRules, resetTaskAvailabilityRules } from "./task-availability.js";
import { renderTaskTimeMapOverrides, resetTaskTimeMapOverrides } from "./task-timemap-overrides.js";
import {
  populateTaskDeadlineNotification,
  resetTaskDeadlineNotificationUi,
  syncTaskDeadlineNotificationUi
} from "./task-deadline-notifications.js";
import { setTaskNotesEditorValue } from "./task-notes.js";
import { resetTaskListAssistant } from "./task-ai.js";
import { openTaskForm } from "../ui.js";
import { switchView } from "../navigation.js";
import { isTaskOpenAllLinksEnabled, normalizeTaskLinksInputValue } from "./task-links.js";
import { getTaskLinkFormValues, renderTaskLinkEditor } from "./task-link-editor.js";
import { resetTaskSubsectionSearch } from "./task-subsection-search.js";
import { syncTaskCustomSelects } from "./task-custom-select.js";
import { renderTaskFormAttachments } from "./task-form-attachments.js";
import { setTaskCalendarPatternPicker } from "./task-calendar-pattern.js";
import { getTaskScheduleGroupEditValues, renderTaskScheduleGroupOptions, setTaskScheduleGroupValue } from "./task-schedule-group-form.js";
import { setTaskTitleValue } from "./task-title-field.js";
import { setTaskDurationSyncButtonState } from "./task-duration-listeners.js";
import { toDateTimeInputValue } from "../date-picker-utils.js";
import { clearCalendarGuestsInput, fillTaskGuestsInput } from "../calendar-create-guests.js";
import { resolveSubsectionDeadline } from "../../core/subsection-deadline.js";
import { getJiraTaskDefaults } from "../../core/jira-task-defaults.js";
import { getLocalDateKey } from "../../core/scheduler/date-utils.js";
export {
  handleTaskTitleConversionPreviewClick,
  handleTaskTitleInputBackspace,
  updateTaskTitleConversionPreview,
  updateTaskTitleHelper
} from "./task-title-field.js";

const {
  taskDeadlineInput,
  taskStartFromInput,
  taskLinkInput,
  taskLinkClearBtn,
  taskDurationInput,
  taskMinBlockInput,
  taskPriorityInput,
  taskParentIdInput,
  taskTitleInput,
  taskSectionSelect,
  taskSubsectionSelect,
  taskSectionField,
  taskSubsectionField,
  taskSubtaskScheduleSelect,
  taskSubtaskScheduleWrap,
  taskModalEyebrow,
  taskModalTitle,
  taskModalSubtitle,
  taskCreatedHelper,
  taskModalSubmit,
  taskTemplateSelect,
  taskGuestsInput,
  taskStreakEnabledInput,
  taskSuppressMissedRepeatNotificationsInput
} = domRefs;

const TASK_FORM_COPY = {
  eyebrow: "Task intake",
  title: "Add task",
  subtitle: "Set deadline, duration, and allowed TimeMaps before scheduling.",
  submit: "Save task"
};
const TEMPLATE_FORM_COPY = {
  eyebrow: "Task templates",
  title: "Task template",
  subtitle: "Define a reusable task template.",
  submit: "Save template"
};
const TEMPLATE_SUBTASK_COPY = {
  eyebrow: "Task templates",
  title: "Template subtask",
  subtitle: "Define a reusable subtask for this template.",
  submit: "Save subtask"
};

function setTaskFormCopy(copy) {
  if (taskModalEyebrow) {taskModalEyebrow.textContent = copy.eyebrow;}
  if (taskModalTitle) {taskModalTitle.textContent = copy.title;}
  if (taskModalSubtitle) {taskModalSubtitle.textContent = copy.subtitle;}
  if (taskModalSubmit) {taskModalSubmit.textContent = copy.submit;}
}

function formatTaskDatePickerInputValue(value = "") {
  if (!value || /^\d{4}-\d{2}-\d{2}$/.test(value)) {return value || "";}
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {return value;}
  if (date.getHours() === 0 && date.getMinutes() === 0) {return getLocalDateKey(date);}
  const isUtcMidnight = date.getUTCHours() === 0 && date.getUTCMinutes() === 0;
  return isUtcMidnight ? value.slice(0, TEN) : toDateTimeInputValue(date);
}

function formatTaskCreatedHelperText(createdAt) {
  const time = Date.parse(createdAt || "");
  if (!Number.isFinite(time)) {return "";}
  const label = new Date(time).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit"
  });
  return `Created ${label}`;
}

function setTaskCreatedHelper(createdAt = "") {
  if (!taskCreatedHelper) {return;}
  const text = formatTaskCreatedHelperText(createdAt);
  taskCreatedHelper.textContent = text;
  taskCreatedHelper.classList.toggle("hidden", !text);
}

function resetTaskTemplateSelect() {
  if (taskTemplateSelect) {
    taskTemplateSelect.value = "";
  }
}

function setTaskTemplateSelection(templateId = "") {
  if (!taskTemplateSelect) {return;}
  const availableTemplates = Array.isArray(state.taskTemplatesCache) ? state.taskTemplatesCache : [];
  const hasTemplate = availableTemplates.some((template) => template?.id === templateId);
  taskTemplateSelect.value = hasTemplate ? templateId : "";
}

function setTaskFormSectionsVisible(visible) {
  if (taskSectionField) {taskSectionField.classList.toggle("hidden", !visible);}
  if (taskSubsectionField) {taskSubsectionField.classList.toggle("hidden", !visible);}
  if (taskSectionSelect) {taskSectionSelect.disabled = !visible;}
  if (taskSubsectionSelect) {taskSubsectionSelect.disabled = !visible;}
  if (!visible) {
    if (taskSectionSelect) {taskSectionSelect.value = "";}
    if (taskSubsectionSelect) {taskSubsectionSelect.value = "";}
  }
}

function setTaskFormMode(mode) {
  resetTaskListAssistant();
  state.taskFormMode = mode;
  taskTemplateSelect?.closest?.('[data-test-skedpal="task-template-field"]')?.classList.toggle("hidden", Boolean(mode));
  setTaskFormSectionsVisible(!mode);
  const copies = { "template-parent": TEMPLATE_FORM_COPY, "template-subtask": TEMPLATE_SUBTASK_COPY };
  setTaskFormCopy(copies[mode?.type] || TASK_FORM_COPY);
}

export function resetTaskFormMode() {
  state.taskTitleNeedsSubsectionPrefix = false;
  resetTaskDeadlineNotificationUi();
  renderTaskFormAttachments(null);
  setTaskCalendarPatternPicker();
  setTaskFormMode(null);
}

function mergeSubsectionTemplateTitle(templateTitle = "", currentTitle = "") {
  const prefix = (templateTitle || "").trim();
  const title = (currentTitle || "").trim();
  if (!prefix) {return title;}
  if (!title) {return prefix;}
  if (title.toLowerCase().startsWith(prefix.toLowerCase())) {return title;}
  return `${prefix} ${title}`.slice(0, TASK_TITLE_MAX_LENGTH);
}

function resolveSubsectionTemplateTitle(template, preserveTitle) {
  if (!preserveTitle) {return template?.title || "";}
  const currentTitle = taskTitleInput?.value || "";
  if (!state.taskTitleNeedsSubsectionPrefix || !currentTitle || !template?.title) {
    return currentTitle || template?.title || "";
  }
  state.taskTitleNeedsSubsectionPrefix = false;
  return mergeSubsectionTemplateTitle(template.title, currentTitle);
}

function setTaskLinkValue(link = "", openAllLinks) {
  setCheckboxValue(domRefs.taskOpenAllLinksInput, isTaskOpenAllLinksEnabled(openAllLinks));
  if (!taskLinkInput) {return;}
  taskLinkInput.value = normalizeTaskLinksInputValue(link);
  renderTaskLinkEditor(taskLinkInput);
  toggleClearButtonVisibility(taskLinkInput, taskLinkClearBtn);
}

function syncTaskDateClearButtons() {
  toggleClearButtonVisibility(taskStartFromInput, domRefs.taskStartFromClearBtn);
  toggleClearButtonVisibility(taskDeadlineInput, domRefs.taskDeadlineClearBtn);
}

function setCheckboxValue(input, checked) {
  if (input) {
    input.checked = Boolean(checked);
  }
}

function getTaskGuestEmails(task) {
  return Array.isArray(task?.guestEmails) ? task.guestEmails : [];
}

function setTaskDurationSyncValue(durationMin, minBlockMin, syncMinBlockToDuration) {
  setTaskDurationSyncButtonState(
    domRefs.taskDurationSyncBtn,
    syncMinBlockToDuration ?? (Number(durationMin) === Number(minBlockMin))
  );
}

function notifyPriorityChange() {
  if (!taskPriorityInput) {return;}
  if (typeof Event === "function") {
    taskPriorityInput.dispatchEvent(new Event("change", { bubbles: true }));
    return;
  }
  const handler = taskPriorityInput?._listeners?.change;
  if (typeof handler === "function") {
    handler();
  }
}

export function syncTaskDurationHelper() {
  formatMinutesInputValue(taskDurationInput);
}

export function syncTaskMinBlockHelper() {
  formatMinutesInputValue(taskMinBlockInput);
}

function setTaskPriorityValue(priority) {
  document.getElementById("task-priority").value = String(priority || DEFAULT_TASK_PRIORITY);
  applyPrioritySelectColor(taskPriorityInput);
  notifyPriorityChange();
}

function setTaskDateValues({ deadline, startFrom }) {
  if (deadline !== undefined) {
    taskDeadlineInput.value = formatTaskDatePickerInputValue(deadline);
    syncTaskDeadlineNotificationUi();
  }
  if (startFrom !== undefined) {
    taskStartFromInput.value = formatTaskDatePickerInputValue(startFrom);
  }
  syncTaskDateClearButtons();
}

export function resetTaskForm() {
  resetTaskFormMode();
  repeatStore.repeatTarget = "task";
  document.getElementById("task-id").value = "";
  taskParentIdInput.value = "";
  setTaskScheduleGroupValue(domRefs, {}, toggleClearButtonVisibility); renderTaskScheduleGroupOptions(domRefs, state.tasksCache);
  resetTaskTemplateSelect();
  setTaskTitleValue("");
  setTaskLinkValue("");
  clearCalendarGuestsInput(taskGuestsInput);
  setTaskNotesEditorValue("");
  setMinutesInputValue(document.getElementById("task-duration"), DEFAULT_TASK_DURATION_MIN);
  setMinutesInputValue(taskMinBlockInput, DEFAULT_TASK_MIN_BLOCK_MIN);
  setTaskDurationSyncValue(DEFAULT_TASK_DURATION_MIN, DEFAULT_TASK_MIN_BLOCK_MIN);
  setTaskPriorityValue(DEFAULT_TASK_PRIORITY);
  taskDeadlineInput.value = "";
  taskStartFromInput.value = "";
  syncTaskDateClearButtons();
  resetTaskAvailabilityRules();
  resetTaskTimeMapOverrides();
  setCheckboxValue(taskStreakEnabledInput, DEFAULT_TASK_STREAK_ENABLED);
  setCheckboxValue(
    taskSuppressMissedRepeatNotificationsInput,
    false
  );
  setRepeatFromSelection({ ...DEFAULT_TASK_REPEAT }, "task");
  renderTaskSectionOptions();
  resetTaskSubsectionSearch();
  renderTaskTimeMapOptions(state.tasksTimeMapsCache || [], []);
  renderTaskZoneOptions("");
  if (taskSubtaskScheduleWrap) {
    taskSubtaskScheduleWrap.classList.add("hidden");
  }
  if (taskSubtaskScheduleSelect) {
    taskSubtaskScheduleSelect.value = SUBTASK_SCHEDULE_PARALLEL;
  }
}

function setTaskFormBasics({
  id = "",
  parentId = "",
  title = "",
  link = "",
  openAllLinks,
  notes = "",
  createdAt = "",
  durationMin = DEFAULT_TASK_DURATION_MIN,
  minBlockMin = DEFAULT_TASK_MIN_BLOCK_MIN,
  syncMinBlockToDuration,
  priority = DEFAULT_TASK_PRIORITY,
  deadline = "",
  startFrom = "",
  guestEmails = [],
  availabilityRules = [],
  timeMapOverrides = {},
  zoneId = "",
  repeat = { ...DEFAULT_TASK_REPEAT },
  streakEnabled = DEFAULT_TASK_STREAK_ENABLED,
  suppressMissedRepeatNotifications = false,
  scheduleGroupId = "", scheduleGroupName = ""
}) {
  resetTaskTemplateSelect();
  document.getElementById("task-id").value = id;
  taskParentIdInput.value = parentId;
  setTaskScheduleGroupValue(domRefs, { scheduleGroupId, scheduleGroupName }, toggleClearButtonVisibility); renderTaskScheduleGroupOptions(domRefs, state.tasksCache);
  setTaskTitleValue(title);
  setTaskCreatedHelper(createdAt);
  setTaskLinkValue(link, openAllLinks);
  setTaskNotesEditorValue(notes);
  setMinutesInputValue(document.getElementById("task-duration"), durationMin || DEFAULT_TASK_DURATION_MIN);
  setMinutesInputValue(taskMinBlockInput, minBlockMin || DEFAULT_TASK_MIN_BLOCK_MIN);
  setTaskDurationSyncValue(
    durationMin || DEFAULT_TASK_DURATION_MIN,
    minBlockMin || DEFAULT_TASK_MIN_BLOCK_MIN,
    syncMinBlockToDuration
  );
  setTaskPriorityValue(priority);
  setTaskDateValues({ deadline, startFrom });
  fillTaskGuestsInput(taskGuestsInput, { guestEmails });
  renderTaskAvailabilityRules(availabilityRules);
  renderTaskTimeMapOverrides(timeMapOverrides);
  renderTaskZoneOptions(zoneId);
  setCheckboxValue(taskStreakEnabledInput, streakEnabled);
  setCheckboxValue(taskSuppressMissedRepeatNotificationsInput, suppressMissedRepeatNotifications);
  setRepeatFromSelection(repeat, "task");
}

function getTaskZoneId(task) {return task?.zoneId || "";}

function setTaskFormSectionFields(sectionId = "", subsectionId = "") {
  renderTaskSectionOptions(sectionId);
  renderTaskSubsectionOptions(subsectionId);
  if (taskSectionSelect) {taskSectionSelect.value = sectionId || "";}
  if (taskSubsectionSelect) {taskSubsectionSelect.value = subsectionId || "";}
}

function hasExistingTaskFormId() {
  return Boolean(document.getElementById("task-id")?.value?.trim());
}

function setTaskSubtaskScheduleMode(mode) {
  if (taskSubtaskScheduleWrap) {
    taskSubtaskScheduleWrap.classList.add("hidden");
  }
  if (taskSubtaskScheduleSelect) {
    taskSubtaskScheduleSelect.value = mode;
  }
}

function resolveSubsectionTemplate(sectionId, subsectionId) {
  if (!sectionId || !subsectionId) {return null;}
  return getSubsectionTemplate(sectionId, subsectionId);
}

function applyTaskFormSubsectionTemplate(
  sectionId = "",
  subsectionId = "",
  options = {}
) {
  const {
    preserveTitle = false,
    preserveLink = false,
    parentId = (taskParentIdInput?.value || "").trim()
  } = options;
  const shouldApplyTaskTemplate = !parentId;
  const template = resolveSubsectionTemplate(sectionId, subsectionId);
  const templateSubtaskScheduleMode = normalizeSubtaskScheduleMode(template?.subtaskScheduleMode);
  const values = buildTemplateFormValues(template ? {
    ...template,
    deadline: resolveSubsectionDeadline(template)
  } : template);
  values.parentId = parentId;
  values.title = resolveSubsectionTemplateTitle(template, preserveTitle);
  Object.assign(values, preserveLink ? getTaskLinkFormValues() : { link: "" });
  setTaskFormBasics(values);
  setTaskFormSectionFields(sectionId, subsectionId);
  renderTaskTimeMapOptions(state.tasksTimeMapsCache || [], template?.timeMapIds || []);
  renderTaskZoneOptions(values.zoneId || "");
  setTaskSubtaskScheduleMode(templateSubtaskScheduleMode);
  setTaskTemplateSelection(
    shouldApplyTaskTemplate ? template?.taskTemplateId || "" : ""
  );
}

function applyAutoDetectedSubsectionForLink(link = "") {
  const match = findSubsectionMatchByReferenceLink(link);
  if (!match) {return false;}
  setTaskFormSectionFields(match.sectionId, match.subsectionId);
  return true;
}

export function syncTaskFormWithSelectedSubsection() {
  if (state.taskFormMode?.type || hasExistingTaskFormId()) {return false;}
  const sectionId = taskSectionSelect?.value || "";
  const subsectionId = taskSubsectionSelect?.value || "";
  if (!sectionId || !subsectionId) {return false;}
  applyTaskFormSubsectionTemplate(sectionId, subsectionId, {
    preserveTitle: true,
    preserveLink: true
  });
  return true;
}

export function startTaskInSection(sectionId = "", subsectionId = "") {
  resetTaskFormMode();
  repeatStore.repeatTarget = "task";
  applyTaskFormSubsectionTemplate(sectionId, subsectionId, { parentId: "" });
  openTaskForm();
  switchView("tasks");
}

export function openNewTaskWithDefaults(options = {}) {
  const { title = "", link = "", propertyLayout = false } = options;
  resetTaskForm();
  setTaskFormBasics({ title, link });
  applyAutoDetectedSubsectionForLink(link);
  state.taskTitleNeedsSubsectionPrefix = Boolean(title.trim());
  syncTaskFormWithSelectedSubsection();
  const jira = getJiraTaskDefaults(link);
  if (jira.priority !== undefined) {setTaskPriorityValue(jira.priority);}
  if (jira.deadline || jira.startFrom) {setTaskDateValues(jira);}
  openTaskForm({ propertyLayout });
  switchView("tasks");
}

export function startSubtaskFromTask(task, options = {}) {
  resetTaskFormMode();
  setTaskFormCopy({ ...TASK_FORM_COPY, title: "Add subtask" });
  repeatStore.repeatTarget = "task";
  setTaskFormBasics(buildSubtaskFormValues(task));
  setTaskFormSectionFields(task.section || "", task.subsection || "");
  renderTaskTimeMapOptions(state.tasksTimeMapsCache || [], task.timeMapIds || []);
  renderTaskZoneOptions(task.zoneId || "");
  setTaskSubtaskScheduleMode(resolveInheritedSubtaskScheduleMode(task));
  syncTaskCustomSelects();
  openTaskForm({ propertyLayout: true });
  if (options.switchView !== false) {
    switchView("tasks");
  }
}

function populateTaskEditBasics(task) {
  setTaskCalendarPatternPicker(task);
  setTaskFormBasics({
    id: task.id,
    parentId: task.subtaskParentId || "",
    title: task.title,
    link: task.link || "",
    openAllLinks: task.openAllLinks,
    notes: task.notes || "",
    createdAt: task.createdAt,
    durationMin: task.durationMin,
    minBlockMin: task.minBlockMin || DEFAULT_TASK_MIN_BLOCK_MIN,
    priority: task.priority,
    deadline: task.deadline || "",
    startFrom: task.startFrom || "",
    guestEmails: getTaskGuestEmails(task),
    availabilityRules: task.availabilityRules || [],
    timeMapOverrides: task.timeMapOverrides || {},
    zoneId: getTaskZoneId(task),
    repeat: task.repeat,
    streakEnabled: task.streakEnabled,
    suppressMissedRepeatNotifications: task.suppressMissedRepeatNotifications,
    ...getTaskScheduleGroupEditValues(task)
  });
  setTaskCreatedHelper(task.createdAt);
  populateTaskDeadlineNotification(task.reminders || [], {
    ensureDefaultForDeadline: Boolean(task.deadline)
  });
  renderTaskFormAttachments(task);
}

function syncTaskEditScheduling(task, isParentTask) {
  const showSchedule = shouldShowSubtaskSchedule(task, isParentTask);
  if (taskSubtaskScheduleWrap) {
    taskSubtaskScheduleWrap.classList.toggle("hidden", !showSchedule);
  }
  if (taskSubtaskScheduleSelect) {
    taskSubtaskScheduleSelect.value = normalizeSubtaskScheduleMode(task.subtaskScheduleMode);
  }
}

export function openTaskEdit(task, options = {}) {
  if (!task) {return;}
  resetTaskFormMode(); setTaskFormCopy({ ...TASK_FORM_COPY, title: "Edit task" });
  resetTaskTemplateSelect();
  const {
    switchView: shouldSwitchView = true,
    focusNotes = false,
    focusTarget = "title",
    returnFocus,
    skipOpenAnimation = false,
    skipBodyScrollLock = false,
    focusImmediately = false
  } = options;
  const isParentTask = state.tasksCache.some((t) => t.subtaskParentId === task.id);
  populateTaskEditBasics(task);
  renderTaskSectionOptions(task.section);
  renderTaskSubsectionOptions(task.subsection);
  renderTaskTimeMapOptions(state.tasksTimeMapsCache, task.timeMapIds);
  renderTaskZoneOptions(task.zoneId || "");
  syncTaskEditScheduling(task, isParentTask);
  syncTaskCustomSelects();
  openTaskForm({
    propertyLayout: true,
    focusTarget: focusNotes ? "notes" : focusTarget,
    returnFocus,
    skipOpenAnimation,
    skipBodyScrollLock,
    focusImmediately
  });
  if (shouldSwitchView && domRefs.appShell?.dataset?.activeView !== "tasks") {
    switchView("tasks");
  }
}

export function openTaskEditById(taskId, options = {}) {
  const task = state.tasksCache.find((t) => t.id === taskId);
  if (!task) {return;}
  openTaskEdit(task, options);
}

function resolveTemplateSubtaskParentId(parentId, existingSubtask) {
  if (parentId !== null && parentId !== undefined) {return parentId;}
  if (existingSubtask && existingSubtask.subtaskParentId) {return existingSubtask.subtaskParentId;}
  return null;
}

function resolveTemplateSubtaskTimeMapIds(subtask, template) {
  if (subtask && Array.isArray(subtask.timeMapIds) && subtask.timeMapIds.length) {
    return subtask.timeMapIds;
  }
  if (template && Array.isArray(template.timeMapIds)) {
    return template.timeMapIds;
  }
  return [];
}

function populateTemplateEditor(record, id, timeMapIds, zoneId) {
  setTaskFormBasics({ ...buildTemplateFormValues(record), id, zoneId });
  setTaskCalendarPatternPicker(record || {});
  void renderTaskFormAttachments(record || null);
  renderTaskTimeMapOptions(state.tasksTimeMapsCache || [], timeMapIds);
}

export function openTemplateEditor(template) {
  resetTaskFormMode();
  repeatStore.repeatTarget = "task";
  const id = template?.id || uuid();
  setTaskFormMode({ type: "template-parent", templateId: id });
  populateTemplateEditor(template, id, template?.timeMapIds || [], template?.zoneId || "");
  syncTaskEditScheduling(template || {}, false);
  syncTaskCustomSelects();
  openTaskForm({ propertyLayout: true });
}

export function openTemplateSubtaskEditor(template, subtask, parentSubtaskId = null) {
  if (!template) {return;}
  resetTaskFormMode();
  repeatStore.repeatTarget = "task";
  setTaskFormMode({
    type: "template-subtask",
    templateId: template.id,
    subtaskId: subtask?.id || "",
    subtaskParentId: resolveTemplateSubtaskParentId(parentSubtaskId, subtask)
  });
  const timeMapIds = resolveTemplateSubtaskTimeMapIds(subtask, template);
  populateTemplateEditor(subtask, subtask?.id || uuid(), timeMapIds, subtask?.zoneId || template.zoneId || "");
  setTaskSubtaskScheduleMode(normalizeSubtaskScheduleMode(subtask?.subtaskScheduleMode));
  syncTaskCustomSelects();
  openTaskForm({ propertyLayout: true });
}
