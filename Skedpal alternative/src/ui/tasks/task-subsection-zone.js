import { shouldUseTaskViewportRows } from "./task-viewport-rows.js";
import {
  TASK_EMPTY_DROP_ZONE_MIN_HEIGHT_CLASS,
  TASK_FUTURE_START_SEPARATOR_TEST_ID,
  TASK_ZONE_CLASS,
  plusIconSvg
} from "../constants.js";
import { state } from "../state/page-state.js";
import { buildIconButton } from "../icon-button.js";
import { sortTasksByOrder } from "../utils.js";
import {
  buildFutureTaskZoneId,
  getFutureTaskSeparatorIndex,
  renderTaskCards
} from "./task-cards-render.js";
import { registerTaskVirtualizer, shouldVirtualizeTaskList } from "./task-virtualization.js";
import { buildAddTaskRow } from "./task-add-row.js";

export function buildChildSubsectionInput(sub, sectionId, isNoSection) {
  const childSubsectionInputWrap = document.createElement("div");
  childSubsectionInputWrap.className =
    "hidden flex flex-col gap-2 md:flex-row md:items-center";
  childSubsectionInputWrap.dataset.childSubsectionForm = sub.id;
  childSubsectionInputWrap.setAttribute("data-test-skedpal", "subsection-child-input-wrap");
  const input = document.createElement("input");
  input.dataset.childSubsectionInput = sub.id;
  input.setAttribute("data-test-skedpal", "subsection-child-input");
  input.placeholder = "Add subsection";
  input.className =
    "w-full rounded-lg border-slate-800 bg-slate-950/80 px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:border-lime-400 focus:outline-none";

  const submitBtn = buildIconButton({
    label: "Add subsection",
    iconSvg: plusIconSvg,
    className: "title-icon-btn shrink-0",
    dataset: {
      submitChildSubsection: sub.id,
      parentSection: isNoSection ? "" : sectionId
    },
    testId: "subsection-child-submit",
    iconTestId: "subsection-child-submit-icon",
    labelTestId: "subsection-child-submit-label"
  });
  submitBtn.style.borderColor = "var(--color-lime-400)";
  submitBtn.style.color = "var(--color-lime-400)";

  childSubsectionInputWrap.appendChild(input);
  childSubsectionInputWrap.appendChild(submitBtn);
  return childSubsectionInputWrap;
}

function buildSubsectionAddTaskRow(showAddTaskRow, isNoSection, sectionId, subsectionId) {
  if (!showAddTaskRow) {return null;}
  return buildAddTaskRow({
    sectionId: isNoSection ? "" : sectionId,
    subsectionId
  });
}

export function shouldRenderSubsectionTaskZone(subTasks, showAddTaskRow) {
  return Boolean(showAddTaskRow) || (Array.isArray(subTasks) && subTasks.length > 0);
}

function shouldRenderSubsectionDropZone(subTasks, showAddTaskRow, allowEmptyDropZone) {
  return shouldRenderSubsectionTaskZone(subTasks, showAddTaskRow) || Boolean(allowEmptyDropZone);
}

export function shouldUseSubsectionVirtualization({
  enableVirtualization,
  isCollapsed,
  taskCount,
  hasTaskHierarchy,
  shouldShowFutureStartSeparator
}) {
  return (
    enableVirtualization &&
    !isCollapsed &&
    !hasTaskHierarchy &&
    shouldVirtualizeTaskList(taskCount) &&
    !shouldShowFutureStartSeparator
  );
}

function hasSubtaskHierarchy(tasks) {
  return (Array.isArray(tasks) ? tasks : []).some((task) => Boolean(task?.subtaskParentId));
}

export function shouldVirtualizeSubsectionTaskList({
  enableVirtualization,
  isCollapsed,
  tasks
} = {}) {
  const subTasks = Array.isArray(tasks) ? tasks : [];
  return shouldUseSubsectionVirtualization({
    enableVirtualization,
    isCollapsed,
    taskCount: subTasks.length,
    hasTaskHierarchy: hasSubtaskHierarchy(subTasks),
    shouldShowFutureStartSeparator: getFutureTaskSeparatorIndex(subTasks) > 0
  });
}

