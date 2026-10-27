import {
  REPORT_SECTION_OPTIONS,
  SETTINGS_SECTION_OPTIONS,
  SUBSECTION_HOLD_UNTIL_RELEASE,
  TASK_REPEAT_NONE,
  TIME_MAP_RULE_MODE_FALLBACK,
  UI_GLOBAL_SEARCH_GROUP_ORDER,
  UI_GLOBAL_SEARCH_RESULT_LIMIT,
  UI_GLOBAL_SEARCH_SUGGESTION_LIMIT,
  calendarIconSvg,
  homeIconSvg,
  plusIconSvg,
  searchIconSvg,
  sparklesIconSvg
} from "./constants.js";
import {
  hasActiveGlobalSearchFilters,
  matchesGlobalSearchTaskFilters
} from "./global-search-task-filters.js";
import { state } from "./state/page-state.js";
import { hasAnyTaskTimeMapOverride } from "./tasks/task-timemap-overrides-state.js";
import { getTaskLinkCount } from "./tasks/task-links.js";
import { buildFirstOccurrenceOutOfRangeMap } from "./tasks/tasks-render-helpers.js";
import { isStartFromNotToday, normalizeSubtaskScheduleMode, normalizeTimeMap } from "./utils.js";
import { buildSchedulingOnHoldTaskInfoMap } from "../core/scheduler/subsection-scheduling-utils.js";

const SEARCH_WEIGHT_BASE = Object.freeze({
  command: 960,
  navigation: 920,
  settings: 880,
  report: 860,
  template: 780,
  timeMap: 770,
  section: 760,
  subsection: 740,
  task: 700
});

const SEARCH_SCORE_BONUS = Object.freeze({
  exactTitle: 520,
  titlePrefix: 320,
  titleContains: 180,
  queryPrefix: 110,
  tokenTitlePrefix: 60,
  tokenTitleContains: 35,
  tokenFallback: 12
});
const SEARCH_WEIGHT_TOP_BOOST = 30;
const SEARCH_WEIGHT_PRIMARY_BOOST = 20;
const SEARCH_WEIGHT_SECONDARY_BOOST = 10;

const SETTINGS_KEYWORDS = Object.freeze({
  sections: "sections projects categories organization grouping",
  templates: "templates presets reusable task templates",
  timemaps: "timemaps availability schedule windows calendar blocks",
  general: "general colors appearance backgrounds styling theme calendar google sync backup export import restore recovery data reschedule horizon scheduler auto reschedule"
});

export function normalizeGlobalSearchText(value = "") {
  return String(value)
    .toLowerCase()
    .trim()
    .replace(/\s+/g, " ");
}

function getGlobalSearchTokens(query = "") {
  const normalized = normalizeGlobalSearchText(query);
  return normalized ? normalized.split(" ").filter(Boolean) : [];
}

function parseGlobalSearchQuery(query = "") {
  const tokens = getGlobalSearchTokens(query);
  const positiveTokens = [], negativeTokens = [];
  for (let index = 0; index < tokens.length; index += 1) {
    const token = tokens[index], nextToken = tokens[index + 1];
    if (token === "not" && nextToken) {
      negativeTokens.push(nextToken); index += 1; continue;
    }
    positiveTokens.push(token);
  }
  return { normalizedQuery: positiveTokens.join(" "), positiveTokens, negativeTokens, hasQuery: tokens.length > 0 };
}

function buildGlobalSearchEntry({
  id,
  kind,
  group,
  title,
  subtitle = "",
  iconSvg = searchIconSvg,
  keywords = "",
  queryText = "",
  weight = 0,
  payload = {}
}) {
  const titleText = String(title || "").trim() || "Untitled";
  const subtitleText = String(subtitle || "").trim();
  const keywordText = Array.isArray(keywords) ? keywords.join(" ") : String(keywords || "");
  const searchText = normalizeGlobalSearchText(`${titleText} ${subtitleText} ${group} ${keywordText}`);
  const queryTextValue = Array.isArray(queryText) ? queryText.join(" ") : String(queryText || "");
  return {
    id,
    kind,
    group,
    title: titleText,
    subtitle: subtitleText,
    iconSvg,
    weight,
    payload,
    searchText,
    querySearchText: queryTextValue ? normalizeGlobalSearchText(`${titleText} ${queryTextValue}`) : searchText,
    titleSearchText: normalizeGlobalSearchText(titleText)
  };
}

