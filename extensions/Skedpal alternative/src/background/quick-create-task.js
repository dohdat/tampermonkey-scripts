import {
  DEFAULT_TASK_DURATION_MIN,
  DEFAULT_TASK_MIN_BLOCK_MIN,
  DEFAULT_TASK_PRIORITY,
  DEFAULT_TASK_REPEAT,
  REMINDER_CADENCE_REPEAT,
  REMINDER_REPEAT_MODE_LAST_REMINDER,
  SUBTASK_SCHEDULE_PARALLEL,
  SUBTASK_SCHEDULE_SEQUENTIAL,
  SUBTASK_SCHEDULE_SEQUENTIAL_SINGLE,
  TASK_SCHEDULE_GROUP_MODE_SAME_DAY,
  TASK_STATUS_UNSCHEDULED,
  TASK_TITLE_MAX_LENGTH,
  THREE,
  THIRTY_SIX,
  TWO
} from "../constants.js";
import { normalizeTaskCalendarPattern } from "../core/task-calendar-pattern.js";
import { applyTaskTemplateOrganizationDefaults } from "../core/task-template-organization.js";
import {
  getAllTasks,
  getAllTaskTemplates,
  getAllTimeMaps,
  getSettings,
  saveSettings,
  saveTask
} from "../data/db.js";
import {
  buildQuickCreateTemplateSubtasks,
  collapseQuickCreateTemplateSubtasks
} from "./quick-create-template.js";
import { mergeReminderEntries } from "../ui/tasks/task-reminders-helpers.js";
import { resolveSubsectionDeadline } from "../core/subsection-deadline.js";
import { SUBSECTION_DEADLINE_MODE_DATE } from "../core/constants.js";
import { getSubsectionReferenceLinks } from "../core/subsection-reference-links.js";
import { getJiraTaskDefaults } from "../core/jira-task-defaults.js";

const UNTITLED_TASK_TITLE = "Untitled task";
const DATE_ONLY_LENGTH = 10;
const URL_SCHEME_PATTERN = /^[a-z][a-z0-9+.-]*:\/\//i;

function uuid() {
  return globalThis.crypto?.randomUUID
    ? globalThis.crypto.randomUUID()
    : Math.random().toString(THIRTY_SIX).slice(TWO);
}

function getContainerKey(section = "", subsection = "") {
  return `${section || ""}__${subsection || ""}`;
}

function getNextOrder(section = "", subsection = "", tasks = []) {
  const key = getContainerKey(section, subsection);
  return (Array.isArray(tasks) ? tasks : []).reduce((max, task) => {
    if (getContainerKey(task?.section, task?.subsection) !== key) {return max;}
    const order = Number(task?.order);
    return Number.isFinite(order) ? Math.max(max, order) : max;
  }, 0) + 1;
}

function resolveDefaultSection(settings = {}) {
  const sections = Array.isArray(settings?.sections) ? settings.sections : [];
  const workSection = sections.find((section) => section?.name?.toLowerCase() === "work");
  return workSection?.id || sections[0]?.id || "";
}

function resolveDefaultTimeMapIds(settings = {}, timeMaps = [], template = null) {
  if (Array.isArray(template?.timeMapIds) && template.timeMapIds.length) {
    return [...template.timeMapIds];
  }
  const defaultId = settings?.defaultTimeMapId || "";
  if (!defaultId) {return [];}
  const timeMapIds = new Set((Array.isArray(timeMaps) ? timeMaps : []).map((timeMap) => timeMap?.id));
  return timeMapIds.has(defaultId) ? [defaultId] : [];
}

function normalizeTitle(title = "", link = "") {
  const sourceTitle = String(title || "").trim();
  const sourceLink = String(link || "").trim();
  const value = sourceTitle || sourceLink || UNTITLED_TASK_TITLE;
  return value.slice(0, TASK_TITLE_MAX_LENGTH);
}

function buildReferenceCandidates(value) {
  if (URL_SCHEME_PATTERN.test(value)) {
    return [value];
  }
  return [value, `https://${value}`];
}

