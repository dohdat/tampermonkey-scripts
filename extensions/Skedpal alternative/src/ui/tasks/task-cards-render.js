import { buildTaskViewportRow, shouldUseTaskViewportRows } from "./task-viewport-rows.js";
import { buildDeferredTaskCard, renderTaskCard } from "./task-card.js";
import { sortTasksByHierarchy, renderInBatches } from "../utils.js";
import { groupTasksByFutureStart } from "./task-future-start.js";
import {
  FORTY,
  INDEX_NOT_FOUND,
  TWO,
  TASK_FUTURE_START_SEPARATOR_TEST_ID,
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

function buildFutureTaskSeparator(zoneId, futureTaskCount, isCollapsed) {
  const separator = document.createElement("button");
  separator.type = "button";
  separator.className = "task-future-start-separator";
  separator.dataset.toggleFutureStartCollapse = zoneId || "";
  separator.setAttribute("data-test-skedpal", TASK_FUTURE_START_SEPARATOR_TEST_ID);
  separator.setAttribute("aria-expanded", isCollapsed ? "false" : "true");

  const icon = document.createElement("span");
  icon.className = "task-future-start-separator__icon";
  icon.setAttribute("aria-hidden", "true");
  icon.setAttribute("data-test-skedpal", "task-future-start-separator-icon");
  icon.innerHTML = caretDownIconSvg;

  const label = document.createElement("span");
  label.setAttribute("data-test-skedpal", "task-future-start-separator-label");
  label.textContent = TASK_FUTURE_START_SECTION_LABEL;

  const summary = document.createElement("span");
  summary.className = "task-future-start-separator__summary";
  summary.setAttribute("data-test-skedpal", "task-future-start-separator-summary");
  summary.textContent = `${futureTaskCount} task${futureTaskCount === 1 ? "" : "s"}`;

  const text = document.createElement("span");
  text.className = "task-future-start-separator__text";
  text.setAttribute("data-test-skedpal", "task-future-start-separator-text");
  text.appendChild(label);
  text.appendChild(summary);
  separator.appendChild(icon);
  separator.appendChild(text);
  return separator;
}

function appendRenderedTaskBatch(
  target,
  tasks,
  context,
  separatorIndex = INDEX_NOT_FOUND,
  offset = 0,
  options = {}
) {
  const {
    futureStartZoneId = "",
    futureStartCollapsed = false,
    futureTaskCount = 0,
    viewportRows
  } = options;
  tasks.forEach((task, batchIndex) => {
    const taskIndex = offset + batchIndex;
    if (separatorIndex === taskIndex) {
      target.appendChild(
        buildFutureTaskSeparator(futureStartZoneId, futureTaskCount, futureStartCollapsed)
      );
    }
    const collapsed = context?.hasCollapsedAncestor?.(task.id);
    const startsLater = separatorIndex !== INDEX_NOT_FOUND && taskIndex >= separatorIndex && futureStartCollapsed;
    const card = renderDisclosureTaskCard(task, context, collapsed, startsLater, viewportRows);
    target.appendChild(card);
  });
}

export function renderTaskCards(container, tasks, context, options = {}) {
  const hierarchySorted = sortTasksByHierarchy(tasks);
  const {
    batchSize = FORTY,
    onComplete,
    shouldCancel,
    showFutureStartSeparator = false,
    now = new Date(),
    futureStartZoneId = "",
    futureStartCollapsed = false
  } = options;
  if (!hierarchySorted.length) {
    onComplete?.();
    return;
  }
  const cancelCheck = typeof shouldCancel === "function" ? shouldCancel : null;
  const partition = showFutureStartSeparator
    ? partitionTasksByFutureStart(hierarchySorted, now)
    : {
      orderedTasks: hierarchySorted,
      separatorIndex: INDEX_NOT_FOUND,
      futureTaskCount: 0
    };
  const separatorIndex = partition.separatorIndex > 0
    ? partition.separatorIndex
    : INDEX_NOT_FOUND;
  const viewportRows = shouldUseTaskViewportRows(context?.viewportTaskCount ?? partition.orderedTasks.length);
  if (partition.orderedTasks.length <= batchSize || context?.renderViewportRowsImmediately) {
    appendRenderedTaskBatch(container, partition.orderedTasks, context, separatorIndex, 0, {
      futureStartZoneId,
      futureStartCollapsed,
      futureTaskCount: partition.futureTaskCount,
      viewportRows
    });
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
      appendRenderedTaskBatch(fragment, batch, context, separatorIndex, renderedCount, {
        futureStartZoneId,
        futureStartCollapsed,
        futureTaskCount: partition.futureTaskCount,
        viewportRows
      });
      renderedCount += batch.length;
      container.appendChild(fragment);
    },
    onComplete
  });
}