function getSectionNameMap(settings = {}) {
  return new Map(
    (Array.isArray(settings.sections) ? settings.sections : []).map((section) => [
      section.id,
      section.name || "Untitled section"
    ])
  );
}

function getSubsectionName(settings = {}, sectionId = "", subsectionId = "") {
  if (!subsectionId) {return "";}
  const list = settings?.subsections?.[sectionId] || [];
  return list.find((subsection) => subsection.id === subsectionId)?.name || "Untitled subsection";
}

function buildCommandEntries() {
  return [
    buildGlobalSearchEntry({
      id: "command:reschedule",
      kind: "command",
      group: "Commands",
      title: "Reschedule",
      subtitle: "Run the scheduler now",
      iconSvg: calendarIconSvg,
      keywords: "reschedule schedule scheduler run now refresh planning command",
      weight: SEARCH_WEIGHT_BASE.command + SEARCH_WEIGHT_TOP_BOOST,
      payload: { commandId: "reschedule" }
    }),
    buildGlobalSearchEntry({
      id: "command:new-task",
      kind: "command",
      group: "Commands",
      title: "Add task",
      subtitle: "Create a new task",
      iconSvg: plusIconSvg,
      keywords: "new task create add todo command",
      weight: SEARCH_WEIGHT_BASE.command + SEARCH_WEIGHT_PRIMARY_BOOST,
      payload: { commandId: "new-task" }
    }),
    buildGlobalSearchEntry({
      id: "command:new-template",
      kind: "command",
      group: "Commands",
      title: "Create template",
      subtitle: "Create a reusable task template",
      iconSvg: sparklesIconSvg,
      keywords: "new template task template preset command",
      weight: SEARCH_WEIGHT_BASE.command + SEARCH_WEIGHT_SECONDARY_BOOST,
      payload: { commandId: "new-template" }
    }),
    buildGlobalSearchEntry({
      id: "command:new-timemap",
      kind: "command",
      group: "Commands",
      title: "Create TimeMap",
      subtitle: "Create a new availability map",
      iconSvg: calendarIconSvg,
      keywords: "new timemap availability schedule command",
      weight: SEARCH_WEIGHT_BASE.command,
      payload: { commandId: "new-timemap" }
    })
  ];
}

function buildNavigationEntries() {
  return [
    buildGlobalSearchEntry({
      id: "view:tasks",
      kind: "view",
      group: "Navigation",
      title: "Go to Tasks",
      subtitle: "Return to the main task list",
      iconSvg: homeIconSvg,
      keywords: "home tasks list inbox navigation",
      weight: SEARCH_WEIGHT_BASE.navigation + SEARCH_WEIGHT_PRIMARY_BOOST,
      payload: { viewId: "tasks" }
    }),
    buildGlobalSearchEntry({
      id: "view:calendar",
      kind: "view",
      group: "Navigation",
      title: "Go to Calendar",
      subtitle: "Open your scheduled timeline",
      iconSvg: calendarIconSvg,
      keywords: "calendar schedule timeline navigation",
      weight: SEARCH_WEIGHT_BASE.navigation + SEARCH_WEIGHT_SECONDARY_BOOST,
      payload: { viewId: "calendar" }
    }),
    buildGlobalSearchEntry({
      id: "view:report",
      kind: "view",
      group: "Navigation",
      title: "Go to Organization",
      subtitle: "Manage TimeMaps, zones, task batches, repeats, and reminders",
      iconSvg: sparklesIconSvg,
      keywords: "organization report analytics timemaps zones task batches repeats reminders navigation",
      weight: SEARCH_WEIGHT_BASE.navigation,
      payload: { viewId: "report" }
    }),
    buildGlobalSearchEntry({
      id: "view:settings",
      kind: "view",
      group: "Navigation",
      title: "Go to Settings",
      subtitle: "Open app configuration",
      keywords: "settings preferences configuration navigation",
      weight: SEARCH_WEIGHT_BASE.navigation - SEARCH_WEIGHT_SECONDARY_BOOST,
      payload: { viewId: "settings" }
    })
  ];
}