function normalizeReferenceHost(rawHost = "") {
  const host = (rawHost || "").replace(/^www\./i, "").toLowerCase();
  if (host === "slack.com" || host.endsWith(".slack.com")) {
    return "slack.com";
  }
  return host;
}

function normalizeParsedReferenceUrl(url) {
  const host = normalizeReferenceHost(url.hostname || "");
  const path = (url.pathname || "").replace(/\/+$/u, "");
  const search = url.search || "";
  return `${host}${path === "/" ? "" : path}${search}`;
}

function parseReferenceCandidate(candidate) {
  try {
    return normalizeParsedReferenceUrl(new URL(candidate));
  } catch {
    return "";
  }
}

function parseReferenceLink(rawValue) {
  const value = String(rawValue || "").trim();
  if (!value) {return "";}
  const candidates = buildReferenceCandidates(value);
  for (const candidate of candidates) {
    const normalized = parseReferenceCandidate(candidate);
    if (normalized) {
      return normalized;
    }
  }
  return normalizeReferenceHost(value).replace(/\/+$/u, "").toLowerCase();
}

function hasReferenceMatch(targetValue, referenceValue) {
  if (!targetValue || !referenceValue) {return false;}
  if (targetValue === referenceValue) {return true;}
  if (!targetValue.startsWith(referenceValue)) {return false;}
  const boundary = targetValue.charAt(referenceValue.length);
  return boundary === "/" || boundary === "?" || boundary === "&" || boundary === "#";
}

function escapeReferencePattern(value = "") {
  return value.replace(/[|\\{}()[\]^$+?.]/gu, "\\$&");
}

function getWildcardReferenceMatchScore(targetValue, referenceValue) {
  if (!targetValue || !referenceValue.includes("*")) {return 0;}
  const pattern = `^${referenceValue.split("*").map(escapeReferencePattern).join(".*")}$`;
  return new RegExp(pattern, "u").test(targetValue)
    ? referenceValue.replace(/\*/gu, "").length
    : 0;
}

function getReferenceMatchScore(referenceLink, targetLink) {
  const targetValue = parseReferenceLink(targetLink);
  return getSubsectionReferenceLinks(referenceLink).reduce((bestScore, referenceLinkValue) => {
    const referenceValue = parseReferenceLink(referenceLinkValue);
    const wildcardScore = getWildcardReferenceMatchScore(targetValue, referenceValue);
    if (wildcardScore) {return Math.max(bestScore, wildcardScore);}
    if (!hasReferenceMatch(targetValue, referenceValue)) {return bestScore;}
    return Math.max(bestScore, referenceValue.length);
  }, 0);
}

function normalizeSubsectionTemplate(template = {}) {
  const safeTemplate = template || {};
  return {
    title: "",
    link: "",
    taskTemplateId: "",
    durationMin: DEFAULT_TASK_DURATION_MIN,
    minBlockMin: DEFAULT_TASK_MIN_BLOCK_MIN,
    priority: DEFAULT_TASK_PRIORITY,
    deadlineMode: SUBSECTION_DEADLINE_MODE_DATE,
    deadline: "",
    deadlineDays: "",
    startFrom: "",
    repeat: { ...DEFAULT_TASK_REPEAT },
    timeMapIds: [],
    availabilityRules: [],
    timeMapOverrides: {},
    scheduleGroupId: "",
    scheduleGroupName: "",
    scheduleGroupMode: "",
    subtaskScheduleMode: SUBTASK_SCHEDULE_PARALLEL,
    reminderDays: [],
    ...safeTemplate
  };
}

function getSubsectionsForSettings(settings = {}, section = {}) {
  const subsectionMap = settings?.subsections || {};
  let list = Array.isArray(subsectionMap[section.id]) ? subsectionMap[section.id] : [];
  if (!list.length && section.name && Array.isArray(subsectionMap[section.name])) {
    list = subsectionMap[section.name];
  }
  return list.map((subsection) => ({
    favorite: false,
    parentId: "",
    ...subsection,
    template: normalizeSubsectionTemplate(subsection?.template)
  }));
}

