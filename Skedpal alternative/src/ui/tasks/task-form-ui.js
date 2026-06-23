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
import {
  buildTitleConversionHighlightsHtml,
  parseTitleLiteralList,
  pruneTitleLiteralList,
  serializeTitleLiteralList
} from "../title-date-utils.js";
import { resolveTrailingTitleConversionLiteral } from "../title-conversion-backspace.js";
import { state } from "../state/page-state.js";
import {
  renderTaskSectionOptions,
  renderTaskSubsectionOptions,
  findSubsectionMatchByReferenceLink,
  getSubsectionTemplate
} from "../sections.js";
import { renderTaskTimeMapOptions } from "../time-maps.js";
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
import { openTaskForm, closeTaskForm } from "../ui.js";
import { switchView } from "../navigation.js";
import { normalizeTaskLinksInputValue } from "./task-links.js";
import { renderTaskLinkEditor } from "./task-link-editor.js";
import { resetTaskSubsectionSearch } from "./task-subsection-search.js";
import { renderTaskFormAttachments } from "./task-form-attachments.js";
import { getTaskScheduleGroupEditValues, renderTaskScheduleGroupOptions, setTaskScheduleGroupValue } from "./task-schedule-group-form.js";

const {
  taskDeadlineInput,
  taskStartFromInput,
  taskLinkInput,
  taskLinkClearBtn,
  taskDurationInput,
  taskMinBlockInput,
  taskPriorityInput,
  taskParentIdInput,
  taskScheduleGroupWrap, taskTitleInput,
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
  taskStreakEnabledInput,
  taskTitleHelper,
  taskTitleConversionPreview
} = domRefs;

