import { checkboxCheckedIconSvg, checkboxIconSvg, closeIconSvg, searchIconSvg } from "./constants.js";
import { state } from "./state/page-state.js";
import { renderTaskCard } from "./tasks/task-card.js";
import {
  buildFirstOccurrenceOutOfRangeMap,
  buildFirstOccurrenceUnscheduledMaps
} from "./tasks/tasks-render-helpers.js";
import { buildSchedulingOnHoldTaskInfoMap } from "../core/scheduler/subsection-scheduling-utils.js";

function getGlobalSearchResultId(entryId = "") {
  return entryId ? `global-search-result-${entryId}` : "";
}

function findGlobalSearchTaskById(taskId = "") {
  return state.tasksCache.find((task) => task?.id === taskId) || null;
}

function buildGlobalSearchChildrenByParent(tasks = []) {
  return tasks.reduce((map, task) => {
    const parentId = task?.subtaskParentId || "";
    if (!parentId) {return map;}
    if (!map.has(parentId)) {map.set(parentId, []);}
    map.get(parentId).push(task);
    return map;
  }, new Map());
}

function buildGlobalSearchDurationCalculator(childrenByParent) {
  const durationMemo = new Map();
  const computeTotalDuration = (task) => {
    if (!task?.id) {return Number(task?.durationMin) || 0;}
    if (durationMemo.has(task.id)) {return durationMemo.get(task.id);}
    const children = childrenByParent.get(task.id) || [];
    const total = children.length
      ? children.reduce((sum, child) => sum + computeTotalDuration(child), 0)
      : Number(task.durationMin) || 0;
    durationMemo.set(task.id, total);
    return total;
  };
  return computeTotalDuration;
}

export function buildGlobalSearchTaskCardContext() {
  const tasks = state.tasksCache;
  const timeMaps = state.tasksTimeMapsCache;
  const firstOccurrenceUnscheduled = buildFirstOccurrenceUnscheduledMaps(
    tasks,
    state.settingsCache,
    new Date(),
    timeMaps
  );
  const childrenByParent = buildGlobalSearchChildrenByParent(tasks);
  return {
    tasks,
    timeMapById: new Map(timeMaps.map((timeMap) => [timeMap.id, timeMap])),
    collapsedTasks: state.collapsedTasks instanceof Set ? state.collapsedTasks : new Set(),
    expandedTaskDetails:
      state.expandedTaskDetails instanceof Set ? state.expandedTaskDetails : new Set(),
    computeTotalDuration: buildGlobalSearchDurationCalculator(childrenByParent),
    getTaskDepthById: () => 0,
    schedulingOnHoldTaskInfoById: buildSchedulingOnHoldTaskInfoMap(tasks, state.settingsCache),
    firstOccurrenceOutOfRangeByTaskId: buildFirstOccurrenceOutOfRangeMap(
      tasks,
      state.settingsCache
    ),
    firstOccurrenceUnscheduledByTaskId: firstOccurrenceUnscheduled.unscheduledById,
    firstOccurrenceUnscheduledOccurrenceDateByTaskId:
      firstOccurrenceUnscheduled.unscheduledOccurrenceDateById,
    suppressCollapseTaskHandleIds: new Set(tasks.map((task) => task.id)),
    hideSummaryRow: false
  };
}

function isGlobalSearchModalOpen(controller) {
  return !controller.nodes.modal.classList.contains("hidden");
}

function createGlobalSearchResultIcon(entry) {
  const iconWrap = document.createElement("span");
  iconWrap.className = "global-search-result-icon inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg";
  iconWrap.setAttribute("aria-hidden", "true");
  iconWrap.setAttribute("data-test-skedpal", "global-search-result-icon");
  iconWrap.innerHTML = entry.iconSvg || searchIconSvg;
  return iconWrap;
}

export function syncGlobalSearchComboboxState(controller, modalOpen = isGlobalSearchModalOpen(controller)) {
  controller.nodes.input.setAttribute("aria-expanded", modalOpen ? "true" : "false");
  const activeDescendant = controller.activeEntryId
    ? getGlobalSearchResultId(controller.activeEntryId)
    : "";
  if (activeDescendant) {
    controller.nodes.input.setAttribute("aria-activedescendant", activeDescendant);
    return;
  }
  if (typeof controller.nodes.input.removeAttribute === "function") {
    controller.nodes.input.removeAttribute("aria-activedescendant");
    return;
  }
  if (controller.nodes.input.attributes) {
    delete controller.nodes.input.attributes["aria-activedescendant"];
  }
}

