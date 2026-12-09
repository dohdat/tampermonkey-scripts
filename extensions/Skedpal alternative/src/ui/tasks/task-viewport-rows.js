import {
  TASK_VIEWPORT_IDLE_MS,
  TASK_VIEWPORT_ROW_BATCH_SIZE,
  TASK_VIEWPORT_ROW_BUFFER_PX,
  TASK_VIEWPORT_VISITED_ROW_LIMIT,
  TASK_VIRTUALIZATION_THRESHOLD,
  TWO
} from "../constants.js";
import { state } from "../state/page-state.js";
import { buildTaskCardShell, renderTaskCard } from "./task-card.js";
import { serializeZoomFilter } from "./task-view-signature.js";

const rows = new Map();
const pending = new Set();
const prefetched = new Set();
let observer = null;
let idleTimer;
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
    expandedTaskDetails: state.expandedTaskDetails
  }, card);
}

function canReleaseTaskViewportRow(card, row) {
  return row?.mounted && !row.inViewport && !state.expandedTaskDetails.has(row.task.id) &&
      state.taskMenuOpenId !== row.task.id && !card.matches(":focus-within, :has(.task-title-row--editing)");
}

function releaseTaskViewportRow(card, row, height) {
  // Keep the same row node and height for range selection and Sortable's drop calculations.
  if (height > 0) {row.surface.style.minHeight = `${height}px`;}
  card.replaceChildren(row.surface);
  row.surface.replaceChildren();
  card.dataset.taskViewportPlaceholder = "true";
  card.setAttribute("aria-label", row.task.title || "Untitled task");
  row.mounted = false;
}

function collectRowReleases(releases, queued, limit) {
  if (queued.size <= limit) {return;}
  for (const card of queued) {
    queued.delete(card);
    const row = rows.get(card);
    if (canReleaseTaskViewportRow(card, row)) {
      const height = queued === prefetched || !row.height
        ? row.surface.getBoundingClientRect().height || row.height
        : row.height;
      releases.push({ card, row, height });
    }
    if (queued.size === limit) {break;}
  }
}

function releaseOffscreenRows(visitedLimit, prefetchLimit = 0) {
  if (state.draggingTaskId) {return;}
  const releases = [];
  collectRowReleases(releases, pending, visitedLimit);
  collectRowReleases(releases, prefetched, prefetchLimit);
  releases.forEach(({ card, row, height }) => releaseTaskViewportRow(card, row, height));
}

function scheduleViewportCleanup() {
  clearTimeout(idleTimer);
  if (pending.size > TASK_VIEWPORT_VISITED_ROW_LIMIT || prefetched.size) {
    idleTimer = setTimeout(() => releaseOffscreenRows(TASK_VIEWPORT_VISITED_ROW_LIMIT), TASK_VIEWPORT_IDLE_MS);
  }
}

export function syncTaskViewportRow(card) {
  const row = rows.get(card);
  if (!row) {return;}
  if (row.inViewport) {
    mountTaskViewportRow(card);
  } else if (canReleaseTaskViewportRow(card, row)) {
    pending.add(card);
    scheduleViewportCleanup();
  }
}

function prefetchRow(card, row) {
  if (row.inViewport || row.mounted || card.hidden) {return;}
  mountTaskViewportRow(card);
  if (row.mounted) {prefetched.add(card);}
}

function mountViewportBatch({ target, rootBounds, boundingClientRect }) {
  mountTaskViewportRow(target);
  if (state.draggingTaskId || !rootBounds || !boundingClientRect) {return;}
  const towardBottom = boundingClientRect.top >= rootBounds.top + rootBounds.height / TWO;
  const siblingKey = towardBottom ? "nextElementSibling" : "previousElementSibling";
  let sibling = target[siblingKey];
  // Prepare nearby siblings together so consecutive scroll frames can reuse their markup.
  for (let index = 0; sibling && index < TASK_VIEWPORT_ROW_BATCH_SIZE &&
    prefetched.size < TASK_VIEWPORT_ROW_BATCH_SIZE * TWO; index++) {
    const row = rows.get(sibling);
    if (!row) {break;}
    prefetchRow(sibling, row);
    sibling = sibling[siblingKey];
  }
}

function handleViewportEntries(entries) {
  const entering = [];
  for (const entry of entries) {
    const { target, isIntersecting, boundingClientRect } = entry;
    const row = rows.get(target);
    if (!row) {continue;}
    row.inViewport = isIntersecting;
    row.height = boundingClientRect?.height || row.height;
    if (isIntersecting) {
      pending.delete(target);
      prefetched.delete(target);
      if (!row.mounted && !target.hidden) {entering.push(entry);}
    } else if (row.mounted && !prefetched.has(target)) {
      pending.add(target);
    }
  }
  // Keep recently visited rows ready for reverse scrolling. Measure evictions before writing to the DOM.
  releaseOffscreenRows(TASK_VIEWPORT_VISITED_ROW_LIMIT,
    entering.length ? TASK_VIEWPORT_ROW_BATCH_SIZE : TASK_VIEWPORT_ROW_BATCH_SIZE * TWO);
  entering.forEach(mountViewportBatch);
  scheduleViewportCleanup();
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

export function mountVisibleTaskViewportRows(buffer = 0) {
  if (rows.size === 0) {return;}
  const bottom = document.documentElement.clientHeight + buffer;
  // Read the placeholder geometry together before mounting any more cards.
  const visibleCards = [...rows.keys()].filter((card) => {
    if (card.hidden) {return false;}
    const bounds = card.getBoundingClientRect();
    return bounds.height > 0 && bounds.bottom > -buffer && bounds.top < bottom;
  });
  visibleCards.forEach(mountTaskViewportRow);
}

export function restoreTaskViewportRows(scrollTop) {
  if (!Number.isFinite(scrollTop)) {return;}
  const scroller = document.scrollingElement;
  if (!scroller) {return;}
  rows.forEach((row, card) => {
    if (state.expandedTaskDetails.has(row.task.id)) {mountTaskViewportRow(card);}
  });
  scroller.scrollTop = scrollTop;
  mountVisibleTaskViewportRows(TASK_VIEWPORT_ROW_BUFFER_PX);
}

export function flushTaskViewportRows() {
  clearTimeout(idleTimer);
  releaseOffscreenRows(0);
}

export function destroyTaskViewportRows() {
  clearTimeout(idleTimer);
  observer?.disconnect();
  observer = null;
  rows.clear();
  pending.clear();
  prefetched.clear();
}
