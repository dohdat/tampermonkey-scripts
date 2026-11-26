import {
  DEFAULT_TASK_DURATION_MIN,
  DEFAULT_TASK_MIN_BLOCK_MIN,
  DEFAULT_TASK_PRIORITY,
  DEFAULT_TASK_REPEAT,
  SUBTASK_ORDER_OFFSET,
  SUBTASK_SCHEDULE_PARALLEL,
  SUBTASK_SCHEDULE_SEQUENTIAL,
  SUBTASK_SCHEDULE_SEQUENTIAL_SINGLE,
  TASK_STATUS_UNSCHEDULED
} from "../constants.js";
import { normalizeTimeMapOverrides } from "../core/scheduler/availability-utils.js";
import { getTaskTemplateOrganization } from "../core/task-template-organization.js";

const UNTITLED_TASK_TITLE = "Untitled task";

function getContainerKey(section = "", subsection = "") {
  return `${section || ""}__${subsection || ""}`;
}

function toPositiveNumberOr(value, fallback) {
  const numberValue = Number(value);
  return Number.isFinite(numberValue) && numberValue > 0 ? numberValue : fallback;
}

function cloneArray(value) {
  return Array.isArray(value) ? value.map((entry) => ({ ...entry })) : [];
}

function toArray(value) {
  return Array.isArray(value) ? [...value] : [];
}

function orFallback(value, fallback) {
  return value || fallback;
}

function normalizeSubtaskScheduleMode(value) {
  return value === SUBTASK_SCHEDULE_SEQUENTIAL || value === SUBTASK_SCHEDULE_SEQUENTIAL_SINGLE
    ? value
    : SUBTASK_SCHEDULE_PARALLEL;
}

function cloneTimeMapIds(value) {
  return Array.isArray(value) ? [...value] : [];
}

function normalizeRepeat(value) {
  return value || { ...DEFAULT_TASK_REPEAT };
}

function getInheritedSubtaskFields(parentTask) {
  return {
    section: parentTask.section || "",
    subsection: parentTask.subsection || "",
    durationMin: Number(parentTask.durationMin) || 0,
    timeMapIds: cloneTimeMapIds(parentTask.timeMapIds),
    zoneId: parentTask.zoneId || "",
    availabilityRules: cloneArray(parentTask.availabilityRules),
    timeMapOverrides: normalizeTimeMapOverrides(parentTask.timeMapOverrides),
    priority: Number(parentTask.priority) || 0,
    minBlockMin: Number(parentTask.minBlockMin) || 0,
    deadline: parentTask.deadline || null,
    startFrom: parentTask.startFrom || null,
    streakEnabled: Boolean(parentTask.streakEnabled),
    repeat: normalizeRepeat(parentTask.repeat),
    subtaskScheduleMode: normalizeSubtaskScheduleMode(parentTask.subtaskScheduleMode)
  };
}

function sortTasksByOrder(list = []) {
  return [...list].sort((a, b) => {
    const aOrder = Number.isFinite(a.order) ? a.order : Number.MAX_SAFE_INTEGER;
    const bOrder = Number.isFinite(b.order) ? b.order : Number.MAX_SAFE_INTEGER;
    if (aOrder === bOrder) {
      return (a.title || "").localeCompare(b.title || "");
    }
    return aOrder - bOrder;
  });
}

function getNextSubtaskOrder(parentTask, section, subsection, tasks = []) {
  const targetKey = getContainerKey(section, subsection);
  const siblings = sortTasksByOrder(
    (tasks || []).filter(
      (task) =>
        getContainerKey(task.section, task.subsection) === targetKey &&
        task.subtaskParentId === parentTask.id
    )
  );
  const baseline = siblings.length > 0 ? siblings[siblings.length - 1] : parentTask;
  const baseOrder = Number.isFinite(baseline.order) ? baseline.order : 0;
  return baseOrder + SUBTASK_ORDER_OFFSET;
}

