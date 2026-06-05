import {
  DEFAULT_TASK_DURATION_MIN,
  DEFAULT_TASK_MIN_BLOCK_MIN,
  DEFAULT_TASK_PRIORITY,
  DEFAULT_TASK_REPEAT,
  TASK_STATUS_UNSCHEDULED
} from "./constants.js";
import { DEFAULT_SETTINGS, deleteTask, saveSettings, saveTask } from "../data/db.js";
import {
  actionType,
  cleanString,
  cloneJson,
  copyArray,
  copyObject,
  firstDefined,
  hasDefinedActionValue,
  normalizeName,
  toDateIso,
  toPositiveNumber,
  toPriority
} from "./codex-chat-action-utils.js";
import { createCodexDeleteHandlers } from "./codex-chat-delete-handlers.js";
import { getNextOrder, resolveRepeatAnchor, uuid } from "./utils.js";
import { state } from "./state/page-state.js";
import { parseTitleRepeat } from "./title-repeat-utils.js";

export { formatCodexActionConfirmation, formatCodexActionSummary, parseCodexChatActions } from "./codex-chat-action-parser.js";
const SUPPORTED_ACTIONS = new Set([
  "create_task",
  "update_task",
  "create_section",
  "update_section",
  "delete_task",
  "delete_section",
  "create_subsection",
  "update_subsection",
  "delete_subsection"
]);
const TASK_LOCATION_ACTION_KEYS = [
  "sectionId", "section_id", "sectionName", "section", "section_name",
  "subsectionId", "subsection_id", "subsectionName", "subsection", "subsection_name"
];

function ensureSettings(settings = {}) {
  const subsectionSource = settings?.subsections || DEFAULT_SETTINGS.subsections || {};
  return {
    ...DEFAULT_SETTINGS,
    ...(settings || {}),
    sections: (Array.isArray(settings?.sections) ? settings.sections : DEFAULT_SETTINGS.sections)
      .map((section) => ({ ...section })),
    subsections: Object.fromEntries(
      Object.entries(subsectionSource).map(([sectionId, list]) => [
        sectionId,
        Array.isArray(list) ? list.map((subsection) => ({ ...subsection })) : []
      ])
    )
  };
}

function hasTaskLocationAction(action = {}) {
  return hasDefinedActionValue(action, TASK_LOCATION_ACTION_KEYS);
}

function resolveSection(action, settings) {
  const sectionId = cleanString(action.sectionId || action.section_id);
  const sectionName = normalizeName(action.sectionName || action.section || action.section_name);
  const sections = settings.sections || [];
  if (sectionId) {
    return sections.find((section) => section.id === sectionId) || null;
  }
  if (sectionName) {
    return sections.find((section) => normalizeName(section.name) === sectionName) || null;
  }
  return null;
}

function resolveSubsection(action, settings, section = null) {
  const subsectionId = cleanString(action.subsectionId || action.subsection_id);
  const subsectionName = normalizeName(
    action.subsectionName || action.subsection || action.subsection_name
  );
  const entries = [];
  const sectionIds = section ? [section.id] : Object.keys(settings.subsections || {});
  sectionIds.forEach((sectionId) => {
    (settings.subsections?.[sectionId] || []).forEach((subsection) => {
      entries.push({ sectionId, subsection });
    });
  });
  if (subsectionId) {
    return entries.find((entry) => entry.subsection.id === subsectionId) || null;
  }
  if (subsectionName) {
    const matches = entries.filter((entry) => normalizeName(entry.subsection.name) === subsectionName);
    return matches.length === 1 ? matches[0] : null;
  }
  return null;
}

function getRequestedSubsectionReference(action) {
  return cleanString(
    firstDefined(
      action.subsectionId,
      action.subsection_id,
      action.subsectionName,
      action.subsection,
      action.subsection_name
    )
  );
}

