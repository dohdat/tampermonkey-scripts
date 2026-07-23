import {
  UI_GLOBAL_SEARCH_FILTER_DEFS,
  UI_GLOBAL_SEARCH_SAVED_FILTER_LABEL_LIMIT,
  UI_GLOBAL_SEARCH_SUBSECTION_FILTER_SEPARATOR
} from "./constants.js";
import { state } from "./state/page-state.js";

function getGlobalSearchFilterValues(value) {
  return (Array.isArray(value) ? value : [value])
    .map((entry) => String(entry || "").trim())
    .filter(Boolean);
}

function getSectionLabel(sectionId = "") {
  const section = (Array.isArray(state.settingsCache?.sections) ? state.settingsCache.sections : [])
    .find((entry) => String(entry?.id || "") === String(sectionId || ""));
  return section?.name || "Untitled section";
}

export function getGlobalSearchSubsectionFilterParts(value = "") {
  const text = String(value || "").trim();
  const separatorIndex = text.indexOf(UI_GLOBAL_SEARCH_SUBSECTION_FILTER_SEPARATOR);
  return separatorIndex < 0
    ? { sectionId: "", subsectionId: text }
    : {
      sectionId: text.slice(0, separatorIndex),
      subsectionId: text.slice(separatorIndex + UI_GLOBAL_SEARCH_SUBSECTION_FILTER_SEPARATOR.length)
    };
}

export function getGlobalSearchSubsectionFilterValue(sectionId = "", subsectionId = "") {
  return `${sectionId}${UI_GLOBAL_SEARCH_SUBSECTION_FILTER_SEPARATOR}${subsectionId}`;
}

function getSectionOptions(definition) {
  return [
    { value: "", label: definition.label },
    ...(Array.isArray(state.settingsCache?.sections) ? state.settingsCache.sections : [])
      .map((section) => ({ value: String(section?.id || ""), label: section?.name || "Untitled section" }))
      .filter((option) => option.value)
  ];
}

function getTaskSubsectionFilterValues(filters = {}) {
  const values = new Set();
  const includeCompletedTasks = getGlobalSearchFilterValues(filters.completed).length > 0;
  (Array.isArray(state.tasksCache) ? state.tasksCache : []).forEach((task) => {
    const sectionId = String(task?.section || "");
    const subsectionId = String(task?.subsection || "");
    if (!sectionId || !subsectionId || task?.deleted || (task?.completed && !includeCompletedTasks)) {return;}
    values.add(getGlobalSearchSubsectionFilterValue(sectionId, subsectionId));
  });
  return values;
}

function getGlobalSearchSubsectionOptions(definition, filters = {}, { includeAllSubsections = false } = {}) {
  const selectedSections = getGlobalSearchFilterValues(filters.section);
  const sectionIds = includeAllSubsections && !selectedSections.length
    ? (Array.isArray(state.settingsCache?.sections) ? state.settingsCache.sections : []).map((section) => String(section?.id || ""))
    : selectedSections;
  const showSectionMeta = sectionIds.length > 1;
  const taskSubsectionValues = includeAllSubsections ? null : getTaskSubsectionFilterValues(filters);
  const options = sectionIds.flatMap((sectionId) => {
    const subsections = state.settingsCache?.subsections?.[sectionId] || [];
    return (Array.isArray(subsections) ? subsections : []).map((subsection) => ({
      value: getGlobalSearchSubsectionFilterValue(sectionId, subsection?.id || ""),
      label: subsection?.name || "Untitled subsection",
      meta: showSectionMeta ? getSectionLabel(sectionId) : ""
    }));
  }).filter((option) => option.value && (!taskSubsectionValues || taskSubsectionValues.has(option.value)));
  return [{ value: "", label: definition.label }, ...options];
}

function getTimeMapOptions(definition) {
  return [
    { value: "", label: definition.label },
    ...(Array.isArray(state.tasksTimeMapsCache) ? state.tasksTimeMapsCache : [])
      .map((timeMap) => ({ value: String(timeMap?.id || ""), label: timeMap?.name || "Untitled TimeMap" }))
      .filter((option) => option.value)
  ];
}

function getTaskBatchOptions(definition) {
  const batches = new Map();
  (Array.isArray(state.tasksCache) ? state.tasksCache : []).forEach((task) => {
    const value = String(task?.scheduleGroupId || "").trim();
    const label = String(task?.scheduleGroupName || "").trim() || value;
    if (value && !batches.has(value)) {
      batches.set(value, { value, label });
    }
  });
  return [{ value: "", label: definition.label }, ...[...batches.values()].sort((a, b) => a.label.localeCompare(b.label))];
}

function getZoneOptions(definition) {
  return [
    { value: "", label: definition.label },
    ...(Array.isArray(state.settingsCache?.zones) ? state.settingsCache.zones : [])
      .map((zone) => ({ value: String(zone?.id || ""), label: zone?.name || "Untitled zone" }))
      .filter((option) => option.value)
  ];
}

const GLOBAL_SEARCH_DYNAMIC_OPTION_GETTERS = Object.freeze({
  sections: getSectionOptions,
  subsections: getGlobalSearchSubsectionOptions,
  timeMaps: getTimeMapOptions,
  taskBatches: getTaskBatchOptions,
  zones: getZoneOptions
});

export function getDynamicGlobalSearchFilterOptions(definition, filters = {}, options = {}) {
  const getter = GLOBAL_SEARCH_DYNAMIC_OPTION_GETTERS[definition.dynamic];
  return getter ? getter(definition, filters, options) : definition.options || [{ value: "", label: definition.label }];
}

function getGlobalSearchFilterLabel(filterId = "", value = "", filters = {}) {
  if (filterId === "deadlineFrom" || filterId === "deadlineTo") {return "";}
  const definition = UI_GLOBAL_SEARCH_FILTER_DEFS.find((entry) => entry.id === filterId);
  if (!definition) {return "";}
  const option = getDynamicGlobalSearchFilterOptions(definition, filters, { includeAllSubsections: true })
    .find((entry) => String(entry.value || "") === String(value || ""));
  return option?.label || "";
}

function getGlobalSearchFilterLabels(filterId = "", value = "", filters = {}) {
  return getGlobalSearchFilterValues(value)
    .map((entry) => getGlobalSearchFilterLabel(filterId, entry, filters))
    .filter(Boolean);
}

export function getGlobalSearchSavedFilterName(filters = {}) {
  const labels = Object.entries(filters || {})
    .flatMap(([key, value]) => getGlobalSearchFilterLabels(key, value, filters));
  if (filters.deadlineFrom || filters.deadlineTo) {
    labels.push("Custom deadline");
  }
  if (!labels.length) {return "Saved filter";}
  const visibleLabels = labels.slice(0, UI_GLOBAL_SEARCH_SAVED_FILTER_LABEL_LIMIT);
  const remainingCount = labels.length - visibleLabels.length;
  return remainingCount > 0
    ? `${visibleLabels.join(" + ")} +${remainingCount}`
    : visibleLabels.join(" + ");
}