function buildSettingsEntries() {
  return SETTINGS_SECTION_OPTIONS.map((option, index) =>
    buildGlobalSearchEntry({
      id: `settings:${option.id}`,
      kind: "settings-section",
      group: "Settings",
      title: option.label,
      subtitle: "Settings section",
      keywords: SETTINGS_KEYWORDS[option.id] || option.label,
      weight: SEARCH_WEIGHT_BASE.settings - index,
      payload: { sectionId: option.id }
    })
  );
}

function buildReportEntries() {
  return REPORT_SECTION_OPTIONS.map((option, index) =>
    buildGlobalSearchEntry({
      id: `report:${option.id}`,
      kind: "report-section",
      group: "Organization",
      title: option.label,
      subtitle: "Organization section",
      keywords: `${option.label} organization report analytics`,
      weight: SEARCH_WEIGHT_BASE.report - index,
      payload: { sectionId: option.id }
    })
  );
}

const DATE_ONLY_VALUE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

function formatGlobalSearchTaskHoldLabel(holdUntil = "") {
  if (holdUntil === SUBSECTION_HOLD_UNTIL_RELEASE) {return "On hold until release";}
  if (DATE_ONLY_VALUE_PATTERN.test(holdUntil)) {return `On hold until ${holdUntil}`;}
  const date = new Date(holdUntil);
  if (!Number.isNaN(date.getTime())) {
    return `On hold until ${date.toLocaleDateString(undefined, {
      month: "short",
      day: "numeric"
    })}`;
  }
  return holdUntil ? `On hold until ${holdUntil}` : "";
}

function buildGlobalSearchTaskHoldKeywords(holdInfo) {
  const holdLabel = formatGlobalSearchTaskHoldLabel(holdInfo?.holdUntil || "");
  return holdLabel ? `${holdLabel} on hold hold paused scheduling paused` : "";
}

function getTaskDurationMin(task) {
  const minutes = Number(task?.durationMin);
  return Number.isFinite(minutes) && minutes > 0 ? minutes : 0;
}

function getTaskMinBlockMin(task) {
  const minutes = Number(task?.minBlockMin);
  return Number.isFinite(minutes) && minutes > 0 ? minutes : 0;
}

function getTaskTimeMapIds(task) { return Array.isArray(task?.timeMapIds) ? task.timeMapIds.map((id) => String(id || "")).filter(Boolean) : []; }
function hasFallbackTimeMapRule(rules = []) { return Array.isArray(rules) && rules.some((rule) => rule?.mode === TIME_MAP_RULE_MODE_FALLBACK); }

function buildFallbackTimeMapIdSet(timeMaps = []) {
  return (Array.isArray(timeMaps) ? timeMaps : []).reduce((ids, timeMap) => {
    const timeMapId = String(timeMap?.id || "").trim();
    if (!timeMapId) {return ids;}
    if (hasFallbackTimeMapRule(normalizeTimeMap(timeMap).rules)) {ids.add(timeMapId);}
    return ids;
  }, new Set());
}

function addTaskFallbackOverrideTimeMapIds(ids, overrides = {}) {
  if (!overrides || typeof overrides !== "object" || Array.isArray(overrides)) {return ids;}
  Object.entries(overrides).forEach(([timeMapId, override]) => {
    const normalizedTimeMapId = String(timeMapId || "").trim();
    if (normalizedTimeMapId && hasFallbackTimeMapRule(override?.rules)) {ids.add(normalizedTimeMapId);}
  });
  return ids;
}

function doesTaskUseFallbackTimeMap(task, fallbackTimeMapIds = new Set()) {
  const ids = addTaskFallbackOverrideTimeMapIds(new Set(fallbackTimeMapIds), task?.timeMapOverrides);
  const instances = Array.isArray(task?.scheduledInstances) ? task.scheduledInstances : [];
  const scheduledTimeMapIds = [task?.scheduledTimeMapId, ...instances.map((instance) => instance?.timeMapId)]
    .map((id) => String(id || "").trim())
    .filter(Boolean);
  return scheduledTimeMapIds.some((id) => ids.has(id)) ||
    instances.some((instance) => instance?.timeMapMode === TIME_MAP_RULE_MODE_FALLBACK);
}

function hasTaskSchedule(task) {
  return Boolean(
    task?.scheduledStart ||
    (Array.isArray(task?.scheduledInstances) && task.scheduledInstances.length > 0)
  );
}

function hasTaskTemplate(task) {
  return Boolean(String(task?.templateId || task?.sourceTemplateId || "").trim());
}

