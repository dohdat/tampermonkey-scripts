import { TASK_ZONE_CLASS, caretDownIconSvg, caretRightIconSvg, editIconSvg, favoriteIconSvg, sortIconSvg, sparklesIconSvg, zoomInIconSvg, subtaskIconSvg, removeIconSvg, scheduleDisabledIconSvg, domRefs } from "../constants.js";
import { renderTaskCards } from "./task-cards-render.js";
import { sortTasksByOrder, normalizeTimeMap, getSubsectionDescendantIds, renderInBatches } from "../utils.js";
import { state } from "../state/page-state.js";
import { destroyTaskSortables, setupTaskSortables } from "./tasks-sortable.js";
import { destroySectionSortables, setupSectionSortables } from "../sections-sortable.js";
import { themeColors } from "../theme.js";
import { destroyTaskVirtualizers, initializeTaskVirtualizers } from "./task-virtualization.js";
import { buildAddTaskRow } from "./task-add-row.js";
import { buildSectionSubsectionInput } from "./task-section-input.js";
import { buildChildSubsectionInput, buildSubsectionZone } from "./task-subsection-zone.js";
import { buildZoomTaskZone } from "./tasks-zoom-zone.js";
import { syncRenderedTasksViewSignature } from "./task-view-signature.js";
import { buildSequentialFutureBlockedReasonMap } from "../report-sequential.js";
import { buildRenderSectionsList, buildSectionNameLookup, buildSubsectionChildrenIndex, buildSubsectionNameLookup, getSectionNameFromLookup, getSubsectionNameFromLookup, buildTaskSectionIndex } from "./task-render-indexes.js";
import {
  buildParentMap,
  buildTaskDepthGetter,
  buildCollapsedAncestorChecker,
  buildChildrenByParent,
  buildDurationCalculator,
  buildFirstOccurrenceOutOfRangeMap,
  buildFirstOccurrenceUnscheduledMap,
  buildCollapsedSubsectionTaskCount,
  countSubsectionTasks,
  buildSubsectionActionButtons,
  buildDragHandleButton,
  buildSectionActionButtons
} from "./tasks-render-helpers.js";
const getTaskList = () => domRefs.taskList; let taskRenderToken = 0;
export function drainTaskDetailCleanupMap(cleanupMap = state.taskDetailCleanup) {
  if (!(cleanupMap instanceof Map) || cleanupMap.size === 0) {return;}
  const cleanupEntries = [...cleanupMap.values()];
  cleanupMap.clear();
  cleanupEntries.forEach((cleanup) => cleanup?.());
}

function buildZoomTaskIds(baseTasks) {
  if (state.zoomFilter?.type !== "task") {
    return null;
  }
  const ids = new Set([state.zoomFilter.taskId]);
  const stack = [state.zoomFilter.taskId];
  const childrenByParent = baseTasks.reduce((map, task) => {
    if (!task.subtaskParentId) {return map;}
    if (!map.has(task.subtaskParentId)) {map.set(task.subtaskParentId, []);}
    map.get(task.subtaskParentId).push(task.id);
    return map;
  }, new Map());
  while (stack.length) {
    const current = stack.pop();
    const children = childrenByParent.get(current) || [];
    children.forEach((childId) => {
      if (ids.has(childId)) {return;}
      ids.add(childId);
      stack.push(childId);
    });
  }
  return ids;
}

