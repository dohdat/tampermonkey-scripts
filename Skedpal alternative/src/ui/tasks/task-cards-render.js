import { renderTaskCard } from "./task-card.js";
import { isStartFromNotToday, sortTasksByHierarchy, renderInBatches } from "../utils.js";
import {
  FORTY,
  INDEX_NOT_FOUND,
  TWO,
  TASK_FUTURE_START_SEPARATOR_TEST_ID,
  TASK_FUTURE_START_COLLAPSE_LABEL,
  TASK_FUTURE_START_EXPAND_LABEL,
  caretDownIconSvg,
  caretRightIconSvg
} from "../constants.js";

function isTaskStartingInFuture(task, now = new Date()) {
  if (!task || task.completed) {return false;}
  return isStartFromNotToday(task.startFrom, now);
}

export function buildFutureTaskZoneId(sectionId = "", subsectionId = "") {
  const safeSectionId = sectionId || "__none__";
  const safeSubsectionId = subsectionId || "__none__";
  return `section:${safeSectionId}|subsection:${safeSubsectionId}`;
}

function getTaskRootId(task, tasksById) {
  if (!task?.id) {return "";}
  let currentId = task.id;
  let parentId = task.subtaskParentId || "";
  const visited = new Set([task.id]);
  while (parentId && tasksById.has(parentId) && !visited.has(parentId)) {
    visited.add(parentId);
    currentId = parentId;
    parentId = tasksById.get(parentId)?.subtaskParentId || "";
  }
  return currentId;
}

function partitionTasksByFutureStart(tasks, now = new Date()) {
  const safeTasks = Array.isArray(tasks) ? tasks.filter(Boolean) : [];
  const sorted = sortTasksByHierarchy(safeTasks);
  if (sorted.length < TWO) {
    return {
      orderedTasks: sorted,
      separatorIndex: INDEX_NOT_FOUND,
      futureTaskCount: 0
    };
  }
  const tasksById = new Map(sorted.map((task) => [task?.id, task]));
  const groups = [];
  const groupsByRootId = new Map();

  sorted.forEach((task) => {
    if (!task) {return;}
    const rootId = getTaskRootId(task, tasksById);
    if (!groupsByRootId.has(rootId)) {
      const group = {
        rootId,
        tasks: [],
        isFuture: false
      };
      groupsByRootId.set(rootId, group);
      groups.push(group);
    }
    const group = groupsByRootId.get(rootId);
    group.tasks.push(task);
    group.isFuture = group.isFuture || isTaskStartingInFuture(task, now);
  });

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
  return partitionTasksByFutureStart(tasks, now).separatorIndex;
}

function hideFutureTaskCard(card) {
  if (!card?.dataset?.taskId) {return;}
  if (card.hidden) {return;}
  card.hidden = true;
  card.setAttribute("aria-hidden", "true");
  card.classList.add("hidden");
  card.dataset.taskFutureStartHidden = "true";
}

function hideCollapsedTaskCard(card) {
  if (!card?.dataset?.taskId) {return;}
  card.hidden = true;
  card.setAttribute("aria-hidden", "true");
  card.classList.add("hidden");
  card.dataset.taskCollapsedHidden = "true";
}

function buildFutureTaskSeparator(zoneId, futureTaskCount, isCollapsed) {
  const separator = document.createElement("button");
  separator.type = "button";
  separator.className = "task-future-start-separator";
  if (isCollapsed) {
    separator.classList.add("task-future-start-separator--collapsed");
  } else {
    separator.classList.remove("task-future-start-separator--collapsed");
  }
  separator.dataset.toggleFutureStartCollapse = zoneId || "";
  separator.dataset.futureTaskCount = String(Math.max(1, Number(futureTaskCount) || 1));
  separator.setAttribute("data-test-skedpal", TASK_FUTURE_START_SEPARATOR_TEST_ID);
  separator.setAttribute("aria-expanded", isCollapsed ? "false" : "true");
  separator.setAttribute(
    "aria-label",
    isCollapsed ? TASK_FUTURE_START_EXPAND_LABEL : TASK_FUTURE_START_COLLAPSE_LABEL
  );

  const icon = document.createElement("span");
  icon.className = "task-future-start-separator__icon";
  icon.setAttribute("aria-hidden", "true");
  icon.setAttribute("data-test-skedpal", "task-future-start-separator-icon");
  icon.innerHTML = isCollapsed ? caretRightIconSvg : caretDownIconSvg;

  const pill = document.createElement("span");
  pill.className = "task-future-start-separator__pill";
  pill.setAttribute("data-test-skedpal", "task-future-start-separator-pill");
  if (isCollapsed) {
    const summary = document.createElement("span");
    summary.className = "task-future-start-separator__summary";
    summary.setAttribute("data-test-skedpal", "task-future-start-separator-summary");
    summary.textContent = `${futureTaskCount} task${futureTaskCount === 1 ? "" : "s"}`;
    pill.appendChild(summary);
  }
  pill.appendChild(icon);

  separator.appendChild(pill);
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
    futureTaskCount = 0
  } = options;
  tasks.forEach((task, batchIndex) => {
    const taskIndex = offset + batchIndex;
    if (separatorIndex === taskIndex) {
      target.appendChild(
        buildFutureTaskSeparator(futureStartZoneId, futureTaskCount, futureStartCollapsed)
      );
    }
    const card = renderTaskCard(task, context);
    if (context?.hasCollapsedAncestor?.(task.id)) {
      hideCollapsedTaskCard(card);
    }
    if (separatorIndex !== INDEX_NOT_FOUND && taskIndex >= separatorIndex && futureStartCollapsed) {
      hideFutureTaskCard(card);
    }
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
  if (partition.orderedTasks.length <= batchSize) {
    appendRenderedTaskBatch(container, partition.orderedTasks, context, separatorIndex, 0, {
      futureStartZoneId,
      futureStartCollapsed,
      futureTaskCount: partition.futureTaskCount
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
        futureTaskCount: partition.futureTaskCount
      });
      renderedCount += batch.length;
      container.appendChild(fragment);
    },
    onComplete
  });
}