function resolveTask(action, tasks) {
  const taskId = cleanString(action.taskId || action.task_id || action.id);
  const title = normalizeName(action.taskTitle || action.title || action.task_title);
  const activeTasks = (tasks || []).filter((task) => !task.completed && !task.deleted && !task.isDeleted);
  if (taskId) {
    return activeTasks.find((task) => task.id === taskId) || null;
  }
  if (!title) {return null;}
  const matches = activeTasks.filter((task) => normalizeName(task.title) === title);
  return matches.length === 1 ? matches[0] : null;
}

function getSectionById(settings, sectionId) {
  return (settings.sections || []).find((section) => section.id === sectionId) || null;
}

function resolveTaskLocation(action, settings) {
  const section = resolveSection(action, settings);
  const subsectionEntry = resolveSubsection(action, settings, section);
  const resolvedSection = section ||
    (subsectionEntry ? getSectionById(settings, subsectionEntry.sectionId) : null) ||
    settings.sections?.[0] ||
    null;
  if (!resolvedSection) {
    return { section: null, subsection: null, error: "No section is available." };
  }
  const requestedSubsection = getRequestedSubsectionReference(action);
  if (requestedSubsection && !subsectionEntry) {
    return {
      section: resolvedSection,
      subsection: null,
      error: `Unknown subsection "${requestedSubsection}" in ${resolvedSection.name}.`
    };
  }
  return { section: resolvedSection, subsection: subsectionEntry?.subsection || null, error: "" };
}
function clearSchedule(task) {
  return {
    ...task,
    scheduleStatus: TASK_STATUS_UNSCHEDULED,
    scheduledStart: null,
    scheduledEnd: null,
    scheduledTimeMapId: null,
    scheduledInstances: []
  };
}

function resolveActionDate(action, actionKey, fallback) {
  const value = firstDefined(action[actionKey], action[actionKey.replace(/[A-Z]/g, (m) => `_${m.toLowerCase()}`)]);
  return value === undefined ? fallback || null : toDateIso(value, fallback || null);
}
function resolveDefaultTimeMapIds(action, existingTask, template, settings) {
  const actionIds = firstDefined(
    action.timeMapIds,
    action.time_map_ids,
    action.timeMaps,
    action.time_maps
  );
  if (Array.isArray(actionIds)) {return [...actionIds];}
  const actionId = cleanString(firstDefined(action.timeMapId, action.time_map_id, action.timeMap, action.time_map));
  if (actionId) {return [actionId];}
  if (existingTask) {return copyArray(existingTask.timeMapIds);}
  if (Array.isArray(template?.timeMapIds) && template.timeMapIds.length) {
    return [...template.timeMapIds];
  }
  const defaultId = cleanString(settings?.defaultTimeMapId);
  return defaultId ? [defaultId] : [];
}
function resolveActionOrTemplateDate(action, actionKey, existingTask, template) {
  const snakeKey = actionKey.replace(/[A-Z]/g, (m) => `_${m.toLowerCase()}`);
  if (hasDefinedActionValue(action, [actionKey, snakeKey])) {
    return resolveActionDate(action, actionKey, existingTask?.[actionKey] || template?.[actionKey]);
  }
  return toDateIso(existingTask?.[actionKey] || template?.[actionKey], null);
}
function parseRepeatText(value, now) {
  const text = cleanString(value);
  if (!text) {return null;}
  const parsed = parseTitleRepeat(text, now);
  if (parsed.hasRepeat) {return parsed.repeat;}
  const prefixed = parseTitleRepeat(`repeat ${text}`, now);
  return prefixed.hasRepeat ? prefixed.repeat : null;
}
function shouldClearRepeat(value) {
  if (value === null || value === false) {return true;}
  const rawType = cleanString(value.type).toLowerCase();
  const rawUnit = cleanString(value.unit || value.frequency).toLowerCase();
  return rawType === "none" || rawUnit === "none";
}
function getStructuredRepeatUnit(value, fallback) {
  return cleanString(value.unit || value.frequency || fallback?.unit || "week").toLowerCase();
}
function getStructuredRepeatBase(rawUnit, now, fallback) {
  return parseRepeatText(`every ${rawUnit}`, now) || fallback;
}
function getStructuredRepeatInterval(value, base) {
  return toPositiveNumber(firstDefined(value.interval, value.every), base.interval || 1);
}
function repeatObjectFromStructuredAction(value, now, fallback) {
  if (!value || typeof value !== "object") {return fallback;}
  if (shouldClearRepeat(value)) {return { ...DEFAULT_TASK_REPEAT };}
  const rawUnit = getStructuredRepeatUnit(value, fallback);
  const base = getStructuredRepeatBase(rawUnit, now, fallback);
  return {
    ...base,
    ...value,
    type: "custom",
    unit: rawUnit,
    interval: getStructuredRepeatInterval(value, base),
    weeklyDays: firstDefined(value.weeklyDays, value.daysOfWeek, value.days, base.weeklyDays),
    weeklyMode: cleanString(value.weeklyMode || base.weeklyMode) || "any",
    end: value.end || base.end
  };
}