function filterTasksByZoom(baseTasks, hasCollapsedAncestor) {
  const visible = baseTasks.filter((t) => !hasCollapsedAncestor(t.id));
  if (state.zoomFilter?.type === "section") {
    return visible.filter((t) => (t.section || "") === (state.zoomFilter.sectionId || ""));
  }
  if (state.zoomFilter?.type === "subsection") {
    const sectionId = state.zoomFilter.sectionId || "";
    const subsectionId = state.zoomFilter.subsectionId || "";
    const subs = state.settingsCache.subsections?.[sectionId] || [];
    const allowedSubsections = getSubsectionDescendantIds(subs, subsectionId);
    if (allowedSubsections.size === 0) {
      return visible.filter(
        (t) => (t.section || "") === sectionId && (t.subsection || "") === subsectionId
      );
    }
    return visible.filter(
      (t) =>
        (t.section || "") === sectionId &&
        (t.subsection || "") &&
        allowedSubsections.has(t.subsection || "")
    );
  }
  if (state.zoomFilter?.type === "task") {
    const zoomTaskIds = buildZoomTaskIds(baseTasks);
    return visible.filter((t) => zoomTaskIds?.has(t.id));
  }
  return visible;
}
function buildTaskCardContext(baseTasks, timeMapById, computeTotalDuration, getTaskDepthById, nameLookups) {
  return {
    tasks: baseTasks,
    timeMapById,
    collapsedTasks: state.collapsedTasks,
    expandedTaskDetails: state.expandedTaskDetails,
    computeTotalDuration,
    getTaskDepthById,
    firstOccurrenceOutOfRangeByTaskId: buildFirstOccurrenceOutOfRangeMap(
      baseTasks,
      state.settingsCache
    ),
    firstOccurrenceUnscheduledByTaskId: buildFirstOccurrenceUnscheduledMap(
      baseTasks,
      state.settingsCache
    ),
    sequentialFutureBlockedReasonByTaskId: buildSequentialFutureBlockedReasonMap(baseTasks),
    getSectionName: (sectionId) => getSectionNameFromLookup(nameLookups.section, sectionId),
    getSubsectionName: (sectionId, subsectionId) =>
      getSubsectionNameFromLookup(nameLookups.subsection, sectionId, subsectionId)
  };
}

function buildShouldCancel(renderToken) { return Number.isFinite(renderToken) ? () => renderToken !== taskRenderToken : null; }
function renderZoomTasks(filteredTasks, context, renderToken, zoomMeta) {
  const taskList = getTaskList(); if (!taskList) {return;}
  taskList.appendChild(
    buildZoomTaskZone(filteredTasks, context, renderToken, zoomMeta, buildShouldCancel(renderToken))
  );
}
function buildSectionHeader(section, options, getSectionName) {
  const { isNoSection, isCollapsed } = options;
  const header = document.createElement("div");
  header.className = "flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/60 pb-1";
  const title = document.createElement("div");
  title.className =
    "section-title-row title-hover-group flex items-center gap-2 text-base font-semibold text-slate-100";
  title.setAttribute("data-test-skedpal", "section-title-row");
  const titleText = document.createElement("span");
  titleText.setAttribute("data-test-skedpal", "section-title-text");
  titleText.textContent = getSectionName(section.id) || section.name || "Untitled section";
  if (isNoSection) {
    title.appendChild(titleText);
    header.appendChild(title);
    return header;
  }
  const titleActions = document.createElement("div");
  titleActions.className = "title-actions";
  const {
    addSubsectionToggle,
    collapseBtn,
    dragHandle,
    editSectionBtn,
    favoriteSectionBtn,
    removeSectionBtn,
    reviewSectionBtn,
    zoomSectionBtn
  } = buildSectionActionButtons({
    section,
    isCollapsed,
    themeColors,
    icons: {
      caretDownIconSvg,
      caretRightIconSvg,
      editIconSvg,
      favoriteIconSvg,
      sparklesIconSvg,
      zoomInIconSvg,
      removeIconSvg,
      subtaskIconSvg
    }
  });
  title.appendChild(dragHandle);
  title.appendChild(titleText);
  titleActions.appendChild(collapseBtn);
  titleActions.appendChild(favoriteSectionBtn);
  titleActions.appendChild(editSectionBtn);
  titleActions.appendChild(reviewSectionBtn);
  titleActions.appendChild(zoomSectionBtn);
  titleActions.appendChild(addSubsectionToggle);
  titleActions.appendChild(removeSectionBtn);
  title.appendChild(titleActions);
  header.appendChild(title);
  return header;
}

function buildSubsections(section, sectionSubsectionIds, getSubsectionName) {
  const isNoSection = !section.id;
  const subsectionMap = state.settingsCache.subsections || {};
  const subsections = !isNoSection
    ? [...(subsectionMap[section.id] || [])].map((s) => ({ favorite: false, parentId: "", ...s }))
    : [];
  const taskSubsections = [...(sectionSubsectionIds || new Set())];
  taskSubsections.forEach((subId) => {
    if (subsections.find((s) => s.id === subId)) {return;}
    if (subId) {
      subsections.push({
        id: subId,
        name: getSubsectionName(section.id, subId) || "Unnamed subsection",
        favorite: false
      });
    }
  });
  return { subsections, taskSubsections };
}