function createGlobalSearchResultButton(entry, active) {
  const button = document.createElement("button");
  const resultId = getGlobalSearchResultId(entry.id);
  let buttonClassName = "global-search-result flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left";
  if (active) {
    buttonClassName = "global-search-result global-search-result--active flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left";
  }
  button.type = "button";
  button.id = resultId;
  button.className = buttonClassName;
  button.setAttribute("id", resultId);
  button.setAttribute("role", "option");
  button.dataset.globalSearchEntryId = entry.id;
  button.setAttribute("data-global-search-entry-id", entry.id);
  button.setAttribute("data-test-skedpal", "global-search-result");
  button.setAttribute("aria-selected", active ? "true" : "false");

  const textWrap = document.createElement("span");
  textWrap.className = "min-w-0 flex-1";
  textWrap.setAttribute("data-test-skedpal", "global-search-result-text");

  const titleRow = document.createElement("span");
  titleRow.className = "flex min-w-0 items-center gap-2";
  titleRow.setAttribute("data-test-skedpal", "global-search-result-title-row");

  const title = document.createElement("span");
  title.className = "block min-w-0 flex-1 truncate text-[13px] font-medium leading-5";
  title.textContent = entry.title;
  title.setAttribute("data-test-skedpal", "global-search-result-title");

  titleRow.appendChild(title);
  textWrap.appendChild(titleRow);
  button.appendChild(createGlobalSearchResultIcon(entry));
  button.appendChild(textWrap);
  return button;
}

function setClassNamePresence(node, className, present) {
  if (!node) {return;}
  const classes = new Set(String(node.className || "").split(/\s+/).filter(Boolean));
  if (present) {
    classes.add(className);
  } else {
    classes.delete(className);
  }
  node.className = Array.from(classes).join(" ");
}

function applyGlobalSearchTaskCardResultState(surface, entry, active) {
  const resultId = getGlobalSearchResultId(entry.id);
  surface.id = resultId;
  surface.setAttribute("id", resultId);
  surface.setAttribute("role", "option");
  surface.dataset.globalSearchEntryId = entry.id;
  surface.setAttribute("data-global-search-entry-id", entry.id);
  surface.dataset.globalSearchTaskResult = "true";
  surface.setAttribute("data-global-search-task-result", "true");
  surface.setAttribute("aria-selected", active ? "true" : "false");
  surface.dataset.globalSearchTaskPriority = String(Number(entry?.payload?.priority) || 0);
  surface.setAttribute(
    "data-global-search-task-priority",
    String(Number(entry?.payload?.priority) || 0)
  );
  setClassNamePresence(surface, "global-search-result", true);
  setClassNamePresence(surface, "global-search-result--task", true);
  setClassNamePresence(surface, "global-search-result--active", active);
}

function buildGlobalSearchSelectionIcon(testAttr, iconSvg, extraClass = "") {
  const icon = document.createElement("span");
  icon.className = `task-complete-btn__icon ${extraClass}`.trim();
  icon.setAttribute("data-test-skedpal", testAttr);
  icon.setAttribute("aria-hidden", "true");
  icon.innerHTML = iconSvg;
  return icon;
}

function configureGlobalSearchTaskSelectionButton(taskCard, task) {
  const selectButton = taskCard.querySelector('[data-test-skedpal="task-complete-btn"]');
  if (!selectButton) {return;}
  delete selectButton.dataset.completeTask;
  selectButton.removeAttribute?.("data-complete-task");
  selectButton.classList?.remove?.("task-complete-btn--checked");
  selectButton.dataset.globalSearchSelectTask = task.id;
  selectButton.setAttribute("data-global-search-select-task", task.id);
  selectButton.classList?.add?.("global-search-task-select-btn");
  selectButton.setAttribute("data-test-skedpal", "global-search-task-select");
  selectButton.setAttribute("data-skedpal-tooltip", "Select for bulk edit");
  selectButton.setAttribute("aria-label", "Select task for bulk edit");
  selectButton.setAttribute("aria-pressed", "false");
  selectButton.replaceChildren?.(
    buildGlobalSearchSelectionIcon("global-search-task-select-icon-default", checkboxIconSvg, "task-complete-btn__icon--default"),
    buildGlobalSearchSelectionIcon("global-search-task-select-icon-selected", checkboxCheckedIconSvg, "task-complete-btn__icon--hover")
  );
}