function findSubsectionMatchByReferenceLink(settings = {}, targetLink = "") {
  if (!parseReferenceLink(targetLink)) {return null;}
  const sections = Array.isArray(settings?.sections) ? settings.sections : [];
  let bestMatch = null;

  sections.forEach((section) => {
    const subsectionList = getSubsectionsForSettings(settings, section);
    const parentIds = new Set(
      subsectionList.map((subsection) => subsection.parentId || "").filter(Boolean)
    );
    subsectionList.forEach((subsection) => {
      if (parentIds.has(subsection.id)) {return;}
      const score = getReferenceMatchScore(subsection?.template?.link, targetLink);
      if (!score) {return;}
      if (!bestMatch || score > bestMatch.score) {
        bestMatch = {
          sectionId: section.id,
          subsectionId: subsection.id,
          template: subsection.template,
          score
        };
      }
    });
  });

  return bestMatch;
}

function toPositiveNumberOr(value, fallback) {
  const numberValue = Number(value);
  return Number.isFinite(numberValue) && numberValue > 0 ? numberValue : fallback;
}

function cloneArray(value) {
  return Array.isArray(value) ? value.map((entry) => ({ ...entry })) : [];
}

function normalizeTaskDate(value) {
  if (!value) {return null;}
  const dateOnly = String(value).slice(0, DATE_ONLY_LENGTH);
  const parts = dateOnly.split("-").map((part) => Number(part));
  if (parts.length !== THREE || parts.some((part) => !Number.isFinite(part))) {return null;}
  const [year, month, day] = parts;
  const localDate = new Date(year, month - 1, day, 0, 0, 0, 0);
  if (Number.isNaN(localDate.getTime())) {return null;}
  return localDate.toISOString();
}

function normalizeSubtaskScheduleMode(value) {
  return value === SUBTASK_SCHEDULE_SEQUENTIAL || value === SUBTASK_SCHEDULE_SEQUENTIAL_SINGLE
    ? value
    : SUBTASK_SCHEDULE_PARALLEL;
}

function mergeTemplateTitle(templateTitle = "", title = "") {
  const prefix = String(templateTitle || "").trim();
  const trimmedTitle = String(title || "").trim();
  if (!prefix) {return trimmedTitle;}
  if (!trimmedTitle) {return prefix;}
  if (trimmedTitle.toLowerCase().startsWith(prefix.toLowerCase())) {
    return trimmedTitle;
  }
  return `${prefix} ${trimmedTitle}`;
}

function resolveTemplateDefaults(settings, link) {
  const match = findSubsectionMatchByReferenceLink(settings, link);
  if (!match) {
    return {
      section: resolveDefaultSection(settings),
      subsection: "",
      template: null
    };
  }
  return {
    section: match.sectionId || resolveDefaultSection(settings),
    subsection: match.subsectionId || "",
    template: match.template || null
  };
}

function resolveDefaultTaskTemplate(settings, task, taskTemplates) {
  if (!task?.id || task.subtaskParentId) {return null;}
  const section = (Array.isArray(settings?.sections) ? settings.sections : [])
    .find((entry) => entry?.id === task.section) || { id: task.section || "" };
  const subsection = getSubsectionsForSettings(settings, section)
    .find((entry) => entry?.id === task.subsection);
  const taskTemplateId = subsection?.template?.taskTemplateId || "";
  if (!taskTemplateId) {return null;}
  return (Array.isArray(taskTemplates) ? taskTemplates : [])
    .find((template) => template?.id === taskTemplateId) || null;
}

function resolveTemplateScheduleGroup(template) {
  const scheduleGroupName = String(template?.scheduleGroupName || "").trim();
  return {
    scheduleGroupId: scheduleGroupName ? String(template?.scheduleGroupId || "").trim() : "",
    scheduleGroupName,
    scheduleGroupMode: scheduleGroupName
      ? String(template?.scheduleGroupMode || TASK_SCHEDULE_GROUP_MODE_SAME_DAY)
      : ""
  };
}