function filterSubsectionsForZoom(subsections, taskSubsections, sectionId) {
  if (state.zoomFilter?.type !== "task" && state.zoomFilter?.type !== "subsection") {
    return subsections;
  }
  const subsectionsById = new Map(subsections.map((s) => [s.id, s]));
  const allowedSubsections = new Set();
  const markWithAncestors = (subsectionId) => {
    let current = subsectionsById.get(subsectionId);
    while (current) {
      if (allowedSubsections.has(current.id)) {break;}
      allowedSubsections.add(current.id);
      const parentId = current.parentId || "";
      current = parentId ? subsectionsById.get(parentId) : null;
    }
  };
  if (state.zoomFilter?.type === "task") {
    taskSubsections.filter(Boolean).forEach((id) => markWithAncestors(id));
  }
  if (state.zoomFilter?.type === "subsection" && state.zoomFilter.sectionId === sectionId) {
    const targetId = state.zoomFilter.subsectionId || "";
    const descendants = getSubsectionDescendantIds(subsections, targetId);
    descendants.forEach((id) => allowedSubsections.add(id));
  }
  if (allowedSubsections.size === 0) {
    return subsections;
  }
  return subsections.filter((s) => allowedSubsections.has(s.id));
}

function buildUngroupedZone(context, options, renderToken) {
  const ungroupedZone = document.createElement("div");
  ungroupedZone.dataset.dropSection = options.dropSection;
  ungroupedZone.dataset.dropSubsection = options.dropSubsection;
  ungroupedZone.className =
    "space-y-2 rounded-xl border-dashed border-slate-700 bg-slate-900/50 px-3 py-3";
  ungroupedZone.classList.add(TASK_ZONE_CLASS);
  renderTaskCards(ungroupedZone, options.ungroupedTasks, context, {
    renderToken,
    batchSize: 30,
    shouldCancel: buildShouldCancel(renderToken)
  });
  return ungroupedZone;
}

function buildSchedulingDisabledBadge() {
  const badge = document.createElement("span");
  badge.className = "subsection-scheduling-disabled-badge";
  badge.setAttribute("data-test-skedpal", "subsection-scheduling-disabled-badge");
  badge.setAttribute("data-skedpal-tooltip", "Do not schedule tasks in this subsection");
  badge.setAttribute("aria-label", "Do not schedule tasks in this subsection");
  badge.innerHTML = scheduleDisabledIconSvg;
  return badge;
}

function buildSubsectionHeader(sub, section, isNoSection, options = {}) {
  const { subCollapsed = false, taskCount = 0 } = options;
  const subHeader = document.createElement("div");
  subHeader.className =
    "flex items-center justify-between border-b border-slate-800/60 pb-1 text-base font-semibold text-slate-200";
  subHeader.setAttribute("data-test-skedpal", "subsection-header");
  const subTitle = document.createElement("div");
  subTitle.className = "subsection-title-row title-hover-group flex items-center gap-2";
  subTitle.setAttribute("data-test-skedpal", "subsection-title");
  const subTitleText = document.createElement("span");
  subTitleText.textContent = sub.name;
  subTitleText.setAttribute("data-test-skedpal", "subsection-title-text");
  const subTitleActions = document.createElement("div");
  subTitleActions.className = "title-actions";
  subTitleActions.setAttribute("data-test-skedpal", "subsection-title-actions");
  const dragHandle = buildDragHandleButton({
    label: "Drag subsection",
    datasetKey: "subsectionDragHandle",
    datasetValue: sub.id,
    testId: "subsection-drag-handle"
  });
  const collapseSubBtn = document.createElement("button");
  collapseSubBtn.type = "button";
  collapseSubBtn.dataset.toggleSubsectionCollapse = sub.id;
  collapseSubBtn.dataset.parentSection = section.id;
  collapseSubBtn.className = "title-icon-btn";
  collapseSubBtn.setAttribute("data-test-skedpal", "subsection-collapse-btn");
  collapseSubBtn.setAttribute("data-skedpal-tooltip", "Show or hide subsection tasks");
  collapseSubBtn.setAttribute("aria-expanded", subCollapsed ? "false" : "true");
  collapseSubBtn.innerHTML = subCollapsed ? caretRightIconSvg : caretDownIconSvg;
  const {
    editSubBtn,
    favoriteSubBtn,
    removeSubBtn,
    addChildSubBtn,
    sortSubBtn,
    reviewSubBtn
  } = buildSubsectionActionButtons({
    sub,
    sectionId: section.id,
    isNoSection,
    themeColors,
    icons: {
      editIconSvg,
      favoriteIconSvg,
      removeIconSvg,
      sparklesIconSvg,
      subtaskIconSvg,
      sortIconSvg
    }
  });
  subTitle.appendChild(dragHandle);
  subTitle.appendChild(collapseSubBtn);
  subTitle.appendChild(subTitleText);
  if (subCollapsed && taskCount > 0) {
    subTitle.appendChild(buildCollapsedSubsectionTaskCount(taskCount));
  }
  if (sub.schedulingDisabled) {
    subTitle.appendChild(buildSchedulingDisabledBadge());
  }
  subTitleActions.appendChild(favoriteSubBtn);
  subTitleActions.appendChild(addChildSubBtn);
  subTitleActions.appendChild(reviewSubBtn);
  subTitleActions.appendChild(sortSubBtn);
  subTitleActions.appendChild(editSubBtn);
  subTitleActions.appendChild(removeSubBtn);
  subTitle.appendChild(subTitleActions);
  subHeader.appendChild(subTitle);
  return { subHeader, subCollapsed };
}