function normalizeTemplateInput(template) {
  const safe = template || {};
  return {
    id: orFallback(safe.id, ""),
    title: orFallback(safe.title, ""),
    link: orFallback(safe.link, ""),
    notes: orFallback(safe.notes, ""),
    durationMin: toPositiveNumberOr(safe.durationMin, DEFAULT_TASK_DURATION_MIN),
    minBlockMin: toPositiveNumberOr(safe.minBlockMin, DEFAULT_TASK_MIN_BLOCK_MIN),
    priority: toPositiveNumberOr(safe.priority, DEFAULT_TASK_PRIORITY),
    deadline: orFallback(safe.deadline, null),
    startFrom: orFallback(safe.startFrom, null),
    streakEnabled: Boolean(safe.streakEnabled),
    repeat: orFallback(safe.repeat, { ...DEFAULT_TASK_REPEAT }),
    timeMapIds: toArray(safe.timeMapIds),
    zoneId: orFallback(safe.zoneId, ""),
    organization: getTaskTemplateOrganization(safe),
    availabilityRules: cloneArray(safe.availabilityRules),
    timeMapOverrides: normalizeTimeMapOverrides(safe.timeMapOverrides),
    subtaskParentId: orFallback(safe.subtaskParentId, null),
    subtaskScheduleMode: normalizeSubtaskScheduleMode(safe.subtaskScheduleMode),
    subtasks: toArray(safe.subtasks).map((subtask) => ({ ...subtask }))
  };
}

function buildChildrenByParent(normalizedSubtasks) {
  const subtaskIds = new Set(normalizedSubtasks.map((subtask) => subtask.id).filter(Boolean));
  return normalizedSubtasks.reduce((map, subtask) => {
    const parentKey =
      subtask.subtaskParentId && subtaskIds.has(subtask.subtaskParentId)
        ? subtask.subtaskParentId
        : "";
    if (!map.has(parentKey)) {map.set(parentKey, []);}
    map.get(parentKey).push(subtask);
    return map;
  }, new Map());
}

function buildTaskFromTemplate(template, overrides) {
  const repeat = template.repeat || { ...DEFAULT_TASK_REPEAT };
  return {
    id: overrides.id,
    title: orFallback(template.title, UNTITLED_TASK_TITLE),
    createdAt: overrides.now.toISOString(),
    notes: orFallback(template.notes, ""),
    durationMin: template.durationMin,
    minBlockMin: template.minBlockMin,
    priority: template.priority,
    deadline: orFallback(template.deadline, null),
    startFrom: orFallback(template.startFrom, null),
    streakEnabled: Boolean(template.streakEnabled && repeat?.type !== DEFAULT_TASK_REPEAT.type),
    link: orFallback(template.link, ""),
    timeMapIds: toArray(template.timeMapIds),
    zoneId: orFallback(template.zoneId, ""),
    ...template.organization,
    availabilityRules: cloneArray(template.availabilityRules),
    timeMapOverrides: normalizeTimeMapOverrides(template.timeMapOverrides),
    section: orFallback(overrides.sectionId, ""),
    subsection: orFallback(overrides.subsectionId, ""),
    order: overrides.order,
    subtaskParentId: overrides.subtaskParentId || null,
    subtaskScheduleMode: normalizeSubtaskScheduleMode(template.subtaskScheduleMode),
    repeat,
    completed: false,
    completedAt: null,
    completedOccurrences: [],
    scheduleStatus: TASK_STATUS_UNSCHEDULED,
    scheduledStart: null,
    scheduledEnd: null,
    scheduledTimeMapId: null,
    scheduledInstances: []
  };
}

function applyTemplateParentMapping(createdMeta) {
  const templateToTaskId = new Map();
  createdMeta.forEach(({ task, templateId }) => {
    if (task?.id && templateId) {
      templateToTaskId.set(templateId, task.id);
    }
  });
  createdMeta.forEach(({ task, templateParentId }) => {
    const parentTaskId = templateToTaskId.get(templateParentId);
    if (task && parentTaskId) {
      task.subtaskParentId = parentTaskId;
    }
  });
}

