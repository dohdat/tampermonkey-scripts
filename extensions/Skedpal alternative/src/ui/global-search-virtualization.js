import { runTaskDetailCleanup } from "./tasks/task-card-details-panel.js";
import {
  GLOBAL_SEARCH_DEFAULT_ROW_GAP_PX,
  GLOBAL_SEARCH_RESULT_ESTIMATED_HEIGHT_PX,
  GLOBAL_SEARCH_TASK_RESULT_ESTIMATED_HEIGHT_PX,
  GLOBAL_SEARCH_VIRTUALIZATION_BUFFER_MULTIPLIER,
  GLOBAL_SEARCH_VIRTUALIZATION_THRESHOLD
} from "./constants.js";
import {
  buildCumulativeOffsets,
  findEndIndex,
  findStartIndex
} from "./tasks/task-virtualization.js";
import {
  appendGlobalSearchGroupEntries,
  buildGlobalSearchTaskCardContext,
  createGlobalSearchGroupShell,
  createGlobalSearchResultNode,
  syncGlobalSearchComboboxState
} from "./global-search-results.js";
import { syncGlobalSearchRenderedSelection } from "./global-search-selection.js";
import { hideActiveTooltip } from "./tooltip.js";

const raf =
  typeof globalThis.requestAnimationFrame === "function"
    ? globalThis.requestAnimationFrame.bind(globalThis)
    : (callback) => globalThis.setTimeout(callback, 0);
const cancelRaf =
  typeof globalThis.cancelAnimationFrame === "function"
    ? globalThis.cancelAnimationFrame.bind(globalThis)
    : (id) => globalThis.clearTimeout(id);
const activeGlobalSearchResultsVirtualizers = new Set();

function handleGlobalSearchVirtualizerScroll(event) {
  hideActiveTooltip();
  activeGlobalSearchResultsVirtualizers.forEach((virtualizer) => {
    if (virtualizer.controller.nodes.results === event.currentTarget) {
      virtualizer.scheduleUpdate();
    }
  });
}

function handleGlobalSearchVirtualizerResize() {
  activeGlobalSearchResultsVirtualizers.forEach((virtualizer) => {
    virtualizer.scheduleUpdate();
  });
}

function getGlobalSearchRowEstimate(entry) {
  return entry?.kind === "task"
    ? GLOBAL_SEARCH_TASK_RESULT_ESTIMATED_HEIGHT_PX
    : GLOBAL_SEARCH_RESULT_ESTIMATED_HEIGHT_PX;
}

function getRowGapPx(listEl) {
  if (!listEl || typeof globalThis.getComputedStyle !== "function") {
    return GLOBAL_SEARCH_DEFAULT_ROW_GAP_PX;
  }
  const styles = globalThis.getComputedStyle(listEl);
  const gap = parseFloat(styles.rowGap || styles.gap || "");
  return Number.isFinite(gap) ? gap : GLOBAL_SEARCH_DEFAULT_ROW_GAP_PX;
}

function getContainerHeight(container) {
  const height = Number(container?.clientHeight) || Number(container?.getBoundingClientRect?.().height) || 0;
  return height > 0 ? height : Number(globalThis.window?.innerHeight) || 0;
}

function getListOffsetTop(container, listEl) {
  const containerRect = container?.getBoundingClientRect?.();
  const listRect = listEl?.getBoundingClientRect?.();
  if (containerRect && listRect && Number.isFinite(containerRect.top) && Number.isFinite(listRect.top)) {
    return (Number(container?.scrollTop) || 0) + listRect.top - containerRect.top;
  }
  const offsetTop = Number(listEl?.offsetTop);
  if (Number.isFinite(offsetTop) && offsetTop > 0) {return offsetTop;}
  return 0;
}

function setGlobalSearchVirtualizedListState(list, virtualized) {
  list.dataset.globalSearchVirtualized = virtualized ? "true" : "false";
  list.setAttribute("data-global-search-virtualized", virtualized ? "true" : "false");
}

class GlobalSearchResultGroupVirtualizer {
  constructor(controller, group) {
    this.controller = controller;
    this.group = group;
    this.entries = Array.isArray(group?.entries) ? group.entries : [];
    this.taskCardContext = this.entries.some((entry) => entry?.kind === "task")
      ? buildGlobalSearchTaskCardContext(controller)
      : null;
    this.rowGap = GLOBAL_SEARCH_DEFAULT_ROW_GAP_PX;
    this.heights = this.entries.map(getGlobalSearchRowEstimate);
    this.offsets = buildCumulativeOffsets(this.heights, this.rowGap);
    this.currentRange = null;
    this.activeNodes = new Map();
    this.indexByNode = new WeakMap();
    this.indexByEntryId = new Map(this.entries.map((entry, index) => [entry.id, index]));
    this.resizeObserver = typeof globalThis.ResizeObserver === "function"
      ? new globalThis.ResizeObserver(this.handleResizeEntries.bind(this))
      : null;
    const { section, list } = createGlobalSearchGroupShell(controller, group);
    this.section = section;
    this.list = list;
    this.list.setAttribute("data-test-skedpal", "global-search-virtualized-group-list");
    setGlobalSearchVirtualizedListState(this.list, true);
  }