function renderSubsection(sub, section, sectionTasks, context, options) {
  const {
    isNoSection,
    suppressPlaceholders,
    buildChildren,
    renderToken,
    enableVirtualization,
    isAncestorCollapsed
  } = options;
  const subWrap = document.createElement("div");
  subWrap.className =
    "space-y-2 rounded-xl border-slate-800 bg-slate-900/60 p-3 pl-4 md:pl-6";
  subWrap.dataset.subsectionCard = sub.id;
  subWrap.dataset.sectionId = section.id || "";
  subWrap.setAttribute("data-test-skedpal", "subsection-card");
  const children = buildChildren(sub.id);
  const subCollapsed = state.collapsedSubsections.has(sub.id);
  const taskCount = subCollapsed ? countSubsectionTasks(sub.id, sectionTasks, buildChildren) : 0;
  const { subHeader } = buildSubsectionHeader(sub, section, isNoSection, { subCollapsed, taskCount });
  const isCollapsed = Boolean(isAncestorCollapsed || subCollapsed);
  subWrap.appendChild(subHeader);
  const subBody = document.createElement("div");
  subBody.className = "subsection-collapse-body";
  subBody.setAttribute("data-test-skedpal", "subsection-body");
  subBody.dataset.subsectionBody = sub.id;
  subBody.style.display = subCollapsed ? "none" : "";
  subBody.appendChild(buildChildSubsectionInput(sub, section.id, isNoSection));
  const showAddTaskRow = children.length === 0;
  const subsectionTaskZone = buildSubsectionZone(
    sub,
    section.id,
    isNoSection,
    sectionTasks,
    context,
    suppressPlaceholders,
    renderToken,
    {
      allowEmptyDropZone: children.length === 0,
      enableVirtualization,
      isCollapsed,
      shouldCancel: buildShouldCancel(renderToken),
      showAddTaskRow
    }
  );
  if (subsectionTaskZone) {
    subBody.appendChild(subsectionTaskZone);
  }
  if (children.length) {
    const childWrap = document.createElement("div");
    childWrap.className =
      "space-y-2 border-l border-slate-800/60 pl-4 md:pl-6 border-lime-500/10";
    childWrap.dataset.subsectionChildren = "true";
    childWrap.dataset.subsectionContainer = "true";
    childWrap.dataset.parentSubsectionId = sub.id || "";
    childWrap.dataset.sectionId = section.id || "";
    childWrap.setAttribute("data-test-skedpal", "subsection-children");
    const childOptions = { ...options, isAncestorCollapsed: isCollapsed };
    children.forEach((child) =>
      childWrap.appendChild(renderSubsection(child, section, sectionTasks, context, childOptions))
    );
    subBody.appendChild(childWrap);
  }
  subWrap.appendChild(subBody);
  return subWrap;
}