function buildTemplateSubtasks(args) {
  const children = args.childrenByParent.get(args.templateParentId || "") || [];
  children.forEach((childTemplate) => {
    if (childTemplate.id) {
      if (args.visited.has(childTemplate.id)) {return;}
      args.visited.add(childTemplate.id);
    }
    if (!Array.isArray(childTemplate.timeMapIds) || childTemplate.timeMapIds.length === 0) {
      childTemplate.timeMapIds = [...(args.inheritedTimeMapIds || [])];
    }
    const subtask = buildTaskFromTemplate(childTemplate, {
      id: args.idFn(),
      sectionId: args.sectionId,
      subsectionId: args.subsectionId,
      order: getNextSubtaskOrder(args.parentTask, args.sectionId, args.subsectionId, args.tasksForOrder),
      subtaskParentId: args.parentTask?.id || null,
      now: args.now
    });
    args.tasksForOrder.push(subtask);
    args.created.push(subtask);
    args.createdMeta.push({
      task: subtask,
      templateId: childTemplate.id || "",
      templateParentId: childTemplate.subtaskParentId || null
    });
    if (childTemplate.id) {
      buildTemplateSubtasks({
        ...args,
        templateParentId: childTemplate.id,
        parentTask: subtask,
        inheritedTimeMapIds: subtask.timeMapIds
      });
    }
  });
}

function applyParentTaskOverrides(subtask, parentTask) {
  return {
    ...subtask,
    ...getInheritedSubtaskFields(parentTask),
    durationMin: Number(parentTask.durationMin) || subtask.durationMin,
    subtaskScheduleMode: normalizeSubtaskScheduleMode(parentTask.subtaskScheduleMode),
    repeat: parentTask.repeat || { ...DEFAULT_TASK_REPEAT }
  };
}

export function buildQuickCreateTemplateSubtasks({
  task,
  tasks = [],
  taskTemplate = null,
  idFn
} = {}) {
  if (!task?.id || task.subtaskParentId || !taskTemplate || typeof idFn !== "function") {
    return [];
  }
  const template = normalizeTemplateInput(taskTemplate);
  const normalizedSubtasks = template.subtasks.map((subtask) => normalizeTemplateInput(subtask));
  const created = [];
  const createdMeta = [];
  buildTemplateSubtasks({
    childrenByParent: buildChildrenByParent(normalizedSubtasks),
    templateParentId: "",
    parentTask: task,
    inheritedTimeMapIds: task.timeMapIds || [],
    sectionId: task.section || "",
    subsectionId: task.subsection || "",
    tasksForOrder: [...(Array.isArray(tasks) ? tasks : []), task],
    idFn,
    created,
    createdMeta,
    visited: new Set(),
    now: new Date(task.createdAt || Date.now())
  });
  applyTemplateParentMapping(createdMeta);
  return created.map((subtask) => applyParentTaskOverrides(subtask, task));
}

export function shouldCollapseQuickCreateTemplateSubtasks(task, subtasks) {
  if (!task?.id || !Array.isArray(subtasks)) {return false;}
  return subtasks.some((subtask) => subtask?.subtaskParentId === task.id);
}

export async function collapseQuickCreateTemplateSubtasks(task, subtasks, settings, saveSettingsFn) {
  if (!shouldCollapseQuickCreateTemplateSubtasks(task, subtasks)) {return settings;}
  const collapsedTasks = new Set(
    Array.isArray(settings?.collapsedTasks) ? settings.collapsedTasks : []
  );
  collapsedTasks.add(task.id);
  const nextSettings = { ...(settings || {}), collapsedTasks: Array.from(collapsedTasks) };
  await saveSettingsFn(nextSettings);
  return nextSettings;
}