  mount() {
    this.controller.nodes.results.appendChild(this.section);
    this.rowGap = getRowGapPx(this.list);
    this.offsets = buildCumulativeOffsets(this.heights, this.rowGap);
    this.update(true);
  }

  handleResizeEntries(entries) {
    let changed = false;
    entries.forEach((entry) => {
      const index = this.indexByNode.get(entry.target);
      if (!Number.isFinite(index)) {return;}
      const height = entry.borderBoxSize?.[0]?.blockSize || entry.contentRect?.height || 0;
      if (height <= 0 || this.heights[index] === height) {return;}
      this.heights[index] = height;
      changed = true;
    });
    if (changed) {
      this.offsets = buildCumulativeOffsets(this.heights, this.rowGap);
      this.controller.resultsVirtualizer?.scheduleUpdate?.();
    }
  }

  computeRange() {
    const container = this.controller.nodes.results;
    const viewportHeight = getContainerHeight(container);
    const scrollTop = Number(container?.scrollTop) || 0;
    const listTop = getListOffsetTop(container, this.list);
    const totalHeight = this.offsets?.[this.offsets.length - 1] || 0;
    const bufferPx = viewportHeight * GLOBAL_SEARCH_VIRTUALIZATION_BUFFER_MULTIPLIER;
    const visibleTop = Math.max(0, scrollTop - listTop);
    const visibleBottom = Math.min(totalHeight, scrollTop + viewportHeight - listTop);
    const bufferedTop = Math.max(0, visibleTop - bufferPx);
    const bufferedBottom = Math.min(totalHeight, visibleBottom + bufferPx);
    return {
      startIndex: findStartIndex(this.offsets, bufferedTop),
      endIndex: findEndIndex(this.offsets, bufferedBottom),
      visibleStartIndex: findStartIndex(this.offsets, visibleTop),
      visibleEndIndex: findEndIndex(this.offsets, visibleBottom)
    };
  }

  isSameRange(range) {
    return Boolean(
      this.currentRange &&
      this.currentRange.startIndex === range.startIndex &&
      this.currentRange.endIndex === range.endIndex
    );
  }

  isVisibleRangeCovered(range) {
    return Boolean(
      this.currentRange &&
      this.currentRange.startIndex <= range.visibleStartIndex &&
      this.currentRange.endIndex >= range.visibleEndIndex
    );
  }

  update(force = false) {
    if (!this.offsets || !this.entries.length) {return false;}
    const range = this.computeRange();
    if (!force && (this.isSameRange(range) || this.isVisibleRangeCovered(range))) {
      this.syncSpacers(this.currentRange);
      return false;
    }
    this.renderRange(range);
    return true;
  }

  releaseInactiveNodes(nextEntries) {
    const nextEntryIds = new Set(nextEntries.map((entry) => entry.id));
    this.activeNodes.forEach((node, entryId) => {
      if (nextEntryIds.has(entryId)) {return;}
      this.resizeObserver?.unobserve?.(node);
      this.indexByNode.delete(node);
      const taskId = node.children[0]?.dataset?.taskId;
      if (taskId && this.controller.taskDetailCleanup) {
        runTaskDetailCleanup(taskId, this.controller.taskDetailCleanup);
      }
      node.remove();
      this.controller.renderedButtons.delete(entryId);
      this.activeNodes.delete(entryId);
    });
  }

  getOrCreateEntryNode(entry) {
    let node = this.activeNodes.get(entry.id);
    if (node) {return node;}
    node = createGlobalSearchResultNode(this.controller, entry, this.taskCardContext);
    this.activeNodes.set(entry.id, node);
    this.indexByNode.set(node, this.indexByEntryId.get(entry.id));
    this.resizeObserver?.observe?.(node);
    return node;
  }

  renderRange(range) {
    this.currentRange = range;
    const visibleEntries = this.entries.slice(range.startIndex, range.endIndex);
    this.releaseInactiveNodes(visibleEntries);
    visibleEntries.forEach((entry, index) => {
      const node = this.getOrCreateEntryNode(entry);
      const current = this.list.children[index] || null;
      if (node !== current) {this.list.insertBefore(node, current);}
    });
    this.syncSpacers(range);
  }

