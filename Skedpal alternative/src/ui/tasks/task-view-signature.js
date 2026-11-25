import { state } from "../state/page-state.js";

const viewObjectIds = new WeakMap();
let nextViewObjectId = 1;

function getObjectId(value) {
  if (!value || (typeof value !== "object" && typeof value !== "function")) {
    return String(value ?? "");
  }
  let objectId = viewObjectIds.get(value);
  if (!objectId) {
    objectId = nextViewObjectId++;
    viewObjectIds.set(value, objectId);
  }
  return String(objectId);
}

function serializeSet(set) {
  if (!(set instanceof Set) || set.size === 0) {
    return "0";
  }
  return `${set.size}:${[...set].map(String).sort().join(",")}`;
}

export function serializeZoomFilter(filter) {
  if (!filter) {return "";}
  return [
    filter.type || "",
    filter.sectionId || "",
    filter.subsectionId || "",
    filter.taskId || ""
  ].join("|");
}

export function buildTaskViewRenderSignature(
  tasks = state.tasksCache,
  timeMaps = state.tasksTimeMapsCache,
  options = {}
) {
  const zoomFilter = Object.prototype.hasOwnProperty.call(options, "zoomFilter")
    ? options.zoomFilter
    : state.zoomFilter;
  const sections = state.settingsCache?.sections || [];
  const subsections = state.settingsCache?.subsections || {};
  return [
    getObjectId(tasks),
    Array.isArray(tasks) ? tasks.length : 0,
    getObjectId(timeMaps),
    Array.isArray(timeMaps) ? timeMaps.length : 0,
    getObjectId(sections),
    Array.isArray(sections) ? sections.length : 0,
    getObjectId(subsections),
    subsections && typeof subsections === "object" ? Object.keys(subsections).length : 0,
    serializeZoomFilter(zoomFilter),
    serializeSet(state.collapsedSections),
    serializeSet(state.collapsedSubsections),
    serializeSet(state.collapsedTasks),
    serializeSet(state.expandedTaskDetails),
    state.tasksCalendarSplit ? "split" : "stacked"
  ].join("::");
}

export function markTasksViewNeedsRender(timeMaps = state.tasksTimeMapsCache) {
  const nextSignature = buildTaskViewRenderSignature(state.tasksCache, timeMaps);
  state.tasksViewPendingSignature = nextSignature;
  state.tasksViewNeedsRender = nextSignature !== state.tasksViewRenderSignature;
  return nextSignature;
}

export function syncRenderedTasksViewSignature(
  tasks = state.tasksCache,
  timeMaps = state.tasksTimeMapsCache
) {
  const renderSignature = buildTaskViewRenderSignature(tasks, timeMaps);
  state.tasksViewRenderSignature = renderSignature;
  state.tasksViewPendingSignature = renderSignature;
  state.tasksViewNeedsRender = false;
  return renderSignature;
}
