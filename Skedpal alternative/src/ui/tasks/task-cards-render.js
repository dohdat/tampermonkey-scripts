import { renderTaskCard } from "./task-card.js";
import { isStartFromNotToday, sortTasksByHierarchy, renderInBatches } from "../utils.js";
import {
  FORTY,
  INDEX_NOT_FOUND,
  TWO
} from "../constants.js";

function isTaskStartingInFuture(task, now = new Date()) {
  if (!task || task.completed) {return false;}
  return isStartFromNotToday(task.startFrom, now);
}

export function getFutureTaskSeparatorIndex(tasks, now = new Date()) {
  if (!Array.isArray(tasks) || tasks.length < TWO) {return INDEX_NOT_FOUND;}
  return tasks.findIndex((task) => isTaskStartingInFuture(task, now));
}

function buildFutureTaskSeparator() {
  const separator = document.createElement("div");
  separator.className = "task-future-start-separator";
  separator.setAttribute("data-test-skedpal", "task-future-start-separator");
  return separator;
}

function appendRenderedTaskBatch(target, tasks, context, separatorIndex = INDEX_NOT_FOUND, offset = 0) {
  tasks.forEach((task, batchIndex) => {
    if (separatorIndex === offset + batchIndex) {
      target.appendChild(buildFutureTaskSeparator());
    }
    target.appendChild(renderTaskCard(task, context));
  });
}

export function renderTaskCards(container, tasks, context, options = {}) {
  const sorted = sortTasksByHierarchy(tasks);
  if (!sorted.length) {return;}
  const {
    batchSize = FORTY,
    shouldCancel,
    showFutureStartSeparator = false,
    now = new Date()
  } = options;
  const cancelCheck = typeof shouldCancel === "function" ? shouldCancel : null;
  const rawSeparatorIndex = showFutureStartSeparator
    ? getFutureTaskSeparatorIndex(sorted, now)
    : INDEX_NOT_FOUND;
  const separatorIndex = rawSeparatorIndex > 0 ? rawSeparatorIndex : INDEX_NOT_FOUND;
  if (sorted.length <= batchSize) {
    appendRenderedTaskBatch(container, sorted, context, separatorIndex);
    return;
  }
  let renderedCount = 0;
  renderInBatches({
    items: sorted,
    batchSize,
    shouldCancel: cancelCheck,
    renderBatch: (batch) => {
      const fragment = document.createDocumentFragment();
      appendRenderedTaskBatch(fragment, batch, context, separatorIndex, renderedCount);
      renderedCount += batch.length;
      container.appendChild(fragment);
    }
  });
}