function buildGlobalSearchHideResultMenuButton(entry) {
  const button = document.createElement("button");
  button.type = "button";
  button.className =
    "flex w-full items-center gap-2 rounded-lg border-slate-800 px-2 py-1 text-left text-xs text-slate-200 hover:border-lime-400";
  button.dataset.globalSearchHideResult = entry.id;
  button.setAttribute("data-global-search-hide-result", entry.id);
  button.setAttribute("data-test-skedpal", "global-search-hide-result");
  button.setAttribute("data-skedpal-tooltip", "Hide from results");
  button.setAttribute("role", "menuitem");

  const icon = document.createElement("span");
  icon.setAttribute("data-test-skedpal", "global-search-hide-result-icon");
  icon.setAttribute("aria-hidden", "true");
  icon.innerHTML = closeIconSvg;
  button.appendChild(icon);

  const label = document.createElement("span");
  label.textContent = "Hide from results";
  label.setAttribute("data-test-skedpal", "global-search-hide-result-label");
  button.appendChild(label);
  return button;
}

function appendGlobalSearchHideResultAction(taskCard, entry) {
  const menu = taskCard.querySelector?.("[data-task-menu]") || null;
  if (!menu) {return;}
  menu.appendChild(buildGlobalSearchHideResultMenuButton(entry));
}

function createGlobalSearchTaskCardNode(entry, active, taskCardContext) {
  const task = findGlobalSearchTaskById(entry?.payload?.taskId || "");
  if (!task) {
    return createGlobalSearchResultButton(entry, active);
  }
  const taskCard = renderTaskCard(task, taskCardContext || buildGlobalSearchTaskCardContext());
  taskCard.className = `${taskCard.className} global-search-result-task-card`;
  configureGlobalSearchTaskSelectionButton(taskCard, task);
  appendGlobalSearchHideResultAction(taskCard, entry);
  const surface = taskCard.querySelector('[data-test-skedpal="task-card-surface"]');
  surface.dataset.globalSearchResultTaskSurface = "true";
  surface.setAttribute("data-global-search-result-task-surface", "true");
  applyGlobalSearchTaskCardResultState(surface, entry, active);
  return taskCard;
}

export function createGlobalSearchResultNode(controller, entry, taskCardContext = null) {
  const wrap = document.createElement("div");
  wrap.className = "global-search-result-wrap relative";
  wrap.setAttribute("data-test-skedpal", "global-search-result-wrap");
  const resultNode = entry?.kind === "task"
    ? createGlobalSearchTaskCardNode(entry, entry.id === controller.activeEntryId, taskCardContext)
    : createGlobalSearchResultButton(entry, entry.id === controller.activeEntryId);
  wrap.appendChild(resultNode);
  const resultTarget = resultNode.dataset?.globalSearchEntryId
    ? resultNode
    : resultNode.querySelector?.("[data-global-search-entry-id]") || resultNode;
  controller.renderedButtons.set(entry.id, resultTarget);
  return wrap;
}

function createGlobalSearchHiddenResultsAction(controller) {
  const count = Number(controller.hiddenResultCount) || 0;
  if (count <= 0) {return null;}
  const wrap = document.createElement("div");
  wrap.className = "global-search-hidden-results flex items-center gap-2 text-xs";
  wrap.setAttribute("data-test-skedpal", "global-search-hidden-results");

  const label = document.createElement("span");
  label.className = "global-search-hidden-results-label text-slate-400";
  label.textContent = `${count} hidden`;
  label.setAttribute("data-test-skedpal", "global-search-hidden-results-label");
  wrap.appendChild(label);

  const button = document.createElement("button");
  button.type = "button";
  button.className = "global-search-hidden-results-unhide rounded-lg px-2 py-1 font-semibold text-lime-300 hover:bg-lime-400/10";
  button.textContent = "Unhide all";
  button.dataset.globalSearchUnhideResults = "true";
  button.setAttribute("data-global-search-unhide-results", "true");
  button.setAttribute("data-test-skedpal", "global-search-unhide-results");
  wrap.appendChild(button);
  return wrap;
}

