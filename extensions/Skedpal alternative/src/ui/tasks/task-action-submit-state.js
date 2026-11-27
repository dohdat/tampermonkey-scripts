import { getMinBlockDurationError } from "./task-duration-rules.js";

export function validateTemplateForm(values, options = {}) {
  const {
    taskDurationStepMin,
    hasValidTimeMapSelection,
    isStartAfterDeadline,
    validateAvailabilityRules
  } = options;
  if (!values.title || !values.durationMin) {
    return "Title and duration are required.";
  }
  if (
    values.durationMin < taskDurationStepMin ||
    values.durationMin % taskDurationStepMin !== 0
  ) {
    return `Duration must be at least ${taskDurationStepMin} minutes and in ${taskDurationStepMin} minute steps.`;
  }
  const minBlockError = getMinBlockDurationError(values);
  if (minBlockError) {return minBlockError;}
  if (!hasValidTimeMapSelection(values.timeMapIds)) {
    return "Select at least one TimeMap.";
  }
  if (isStartAfterDeadline(values.startFrom, values.deadline)) {
    return "Start from cannot be after deadline.";
  }
  const availabilityError =
    typeof validateAvailabilityRules === "function"
      ? validateAvailabilityRules(values.availabilityRules)
      : "";
  if (availabilityError) {
    return availabilityError;
  }
  return "";
}

export function resolveTaskOrder(
  existingTask,
  parentTask,
  section,
  subsection,
  options = {}
) {
  const {
    getContainerKey,
    getNextSubtaskOrder,
    getNextOrder,
    tasksCache = []
  } = options;
  const targetKey = getContainerKey(section, subsection);
  const isEditingInPlace =
    existingTask && getContainerKey(existingTask.section, existingTask.subsection) === targetKey;
  const canUseParentOrdering =
    parentTask && getContainerKey(parentTask.section, parentTask.subsection) === targetKey;
  if (isEditingInPlace) {
    return existingTask.order;
  }
  if (canUseParentOrdering) {
    return getNextSubtaskOrder(parentTask, section, subsection, tasksCache);
  }
  return getNextOrder(section, subsection, tasksCache);
}

export function resolveTaskRepeatSelection(
  taskRepeatValue,
  lastRepeatSelection,
  defaultTaskRepeat
) {
  return taskRepeatValue === "custom"
    ? lastRepeatSelection
    : { ...defaultTaskRepeat };
}

export function resolveTaskSubtaskScheduleMode(
  existingTask,
  isParentTask,
  options = {}
) {
  const {
    taskSubtaskScheduleWrap,
    taskSubtaskScheduleValue,
    resolveSavedSubtaskScheduleMode
  } = options;
  const isSelectorVisible = taskSubtaskScheduleWrap
    ? !taskSubtaskScheduleWrap.classList.contains("hidden")
    : false;
  return resolveSavedSubtaskScheduleMode({
    selectedMode: taskSubtaskScheduleValue,
    existingMode: existingTask?.subtaskScheduleMode,
    isSelectorVisible: isParentTask || isSelectorVisible
  });
}

export function getTaskFormContext(values, tasksCache = []) {
  const parentTask = values.parentId ? tasksCache.find((task) => task.id === values.parentId) : null;
  const existingTask = tasksCache.find((task) => task.id === values.id);
  const isParentTask = tasksCache.some((task) => task.subtaskParentId === values.id);
  return { parentTask, existingTask, isParentTask };
}

export function renderTaskSectionOptionsAfterLoad(renderTaskSectionOptionsFn, domRefs, documentRef = globalThis.document) {
  const taskId = documentRef?.getElementById?.("task-id")?.value?.trim() || "";
  if (!taskId) {
    renderTaskSectionOptionsFn();
    return;
  }
  renderTaskSectionOptionsFn(domRefs?.taskSectionSelect?.value || "", {
    selectedSubsection: domRefs?.taskSubsectionSelect?.value || ""
  });
}

export function resolveSubsectionTemplateReminderDays(
  sectionId,
  subsectionId,
  getSubsectionTemplate
) {
  if (!sectionId || !subsectionId) {return [];}
  const template = getSubsectionTemplate(sectionId, subsectionId);
  return Array.isArray(template?.reminderDays) ? template.reminderDays : [];
}

export function resolveParsedTaskSubmitValues(values, options = {}) {
  const {
    taskTitleDatasetLiterals,
    parseTitleLiteralListFn,
    pruneTitleLiteralListFn,
    parseTitleDatesFn,
    buildParsedTaskFormValuesFn,
    formatLocalDateInputValue,
    setRepeatFromSelectionFn,
    syncRepeatSelectLabelFn
  } = options;
  const storedLiterals = parseTitleLiteralListFn(taskTitleDatasetLiterals);
  const literals = pruneTitleLiteralListFn(values.title, storedLiterals);
  const parsed = parseTitleDatesFn(values.title, { literals });
  const parsedUpdate = buildParsedTaskFormValuesFn(values, parsed, formatLocalDateInputValue);
  if (parsedUpdate.repeatSelection) {
    setRepeatFromSelectionFn(parsedUpdate.repeatSelection, "task");
    syncRepeatSelectLabelFn();
  }
  return { values: parsedUpdate.values, parsed };
}