function hasTaskAttachments(task) {
  return Array.isArray(task?.imageIds) && task.imageIds.some((id) => String(id || "").trim());
}

function hasTaskReminders(task) {
  return Array.isArray(task?.reminders) && task.reminders.some((entry) => entry && !entry.dismissedAt);
}

function hasTaskNotes(task) {
  return Boolean(
    String(task?.notes || "")
      .replace(/<[^>]*>/g, " ")
      .replace(/&nbsp;/gi, " ")
      .trim()
  );
}

function hasTaskLinks(task) {
  return getTaskLinkCount(task) > 0;
}

function isTaskRecurring(task) {
  return Boolean(task?.repeat?.type && task.repeat.type !== TASK_REPEAT_NONE);
}

function doesTaskStartInFuture(task) {
  return isStartFromNotToday(task?.startFrom, new Date());
}

function resolveTaskSubtitle(location, holdInfo) {
  const holdLabel = formatGlobalSearchTaskHoldLabel(holdInfo?.holdUntil || "");
  return holdLabel ? `${location} · ${holdLabel}` : location;
}

function getTaskHoldLabel(holdInfo) {
  return formatGlobalSearchTaskHoldLabel(holdInfo?.holdUntil || "");
}

function buildTaskEntries(tasks = [], settings = {}, timeMaps = []) {
  const taskList = Array.isArray(tasks) ? tasks : [];
  const sectionNames = getSectionNameMap(settings);
  const onHoldTaskInfoById = buildSchedulingOnHoldTaskInfoMap(taskList, settings);
  const context = { fallbackTimeMapIds: buildFallbackTimeMapIdSet(timeMaps), outOfRangeById: buildFirstOccurrenceOutOfRangeMap(taskList, settings) };
  return taskList.filter((task) => task && !task.deleted).map((task) => buildTaskEntry(task, settings, sectionNames, onHoldTaskInfoById.get(task.id), context));
}

function resolveTaskSectionLabel(task, sectionNames) {
  if (!task.section) {return "No section";}
  return sectionNames.get(task.section) || "Untitled section";
}

function resolveTaskLocation(sectionLabel, subsectionLabel) {
  return subsectionLabel ? `${sectionLabel} / ${subsectionLabel}` : sectionLabel;
}

function getTaskCompletedAt(task) {
  return typeof task?.completedAt === "string" ? task.completedAt : "";
}

function getTaskScheduleGroupId(task) {
  return String(task?.scheduleGroupId || "").trim();
}

function getTaskZoneId(task) {
  return String(task?.zoneId || "").trim();
}

function getTaskSubtaskParentId(task) { return String(task?.subtaskParentId || "").trim(); }

function buildTaskEntry(task, settings, sectionNames, holdInfo = null, context = {}) {
  const sectionLabel = resolveTaskSectionLabel(task, sectionNames);
  const subsectionLabel = getSubsectionName(settings, task.section || "", task.subsection || "");
  const location = resolveTaskLocation(sectionLabel, subsectionLabel);
  const priority = Number(task.priority) || 0;
  const holdLabel = getTaskHoldLabel(holdInfo);
  const holdKeywords = buildGlobalSearchTaskHoldKeywords(holdInfo);
  return buildGlobalSearchEntry({
    id: `task:${task.id}`,
    kind: "task",
    group: "Tasks",
    title: task.title || "Untitled task",
    subtitle: resolveTaskSubtitle(location, holdInfo),
    keywords: [task.link || "", sectionLabel, subsectionLabel, `priority ${priority}`, holdKeywords],
    queryText: [task.link || "", holdKeywords],
    weight: SEARCH_WEIGHT_BASE.task + priority,
    payload: {
      taskId: task.id,
      sectionId: task.section || "",
      subsectionId: task.subsection || "",
      priority,
      durationMin: getTaskDurationMin(task),
      minBlockMin: getTaskMinBlockMin(task),
      deadline: task.deadline || "",
      completed: Boolean(task.completed),
      completedAt: getTaskCompletedAt(task),
      timeMapIds: getTaskTimeMapIds(task),
      taskBatchId: getTaskScheduleGroupId(task),
      zoneId: getTaskZoneId(task),
      scheduled: hasTaskSchedule(task),
      hasTemplate: hasTaskTemplate(task),
      hasAttachments: hasTaskAttachments(task),
      hasReminders: hasTaskReminders(task),
      hasNotes: hasTaskNotes(task),
      hasLinks: hasTaskLinks(task),
      hasTimeMapOverrides: hasAnyTaskTimeMapOverride(task.timeMapOverrides),
      usesFallbackTimeMap: doesTaskUseFallbackTimeMap(task, context.fallbackTimeMapIds),
      outsideSchedulingHorizon: Boolean(context.outOfRangeById?.get(task.id)),
      recurring: isTaskRecurring(task),
      skipMissedRepeatAlerts: Boolean(task.suppressMissedRepeatNotifications),
      startsInFuture: doesTaskStartInFuture(task),
      subtaskParentId: getTaskSubtaskParentId(task),
      subtaskScheduleMode: normalizeSubtaskScheduleMode(task.subtaskScheduleMode),
      holdLabel
    }
  });
}