function renderSectionCard(section, context, options) {
  const {
    sectionTaskIndex,
    suppressPlaceholders,
    renderToken,
    getSectionName,
    getSubsectionName
  } = options;
  const sectionId = section.id || "";
  const isNoSection = !sectionId;
  const sectionTasks = sectionTaskIndex.sectionTasks.get(sectionId) || [];
  const ungroupedTasks = sectionTaskIndex.ungroupedTasks.get(sectionId) || [];
  const sectionSubsectionIds = sectionTaskIndex.subsectionIds.get(sectionId) || new Set();
  const isSubsectionZoom = isSubsectionZoomed(section.id);
  const card = buildSectionCardContainer(section, isSubsectionZoom);
  const isCollapsed = state.collapsedSections.has(section.id);
  const enableVirtualization = true;
  if (!isSubsectionZoom) {
    card.appendChild(buildSectionHeader(section, { isNoSection, isCollapsed }, getSectionName));
  }
  const sectionBody = document.createElement("div");
  sectionBody.dataset.sectionBody = section.id;
  sectionBody.setAttribute("data-test-skedpal", "section-body");
  sectionBody.style.display = isCollapsed ? "none" : "";
  if (!isNoSection) {
    sectionBody.appendChild(buildSectionSubsectionInput(section.id));
  }
  const { subsections, taskSubsections } = buildSubsections(
    section,
    sectionSubsectionIds,
    getSubsectionName
  );
  const filteredSubs = filterSubsectionsForZoom(subsections, taskSubsections, section.id);
  appendUngroupedTasks(sectionBody, ungroupedTasks, isNoSection, context, renderToken, {
    sectionId,
    hasSubsections: filteredSubs.length > 0
  });
  appendSubsections(sectionBody, filteredSubs, section, sectionTasks, context, {
    isNoSection,
    suppressPlaceholders,
    isSubsectionZoom,
    renderToken,
    enableVirtualization,
    isSectionCollapsed: isCollapsed
  });
  card.appendChild(sectionBody);
  return card;
}

function isSubsectionZoomed(sectionId) {
  return state.zoomFilter?.type === "subsection" && state.zoomFilter.sectionId === sectionId;
}

function buildSectionCardContainer(section, isSubsectionZoom) {
  const card = document.createElement("div");
  card.className = isSubsectionZoom
    ? "space-y-3"
    : "rounded-2xl border-slate-800 bg-slate-900/70 p-4 shadow space-y-3";
  card.dataset.sectionCard = section.id;
  return card;
}

function appendUngroupedTasks(sectionBody, ungroupedTasks, isNoSection, context, renderToken, options = {}) {
  const orderedUngroupedTasks = sortTasksByOrder(ungroupedTasks);
  if (isNoSection) {
    const ungroupedZone = buildUngroupedZone(context, {
      dropSection: "",
      dropSubsection: "",
      ungroupedTasks: orderedUngroupedTasks
    }, renderToken);
    sectionBody.appendChild(ungroupedZone);
    return;
  }
  if (orderedUngroupedTasks.length > 0) {
    renderTaskCards(sectionBody, orderedUngroupedTasks, context, {
      renderToken,
      batchSize: 30,
      shouldCancel: buildShouldCancel(renderToken)
    });
  }
  if (!options.hasSubsections) {
    sectionBody.appendChild(buildAddTaskRow({ sectionId: options.sectionId || "" }));
  }
}

function appendSubsections(sectionBody, filteredSubs, section, sectionTasks, context, options) {
  const {
    isNoSection,
    suppressPlaceholders,
    isSubsectionZoom,
    renderToken,
    enableVirtualization,
    isSectionCollapsed
  } = options;
  const subsectionChildrenIndex = buildSubsectionChildrenIndex(filteredSubs);
  const buildChildren = (parentId = "") => subsectionChildrenIndex.get(parentId || "") || [];
  const subsectionContainer = document.createElement("div");
  subsectionContainer.className = "space-y-2";
  subsectionContainer.dataset.subsectionContainer = "true";
  subsectionContainer.dataset.parentSubsectionId = "";
  subsectionContainer.dataset.sectionId = section.id || "";
  subsectionContainer.setAttribute("data-test-skedpal", "subsection-container");
  if (isSubsectionZoom) {
    const targetId = state.zoomFilter.subsectionId || "";
    const targetSub = filteredSubs.find((sub) => sub.id === targetId);
    if (targetSub) {
      subsectionContainer.appendChild(
        renderSubsection(targetSub, section, sectionTasks, context, {
          isNoSection,
          suppressPlaceholders,
          buildChildren,
          renderToken,
          enableVirtualization,
          isAncestorCollapsed: isSectionCollapsed
        })
      );
    }
    sectionBody.appendChild(subsectionContainer);
    return;
  }
  buildChildren().forEach((sub) => {
    subsectionContainer.appendChild(
      renderSubsection(sub, section, sectionTasks, context, {
        isNoSection,
        suppressPlaceholders,
        buildChildren,
        renderToken,
        enableVirtualization,
        isAncestorCollapsed: isSectionCollapsed
      })
    );
  });
  sectionBody.appendChild(subsectionContainer);
}