function repeatObjectFromAction(value, now, fallback) {
  if (shouldClearRepeat(value)) {return { ...DEFAULT_TASK_REPEAT };}
  if (typeof value === "string") {
    return parseRepeatText(value, now) || fallback;
  }
  return repeatObjectFromStructuredAction(value, now, fallback);
}
function getActionRepeatValue(action) {
  return firstDefined(
    action.repeat,
    action.repeatText,
    action.repeat_text,
    action.repeatRule,
    action.repeat_rule,
    action.recurrence,
    action.recurrenceText,
    action.recurrence_text
  );
}

function resolveActionRepeat(action, existingTask, now, title) {
  const fallback = existingTask?.repeat || { ...DEFAULT_TASK_REPEAT };
  const explicitRepeat = getActionRepeatValue(action);
  if (explicitRepeat !== undefined) {
    return {
      title,
      repeat: repeatObjectFromAction(explicitRepeat, now, fallback)
    };
  }
  const parsedTitle = parseTitleRepeat(title, now);
  if (!parsedTitle.hasRepeat) {
    return { title, repeat: fallback };
  }
  return {
    title: parsedTitle.title,
    repeat: parsedTitle.repeat
  };
}

function buildTaskCoreFields(action, existingTask, template) {
  return {
    id: existingTask?.id || uuid(),
    title: cleanString(firstDefined(action.title, action.taskTitle, existingTask?.title)),
    durationMin: toPositiveNumber(
      firstDefined(action.durationMin, action.durationMinutes, action.duration_min),
      existingTask?.durationMin || template?.durationMin || DEFAULT_TASK_DURATION_MIN
    ),
    minBlockMin: toPositiveNumber(
      firstDefined(action.minBlockMin, action.minBlockMinutes, action.min_block_min),
      existingTask?.minBlockMin || template?.minBlockMin || DEFAULT_TASK_MIN_BLOCK_MIN
    ),
    priority: toPriority(action.priority, existingTask?.priority || template?.priority || DEFAULT_TASK_PRIORITY),
    deadline: resolveActionOrTemplateDate(action, "deadline", existingTask, template),
    startFrom: resolveActionOrTemplateDate(action, "startFrom", existingTask, template),
    link: cleanString(firstDefined(action.link, existingTask?.link, template?.link)),
    notes: cleanString(firstDefined(action.notes, existingTask?.notes, template?.notes))
  };
}

function resolveInitialRepeatFallback(existingTask, template) {
  return existingTask?.repeat || template?.repeat || { ...DEFAULT_TASK_REPEAT };
}
function resolveTaskTemplate(existingTask, location) {
  return existingTask ? null : location.subsection?.template || null;
}
function resolveTaskLocationIds(location, existingTask) {
  return {
    sectionId: location.section?.id || existingTask?.section || "",
    subsectionId: location.subsection?.id || existingTask?.subsection || ""
  };
}
function resolveTaskLocationFields(action, existingTask, settings) {
  const shouldResolveLocation = !existingTask || hasTaskLocationAction(action);
  if (!shouldResolveLocation) {
    return {
      sectionId: existingTask?.section || "",
      subsectionId: existingTask?.subsection || "",
      location: { section: null, subsection: null },
      error: ""
    };
  }
  const location = resolveTaskLocation(action, settings);
  if (location.error) {
    return { sectionId: "", subsectionId: "", location, error: location.error };
  }
  return { ...resolveTaskLocationIds(location, existingTask), location, error: "" };
}
function resolveRepeatSource(existingTask, template) {
  return {
    ...(existingTask || {}),
    repeat: resolveInitialRepeatFallback(existingTask, template)
  };
}

