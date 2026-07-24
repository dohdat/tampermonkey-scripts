import {
  syncGlobalSearchComboboxState
} from "./global-search-results.js";
import { syncGlobalSearchRenderedSelection } from "./global-search-selection.js";
import { hasActiveGlobalSearchFilters } from "./global-search-task-filters.js";
import {
  destroyGlobalSearchResultsVirtualizer,
  renderNonVirtualGlobalSearchResultGroups,
  renderVirtualizedGlobalSearchResultGroups,
  shouldVirtualizeGlobalSearchResults
} from "./global-search-virtualization.js";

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
  controller.resultsVirtualizer?.scrollEntryIntoView?.(controller.activeEntryId);
  controller.renderedButtons.get(controller.activeEntryId)?.scrollIntoView?.({ block: "nearest" });
}

export function cancelGlobalSearchResultsRender(controller) {
  destroyGlobalSearchResultsVirtualizer(controller);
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

export function renderGlobalSearchResultGroups(controller, groups, query = "") {
  if (shouldVirtualizeGlobalSearchResults(controller.currentEntries.length)) {
    renderVirtualizedGlobalSearchResultGroups(controller, groups);
    finishGlobalSearchResultsRender(controller, query);
    return;
  }
  destroyGlobalSearchResultsVirtualizer(controller);
  renderNonVirtualGlobalSearchResultGroups(controller, groups);
  finishGlobalSearchResultsRender(controller, query);
}