export function buildQuickCreateTask({
  title = "",
  link = "",
  tasks = [],
  settings = {},
  timeMaps = [],
  id = uuid(),
  now = new Date()
} = {}) {
  const { section, subsection, template } = resolveTemplateDefaults(settings, link);
  const jira = getJiraTaskDefaults(link);
  const repeat = template?.repeat ? { ...template.repeat } : { ...DEFAULT_TASK_REPEAT };
  const task = {
    id,
    title: normalizeTitle(mergeTemplateTitle(template?.title, title), link),
    createdAt: now.toISOString(),
    durationMin: toPositiveNumberOr(template?.durationMin, DEFAULT_TASK_DURATION_MIN),
    minBlockMin: toPositiveNumberOr(template?.minBlockMin, DEFAULT_TASK_MIN_BLOCK_MIN),
    priority: jira.priority ?? toPositiveNumberOr(template?.priority, DEFAULT_TASK_PRIORITY),
    deadline: normalizeTaskDate(jira.deadline ?? resolveSubsectionDeadline(template, now)),
    startFrom: normalizeTaskDate(jira.startFrom ?? template?.startFrom),
    subtaskParentId: null,
    link: String(link || "").trim(),
    notes: template?.notes || "",
    timeMapIds: resolveDefaultTimeMapIds(settings, timeMaps, template),
    zoneId: template?.zoneId || "",
    calendarPattern: normalizeTaskCalendarPattern(template?.calendarPattern),
    availabilityRules: cloneArray(template?.availabilityRules),
    timeMapOverrides: { ...(template?.timeMapOverrides || {}) },
    ...resolveTemplateScheduleGroup(template),
    section,
    subsection,
    order: getNextOrder(section, subsection, tasks),
    subtaskScheduleMode: normalizeSubtaskScheduleMode(template?.subtaskScheduleMode),
    repeat,
    streakEnabled: Boolean(template?.streakEnabled && repeat?.type !== DEFAULT_TASK_REPEAT.type),
    reminders: [],
    completed: false,
    completedAt: null,
    completedOccurrences: [],
    scheduleStatus: TASK_STATUS_UNSCHEDULED,
    scheduledStart: null,
    scheduledEnd: null,
    scheduledTimeMapId: null,
    scheduledInstances: [],
    repeatAnchor: null
  };
  return {
    ...task,
    reminders: mergeReminderEntries([], template?.reminderDays, now, {
      task,
      timeMaps,
      settings,
      cadence: REMINDER_CADENCE_REPEAT,
      repeatMode: REMINDER_REPEAT_MODE_LAST_REMINDER
    }).reminders
  };
}

export async function quickCreateTask(payload = {}, options = {}) {
  const getAllTasksFn = options.getAllTasksFn || getAllTasks;
  const getAllTimeMapsFn = options.getAllTimeMapsFn || getAllTimeMaps;
  const getSettingsFn = options.getSettingsFn || getSettings;
  const getAllTaskTemplatesFn = options.getAllTaskTemplatesFn || getAllTaskTemplates;
  const saveTaskFn = options.saveTaskFn || saveTask;
  const saveSettingsFn = options.saveSettingsFn || saveSettings;
  const [tasks, settings, timeMaps, taskTemplates] = await Promise.all([
    getAllTasksFn(),
    getSettingsFn(),
    getAllTimeMapsFn(),
    getAllTaskTemplatesFn()
  ]);
  const taskWithSubsectionDefaults = buildQuickCreateTask({
    ...payload,
    tasks,
    settings,
    timeMaps,
    now: options.now || new Date()
  });
  const taskTemplate = resolveDefaultTaskTemplate(settings, taskWithSubsectionDefaults, taskTemplates);
  const task = applyTaskTemplateOrganizationDefaults(taskWithSubsectionDefaults, taskTemplate);
  await saveTaskFn(task);
  const subtasks = buildQuickCreateTemplateSubtasks({
    task,
    tasks,
    taskTemplate,
    idFn: options.idFn || uuid
  });
  if (subtasks.length) {
    await Promise.all(subtasks.map((subtask) => saveTaskFn(subtask)));
    await collapseQuickCreateTemplateSubtasks(task, subtasks, settings, saveSettingsFn);
  }
  return task;
}
