import {
  appendGlobalSearchGroupEntries,
  buildGlobalSearchTaskCardContext,
  createGlobalSearchGroup,
  createGlobalSearchGroupShell,
  syncGlobalSearchComboboxState
} from "./global-search-results.js";
import { syncGlobalSearchRenderedSelection } from "./global-search-selection.js";
import { hasActiveGlobalSearchFilters } from "./global-search-task-filters.js";

const GLOBAL_SEARCH_SYNC_RENDER_LIMIT = 24;
const GLOBAL_SEARCH_INITIAL_RENDER_LIMIT = 16;
const GLOBAL_SEARCH_RENDER_CHUNK_SIZE = 6;
const scheduleGlobalSearchFrame =
  typeof globalThis.requestAnimationFrame === "function"
    ? globalThis.requestAnimationFrame.bind(globalThis)
    : (callback) => globalThis.setTimeout(callback, 0);
const cancelGlobalSearchFrame =
  typeof globalThis.cancelAnimationFrame === "function"
    ? globalThis.cancelAnimationFrame.bind(globalThis)
    : (id) => globalThis.clearTimeout(id);

function hasGlobalSearchVisibleQuery(controller, query = "") {
  return Boolean(String(query || "").trim()) || hasActiveGlobalSearchFilters(controller.filters);
}

export function syncGlobalSearchMatchCount(controller, query = "") {
  const node = controller.nodes.matchCount;
  if (!node) {return;}
  const shouldShow = hasGlobalSearchVisibleQuery(controller, query);
  node.classList?.toggle("hidden", !shouldShow);
  if (!shouldShow) {
    node.textContent = "";
    return;
  }
  node.textContent = `${controller.currentEntries.length} ${controller.currentEntries.length === 1 ? "match" : "matches"}`;
}

export function ensureGlobalSearchActiveResultVisible(controller) {
  controller.renderedButtons.get(controller.activeEntryId)?.scrollIntoView?.({ block: "nearest" });
}

export function cancelGlobalSearchResultsRender(controller) {
  if (controller.resultsRenderFrameId !== null) {
    cancelGlobalSearchFrame(controller.resultsRenderFrameId);
    controller.resultsRenderFrameId = null;
  }
  controller.resultsRenderToken += 1;
  controller.resultsRenderingPending = false;
  controller.nodes.results?.classList?.remove?.("global-search-results--pending");
  controller.nodes.results?.setAttribute?.("aria-busy", "false");
}

function finishGlobalSearchPartialResultsRender(controller, query = "", { syncSelection = false } = {}) {
  if (syncSelection) {
    syncGlobalSearchRenderedSelection(controller);
  }
  syncGlobalSearchComboboxState(controller);
  syncGlobalSearchMatchCount(controller, query);
}

function finishGlobalSearchResultsRender(controller, query = "") {
  finishGlobalSearchPartialResultsRender(controller, query, { syncSelection: true });
  ensureGlobalSearchActiveResultVisible(controller);
}

function createGlobalSearchResultGroupQueue(controller, group) {
  const { section, list } = createGlobalSearchGroupShell(controller, group);
  controller.nodes.results.appendChild(section);
  return {
    group,
    list,
    index: 0,
    taskCardContext: group.entries.some((entry) => entry?.kind === "task")
      ? buildGlobalSearchTaskCardContext()
      : null
  };
}

function appendGlobalSearchResultQueueEntries(controller, queue, maxCount) {
  const end = Math.min(queue.index + maxCount, queue.group.entries.length);
  appendGlobalSearchGroupEntries(
    controller,
    queue.list,
    queue.group.entries.slice(queue.index, end),
    queue.taskCardContext
  );
  const appended = end - queue.index;
  queue.index = end;
  return appended;
}

function appendGlobalSearchResultQueueBatch(controller, queues, maxCount) {
  let remaining = maxCount;
  queues.forEach((queue) => {
    if (remaining <= 0 || queue.index >= queue.group.entries.length) {return;}
    remaining -= appendGlobalSearchResultQueueEntries(controller, queue, remaining);
  });
}

function hasPendingGlobalSearchResultQueueEntries(queues) {
  return queues.some((queue) => queue.index < queue.group.entries.length);
}

function renderGlobalSearchResultGroupsChunked(controller, groups, query = "") {
  const queues = groups.map((group) => createGlobalSearchResultGroupQueue(controller, group));
  const renderToken = controller.resultsRenderToken;
  controller.resultsRenderingPending = true;
  controller.nodes.results?.classList?.add?.("global-search-results--pending");
  controller.nodes.results?.setAttribute?.("aria-busy", "true");
  appendGlobalSearchResultQueueBatch(controller, queues, GLOBAL_SEARCH_INITIAL_RENDER_LIMIT);
  finishGlobalSearchPartialResultsRender(controller, query, { syncSelection: true });
  const renderNextChunk = () => {
    controller.resultsRenderFrameId = null;
    if (controller.disposed || renderToken !== controller.resultsRenderToken) {return;}
    appendGlobalSearchResultQueueBatch(controller, queues, GLOBAL_SEARCH_RENDER_CHUNK_SIZE);
    finishGlobalSearchPartialResultsRender(controller, query);
    if (hasPendingGlobalSearchResultQueueEntries(queues)) {
      controller.resultsRenderFrameId = scheduleGlobalSearchFrame(renderNextChunk);
      return;
    }
    controller.resultsRenderingPending = false;
    controller.nodes.results?.classList?.remove?.("global-search-results--pending");
    controller.nodes.results?.setAttribute?.("aria-busy", "false");
    finishGlobalSearchResultsRender(controller, query);
  };
  controller.resultsRenderFrameId = scheduleGlobalSearchFrame(renderNextChunk);
}

export function renderGlobalSearchResultGroups(controller, groups, query = "") {
  if (controller.currentEntries.length <= GLOBAL_SEARCH_SYNC_RENDER_LIMIT) {
    groups.forEach((group) => {
      controller.nodes.results.appendChild(createGlobalSearchGroup(controller, group));
    });
    finishGlobalSearchResultsRender(controller, query);
    return;
  }
  renderGlobalSearchResultGroupsChunked(controller, groups, query);
}
