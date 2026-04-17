import {
  REPORT_SECTION_OPTIONS,
  SETTINGS_SECTION_OPTIONS,
  UI_GLOBAL_SEARCH_GROUP_ORDER,
  UI_GLOBAL_SEARCH_RESULT_LIMIT,
  UI_GLOBAL_SEARCH_SUGGESTION_LIMIT,
  calendarIconSvg,
  homeIconSvg,
  plusIconSvg,
  searchIconSvg,
  sparklesIconSvg
} from "./constants.js";
import { state } from "./state/page-state.js";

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
  colors: "colors appearance backgrounds styling theme",
  timemaps: "timemaps availability schedule windows calendar blocks",
  calendar: "calendar google sync calendars integration",
  backup: "backup export import restore recovery data",
  reschedule: "reschedule horizon scheduler auto reschedule"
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

function buildGlobalSearchEntry({
  id,
  kind,
  group,
  title,
  subtitle = "",
  iconSvg = searchIconSvg,
  keywords = "",
  weight = 0,
  payload = {}
}) {
  const titleText = String(title || "").trim() || "Untitled";
  const subtitleText = String(subtitle || "").trim();
  const keywordText = Array.isArray(keywords) ? keywords.join(" ") : String(keywords || "");
  const searchText = normalizeGlobalSearchText(`${titleText} ${subtitleText} ${group} ${keywordText}`);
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
      title: "New template",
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
      title: "New TimeMap",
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
      title: "Go to Report",
      subtitle: "Review missed work, repeats, and reminders",
      iconSvg: sparklesIconSvg,
      keywords: "report analytics timemaps repeats reminders navigation",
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
      group: "Reports",
      title: option.label,
      subtitle: "Report section",
      keywords: `${option.label} report analytics`,
      weight: SEARCH_WEIGHT_BASE.report - index,
      payload: { sectionId: option.id }
    })
  );
}

function buildTaskEntries(tasks = [], settings = {}) {
  const sectionNames = getSectionNameMap(settings);
  return (Array.isArray(tasks) ? tasks : [])
    .filter((task) => task && !task.deleted && !task.completed)
    .map((task) => buildTaskEntry(task, settings, sectionNames));
}

function resolveTaskSectionLabel(task, sectionNames) {
  if (!task.section) {return "No section";}
  return sectionNames.get(task.section) || "Untitled section";
}

function resolveTaskLocation(sectionLabel, subsectionLabel) {
  return subsectionLabel ? `${sectionLabel} / ${subsectionLabel}` : sectionLabel;
}

function buildTaskEntry(task, settings, sectionNames) {
  const sectionLabel = resolveTaskSectionLabel(task, sectionNames);
  const subsectionLabel = getSubsectionName(settings, task.section || "", task.subsection || "");
  const location = resolveTaskLocation(sectionLabel, subsectionLabel);
  const priority = Number(task.priority) || 0;
  return buildGlobalSearchEntry({
    id: `task:${task.id}`,
    kind: "task",
    group: "Tasks",
    title: task.title || "Untitled task",
    subtitle: location,
    keywords: [task.link || "", sectionLabel, subsectionLabel, `priority ${priority}`],
    weight: SEARCH_WEIGHT_BASE.task + priority,
    payload: {
      taskId: task.id,
      sectionId: task.section || "",
      subsectionId: task.subsection || ""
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
    ...buildTaskEntries(tasks, settings),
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

function getGlobalSearchEntryScore(entry, normalizedQuery, tokens) {
  if (!normalizedQuery) {return entry.weight;}
  const searchText = entry.searchText;
  if (!tokens.every((token) => searchText.includes(token))) {
    return Number.NEGATIVE_INFINITY;
  }
  const titleText = entry.titleSearchText;
  const queryPrefixBonus = searchText.startsWith(normalizedQuery)
    ? SEARCH_SCORE_BONUS.queryPrefix
    : 0;
  return entry.weight + getExactMatchBonus(titleText, normalizedQuery) + queryPrefixBonus +
    tokens.reduce((total, token) => total + getTokenMatchBonus(titleText, token), 0);
}

export function filterGlobalSearchEntries(
  entries = [],
  query = "",
  limit = UI_GLOBAL_SEARCH_RESULT_LIMIT
) {
  const normalizedQuery = normalizeGlobalSearchText(query);
  const tokens = getGlobalSearchTokens(normalizedQuery);
  const resultLimit = normalizedQuery
    ? limit
    : Math.min(limit, UI_GLOBAL_SEARCH_SUGGESTION_LIMIT);
  return [...entries]
    .map((entry, index) => ({
      entry,
      index,
      score: getGlobalSearchEntryScore(entry, normalizedQuery, tokens)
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
