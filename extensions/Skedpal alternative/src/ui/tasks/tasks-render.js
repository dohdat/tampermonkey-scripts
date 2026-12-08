import { TASK_EMPTY_DROP_ZONE_MIN_HEIGHT_CLASS, TASK_ZONE_CLASS, TASK_ZOOM_ENTER_CLASS, THREE, caretDownIconSvg, caretRightIconSvg, favoriteIconSvg, sortIconSvg, scheduleDisabledIconSvg, holdIconSvg, releaseHoldIconSvg, domRefs } from "../constants.js";
import {
  buildSchedulingOnHoldSubsectionInfoMap,
  isSubsectionSchedulingOnHold
} from "../../core/scheduler/subsection-scheduling-utils.js";
import { renderTaskCards } from "./task-cards-render.js";
import { sortTasksByOrder, getSubsectionDescendantIds, renderInBatches } from "../utils.js";
import { state } from "../state/page-state.js";
import { destroyTaskSortables, setupTaskSortables } from "./tasks-sortable.js";
import { destroySectionSortables, setupSectionSortables } from "../sections-sortable.js";
import { destroyTaskVirtualizers, initializeTaskVirtualizers } from "./task-virtualization.js";
import { buildAddTaskRow } from "./task-add-row.js";
import { clearQuickAddTasksForAnimation } from "./task-add-row-animation.js";
import { buildSubsectionZone } from "./task-subsection-zone.js";
import { destroySubsectionActionViewport, registerSubsectionActionViewport } from "./task-subsection-action-viewport.js";
import { buildZoomTaskZone } from "./tasks-zoom-zone.js";
import { buildTaskViewRenderSignature, syncRenderedTasksViewSignature } from "./task-view-signature.js";
import {
  buildSubsectionChildrenIndex,
  getSafeSectionLabel,
  getSafeSubsectionLabel
} from "./task-render-indexes.js";
import { buildTaskRenderModel } from "./task-render-model.js";
import { prewarmTaskRenderMeasurements } from "./task-render-prewarm.js";
import { prepareTaskViewportRefresh, restoreTaskViewportRows } from "./task-viewport-rows.js";
import { drainTaskDetailCleanupMap, renderWithPreservedTaskNotes } from "./task-card-details-panel.js";
import {
  buildCollapsedSubsectionTaskCount,
  countSubsectionTasks,
  buildSubsectionActionButtons,
  buildDragHandleButton,
  buildSectionActionButtons,
  getFocusedTaskCardId,
  restoreTaskCardFocus
} from "./tasks-render-helpers.js";
const getTaskList = () => domRefs.taskList; let taskRenderToken = 0; let prewarmedTaskRender = null; let lastTaskZoomAnimationKey = "";
function buildShouldCancel(renderToken) { return Number.isFinite(renderToken) ? () => renderToken !== taskRenderToken : null; }
function getTaskZoomAnimationKey() {
  const filter = state.zoomFilter;
  return [filter.taskId || "", filter.sectionId || "", filter.subsectionId || ""].join("|");
}
function hasRenderedTaskZoomView(taskList) {
  return Boolean(
    taskList.querySelector("[data-test-skedpal='task-zoom-container']") ||
    taskList.querySelector("[data-test-skedpal='task-zoom-zone']")
  );
}
function shouldAnimateTaskZoomView(wasTaskZoomRendered) {
  const animationKey = getTaskZoomAnimationKey();
  const shouldAnimate = !wasTaskZoomRendered || animationKey !== lastTaskZoomAnimationKey;
  lastTaskZoomAnimationKey = animationKey;
  return shouldAnimate;
}
function renderZoomTasks(filteredTasks, context, renderToken, zoomMeta, animate) {
  const taskList = getTaskList(); if (!taskList) {return;}
  const zoomNode = buildZoomTaskZone(filteredTasks, context, renderToken, zoomMeta, buildShouldCancel(renderToken));
  if (animate) {
    zoomNode.classList.add(TASK_ZOOM_ENTER_CLASS);
    zoomNode.dataset.zoomEnter = "true";
  }
  taskList.appendChild(zoomNode);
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
  titleText.textContent = getSafeSectionLabel(getSectionName(section.id) || section.name);
  if (isNoSection) {
    title.appendChild(titleText);
    header.appendChild(title);
    return header;
  }
  const titleActions = document.createElement("div");
  titleActions.className = "title-actions title-actions--section";
  titleActions.setAttribute("data-test-skedpal", "section-title-actions");
  const {
    addSubsectionToggle,
    collapseBtn,
    dragHandle,
    editSectionBtn,
    favoriteSectionBtn,
    removeSectionBtn
  } = buildSectionActionButtons({
    section,
    isCollapsed,
    canDelete: (state.settingsCache.sections || []).length > 1,
    icons: {
      caretDownIconSvg,
      caretRightIconSvg,
      favoriteIconSvg
    }
  });
  title.appendChild(dragHandle);
  title.appendChild(titleText);
  titleActions.appendChild(collapseBtn);
  if (favoriteSectionBtn) {titleActions.appendChild(favoriteSectionBtn);}
  titleActions.appendChild(editSectionBtn);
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
    ? [...(subsectionMap[section.id] || [])].map((s) => ({
      favorite: false,
      parentId: "",
      ...s,
      name: getSafeSubsectionLabel(s?.name)
    }))
    : [];
  const taskSubsections = [...(sectionSubsectionIds || new Set())];
  taskSubsections.forEach((subId) => {
    if (subsections.find((s) => s.id === subId)) {return;}
    if (subId) {
      subsections.push({
        id: subId,
        name: getSafeSubsectionLabel(getSubsectionName(section.id, subId)),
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
  const { addTaskRow, isNoSection, ungroupedTasks } = options;
  const ungroupedZone = document.createElement("div");
  ungroupedZone.dataset.dropSection = options.dropSection;
  ungroupedZone.dataset.dropSubsection = options.dropSubsection;
  ungroupedZone.className = isNoSection
    ? "space-y-2 rounded-xl border-dashed border-slate-700 bg-slate-900/50 px-3 py-3"
    : "space-y-2";
  ungroupedZone.classList.add(TASK_ZONE_CLASS);
  ungroupedZone.setAttribute("data-test-skedpal", "section-task-zone");
  if (ungroupedTasks.length === 0 && !addTaskRow) {
    ungroupedZone.classList.add(TASK_EMPTY_DROP_ZONE_MIN_HEIGHT_CLASS);
  }
  renderTaskCards(ungroupedZone, ungroupedTasks, context, {
    renderToken,
    batchSize: 30,
    shouldCancel: buildShouldCancel(renderToken),
    onComplete: () => {
      if (addTaskRow) {
        ungroupedZone.appendChild(addTaskRow);
      }
    }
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

function buildSubsectionCollapseButton(sub, section, subCollapsed) {
  const collapseSubBtn = document.createElement("button");
  collapseSubBtn.type = "button";
  collapseSubBtn.dataset.toggleSubsectionCollapse = sub.id;
  collapseSubBtn.dataset.parentSection = section.id;
  collapseSubBtn.className = "title-icon-btn";
  collapseSubBtn.setAttribute("data-test-skedpal", "subsection-collapse-btn");
  collapseSubBtn.setAttribute("data-skedpal-tooltip", "Show or hide subsection tasks");
  collapseSubBtn.setAttribute("aria-expanded", subCollapsed ? "false" : "true");
  collapseSubBtn.innerHTML = subCollapsed ? caretRightIconSvg : caretDownIconSvg;
  return collapseSubBtn;
}

function buildRenderedSubsectionActions(sub, sectionId, isNoSection, { schedulingHoldSourceSubsectionId, isSchedulingOnHold }) {
  const {
    editSubBtn, favoriteSubBtn, removeSubBtn, addChildSubBtn, holdSubBtn, sortSubBtn
  } = buildSubsectionActionButtons({
    sub,
    sectionId,
    isNoSection,
    holdSubsectionId: sub.id,
    holdSourceSubsectionId: schedulingHoldSourceSubsectionId,
    isHoldInherited: schedulingHoldSourceSubsectionId !== sub.id,
    isSchedulingOnHold,
    icons: { favoriteIconSvg, holdIconSvg, releaseHoldIconSvg, sortIconSvg }
  });
  return [favoriteSubBtn, holdSubBtn, addChildSubBtn, sortSubBtn, editSubBtn, removeSubBtn];
}

function buildSubsectionHeader(sub, section, isNoSection, options = {}) {
  const {
    schedulingHoldSourceSubsectionId = sub.id,
    schedulingHoldUntil = "",
    subCollapsed = false,
    taskCount = 0
  } = options;
  const holdSubsection = schedulingHoldUntil ? { ...sub, schedulingHoldUntil } : sub;
  const isSchedulingOnHold = isSubsectionSchedulingOnHold(holdSubsection);
  const subHeader = document.createElement("div");
  subHeader.className =
    "flex items-center justify-between border-b border-slate-800/60 pb-1 text-base font-semibold text-slate-200";
  subHeader.setAttribute("data-test-skedpal", "subsection-header");
  const subTitle = document.createElement("div");
  subTitle.className = "subsection-title-row title-hover-group flex items-center gap-2";
  subTitle.setAttribute("data-test-skedpal", "subsection-title");
  const subTitleText = document.createElement("span");
  subTitleText.textContent = getSafeSubsectionLabel(sub.name);
  subTitleText.setAttribute("data-test-skedpal", "subsection-title-text");
  const subTitleActions = document.createElement("div");
  subTitleActions.className = "title-actions title-actions--section";
  subTitleActions.setAttribute("data-test-skedpal", "subsection-title-actions");
  const dragHandle = buildDragHandleButton({
    label: "Click to zoom; drag to move",
    datasetKey: "subsectionDragHandle",
    datasetValue: sub.id,
    testId: "subsection-drag-handle"
  });
  dragHandle.dataset.zoomSection = isNoSection ? "" : section.id;
  dragHandle.dataset.zoomSubsection = sub.id;
  dragHandle.setAttribute("aria-label", "Zoom into subsection or drag subsection");
  const collapseSubBtn = buildSubsectionCollapseButton(sub, section, subCollapsed);
  subTitle.appendChild(dragHandle);
  subTitle.appendChild(collapseSubBtn);
  subTitle.appendChild(subTitleText);
  if (subCollapsed && taskCount > 0) {
    subTitle.appendChild(buildCollapsedSubsectionTaskCount(taskCount));
  }
  if (sub.schedulingDisabled) {
    subTitle.appendChild(buildSchedulingDisabledBadge());
  }
  subTitle.appendChild(subTitleActions);
  registerSubsectionActionViewport(subTitle, subTitleActions, () => buildRenderedSubsectionActions(
    holdSubsection, section.id, isNoSection, { schedulingHoldSourceSubsectionId, isSchedulingOnHold }
  ));
  subHeader.appendChild(subTitle);
  return { subHeader, subCollapsed };
}

function buildSubsectionHeaderOptions(sub, sectionTasks, buildChildren, schedulingOnHoldSubsectionInfoById) {
  const subCollapsed = state.collapsedSubsections.has(sub.id);
  const taskCount = subCollapsed ? countSubsectionTasks(sub.id, sectionTasks, buildChildren) : 0;
  const schedulingHoldInfo = schedulingOnHoldSubsectionInfoById?.get(sub.id);
  return {
    schedulingHoldSourceSubsectionId: schedulingHoldInfo?.sourceSubsectionId || sub.id,
    schedulingHoldUntil: schedulingHoldInfo?.holdUntil || "",
    subCollapsed,
    taskCount
  };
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
  const headerOptions = buildSubsectionHeaderOptions(
    sub,
    sectionTasks,
    buildChildren,
    options.schedulingOnHoldSubsectionInfoById
  );
  const subCollapsed = headerOptions.subCollapsed;
  const { subHeader } = buildSubsectionHeader(sub, section, isNoSection, headerOptions);
  const isCollapsed = Boolean(isAncestorCollapsed || subCollapsed);
  subWrap.appendChild(subHeader);
  const subBody = document.createElement("div");
  subBody.className = "subsection-collapse-body";
  subBody.setAttribute("data-test-skedpal", "subsection-body");
  subBody.dataset.subsectionBody = sub.id;
  subBody.style.display = subCollapsed ? "none" : "";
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
  const { subsections, taskSubsections } = buildSubsections(
    section,
    sectionSubsectionIds,
    getSubsectionName
  );
  const filteredSubs = filterSubsectionsForZoom(subsections, taskSubsections, section.id);
  const schedulingOnHoldSubsectionInfoById = buildSchedulingOnHoldSubsectionInfoMap(subsections);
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
    isSectionCollapsed: isCollapsed,
    schedulingOnHoldSubsectionInfoById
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
  const sectionAddTaskRow = !isNoSection && !options.hasSubsections
    ? buildAddTaskRow({ sectionId: options.sectionId || "" })
    : null;
  if (isNoSection || orderedUngroupedTasks.length > 0 || sectionAddTaskRow) {
    const ungroupedZone = buildUngroupedZone(context, {
      addTaskRow: sectionAddTaskRow,
      dropSection: isNoSection ? "" : options.sectionId || "",
      dropSubsection: "",
      isNoSection,
      ungroupedTasks: orderedUngroupedTasks
    }, renderToken);
    sectionBody.appendChild(ungroupedZone);
    return;
  }
}

function appendSubsections(sectionBody, filteredSubs, section, sectionTasks, context, options) {
  const {
    isNoSection,
    suppressPlaceholders,
    isSubsectionZoom,
    renderToken,
    enableVirtualization,
    isSectionCollapsed,
    schedulingOnHoldSubsectionInfoById
  } = options;
  const subsectionChildrenIndex = buildSubsectionChildrenIndex(filteredSubs);
  const buildChildren = (parentId = "") => subsectionChildrenIndex.get(parentId || "") || [];
  const subsectionContainer = document.createElement("div");
  subsectionContainer.className = "space-y-2";
  subsectionContainer.dataset.subsectionContainer = "true";
  subsectionContainer.dataset.parentSubsectionId = "";
  subsectionContainer.dataset.sectionId = section.id || "";
  subsectionContainer.dataset.subsectionSortRoot = "true";
  subsectionContainer.setAttribute("data-test-skedpal", "subsection-container");
  if (isSubsectionZoom) {
    const targetId = state.zoomFilter.subsectionId || "";
    const targetSub = filteredSubs.find((sub) => sub.id === targetId);
    if (targetSub) {
      subsectionContainer.dataset.parentSubsectionId = targetSub.parentId || "";
      subsectionContainer.appendChild(
        renderSubsection(targetSub, section, sectionTasks, context, {
          isNoSection,
          suppressPlaceholders,
          buildChildren,
          renderToken,
          enableVirtualization,
          isAncestorCollapsed: isSectionCollapsed,
          schedulingOnHoldSubsectionInfoById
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
        isAncestorCollapsed: isSectionCollapsed,
        schedulingOnHoldSubsectionInfoById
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

function finalizeSectionRender(renderToken, scrollTop, focusedTaskId) {
  const taskList = getTaskList(); if (!taskList) {return;}
  if (renderToken !== taskRenderToken) {return;}
  restoreTaskViewportRows(scrollTop);
  initializeTaskVirtualizers();
  setupTaskSortables();
  setupSectionSortables(taskList);
  clearQuickAddTasksForAnimation([...state.taskAddAnimationIds]);
  restoreTaskCardFocus(taskList, focusedTaskId);
}

function renderEmptyTasksState() {
  const taskList = getTaskList(); if (!taskList) {return;}
  taskList.innerHTML =
    '<div class="flex items-center justify-center rounded-xl border-dashed border-slate-700 bg-slate-900/60 px-3 py-4 text-sm text-slate-400">No sections yet. Add a section to begin.</div>';
}

function renderTaskZoomView(baseTasks, filteredTasks, context, renderToken, wasTaskZoomRendered, scrollTop) {
  const zoomTask = baseTasks.find((task) => task.id === state.zoomFilter?.taskId) || null;
  renderZoomTasks(filteredTasks, context, renderToken, {
    sectionId: state.zoomFilter.sectionId || zoomTask?.section || "",
    subsectionId: state.zoomFilter.subsectionId || zoomTask?.subsection || "",
    parentId: state.zoomFilter.taskId || ""
  }, shouldAnimateTaskZoomView(wasTaskZoomRendered));
  restoreTaskViewportRows(scrollTop);
  initializeTaskVirtualizers();
  setupTaskSortables();
}

function takePrewarmedTaskRenderModel(renderSignature) {
  if (!prewarmedTaskRender || prewarmedTaskRender.signature !== renderSignature) {return null;}
  const model = prewarmedTaskRender.model;
  prewarmedTaskRender = null;
  return model;
}

export function cancelTaskZoomPrewarm() {
  prewarmedTaskRender = null;
}

export function prewarmTaskZoomFilter(filter, tasks = state.tasksCache, timeMaps = state.tasksTimeMapsCache) {
  if (!filter) {cancelTaskZoomPrewarm(); return false;}
  const previousZoomFilter = state.zoomFilter;
  state.zoomFilter = filter;
  try {
    prewarmedTaskRender = {
      signature: buildTaskViewRenderSignature(tasks, timeMaps, { zoomFilter: filter }),
      model: buildTaskRenderModel(tasks, timeMaps)
    };
    prewarmTaskRenderMeasurements(prewarmedTaskRender.model, getTaskList());
    return true;
  } finally {
    state.zoomFilter = previousZoomFilter;
  }
}

function cleanupTaskListRuntime() {
  destroySubsectionActionViewport();
  destroyTaskSortables();
  destroySectionSortables();
  destroyTaskVirtualizers();
  drainTaskDetailCleanupMap();
}

export function releaseTaskList() {
  const taskList = getTaskList(); if (!taskList) {return;}
  taskRenderToken += 1;
  cleanupTaskListRuntime();
  cancelTaskZoomPrewarm();
  taskList.innerHTML = "";
  state.tasksViewRenderSignature = "";
  state.tasksViewNeedsRender = true;
}

function renderTaskList(model, scrollTop) {
  const taskList = getTaskList(); if (!taskList) {return;}
  const focusedTaskId = getFocusedTaskCardId(taskList);
  cleanupTaskListRuntime();
  const wasTaskZoomRendered = hasRenderedTaskZoomView(taskList);
  taskList.innerHTML = "";
  const renderToken = ++taskRenderToken;
  if (state.zoomFilter?.type === "task") {
    renderTaskZoomView(model.baseTasks, model.filteredTasks, model.context, renderToken, wasTaskZoomRendered, scrollTop);
    clearQuickAddTasksForAnimation([...state.taskAddAnimationIds]);
    restoreTaskCardFocus(taskList, focusedTaskId);
    return;
  }
  lastTaskZoomAnimationKey = "";
  if (model.allSections.length === 0) {
    renderEmptyTasksState();
    clearQuickAddTasksForAnimation([...state.taskAddAnimationIds]);
    return;
  }
  const sectionRenderOptions = {
    sectionTaskIndex: model.sectionTaskIndex,
    suppressPlaceholders: model.suppressPlaceholders,
    renderToken,
    getSectionName: model.context.getSectionName,
    getSubsectionName: model.context.getSubsectionName
  };
  renderInBatches({
    items: model.allSections,
    batchSize: model.context.renderViewportRowsImmediately ? model.allSections.length : THREE,
    shouldCancel: () => renderToken !== taskRenderToken,
    renderBatch: (batch) => renderSectionBatch(batch, model.context, sectionRenderOptions),
    onComplete: () => finalizeSectionRender(renderToken, scrollTop, focusedTaskId)
  });
}

export function renderTasks(tasks, timeMaps, { preserveNotes = false } = {}) {
  const taskList = getTaskList(); if (!taskList) {return;}
  const renderSignature = syncRenderedTasksViewSignature(tasks, timeMaps);
  const taskAddAnimationIds = new Set(state.taskAddAnimationIds);
  const model = takePrewarmedTaskRenderModel(renderSignature) || buildTaskRenderModel(tasks, timeMaps, { taskAddAnimationIds });
  if (model.context) {model.context.taskAddAnimationIds = taskAddAnimationIds;}
  const scrollTop = prepareTaskViewportRefresh(taskList, model.context);
  if (preserveNotes) {renderWithPreservedTaskNotes(model, scrollTop, renderTaskList);}
  else {renderTaskList(model, scrollTop);}
}