function buildTaskStateFields(action, existingTask, template, settings, now, coreFields, repeat) {
  const repeatAnchor = resolveRepeatAnchor({
    repeat,
    startFrom: coreFields.startFrom,
    deadline: coreFields.deadline,
    existingAnchor: existingTask?.repeatAnchor
  });
  return {
    createdAt: existingTask?.createdAt || now.toISOString(),
    subtaskParentId: existingTask?.subtaskParentId || null,
    timeMapIds: resolveDefaultTimeMapIds(action, existingTask, template, settings),
    availabilityRules: hasDefinedActionValue(action, ["availabilityRules", "availability_rules"])
      ? copyArray(firstDefined(action.availabilityRules, action.availability_rules))
      : copyArray(existingTask?.availabilityRules || template?.availabilityRules),
    timeMapOverrides: hasDefinedActionValue(action, ["timeMapOverrides", "time_map_overrides"])
      ? copyObject(firstDefined(action.timeMapOverrides, action.time_map_overrides))
      : copyObject(existingTask?.timeMapOverrides || template?.timeMapOverrides),
    repeat,
    repeatAnchor,
    streakEnabled: Boolean(firstDefined(action.streakEnabled, action.streak_enabled, existingTask?.streakEnabled, template?.streakEnabled)),
    reminders: copyArray(existingTask?.reminders),
    completed: Boolean(firstDefined(action.completed, existingTask?.completed, false)),
    completedAt: existingTask?.completedAt || null,
    completedOccurrences: copyArray(existingTask?.completedOccurrences)
  };
}

function taskFieldsFromAction(action, existingTask = null, settings, tasks, now) {
  const { sectionId, subsectionId, location, error } =
    resolveTaskLocationFields(action, existingTask, settings);
  if (error) {return { error };}
  const template = resolveTaskTemplate(existingTask, location);
  const coreFields = buildTaskCoreFields(action, existingTask, template);
  const repeatFields = resolveActionRepeat(
    action,
    resolveRepeatSource(existingTask, template),
    now,
    coreFields.title
  );
  const next = {
    ...(existingTask || {}),
    ...coreFields,
    title: repeatFields.title,
    ...buildTaskStateFields(action, existingTask, template, settings, now, coreFields, repeatFields.repeat),
    section: sectionId,
    subsection: subsectionId,
    order: existingTask?.order || getNextOrder(sectionId, subsectionId, tasks)
  };
  if (!next.title) {
    return { error: "Task title is required." };
  }
  return { task: clearSchedule(next) };
}

async function applyCreateTask(action, context) {
  const { settings, tasks, now, saveTaskFn } = context;
  const result = taskFieldsFromAction(action, null, settings, tasks, now);
  if (result.error) {return { skipped: result.error };}
  await saveTaskFn(result.task);
  tasks.push(result.task);
  context.createdTaskIds.push(result.task.id);
  return { applied: `Created task "${result.task.title}".` };
}

async function applyUpdateTask(action, context) {
  const { settings, tasks, now, saveTaskFn } = context;
  const existingTask = resolveTask(action, tasks);
  if (!existingTask) {
    return { skipped: "Could not find one matching active task to update." };
  }
  const result = taskFieldsFromAction(action, existingTask, settings, tasks, now);
  if (result.error) {return { skipped: result.error };}
  capturePreviousTask(context, existingTask);
  await saveTaskFn(result.task);
  const index = tasks.findIndex((task) => task.id === result.task.id);
  if (index >= 0) {
    tasks[index] = result.task;
  }
  return { applied: `Updated task "${result.task.title}".` };
}