function buildSectionEntries(settings = {}) {
  const sections = Array.isArray(settings.sections) ? settings.sections : [];
  const entries = [];
  sections.forEach((section, index) => {
    const sectionLabel = section?.name || "Untitled section";
    entries.push(
      buildGlobalSearchEntry({
        id: `section:${section.id || index}`,
        kind: "section",
        group: "Sections",
        title: sectionLabel,
        subtitle: "Section",
        keywords: "section project category",
        weight: SEARCH_WEIGHT_BASE.section - index,
        payload: { sectionId: section.id || "" }
      })
    );
    const subsections = settings?.subsections?.[section.id] || [];
    subsections.forEach((subsection, subsectionIndex) => {
      entries.push(
        buildGlobalSearchEntry({
          id: `subsection:${section.id || index}:${subsection.id || subsectionIndex}`,
          kind: "subsection",
          group: "Sections",
          title: subsection?.name || "Untitled subsection",
          subtitle: `${sectionLabel} subsection`,
          keywords: `${sectionLabel} subsection`,
          weight: SEARCH_WEIGHT_BASE.subsection - subsectionIndex,
          payload: {
            sectionId: section.id || "",
            subsectionId: subsection.id || ""
          }
        })
      );
    });
  });
  return entries;
}

function buildTemplateEntries(templates = []) {
  return (Array.isArray(templates) ? templates : []).map((template, index) => {
    const subtaskTitles = (template?.subtasks || [])
      .map((subtask) => subtask?.title || "")
      .filter(Boolean);
    const subtaskCount = Array.isArray(template?.subtasks) ? template.subtasks.length : 0;
    return buildGlobalSearchEntry({
      id: `template:${template.id || index}`,
      kind: "template",
      group: "Templates",
      title: template?.title || "Untitled template",
      subtitle: subtaskCount > 0
        ? `${subtaskCount} ${subtaskCount === 1 ? "subtask" : "subtasks"}`
        : "Template",
      keywords: subtaskTitles,
      weight: SEARCH_WEIGHT_BASE.template - index,
      payload: { templateId: template.id || "" }
    });
  });
}

function buildTimeMapEntries(timeMaps = []) {
  return (Array.isArray(timeMaps) ? timeMaps : []).map((timeMap, index) =>
    buildGlobalSearchEntry({
      id: `timemap:${timeMap.id || index}`,
      kind: "timemap",
      group: "TimeMaps",
      title: timeMap?.name || "Untitled TimeMap",
      subtitle: "Availability map",
      keywords: `${timeMap?.name || ""} calendar availability`,
      iconSvg: calendarIconSvg,
      weight: SEARCH_WEIGHT_BASE.timeMap - index,
      payload: { timeMapId: timeMap.id || "" }
    })
  );
}

export function buildGlobalSearchEntries({
  tasks = state.tasksCache,
  templates = state.taskTemplatesCache,
  settings = state.settingsCache,
  timeMaps = state.tasksTimeMapsCache
} = {}) {
  return [
    ...buildCommandEntries(),
    ...buildNavigationEntries(),
    ...buildTaskEntries(tasks, settings, timeMaps),
    ...buildSectionEntries(settings),
    ...buildTemplateEntries(templates),
    ...buildTimeMapEntries(timeMaps),
    ...buildSettingsEntries(),
    ...buildReportEntries()
  ];
}

export function invalidateGlobalSearchEntriesCache() {
  state.globalSearchEntriesCache = null;
}