  syncSpacers({ startIndex, endIndex }) {
    const firstOffset = this.offsets[startIndex];
    const remainingHeight = this.offsets[this.entries.length] - this.offsets[endIndex];
    // Grid gaps only appear between mounted cards. Keep the gap before the unmounted tail.
    const trailingGap = startIndex < endIndex && endIndex < this.entries.length ? this.rowGap : 0;
    const paddingTop = `${firstOffset}px`;
    const paddingBottom = `${remainingHeight + trailingGap}px`;
    if (this.list.style.paddingTop !== paddingTop) {this.list.style.paddingTop = paddingTop;}
    if (this.list.style.paddingBottom !== paddingBottom) {this.list.style.paddingBottom = paddingBottom;}
  }

  hasEntry(entryId) {
    return this.indexByEntryId.has(entryId);
  }

  scrollEntryIntoView(entryId) {
    const index = this.indexByEntryId.get(entryId);
    if (!Number.isFinite(index) || !this.offsets) {return false;}
    const container = this.controller.nodes.results;
    const viewportHeight = getContainerHeight(container);
    const listTop = getListOffsetTop(container, this.list);
    const itemTop = listTop + (this.offsets[index] || 0);
    const itemBottom = listTop + (this.offsets[index + 1] || itemTop);
    const scrollTop = Number(container?.scrollTop) || 0;
    if (itemTop < scrollTop) {
      container.scrollTop = itemTop;
    } else if (itemBottom > scrollTop + viewportHeight) {
      container.scrollTop = Math.max(0, itemBottom - viewportHeight);
    }
    this.update(true);
    return true;
  }

  destroy() {
    this.resizeObserver?.disconnect?.();
    this.activeNodes.forEach((_node, entryId) => {
      this.controller.renderedButtons.delete(entryId);
    });
    this.activeNodes.clear();
  }
}

class GlobalSearchResultsVirtualizer {
  constructor(controller, groups) {
    this.controller = controller;
    this.groups = groups.map((group) => new GlobalSearchResultGroupVirtualizer(controller, group));
    this.frameId = null;
  }

  mount() {
    activeGlobalSearchResultsVirtualizers.add(this);
    this.controller.nodes.results.addEventListener("scroll", handleGlobalSearchVirtualizerScroll, { passive: true });
    globalThis.window?.addEventListener?.("resize", handleGlobalSearchVirtualizerResize);
    this.groups.forEach((group) => group.mount());
    syncGlobalSearchComboboxState(this.controller);
  }

  scheduleUpdate() {
    if (this.frameId !== null) {return;}
    this.frameId = raf(() => {
      this.frameId = null;
      this.update();
    });
  }

  update(force = false) {
    const changed = this.groups
      .map((group) => group.update(force))
      .some(Boolean);
    if (!changed && !force) {return false;}
    syncGlobalSearchRenderedSelection(this.controller);
    syncGlobalSearchComboboxState(this.controller);
    return true;
  }

  ensureEntryRendered(entryId) {
    if (!entryId || this.controller.renderedButtons.has(entryId)) {return false;}
    return this.scrollEntryIntoView(entryId);
  }

  scrollEntryIntoView(entryId) {
    const group = this.groups.find((item) => item.hasEntry(entryId));
    if (!group) {return false;}
    return group.scrollEntryIntoView(entryId);
  }

  destroy() {
    if (this.frameId !== null) {
      cancelRaf(this.frameId);
      this.frameId = null;
    }
    activeGlobalSearchResultsVirtualizers.delete(this);
    this.controller.nodes.results?.removeEventListener?.("scroll", handleGlobalSearchVirtualizerScroll);
    globalThis.window?.removeEventListener?.("resize", handleGlobalSearchVirtualizerResize);
    this.groups.forEach((group) => group.destroy());
    this.groups = [];
  }
}

export function shouldVirtualizeGlobalSearchResults(entryCount) {
  return Number(entryCount) > GLOBAL_SEARCH_VIRTUALIZATION_THRESHOLD;
}

export function destroyGlobalSearchResultsVirtualizer(controller) {
  controller.resultsVirtualizer?.destroy?.();
  controller.resultsVirtualizer = null;
}

export function renderVirtualizedGlobalSearchResultGroups(controller, groups) {
  destroyGlobalSearchResultsVirtualizer(controller);
  controller.resultsVirtualizer = new GlobalSearchResultsVirtualizer(controller, groups);
  controller.resultsVirtualizer.mount();
}

export function renderNonVirtualGlobalSearchResultGroups(controller, groups) {
  groups.forEach((group) => {
    const { section, list } = createGlobalSearchGroupShell(controller, group);
    setGlobalSearchVirtualizedListState(list, false);
    const taskCardContext = group.entries.some((entry) => entry?.kind === "task")
      ? buildGlobalSearchTaskCardContext(controller)
      : null;
    appendGlobalSearchGroupEntries(controller, list, group.entries, taskCardContext);
    controller.nodes.results.appendChild(section);
  });
}
