import { TASK_VIEWPORT_ROW_BUFFER_PX, TASK_VIRTUALIZATION_THRESHOLD } from "../constants.js";
import { state } from "../state/page-state.js";
import { buildTaskCardShell, renderTaskCard } from "./task-card.js";
import { serializeZoomFilter } from "./task-view-signature.js";

const rows = new Map();
const pending = new Set();
let observer = null;
let lastRenderedZoom = null;

export function shouldUseTaskViewportRows(count) {
  return count > TASK_VIRTUALIZATION_THRESHOLD && typeof IntersectionObserver === "function";
}

export function prepareTaskViewportRefresh(taskList, context) {
  const zoom = serializeZoomFilter(state.zoomFilter);
  context.renderViewportRowsImmediately = lastRenderedZoom === zoom && taskList.children.length > 0 &&
    shouldUseTaskViewportRows(context.viewportTaskCount);
  lastRenderedZoom = zoom;
  return context.renderViewportRowsImmediately ? document.scrollingElement?.scrollTop : undefined;
}

export function mountTaskViewportRow(card) {
  const row = rows.get(card);
  if (!row || row.mounted || card.hidden || !card.isConnected) {return;}
  row.mounted = true;
  delete card.dataset.taskViewportPlaceholder;
  card.removeAttribute("aria-label");
  row.surface.style.minHeight = "";
  const task = state.tasksCache.find((task) => task.id === row.task.id) || row.task;
  renderTaskCard(task, {
    ...row.context,
    collapsedTasks: state.collapsedTasks,
    expandedTaskDetails: state.expandedTaskDetails,
    taskAddAnimationIds: row.hasMountedBefore ? undefined : row.context.taskAddAnimationIds
  }, card);
  row.hasMountedBefore = true;
}

function releaseTaskViewportRow(card, row) {
  if (!row.mounted || state.expandedTaskDetails.has(row.task.id) ||
      state.taskMenuOpenId === row.task.id ||
      card.matches(":focus-within, :has(.task-title-row--editing)")) {return;}
  if (state.draggingTaskId) {
    pending.add(card);
    return;
  }
  const height = row.height || row.surface.getBoundingClientRect().height;
  // Keep the same row node and height for range selection and Sortable's drop calculations.
  if (height > 0) {row.surface.style.minHeight = `${height}px`;}
  card.replaceChildren(row.surface);
  row.surface.replaceChildren();
  card.dataset.taskViewportPlaceholder = "true";
  card.setAttribute("aria-label", row.task.title || "Untitled task");
  row.mounted = false;
}

export function syncTaskViewportRow(card) {
  const row = rows.get(card);
  if (!row) {return;}
  if (row.inViewport) {
    mountTaskViewportRow(card);
  } else {
    releaseTaskViewportRow(card, row);
  }
}

function handleViewportEntries(entries) {
  entries.forEach((entry) => {
    const card = entry.target;
    const row = rows.get(card);
    if (!row) {return;}
    row.inViewport = entry.isIntersecting;
    row.height = entry.boundingClientRect?.height || row.height;
    syncTaskViewportRow(card);
  });
}

export function buildTaskViewportRow(task, context) {
  const card = buildTaskCardShell(task, {
    depth: context.getTaskDepthById(task.id),
    timeMapById: context.timeMapById
  });
  card.dataset.taskViewportPlaceholder = "true";
  card.setAttribute("aria-label", task.title || "Untitled task");
  rows.set(card, { task, context, surface: card.children[0], mounted: false, inViewport: false });
  observer ??= new IntersectionObserver(handleViewportEntries, { rootMargin: `${TASK_VIEWPORT_ROW_BUFFER_PX}px 0px` });
  observer.observe(card);
  return card;
}

export function restoreTaskViewportRows(scrollTop) {
  if (!Number.isFinite(scrollTop)) {return;}
  const scroller = document.scrollingElement;
  if (!scroller) {return;}
  rows.forEach((row, card) => {
    if (state.expandedTaskDetails.has(row.task.id)) {mountTaskViewportRow(card);}
  });
  scroller.scrollTop = scrollTop;
  const bottom = document.documentElement.clientHeight + TASK_VIEWPORT_ROW_BUFFER_PX;
  // Read the placeholder geometry together before mounting any more cards.
  const visibleCards = [...rows.keys()].filter((card) => {
    if (card.hidden) {return false;}
    const bounds = card.getBoundingClientRect();
    return bounds.height > 0 && bounds.bottom > -TASK_VIEWPORT_ROW_BUFFER_PX && bounds.top < bottom;
  });
  visibleCards.forEach(mountTaskViewportRow);
}

export function flushTaskViewportRows() {
  if (state.draggingTaskId) {return;}
  const cards = [...pending];
  pending.clear();
  cards.forEach(syncTaskViewportRow);
}

export function destroyTaskViewportRows() {
  observer?.disconnect();
  observer = null;
  rows.clear();
  pending.clear();
}