const TASK_FORM_COPY = {
  eyebrow: "Task intake",
  title: "Plan a new task",
  subtitle: "Set deadline, duration, and allowed TimeMaps before scheduling.",
  submit: "Save Task"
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

function setTaskTitleValue(value) {
  if (!taskTitleInput) {return;}
  taskTitleInput.maxLength = TASK_TITLE_MAX_LENGTH;
  taskTitleInput.value = value;
  delete taskTitleInput.dataset.titleLiterals;
  updateTaskTitleHelper();
  updateTaskTitleConversionPreview();
}

function readTitleLiterals(input, value) {
  if (!input) {return [];}
  const stored = parseTitleLiteralList(input.dataset.titleLiterals);
  const pruned = pruneTitleLiteralList(value, stored);
  if (pruned.length) {
    input.dataset.titleLiterals = serializeTitleLiteralList(pruned);
  } else {
    delete input.dataset.titleLiterals;
  }
  return pruned;
}

function addTitleLiteral(input, value, literal) {
  if (!input || !literal) {return false;}
  const existing = readTitleLiterals(input, value);
  if (existing.includes(literal)) {return false;}
  const next = [...existing, literal];
  input.dataset.titleLiterals = serializeTitleLiteralList(next);
  return true;
}

export function updateTaskTitleHelper() {
  if (!taskTitleInput || !taskTitleHelper) {return;}
  const length = taskTitleInput.value?.length || 0;
  taskTitleHelper.textContent = `${length}/${TASK_TITLE_MAX_LENGTH}`;
  taskTitleHelper.classList.toggle("text-orange-300", length >= TASK_TITLE_MAX_LENGTH);
}

export function updateTaskTitleConversionPreview() {
  if (!taskTitleInput || !taskTitleConversionPreview) {return;}
  const value = taskTitleInput.value || "";
  const literals = readTitleLiterals(taskTitleInput, value);
  const preview = buildTitleConversionHighlightsHtml(value, { literals });
  if (!preview.hasRanges) {
    taskTitleConversionPreview.textContent = "";
    taskTitleConversionPreview.classList.add("opacity-0", "pointer-events-none");
    return;
  }
  taskTitleConversionPreview.innerHTML = preview.html;
  taskTitleConversionPreview.classList.remove("opacity-0", "pointer-events-none");
}

export function handleTaskTitleConversionPreviewClick(event) {
  if (!taskTitleInput) {return;}
  const target = event.target;
  const chip = target?.closest?.("[data-title-literal]");
  if (!chip) {return;}
  const literal = chip.dataset?.titleLiteral || "";
  if (!literal) {return;}
  const value = taskTitleInput.value || "";
  if (!addTitleLiteral(taskTitleInput, value, literal)) {return;}
  updateTaskTitleConversionPreview();
  event.preventDefault();
  event.stopPropagation();
}

function isPlainBackspace(event) {
  return Boolean(
    event?.key === "Backspace" &&
    !event.altKey &&
    !event.ctrlKey &&
    !event.metaKey &&
    !event.shiftKey
  );
}

function shouldHandleTaskTitleBackspace(event) {
  if (!taskTitleInput || event?.target !== taskTitleInput || !isPlainBackspace(event)) {
    return false;
  }
  const value = taskTitleInput.value || "";
  const selectionStart = Number.isFinite(taskTitleInput.selectionStart)
    ? taskTitleInput.selectionStart
    : value.length;
  const selectionEnd = Number.isFinite(taskTitleInput.selectionEnd)
    ? taskTitleInput.selectionEnd
    : value.length;
  return selectionStart === selectionEnd && selectionEnd === value.length;
}

export function handleTaskTitleInputBackspace(event) {
  if (!shouldHandleTaskTitleBackspace(event)) {
    return false;
  }
  const value = taskTitleInput.value || "";
  const literals = readTitleLiterals(taskTitleInput, value);
  const result = resolveTrailingTitleConversionLiteral(value, { literals });
  if (!result.found) {
    return false;
  }
  addTitleLiteral(taskTitleInput, value, result.literal);
  event.preventDefault();
  updateTaskTitleConversionPreview();
  taskTitleInput.setSelectionRange?.(value.length, value.length);
  return true;
}

function setTaskFormCopy(copy) {
  if (taskModalEyebrow) {taskModalEyebrow.textContent = copy.eyebrow;}
  if (taskModalTitle) {taskModalTitle.textContent = copy.title;}
  if (taskModalSubtitle) {taskModalSubtitle.textContent = copy.subtitle;}
  if (taskModalSubmit) {taskModalSubmit.textContent = copy.submit;}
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
  if (!mode) {
    setTaskFormCopy(TASK_FORM_COPY); setTaskFormSectionsVisible(true); taskScheduleGroupWrap?.classList.remove("hidden");
    return;
  }
  if (mode.type === "template-parent") {
    setTaskFormCopy(TEMPLATE_FORM_COPY); setTaskFormSectionsVisible(false); taskScheduleGroupWrap?.classList.add("hidden");
    return;
  }
  if (mode.type === "template-subtask") {
    setTaskFormCopy(TEMPLATE_SUBTASK_COPY); setTaskFormSectionsVisible(false); taskScheduleGroupWrap?.classList.add("hidden");
  }
}

export function resetTaskFormMode() {
  state.taskTitleNeedsSubsectionPrefix = false;
  renderTaskFormAttachments(null);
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

function setTaskLinkValue(link = "") {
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

export function resetTaskForm(shouldClose = false) {
  resetTaskFormMode();
  repeatStore.repeatTarget = "task";
  document.getElementById("task-id").value = "";
  taskParentIdInput.value = "";
  setTaskScheduleGroupValue(domRefs, {}, toggleClearButtonVisibility); renderTaskScheduleGroupOptions(domRefs, state.tasksCache);
  resetTaskTemplateSelect();
  setTaskTitleValue("");
  setTaskLinkValue("");
  setTaskNotesEditorValue("");
  setMinutesInputValue(document.getElementById("task-duration"), DEFAULT_TASK_DURATION_MIN);
  setMinutesInputValue(taskMinBlockInput, DEFAULT_TASK_MIN_BLOCK_MIN);
  document.getElementById("task-priority").value = String(DEFAULT_TASK_PRIORITY);
  applyPrioritySelectColor(taskPriorityInput);
  notifyPriorityChange();
  taskDeadlineInput.value = "";
  resetTaskDeadlineNotificationUi();
  taskStartFromInput.value = "";
  syncTaskDateClearButtons();
  resetTaskAvailabilityRules();
  resetTaskTimeMapOverrides();
  setCheckboxValue(taskStreakEnabledInput, DEFAULT_TASK_STREAK_ENABLED);
  setRepeatFromSelection({ ...DEFAULT_TASK_REPEAT }, "task");
  renderTaskSectionOptions();
  resetTaskSubsectionSearch();
  renderTaskTimeMapOptions(state.tasksTimeMapsCache || [], []);
  if (taskSubtaskScheduleWrap) {
    taskSubtaskScheduleWrap.classList.add("hidden");
  }
  if (taskSubtaskScheduleSelect) {
    taskSubtaskScheduleSelect.value = SUBTASK_SCHEDULE_PARALLEL;
  }
  if (shouldClose) {
    closeTaskForm();
  }
}

function setTaskFormBasics({
  id = "",
  parentId = "",
  title = "",
  link = "",
  notes = "",
  createdAt = "",
  durationMin = DEFAULT_TASK_DURATION_MIN,
  minBlockMin = DEFAULT_TASK_MIN_BLOCK_MIN,
  priority = DEFAULT_TASK_PRIORITY,
  deadline = "",
  startFrom = "",
  availabilityRules = [],
  timeMapOverrides = {},
  repeat = { ...DEFAULT_TASK_REPEAT },
  streakEnabled = DEFAULT_TASK_STREAK_ENABLED,
  scheduleGroupId = "", scheduleGroupName = ""
}) {
  resetTaskTemplateSelect();
  document.getElementById("task-id").value = id;
  taskParentIdInput.value = parentId;
  setTaskScheduleGroupValue(domRefs, { scheduleGroupId, scheduleGroupName }, toggleClearButtonVisibility); renderTaskScheduleGroupOptions(domRefs, state.tasksCache);
  setTaskTitleValue(title);
  setTaskCreatedHelper(createdAt);
  setTaskLinkValue(link);
  setTaskNotesEditorValue(notes);
  setMinutesInputValue(document.getElementById("task-duration"), durationMin || DEFAULT_TASK_DURATION_MIN);
  setMinutesInputValue(taskMinBlockInput, minBlockMin || DEFAULT_TASK_MIN_BLOCK_MIN);
  document.getElementById("task-priority").value = String(priority || DEFAULT_TASK_PRIORITY);
  applyPrioritySelectColor(taskPriorityInput);
  notifyPriorityChange();
  taskDeadlineInput.value = deadline ? deadline.slice(0, TEN) : "";
  syncTaskDeadlineNotificationUi();
  taskStartFromInput.value = startFrom ? startFrom.slice(0, TEN) : "";
  syncTaskDateClearButtons();
  renderTaskAvailabilityRules(availabilityRules);
  renderTaskTimeMapOverrides(timeMapOverrides);
  setCheckboxValue(taskStreakEnabledInput, streakEnabled);
  setRepeatFromSelection(repeat, "task");
}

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
    preserveLink = false
  } = options;
  const parentId = (taskParentIdInput?.value || "").trim();
  const shouldApplyTaskTemplate = !parentId;
  const template = resolveSubsectionTemplate(sectionId, subsectionId);
  const templateSubtaskScheduleMode = normalizeSubtaskScheduleMode(template?.subtaskScheduleMode);
  const values = buildTemplateFormValues(template);
  values.parentId = parentId;
  values.title = resolveSubsectionTemplateTitle(template, preserveTitle);
  values.link = preserveLink ? normalizeTaskLinksInputValue(taskLinkInput?.value || "") : "";
  setTaskFormBasics(values);
  setTaskFormSectionFields(sectionId, subsectionId);
  renderTaskTimeMapOptions(state.tasksTimeMapsCache || [], template?.timeMapIds || []);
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
  applyTaskFormSubsectionTemplate(sectionId, subsectionId);
  openTaskForm();
  switchView("tasks");
}

export function openNewTaskWithDefaults(options = {}) {
  resetTaskFormMode();
  const { title = "", link = "" } = options;
  resetTaskForm(false);
  setTaskFormBasics({ title, link });
  applyAutoDetectedSubsectionForLink(link);
  state.taskTitleNeedsSubsectionPrefix = Boolean(title.trim());
  syncTaskFormWithSelectedSubsection();
  openTaskForm();
  switchView("tasks");
}

export function startSubtaskFromTask(task, options = {}) {
  resetTaskFormMode();
  repeatStore.repeatTarget = "task";
  setTaskFormBasics(buildSubtaskFormValues(task));
  setTaskFormSectionFields(task.section || "", task.subsection || "");
  renderTaskTimeMapOptions(state.tasksTimeMapsCache || [], task.timeMapIds || []);
  setTaskSubtaskScheduleMode(resolveInheritedSubtaskScheduleMode(task));
  openTaskForm();
  if (options.switchView !== false) {
    switchView("tasks");
  }
}

function populateTaskEditBasics(task) {
  setTaskFormBasics({
    id: task.id,
    parentId: task.subtaskParentId || "",
    title: task.title,
    link: task.link || "",
    notes: task.notes || "",
    createdAt: task.createdAt,
    durationMin: task.durationMin,
    minBlockMin: task.minBlockMin || DEFAULT_TASK_MIN_BLOCK_MIN,
    priority: task.priority,
    deadline: task.deadline || "",
    startFrom: task.startFrom || "",
    availabilityRules: task.availabilityRules || [],
    timeMapOverrides: task.timeMapOverrides || {},
    repeat: task.repeat,
    streakEnabled: task.streakEnabled,
    ...getTaskScheduleGroupEditValues(task)
  });
  setTaskCreatedHelper(task.createdAt);
  populateTaskDeadlineNotification(task.reminders || []);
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
    focusNotes = false
  } = options;
  const isParentTask = state.tasksCache.some((t) => t.subtaskParentId === task.id);
  populateTaskEditBasics(task);
  renderTaskSectionOptions(task.section);
  renderTaskSubsectionOptions(task.subsection);
  renderTaskTimeMapOptions(state.tasksTimeMapsCache, task.timeMapIds);
  syncTaskEditScheduling(task, isParentTask);
  openTaskForm({ focusTarget: focusNotes ? "notes" : "title" });
  if (shouldSwitchView) {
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

function resolveTemplateSubtaskFormId(subtask) {
  if (subtask && subtask.id) {return subtask.id;}
  return uuid();
}

function resolveTemplateSubtaskFormValues(subtask) {
  if (subtask) {return buildTemplateFormValues(subtask);}
  return buildTemplateFormValues({});
}

function resolveTemplateSubtaskModeId(subtask) {
  if (subtask && subtask.id) {return subtask.id;}
  return "";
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

export function openTemplateEditor(template) {
  resetTaskFormMode();
  repeatStore.repeatTarget = "task";
  const values = buildTemplateFormValues(template);
  values.id = template?.id || uuid();
  setTaskFormMode({ type: "template-parent", templateId: values.id });
  setTaskFormBasics(values);
  renderTaskTimeMapOptions(state.tasksTimeMapsCache || [], template?.timeMapIds || []);
  if (taskSubtaskScheduleWrap) {
    taskSubtaskScheduleWrap.classList.remove("hidden");
  }
  if (taskSubtaskScheduleSelect) {
    const mode = normalizeSubtaskScheduleMode(template?.subtaskScheduleMode);
    taskSubtaskScheduleSelect.value = mode;
  }
  openTaskForm();
}

export function openTemplateSubtaskEditor(template, subtask, parentSubtaskId = null) {
  if (!template) {return;}
  resetTaskFormMode();
  repeatStore.repeatTarget = "task";
  const values = resolveTemplateSubtaskFormValues(subtask);
  values.id = resolveTemplateSubtaskFormId(subtask);
  const resolvedParentId = resolveTemplateSubtaskParentId(parentSubtaskId, subtask);
  setTaskFormMode({
    type: "template-subtask",
    templateId: template.id,
    subtaskId: resolveTemplateSubtaskModeId(subtask),
    subtaskParentId: resolvedParentId
  });
  setTaskFormBasics(values);
  const timeMapIds = resolveTemplateSubtaskTimeMapIds(subtask, template);
  renderTaskTimeMapOptions(state.tasksTimeMapsCache || [], timeMapIds);
  if (taskSubtaskScheduleWrap) {
    taskSubtaskScheduleWrap.classList.add("hidden");
  }
  openTaskForm();
}
