import { normalizeTimeMap, getSubsectionDescendantIds } from "../utils.js";
import { state } from "../state/page-state.js";
import { buildSequentialFutureBlockedReasonMap } from "../report-sequential.js";
import { getMissedTaskRows } from "../report.js";
import { buildRenderSectionsList, buildSectionNameLookup, buildSubsectionNameLookup, getSectionNameFromLookup, getSubsectionNameFromLookup, buildTaskSectionIndex } from "./task-render-indexes.js";
import {
  buildParentMap,
  buildTaskDepthGetter,
  buildCollapsedAncestorChecker,
  buildChildrenByParent,
  buildDurationCalculator,
  buildFirstOccurrenceOutOfRangeMap,
  buildFirstOccurrenceUnscheduledMaps
} from "./tasks-render-helpers.js";
import { buildSchedulingOnHoldTaskInfoMap } from "../../core/scheduler/subsection-scheduling-utils.js";

function buildZoomTaskIds(baseTasks) {
  if (state.zoomFilter?.type !== "task") {return null;}
  const ids = new Set([state.zoomFilter.taskId]);
  const stack = [state.zoomFilter.taskId];
  const childrenByParent = baseTasks.reduce((map, task) => {
    if (!task.subtaskParentId) {return map;}
    if (!map.has(task.subtaskParentId)) {map.set(task.subtaskParentId, []);}
    map.get(task.subtaskParentId).push(task.id);
    return map;
  }, new Map());
  while (stack.length) {
    const children = childrenByParent.get(stack.pop()) || [];
    children.forEach((childId) => {
      if (ids.has(childId)) {return;}
      ids.add(childId);
      stack.push(childId);
    });
  }
  return ids;
}

function filterTasksByZoom(baseTasks) {
  const visible = baseTasks;
  if (state.zoomFilter?.type === "section") {
    return visible.filter((t) => (t.section || "") === (state.zoomFilter.sectionId || ""));
  }
  if (state.zoomFilter?.type === "subsection") {
    const sectionId = state.zoomFilter.sectionId || "";
    const subsectionId = state.zoomFilter.subsectionId || "";
    const subs = state.settingsCache.subsections?.[sectionId] || [];
    const allowedSubsections = getSubsectionDescendantIds(subs, subsectionId);
    if (allowedSubsections.size === 0) {
      return visible.filter((t) => (t.section || "") === sectionId && (t.subsection || "") === subsectionId);
    }
    return visible.filter(
      (t) => (t.section || "") === sectionId && (t.subsection || "") && allowedSubsections.has(t.subsection || "")
    );
  }
  if (state.zoomFilter?.type === "task") {
    const zoomTaskIds = buildZoomTaskIds(baseTasks);
    return visible.filter((t) => zoomTaskIds?.has(t.id));
  }
  return visible;
}

function buildTaskCardContext(
  baseTasks,
  filteredTasks,
  timeMapById,
  childrenByParent,
  getTaskDepthById,
  hasCollapsedAncestor,
  nameLookups,
  timeMaps
) {
  const now = new Date();
  const firstOccurrenceUnscheduled = buildFirstOccurrenceUnscheduledMaps(
    baseTasks,
    state.settingsCache,
    now,
    timeMaps,
    filteredTasks
  );
  const missedTaskRowById = new Map(
    getMissedTaskRows(baseTasks, state.settingsCache, now, timeMaps, {
      candidateTasks: filteredTasks,
      firstOccurrenceUnscheduled
    }).map((row) => [row.id, row])
  );
  return {
    deferTitleActions: true,
    tasks: baseTasks,
    childrenByParent,
    timeMapById,
    collapsedTasks: state.collapsedTasks,
    expandedTaskDetails: state.expandedTaskDetails,
    computeTotalDuration: buildDurationCalculator(childrenByParent),
    getTaskDepthById,
    hasCollapsedAncestor,
    firstOccurrenceOutOfRangeByTaskId: buildFirstOccurrenceOutOfRangeMap(
      baseTasks,
      state.settingsCache,
      filteredTasks
    ),
    schedulingOnHoldTaskInfoById: buildSchedulingOnHoldTaskInfoMap(
      baseTasks,
      state.settingsCache,
      now
    ),
    firstOccurrenceUnscheduledByTaskId: firstOccurrenceUnscheduled.unscheduledById,
    firstOccurrenceUnscheduledOccurrenceDateByTaskId:
      firstOccurrenceUnscheduled.unscheduledOccurrenceDateById,
    missedTaskRowById,
    sequentialFutureBlockedReasonByTaskId: buildSequentialFutureBlockedReasonMap(baseTasks),
    getSectionName: (sectionId) => getSectionNameFromLookup(nameLookups.section, sectionId),
    getSubsectionName: (sectionId, subsectionId) =>
      getSubsectionNameFromLookup(nameLookups.subsection, sectionId, subsectionId)
  };
}

export function buildTaskRenderModel(tasks, timeMaps) {
  const timeMapById = new Map(timeMaps.map((tm) => [tm.id, normalizeTimeMap(tm)]));
  const baseTasks = tasks.filter((t) => !t.completed);
  const parentById = buildParentMap(tasks);
  const getTaskDepthById = buildTaskDepthGetter(parentById);
  const hasCollapsedAncestor = buildCollapsedAncestorChecker(parentById, state.collapsedTasks);
  const childrenByParent = buildChildrenByParent(baseTasks);
  const filteredTasks = filterTasksByZoom(baseTasks);
  const nameLookups = {
    section: buildSectionNameLookup(state.settingsCache.sections || []),
    subsection: buildSubsectionNameLookup(state.settingsCache.subsections || {})
  };
  const sectionTaskIndex = buildTaskSectionIndex(filteredTasks);
  const context = buildTaskCardContext(
    baseTasks,
    filteredTasks,
    timeMapById,
    childrenByParent,
    getTaskDepthById,
    hasCollapsedAncestor,
    nameLookups,
    timeMaps
  );
  // A large view can contain many small task zones, each needing the same viewport buffer.
  context.viewportTaskCount = filteredTasks.length;
  const suppressPlaceholders = Boolean(state.zoomFilter);
  const sections = [...(state.settingsCache.sections || [])];
  const allSections = buildRenderSectionsList(sections, filteredTasks, state.zoomFilter);
  return { allSections, baseTasks, context, filteredTasks, sectionTaskIndex, suppressPlaceholders };
}
