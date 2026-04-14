import { renderTaskCard } from "./task-card.js";
import { isStartFromNotToday, sortTasksByHierarchy, renderInBatches } from "../utils.js";
import {
  FORTY,
  INDEX_NOT_FOUND,
  TWO,
  TASK_FUTURE_START_COLLAPSE_LABEL,
  TASK_FUTURE_START_EXPAND_LABEL,
  caretDownIconSvg,
  caretRightIconSvg
} from "../constants.js";

function isTaskStartingInFuture(task, now = new Date()) {
  if (!task || task.completed) {return false;}
  return isStartFromNotToday(task.startFrom, now);
}

export function getFutureTaskSeparatorIndex(tasks, now = new Date()) {
  if (!Array.isArray(tasks) || tasks.length < TWO) {return INDEX_NOT_FOUND;}
  return tasks.findIndex((task) => isTaskStartingInFuture(task, now));
}

export function buildFutureTaskZoneId(sectionId = "", subsectionId = "") {
  const safeSectionId = sectionId || "__none__";
  const safeSubsectionId = subsectionId || "__none__";
  return `section:${safeSectionId}|subsection:${safeSubsectionId}`;
}

function countFutureTaskGroups(tasks, separatorIndex) {
  if (!Array.isArray(tasks) || separatorIndex === INDEX_NOT_FOUND || separatorIndex < 0) {
    return 0;
  }
  const futureTasks = tasks.slice(separatorIndex);
  if (!futureTasks.length) {return 0;}
  const futureTaskIds = new Set(futureTasks.map((task) => task?.id).filter(Boolean));
  return futureTasks.reduce((count, task) => {
    if (!task) {return count;}
    return task.subtaskParentId && futureTaskIds.has(task.subtaskParentId) ? count : count + 1;
  }, 0);
}

function hideFutureTaskCard(card) {
  if (!card?.dataset?.taskId) {return;}
  card.hidden = true;
  card.setAttribute("aria-hidden", "true");
  card.classList.add("hidden");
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
  separator.setAttribute("data-test-skedpal", "task-future-start-separator");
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
    if (separatorIndex !== INDEX_NOT_FOUND && taskIndex >= separatorIndex && futureStartCollapsed) {
      hideFutureTaskCard(card);
    }
    target.appendChild(card);
  });
}

export function renderTaskCards(container, tasks, context, options = {}) {
  const sorted = sortTasksByHierarchy(tasks);
  if (!sorted.length) {return;}
  const {
    batchSize = FORTY,
    shouldCancel,
    showFutureStartSeparator = false,
    now = new Date(),
    futureStartZoneId = "",
    futureStartCollapsed = false
  } = options;
  const cancelCheck = typeof shouldCancel === "function" ? shouldCancel : null;
  const rawSeparatorIndex = showFutureStartSeparator
    ? getFutureTaskSeparatorIndex(sorted, now)
    : INDEX_NOT_FOUND;
  const separatorIndex = rawSeparatorIndex > 0 ? rawSeparatorIndex : INDEX_NOT_FOUND;
  const futureTaskCount = countFutureTaskGroups(sorted, separatorIndex);
  if (sorted.length <= batchSize) {
    appendRenderedTaskBatch(container, sorted, context, separatorIndex, 0, {
      futureStartZoneId,
      futureStartCollapsed,
      futureTaskCount
    });
    return;
  }
  let renderedCount = 0;
  renderInBatches({
    items: sorted,
    batchSize,
    shouldCancel: cancelCheck,
    renderBatch: (batch) => {
      const fragment = document.createDocumentFragment();
      appendRenderedTaskBatch(fragment, batch, context, separatorIndex, renderedCount, {
        futureStartZoneId,
        futureStartCollapsed,
        futureTaskCount
      });
      renderedCount += batch.length;
      container.appendChild(fragment);
    }
  });
}