async function applyCreateSection(action, context) {
  const name = cleanString(action.name || action.sectionName || action.section);
  if (!name) {return { skipped: "Section name is required." };}
  const existing = resolveSection({ sectionName: name }, context.settings);
  if (existing) {return { skipped: `Section "${name}" already exists.` };}
  const section = {
    id: cleanString(action.id || action.sectionId) || `section-${uuid()}`,
    name,
    favorite: Boolean(action.favorite)
  };
  capturePreviousSettings(context);
  context.settings.sections.push(section);
  context.settings.subsections[section.id] = [];
  context.settingsChanged = true;
  return { applied: `Created section "${name}".` };
}

async function applyUpdateSection(action, context) {
  const section = resolveSection(action, context.settings);
  if (!section) {return { skipped: "Could not find a matching section to update." };}
  const nextName = cleanString(action.name || action.newName || action.sectionName || section.name);
  if (!nextName) {return { skipped: "Section name is required." };}
  capturePreviousSettings(context);
  section.name = nextName;
  if (typeof action.favorite === "boolean") {
    section.favorite = action.favorite;
  }
  context.settingsChanged = true;
  return { applied: `Updated section "${nextName}".` };
}

async function applyCreateSubsection(action, context) {
  const section = resolveSection(action, context.settings);
  const name = getSubsectionActionName(action);
  if (!section) {return { skipped: "Section is required for a new subsection." };}
  if (!name) {return { skipped: "Subsection name is required." };}
  const existing = resolveSubsection({ subsectionName: name }, context.settings, section);
  if (existing) {return { skipped: `Subsection "${name}" already exists in ${section.name}.` };}
  const subsection = buildNewSubsection(action, name, context.settings, section);
  capturePreviousSettings(context);
  appendSubsection(context.settings, section.id, subsection);
  context.settingsChanged = true;
  return { applied: `Created subsection "${name}" in ${section.name}.` };
}

function getSubsectionActionName(action) {
  return cleanString(firstDefined(action.name, action.subsectionName, action.subsection));
}
function buildNewSubsection(action, name, settings, section) {
  const parentEntry = resolveParentSubsection(action, settings, section);
  const template = action.template && typeof action.template === "object" ? action.template : undefined;
  return {
    id: cleanString(firstDefined(action.id, action.subsectionId)) || `subsection-${uuid()}`,
    name,
    parentId: parentEntry?.subsection?.id || "",
    favorite: Boolean(action.favorite),
    template
  };
}

function appendSubsection(settings, sectionId, subsection) {
  settings.subsections[sectionId] = [
    ...(settings.subsections[sectionId] || []),
    subsection
  ];
}
function resolveParentSubsection(action, settings, section) {
  return resolveSubsection(
    {
      subsectionId: firstDefined(action.parentSubsectionId, action.parent_subsection_id),
      subsectionName: firstDefined(action.parentSubsection, action.parentSubsectionName)
    },
    settings,
    section
  );
}
function hasRequestedParent(action) {
  return Boolean(
    firstDefined(
      action.parentSubsectionId,
      action.parent_subsection_id,
      action.parentSubsection,
      action.parentSubsectionName
    )
  );
}

function updateSubsectionBooleanFields(subsection, action) {
  if (typeof action.favorite === "boolean") {
    subsection.favorite = action.favorite;
  }
  const schedulingDisabled = firstDefined(action.schedulingDisabled, action.scheduling_disabled);
  if (typeof schedulingDisabled === "boolean") {
    subsection.schedulingDisabled = schedulingDisabled;
  }
}

function resolveUpdatedSubsectionParentId(subsection, action, entry, context) {
  if (!hasRequestedParent(action)) {return { parentId: subsection.parentId, error: "" };}
  const parentEntry = resolveParentSubsection(action, context.settings, { id: entry.sectionId });
  if (!parentEntry || parentEntry.subsection.id === subsection.id) {
    return { parentId: subsection.parentId, error: "Could not resolve a valid parent subsection." };
  }
  return { parentId: parentEntry.subsection.id, error: "" };
}