function renderSectionBatch(batch, context, options) {
  const taskList = getTaskList(); if (!taskList) {return;}
  const fragment = document.createDocumentFragment();
  batch.forEach((section) => {
    fragment.appendChild(renderSectionCard(section, context, options));
  });
  taskList.appendChild(fragment);
}

function finalizeSectionRender(renderToken) {
  const taskList = getTaskList(); if (!taskList) {return;}
  if (renderToken !== taskRenderToken) {return;}
  initializeTaskVirtualizers();
  setupTaskSortables();
  setupSectionSortables(taskList);
}

function renderEmptyTasksState() {
  const taskList = getTaskList(); if (!taskList) {return;}
  taskList.innerHTML =
    '<div class="flex items-center justify-center rounded-xl border-dashed border-slate-700 bg-slate-900/60 px-3 py-4 text-sm text-slate-400">No sections yet. Add a section to begin.</div>';
}

function renderTaskZoomView(baseTasks, filteredTasks, context, renderToken) {
  const zoomTask = baseTasks.find((task) => task.id === state.zoomFilter?.taskId) || null;
  renderZoomTasks(filteredTasks, context, renderToken, {
    sectionId: state.zoomFilter.sectionId || zoomTask?.section || "",
    subsectionId: state.zoomFilter.subsectionId || zoomTask?.subsection || "",
    parentId: state.zoomFilter.taskId || ""
  });
  initializeTaskVirtualizers();
  setupTaskSortables();
}

export function renderTasks(tasks, timeMaps) {
  const taskList = getTaskList(); if (!taskList) {return;}
  destroyTaskSortables();
  destroySectionSortables();
  destroyTaskVirtualizers();
  drainTaskDetailCleanupMap();
  taskList.innerHTML = "";
  syncRenderedTasksViewSignature(tasks, timeMaps);
  const timeMapById = new Map(timeMaps.map((tm) => [tm.id, normalizeTimeMap(tm)]));
  const baseTasks = tasks.filter((t) => !t.completed);
  const renderToken = ++taskRenderToken;
  const parentById = buildParentMap(tasks);
  const getTaskDepthById = buildTaskDepthGetter(parentById);
  const hasCollapsedAncestor = buildCollapsedAncestorChecker(parentById, state.collapsedTasks);
  const childrenByParent = buildChildrenByParent(baseTasks);
  const computeTotalDuration = buildDurationCalculator(childrenByParent);
  const filteredTasks = filterTasksByZoom(baseTasks, hasCollapsedAncestor);
  const nameLookups = {
    section: buildSectionNameLookup(state.settingsCache.sections || []),
    subsection: buildSubsectionNameLookup(state.settingsCache.subsections || {})
  };
  const sectionTaskIndex = buildTaskSectionIndex(filteredTasks);
  const context = buildTaskCardContext(
    baseTasks,
    timeMapById,
    computeTotalDuration,
    getTaskDepthById,
    nameLookups
  );
  if (state.zoomFilter?.type === "task") {
    renderTaskZoomView(baseTasks, filteredTasks, context, renderToken);
    return;
  }
  const suppressPlaceholders = Boolean(state.zoomFilter);
  const sections = [...(state.settingsCache.sections || [])];
  const allSections = buildRenderSectionsList(sections, filteredTasks, state.zoomFilter);
  if (allSections.length === 0) {
    renderEmptyTasksState();
    return;
  }
  const sectionRenderOptions = {
    sectionTaskIndex,
    suppressPlaceholders,
    renderToken,
    getSectionName: context.getSectionName,
    getSubsectionName: context.getSubsectionName
  };
  renderInBatches({
    items: allSections,
    batchSize: 3,
    shouldCancel: () => renderToken !== taskRenderToken,
    renderBatch: (batch) => renderSectionBatch(batch, context, sectionRenderOptions),
    onComplete: () => finalizeSectionRender(renderToken)
  });
}
