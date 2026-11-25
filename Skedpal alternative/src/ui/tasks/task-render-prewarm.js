import { shouldUseTaskViewportRows } from "./task-viewport-rows.js";
import { domRefs } from "../constants.js";
import { state } from "../state/page-state.js";
import { getSubsectionDescendantIds, sortTasksByOrder } from "../utils.js";
import { buildSubsectionChildrenIndex, getSafeSubsectionLabel } from "./task-render-indexes.js";
import { shouldVirtualizeSubsectionTaskList } from "./task-subsection-zone.js";
import { prewarmTaskVirtualizerHeights } from "./task-virtualization.js";

function getElementWidth(element) {
  const width = Number(element?.getBoundingClientRect?.().width) || 0;
  return width > 0 ? width : 0;
}

function getPrewarmTaskListWidth(taskList) {
  const viewportWidth = typeof window !== "undefined" ? Number(window.innerWidth) || 0 : 0;
  return (
    getElementWidth(taskList) ||
    getElementWidth(domRefs.tasksView) ||
    getElementWidth(domRefs.appMainContent) ||
    viewportWidth ||
    0
  );
}

function getPrewarmTaskRowGap(taskList) {
  if (!taskList || typeof window === "undefined" || typeof window.getComputedStyle !== "function") {
    return 0;
  }
  const styles = window.getComputedStyle(taskList);
  const gap = parseFloat(styles?.rowGap || styles?.gap || "0");
  return Number.isNaN(gap) ? 0 : gap;
}

function buildPrewarmSubsections(section, sectionSubsectionIds, getSubsectionName) {
  const isNoSection = !section.id;
  const subsectionMap = state.settingsCache.subsections || {};
  const subsections = !isNoSection
    ? [...(subsectionMap[section.id] || [])].map((sub) => ({
      favorite: false,
      parentId: "",
      ...sub,
      name: getSafeSubsectionLabel(sub?.name)
    }))
    : [];
  [...(sectionSubsectionIds || new Set())].forEach((subId) => {
    if (!subId || subsections.some((sub) => sub.id === subId)) {return;}
    subsections.push({
      id: subId,
      name: getSafeSubsectionLabel(getSubsectionName(section.id, subId)),
      favorite: false
    });
  });
  return subsections;
}

function filterPrewarmSubsectionsForZoom(subsections, sectionId) {
  if (state.zoomFilter?.type !== "task" && state.zoomFilter?.type !== "subsection") {
    return subsections;
  }
  if (state.zoomFilter?.type !== "subsection" || state.zoomFilter.sectionId !== sectionId) {
    return subsections;
  }
  const targetId = state.zoomFilter.subsectionId || "";
  const allowedSubsections = getSubsectionDescendantIds(subsections, targetId);
  if (allowedSubsections.size === 0) {
    return subsections;
  }
  return subsections.filter((sub) => allowedSubsections.has(sub.id));
}

function collectSectionPrewarmGroups(section, model) {
  const groups = [];
  const sectionId = section.id || "";
  const isSectionCollapsed = state.collapsedSections.has(section.id);
  const sectionTasks = model.sectionTaskIndex.sectionTasks.get(sectionId) || [];
  const sectionSubsectionIds = model.sectionTaskIndex.subsectionIds.get(sectionId) || new Set();
  const subsections = buildPrewarmSubsections(
    section,
    sectionSubsectionIds,
    model.context.getSubsectionName
  );
  const filteredSubs = filterPrewarmSubsectionsForZoom(subsections, section.id);
  const subsectionChildrenIndex = buildSubsectionChildrenIndex(filteredSubs);
  const buildChildren = (parentId = "") => subsectionChildrenIndex.get(parentId || "") || [];
  const collectFromSubsection = (sub, isAncestorCollapsed = false) => {
    const subTasks = sortTasksByOrder(sectionTasks.filter((task) => task.subsection === sub.id));
    const isCollapsed = Boolean(
      isSectionCollapsed ||
      isAncestorCollapsed ||
      state.collapsedSubsections.has(sub.id)
    );
    if (shouldVirtualizeSubsectionTaskList({ enableVirtualization: true, isCollapsed, tasks: subTasks })) {
      groups.push({
        tasks: subTasks,
        context: {
          ...model.context,
          sectionId,
          subsectionId: sub.id
        }
      });
    }
    buildChildren(sub.id).forEach((child) => collectFromSubsection(child, isCollapsed));
  };
  buildChildren().forEach((sub) => collectFromSubsection(sub, false));
  return groups;
}

export function prewarmTaskRenderMeasurements(model, taskList) {
  if (shouldUseTaskViewportRows(model.context?.viewportTaskCount)) {return 0;}
  const groups = model.allSections.flatMap((section) => collectSectionPrewarmGroups(section, model));
  if (!groups.length) {return 0;}
  return prewarmTaskVirtualizerHeights(groups, {
    listWidth: getPrewarmTaskListWidth(taskList),
    rowGap: getPrewarmTaskRowGap(taskList)
  });
}