async function applyUpdateSubsection(action, context) {
  const section = resolveSection(action, context.settings);
  const entry = resolveSubsection(action, context.settings, section);
  if (!entry) {
    return { skipped: "Could not find one matching subsection to update." };
  }
  const subsection = entry.subsection;
  const nextName = cleanString(action.name || action.newName || action.subsectionName || subsection.name);
  if (!nextName) {return { skipped: "Subsection name is required." };}
  const parentResult = resolveUpdatedSubsectionParentId(subsection, action, entry, context);
  if (parentResult.error) {return { skipped: parentResult.error };}
  capturePreviousSettings(context);
  subsection.name = nextName;
  updateSubsectionBooleanFields(subsection, action);
  subsection.parentId = parentResult.parentId;
  context.settingsChanged = true;
  return { applied: `Updated subsection "${nextName}".` };
}

function capturePreviousTask(context, task) {
  if (!task?.id || context.createdTaskIds.includes(task.id) || context.previousTasks.has(task.id)) {
    return;
  }
  context.previousTasks.set(task.id, cloneJson(task));
}

function capturePreviousSettings(context) {
  if (!context.previousSettings) {
    context.previousSettings = cloneJson(context.settings);
  }
}

async function applyOneAction(action, context) {
  const type = actionType(action);
  if (!SUPPORTED_ACTIONS.has(type)) {
    return { skipped: `Unsupported action "${type || "unknown"}".` };
  }
  const deleteHandlers = createCodexDeleteHandlers({
    capturePreviousSettings,
    capturePreviousTask,
    resolveSection,
    resolveSubsection,
    resolveTask
  });
  const handlers = {
    create_task: applyCreateTask,
    update_task: applyUpdateTask,
    create_section: applyCreateSection,
    update_section: applyUpdateSection,
    create_subsection: applyCreateSubsection,
    update_subsection: applyUpdateSubsection,
    ...deleteHandlers
  };
  return await handlers[type](action, context);
}

function normalizeActions(actions) {
  if (!Array.isArray(actions)) {return [];}
  return actions.filter((action) => action && typeof action === "object");
}

export async function applyCodexChatActions(actions = [], options = {}) {
  const normalizedActions = normalizeActions(actions);
  if (!normalizedActions.length) {
    return { applied: [], skipped: [] };
  }
  const context = createActionContext(options);
  const applied = [];
  const skipped = [];
  for (const action of normalizedActions) {
    const result = await applyOneAction(action, context);
    recordActionResult(result, applied, skipped);
  }
  await persistActionContext(context, applied);
  return buildActionSummary(applied, skipped, context);
}

function createActionContext(options = {}) {
  return {
    settings: ensureSettings(options.settings || state.settingsCache),
    tasks: Array.isArray(options.tasks) ? [...options.tasks] : [...(state.tasksCache || [])],
    deleteTaskFn: options.deleteTaskFn || deleteTask,
    saveTaskFn: options.saveTaskFn || saveTask,
    saveSettingsFn: options.saveSettingsFn || saveSettings,
    loadTasksFn: options.loadTasksFn || (() => Promise.resolve()),
    settingsChanged: false,
    createdTaskIds: [],
    previousTasks: new Map(),
    previousSettings: null,
    now: options.now || new Date()
  };
}

function recordActionResult(result, applied, skipped) {
  if (result.applied) {applied.push(result.applied);}
  if (result.skipped) {skipped.push(result.skipped);}
}
async function persistActionContext(context, applied) {
  if (context.settingsChanged) {
    state.settingsCache = context.settings;
    await context.saveSettingsFn(context.settings);
  }
  state.tasksCache = context.tasks;
  if (applied.length) {
    await context.loadTasksFn();
  }
}
function buildActionSummary(applied, skipped, context) {
  const summary = { applied, skipped };
  const undo = buildUndoPayload(context);
  if (undo) {
    summary.undo = undo;
  }
  return summary;
}
function buildUndoPayload(context) {
  const createdTaskIds = [...new Set(context.createdTaskIds)].filter(Boolean);
  const updatedTasks = [...context.previousTasks.values()];
  if (!createdTaskIds.length && !updatedTasks.length && !context.previousSettings) {
    return null;
  }
  return {
    createdTaskIds,
    updatedTasks,
    previousSettings: context.previousSettings
  };
}