function renderSubsectionTaskList(subZoneList, subTasks, context, options) {
  const {
    enableVirtualization,
    footerElements,
    isCollapsed,
    onComplete,
    renderToken,
    shouldCancel
  } = options;
  const usesViewportRows = shouldUseTaskViewportRows(context.viewportTaskCount ?? subTasks.length);
  if (!usesViewportRows && shouldVirtualizeSubsectionTaskList({ enableVirtualization, isCollapsed, tasks: subTasks })) {
    registerTaskVirtualizer({ listEl: subZoneList, tasks: subTasks, context, footerElements });
    onComplete?.();
    return;
  }
  const futureStartZoneId = buildFutureTaskZoneId(context.sectionId, context.subsectionId);
  const futureStartCollapsed = state.collapsedFutureTaskZones.has(futureStartZoneId);
  renderTaskCards(subZoneList, subTasks, context, {
    renderToken,
    batchSize: 30,
    shouldCancel,
    showFutureStartSeparator: true,
    futureStartZoneId,
    futureStartCollapsed,
    onComplete
  });
}

function placeSubsectionAddTaskRow(subZoneList, addTaskRow) {
  if (!addTaskRow) {return;}
  const futureStartSeparator = [...(subZoneList.children || [])].find(
    (child) => child?.getAttribute?.("data-test-skedpal") === TASK_FUTURE_START_SEPARATOR_TEST_ID
  );
  if (futureStartSeparator) {
    subZoneList.insertBefore(addTaskRow, futureStartSeparator);
    return;
  }
  subZoneList.appendChild(addTaskRow);
}

function markEmptyDropZone(subZoneList, subTasks, addTaskRow) {
  const hasVisibleDropContent = subTasks.length > 0 || Boolean(addTaskRow);
  subZoneList.classList[hasVisibleDropContent ? "remove" : "add"](
    TASK_EMPTY_DROP_ZONE_MIN_HEIGHT_CLASS
  );
}

export function buildSubsectionZone(
  sub,
  sectionId,
  isNoSection,
  sectionTasks,
  context,
  suppressPlaceholders,
  renderToken,
  options = {}
) {
  const {
    allowEmptyDropZone = true,
    enableVirtualization,
    isCollapsed,
    shouldCancel,
    showAddTaskRow
  } = options;
  const addTaskRow = buildSubsectionAddTaskRow(showAddTaskRow, isNoSection, sectionId, sub.id);
  const subTasks = sortTasksByOrder(sectionTasks.filter((t) => t.subsection === sub.id));
  if (!shouldRenderSubsectionDropZone(subTasks, showAddTaskRow, allowEmptyDropZone)) {
    return null;
  }
  const subZone = document.createElement("div");
  subZone.className =
    "rounded-lg border-dashed border-slate-700 bg-slate-900/40 px-2 py-2 space-y-2";
  subZone.setAttribute("data-test-skedpal", "subsection-task-zone-wrap");
  const subZoneList = document.createElement("div");
  subZoneList.dataset.dropSection = isNoSection ? "" : sectionId;
  subZoneList.dataset.dropSubsection = sub.id;
  subZoneList.className = "flex flex-col gap-2";
  subZoneList.classList.add(TASK_ZONE_CLASS);
  subZoneList.setAttribute("data-test-skedpal", "subsection-task-zone");
  markEmptyDropZone(subZoneList, subTasks, addTaskRow);
  renderSubsectionTaskList(subZoneList, subTasks, {
    ...context,
    sectionId: isNoSection ? "" : sectionId,
    subsectionId: sub.id
  }, {
    enableVirtualization,
    footerElements: addTaskRow ? [addTaskRow] : [],
    isCollapsed,
    onComplete: () => placeSubsectionAddTaskRow(subZoneList, addTaskRow),
    renderToken,
    shouldCancel
  });
  subZone.appendChild(subZoneList);
  return subZone;
}