export function getCachedGlobalSearchEntries({
  tasks = state.tasksCache,
  templates = state.taskTemplatesCache,
  settings = state.settingsCache,
  timeMaps = state.tasksTimeMapsCache
} = {}) {
  const cached = state.globalSearchEntriesCache;
  if (
    cached?.entries &&
    cached.tasks === tasks &&
    cached.templates === templates &&
    cached.settings === settings &&
    cached.timeMaps === timeMaps
  ) {
    return cached.entries;
  }
  const entries = buildGlobalSearchEntries({ tasks, templates, settings, timeMaps });
  state.globalSearchEntriesCache = {
    entries,
    tasks,
    templates,
    settings,
    timeMaps
  };
  return entries;
}

function getExactMatchBonus(titleText, normalizedQuery) {
  if (titleText === normalizedQuery) {return SEARCH_SCORE_BONUS.exactTitle;}
  if (titleText.startsWith(normalizedQuery)) {return SEARCH_SCORE_BONUS.titlePrefix;}
  if (titleText.includes(normalizedQuery)) {return SEARCH_SCORE_BONUS.titleContains;}
  return 0;
}

function getTokenMatchBonus(titleText, token) {
  if (titleText.startsWith(token)) {return SEARCH_SCORE_BONUS.tokenTitlePrefix;}
  if (titleText.includes(token)) {return SEARCH_SCORE_BONUS.tokenTitleContains;}
  return SEARCH_SCORE_BONUS.tokenFallback;
}

function getGlobalSearchEntryScore(entry, queryParts) {
  const {
    normalizedQuery,
    positiveTokens,
    negativeTokens
  } = queryParts;
  const searchText = entry.querySearchText || entry.searchText;
  if (negativeTokens.some((token) => searchText.includes(token))) {
    return Number.NEGATIVE_INFINITY;
  }
  if (!normalizedQuery) {return entry.weight;}
  if (!positiveTokens.every((token) => searchText.includes(token))) {
    return Number.NEGATIVE_INFINITY;
  }
  const titleText = entry.titleSearchText;
  const queryPrefixBonus = searchText.startsWith(normalizedQuery)
    ? SEARCH_SCORE_BONUS.queryPrefix
    : 0;
  return entry.weight + getExactMatchBonus(titleText, normalizedQuery) + queryPrefixBonus +
    positiveTokens.reduce((total, token) => total + getTokenMatchBonus(titleText, token), 0);
}

function getGlobalSearchResultLimit(normalizedQuery, hasActiveFilters, limit) {
  if (hasActiveFilters) {return Number.POSITIVE_INFINITY;}
  if (normalizedQuery) {return limit;}
  return Math.min(limit, UI_GLOBAL_SEARCH_SUGGESTION_LIMIT);
}

export function filterGlobalSearchEntries(
  entries = [],
  query = "",
  limit = UI_GLOBAL_SEARCH_RESULT_LIMIT,
  filters = {}
) {
  const queryParts = parseGlobalSearchQuery(query);
  const hasActiveFilters = hasActiveGlobalSearchFilters(filters);
  const searchableEntries = entries.filter((entry) => {
    if (entry?.kind === "search-filter" && (queryParts.hasQuery || hasActiveFilters)) {return false;}
    return matchesGlobalSearchTaskFilters(entry, filters);
  });
  const resultLimit = getGlobalSearchResultLimit(queryParts.hasQuery, hasActiveFilters, limit);
  return [...searchableEntries]
    .map((entry, index) => ({
      entry,
      index,
      score: getGlobalSearchEntryScore(entry, queryParts)
    }))
    .filter((item) => Number.isFinite(item.score))
    .sort((a, b) => {
      if (b.score !== a.score) {return b.score - a.score;}
      return a.index - b.index;
    })
    .slice(0, resultLimit)
    .map((item) => item.entry);
}

export function groupGlobalSearchEntries(entries = []) {
  const grouped = new Map();
  entries.forEach((entry) => {
    if (!grouped.has(entry.group)) {
      grouped.set(entry.group, []);
    }
    grouped.get(entry.group).push(entry);
  });
  return UI_GLOBAL_SEARCH_GROUP_ORDER
    .map((group) => ({ group, entries: grouped.get(group) || [] }))
    .filter((item) => item.entries.length > 0);
}