export function createGlobalSearchGroupShell(controller, group) {
  const section = document.createElement("section");
  section.className = "global-search-group px-1 py-1";
  section.dataset.globalSearchGroup = group.group;
  section.setAttribute("data-global-search-group", group.group);
  section.setAttribute("data-test-skedpal", "global-search-group");

  const header = document.createElement("div");
  header.className = "global-search-group-header flex items-center gap-2 px-2 pb-1 pt-2";
  header.setAttribute("data-test-skedpal", "global-search-group-header");

  const label = document.createElement("div");
  label.className = "global-search-group-label text-[11px] font-semibold uppercase tracking-[0.18em]";
  label.textContent = group.group;
  label.setAttribute("data-test-skedpal", "global-search-group-label");
  header.appendChild(label);

  if (group.group === "Tasks") {
    const actions = document.createElement("div");
    actions.className = "global-search-group-actions ml-auto flex items-center gap-2";
    actions.setAttribute("data-test-skedpal", "global-search-group-actions");
    [createGlobalSearchHiddenResultsAction(controller), controller.nodes.selectedCount, controller.nodes.selectAll, controller.nodes.bulkEdit]
      .filter(Boolean)
      .forEach((node) => actions.appendChild(node));
    header.appendChild(actions);
  }
  section.appendChild(header);

  const list = document.createElement("div");
  list.className = "grid gap-1";
  list.setAttribute("data-test-skedpal", "global-search-group-list");
  section.appendChild(list);
  return { section, list };
}

export function appendGlobalSearchGroupEntries(controller, list, entries, taskCardContext = null) {
  entries.forEach((entry) => {
    list.appendChild(createGlobalSearchResultNode(controller, entry, taskCardContext));
  });
}

export function createGlobalSearchGroup(controller, group) {
  const { section, list } = createGlobalSearchGroupShell(controller, group);
  const taskCardContext = group.entries.some((entry) => entry?.kind === "task")
    ? buildGlobalSearchTaskCardContext()
    : null;
  appendGlobalSearchGroupEntries(controller, list, group.entries, taskCardContext);
  return section;
}

export function renderEmptyGlobalSearchState(resultsNode) {
  const empty = document.createElement("div");
  empty.className = "global-search-empty px-4 py-8 text-center text-sm";
  empty.textContent = "No matching results.";
  empty.setAttribute("data-test-skedpal", "global-search-empty");
  resultsNode.appendChild(empty);
}

export function renderGlobalSearchHiddenResultsRestore(resultsNode, controller) {
  const action = createGlobalSearchHiddenResultsAction(controller);
  if (!action) {return;}
  action.className += " justify-center px-4 pb-4";
  resultsNode.appendChild(action);
}

function updateGlobalSearchResultButtonState(button, active) {
  if (!button) {return;}
  if (button.dataset?.globalSearchTaskResult === "true") {
    setClassNamePresence(button, "global-search-result--active", active);
    button.setAttribute("aria-selected", active ? "true" : "false");
    return;
  }
  let className = "global-search-result flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left";
  if (active) {
    className = "global-search-result global-search-result--active flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left";
  }
  button.className = className;
  button.setAttribute("aria-selected", active ? "true" : "false");
}

export function syncGlobalSearchActiveButton(controller, previousEntryId = "", modalOpen = isGlobalSearchModalOpen(controller)) {
  controller.resultsVirtualizer?.ensureEntryRendered?.(controller.activeEntryId);
  if (previousEntryId && previousEntryId !== controller.activeEntryId) {
    updateGlobalSearchResultButtonState(controller.renderedButtons.get(previousEntryId), false);
  }
  updateGlobalSearchResultButtonState(
    controller.renderedButtons.get(controller.activeEntryId),
    Boolean(controller.activeEntryId)
  );
  syncGlobalSearchComboboxState(controller, modalOpen);
}
