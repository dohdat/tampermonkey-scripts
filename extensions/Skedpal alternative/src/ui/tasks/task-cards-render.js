import { buildTaskViewportRow, shouldUseTaskViewportRows } from "./task-viewport-rows.js";
import { buildDeferredTaskCard, renderTaskCard } from "./task-card.js";
import { sortTasksByHierarchy, renderInBatches } from "../utils.js";
import { groupTasksByFutureStart } from "./task-future-start.js";
import {
  FORTY,
  INDEX_NOT_FOUND,
  TWO,
  TASK_FUTURE_START_TOGGLE_TEST_ID,
  TASK_FUTURE_START_SECTION_LABEL,
  caretDownIconSvg
} from "../constants.js";

export function buildFutureTaskZoneId(sectionId = "", subsectionId = "") {
  const safeSectionId = sectionId || "__none__";
  const safeSubsectionId = subsectionId || "__none__";
  return `section:${safeSectionId}|subsection:${safeSubsectionId}`;
}

function partitionTasksByFutureStart(sorted, now = new Date()) {
  if (sorted.length < TWO) {
    return {
      orderedTasks: sorted,
      separatorIndex: INDEX_NOT_FOUND,
      futureTaskCount: 0
    };
  }
  const groups = groupTasksByFutureStart(sorted, now);

  const futureGroups = groups.filter((group) => group.isFuture);
  const nonFutureGroups = groups.filter((group) => !group.isFuture);
  if (!futureGroups.length || !nonFutureGroups.length) {
    return {
      orderedTasks: sorted,
      separatorIndex: INDEX_NOT_FOUND,
      futureTaskCount: 0
    };
  }

  const orderedTasks = [...nonFutureGroups, ...futureGroups].flatMap((group) => group.tasks);
  return {
    orderedTasks,
    separatorIndex: nonFutureGroups.reduce((count, group) => count + group.tasks.length, 0),
    futureTaskCount: futureGroups.length
  };
}

export function getFutureTaskSeparatorIndex(tasks, now = new Date()) {
  const safeTasks = Array.isArray(tasks) ? tasks.filter(Boolean) : [];
  return partitionTasksByFutureStart(sortTasksByHierarchy(safeTasks), now).separatorIndex;
}

function renderDisclosureTaskCard(task, context, collapsed, startsLater, viewportRows) {
  const hidden = collapsed || startsLater;
  if (!hidden && !viewportRows) {return renderTaskCard(task, context);}
  const card = viewportRows ? buildTaskViewportRow(task, context) : buildDeferredTaskCard(task, context);
  if (!hidden) {return card;}
  card.hidden = true;
  card.setAttribute("aria-hidden", "true");
  card.classList.add("hidden");
  if (collapsed) {card.dataset.taskCollapsedHidden = "true";}
  if (startsLater) {card.dataset.taskFutureStartHidden = "true";}
  return card;
}

function buildFutureTaskToggle(zoneId, listId, futureTaskCount, isCollapsed) {
  const toggle = document.createElement("button");
  toggle.type = "button";
  toggle.className = "task-future-start-toggle";
  toggle.dataset.toggleFutureStartCollapse = zoneId;
  toggle.setAttribute("data-test-skedpal", TASK_FUTURE_START_TOGGLE_TEST_ID);
  toggle.setAttribute("aria-controls", listId);
  toggle.setAttribute("aria-expanded", isCollapsed ? "false" : "true");
  toggle.setAttribute("aria-label", `${TASK_FUTURE_START_SECTION_LABEL}, ${futureTaskCount} task${futureTaskCount === 1 ? "" : "s"}`);

  const icon = document.createElement("span");
  icon.className = "task-future-start-toggle__icon";
  icon.setAttribute("aria-hidden", "true");
  icon.setAttribute("data-test-skedpal", "task-future-start-toggle-icon");
  icon.innerHTML = caretDownIconSvg;

  const label = document.createElement("span");
  label.setAttribute("data-test-skedpal", "task-future-start-toggle-label");
  label.textContent = TASK_FUTURE_START_SECTION_LABEL;

  const summary = document.createElement("span");
  summary.className = "task-future-start-toggle__summary";
  summary.setAttribute("data-test-skedpal", "task-future-start-toggle-summary");
  summary.textContent = `· ${futureTaskCount}`;

  toggle.appendChild(label);
  toggle.appendChild(summary);
  toggle.appendChild(icon);
  return toggle;
}

function appendRenderedTaskBatch(
  target,
  tasks,
  context,
  separatorIndex,
  offset,
  { futureStartCollapsed, viewportRows }
) {
  tasks.forEach((task, batchIndex) => {
    const isFutureGroup = separatorIndex > 0 && offset + batchIndex >= separatorIndex;
    const collapsed = context?.hasCollapsedAncestor?.(task.id);
    const card = renderDisclosureTaskCard(task, context, collapsed, isFutureGroup && futureStartCollapsed, viewportRows);
    if (isFutureGroup) {card.dataset.taskFutureStartGroup = "true";}
    target.appendChild(card);
  });
}

export function renderTaskCards(container, tasks, context, options = {}) {
  const hierarchySorted = sortTasksByHierarchy(tasks);
  const {
    batchSize = FORTY,
    onComplete,
    shouldCancel,
    appendFutureStartToggle,
    now = new Date(),
    futureStartZoneId = "",
    futureStartCollapsed = false
  } = options;
  if (!hierarchySorted.length) {
    onComplete?.();
    return;
  }
  const cancelCheck = typeof shouldCancel === "function" ? shouldCancel : null;
  const partition = appendFutureStartToggle
    ? partitionTasksByFutureStart(hierarchySorted, now)
    : {
      orderedTasks: hierarchySorted,
      separatorIndex: INDEX_NOT_FOUND,
      futureTaskCount: 0
    };
  const { separatorIndex } = partition;
  let futureStartToggle;
  if (separatorIndex > 0) {
    container.id = `${TASK_FUTURE_START_TOGGLE_TEST_ID}-${encodeURIComponent(futureStartZoneId)}`;
    futureStartToggle = buildFutureTaskToggle(futureStartZoneId, container.id, partition.futureTaskCount, futureStartCollapsed);
    appendFutureStartToggle(futureStartToggle);
  }
  const viewportRows = shouldUseTaskViewportRows(context?.viewportTaskCount ?? partition.orderedTasks.length);
  function appendBatch(target, tasks, offset) {
    appendRenderedTaskBatch(target, tasks, context, separatorIndex, offset, {
      futureStartCollapsed: futureStartToggle?.getAttribute("aria-expanded") === "false",
      viewportRows
    });
  }
  if (partition.orderedTasks.length <= batchSize || context?.renderViewportRowsImmediately) {
    appendBatch(container, partition.orderedTasks, 0);
    onComplete?.();
    return;
  }
  let renderedCount = 0;
  renderInBatches({
    items: partition.orderedTasks,
    batchSize,
    shouldCancel: cancelCheck,
    renderBatch: (batch) => {
      const fragment = document.createDocumentFragment();
      appendBatch(fragment, batch, renderedCount);
      renderedCount += batch.length;
      container.appendChild(fragment);
    },
    onComplete
  });
}
