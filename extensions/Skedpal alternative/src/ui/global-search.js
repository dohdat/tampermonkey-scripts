import {
  domRefs,
  GLOBAL_SEARCH_DEBOUNCE_MS,
  TASK_CACHE_UPDATED_EVENT,
  TASK_NOTES_INTERACTION_SELECTOR,
  UI_GLOBAL_SEARCH_SAVED_FILTER_WEIGHT_BASE,
  searchIconSvg
} from "./constants.js";
import { activateGlobalSearchEntry } from "./global-search-actions.js";
import { afterModalExit } from "./modal-stack.js";
import { getGlobalSearchSavedFilterName, syncGlobalSearchFilters } from "./global-search-filters.js";
import { state } from "./state/page-state.js";
import {
  handleGlobalSearchResultContextMenu,
  handleGlobalSearchResultMenuClick,
  handleGlobalSearchResultMenuInput,
  handleGlobalSearchTaskCardControlClick
} from "./global-search-task-menu.js";
import {
  clearGlobalSearchSelection,
  closeGlobalSearchBulkEditBanner,
  handleGlobalSearchTaskSelectionClick,
  openGlobalSearchBulkEdit,
  openGlobalSearchBulkEditBanner,
  prepareGlobalSearchSelectionRoot,
  registerGlobalSearchSelectionSync,
  selectAllGlobalSearchTaskResults,
  syncGlobalSearchSelectionControls
} from "./global-search-selection.js";
import {
  renderGlobalSearchHiddenResultsRestore,
  renderEmptyGlobalSearchState,
  syncGlobalSearchActiveButton,
  syncGlobalSearchComboboxState,
  toggleGlobalSearchTaskDetails
} from "./global-search-results.js";
import {
  cancelGlobalSearchResultsRender,
  clearGlobalSearchResultNodes,
  ensureGlobalSearchActiveResultVisible,
  renderGlobalSearchResultGroups,
  shouldRefreshGlobalSearchResults,
  syncGlobalSearchMatchCount
} from "./global-search-result-renderer.js";
import { buildGlobalSearchSavedFilterActions, getPersistentGlobalSearchSavedFilterState } from "./global-search-saved-filter-persistence.js";
import {
  applySavedGlobalSearchFilter,
  getGlobalSearchFilterSignature
} from "./global-search-saved-filters.js";
import {
  handleGlobalSearchFiltersChange,
  handleGlobalSearchFiltersClick,
  handleGlobalSearchFiltersInput,
  handleGlobalSearchFiltersKeydown,
  toggleGlobalSearchFilters
} from "./global-search-filter-events.js";
import { registerGlobalSearchSavedFilterDragListeners } from "./global-search-saved-filter-drag-listeners.js";
import {
  getCachedGlobalSearchEntries,
  filterGlobalSearchEntries,
  groupGlobalSearchEntries,
  normalizeGlobalSearchText
} from "./global-search-index.js";
import { shouldHandleGlobalSearchModalKeydown } from "./global-search-keyboard.js";
import { dismissTooltipUntilInteraction, hideActiveTooltip } from "./tooltip.js";

const ACTIVE_RESULT_PREVIOUS = -1;
const ACTIVE_RESULT_NEXT = 1;

function consumeGlobalSearchEvent(event) {
  event?.preventDefault?.();
  event?.stopPropagation?.();
  event?.stopImmediatePropagation?.();
}

function isGlobalSearchModalOpen(controller) {
  return !controller.nodes.modal.classList.contains("hidden");
}

function hasGlobalSearchActiveFilters(controller) {
  return Object.values(controller.filters || {}).some((value) => Array.isArray(value)
    ? value.some((entry) => String(entry || "").trim())
    : String(value || "").trim());
}

function updateGlobalSearchBodyLock(controller, open) {
  if (!document?.body?.classList) {return;}
  if (open) {
    controller.bodyWasLocked = document.body.classList.contains("modal-open");
    document.body.classList.add("modal-open");
    return;
  }
  if (!controller.bodyWasLocked) {
    document.body.classList.remove("modal-open");
  }
  controller.bodyWasLocked = false;
}

function setGlobalSearchModalVisibility(controller, open) {
  controller.nodes.modal.classList.toggle("hidden", !open);
  controller.nodes.modal.setAttribute("aria-hidden", open ? "false" : "true");
  controller.nodes.trigger.setAttribute("aria-expanded", open ? "true" : "false");
  if (domRefs.appShell) {
    if (open) {
      domRefs.appShell.dataset.globalSearchOpen = "true";
    } else {
      delete domRefs.appShell.dataset.globalSearchOpen;
    }
  }
  updateGlobalSearchBodyLock(controller, open);
}

function focusGlobalSearchInput(controller) {
  controller.nodes.input.focus?.();
  controller.nodes.input.select?.();
}

function syncGlobalSearchClearButton(controller, query = controller.nodes.input?.value || "") {
  const clearButton = controller.nodes.clear;
  if (!clearButton) {return;}
  clearButton.classList?.toggle("hidden", !String(query || ""));
}

function focusGlobalSearchSavedFilterRenameInput(controller, savedFilterId = "") {
  const selector = `[data-global-search-saved-filter-rename-input-id="${savedFilterId}"]`;
  const input = controller.nodes.filters?.querySelector?.(selector); input?.focus?.(); input?.select?.();
}

function createGlobalSearchSavedFilterActions() {
  return buildGlobalSearchSavedFilterActions({ applyFilterState: applyGlobalSearchFilterState, consumeEvent: consumeGlobalSearchEvent, focusInput: focusGlobalSearchInput, focusSavedFilterRenameInput: focusGlobalSearchSavedFilterRenameInput, hasActiveFilters: hasGlobalSearchActiveFilters, syncFilters: syncGlobalSearchFilterSurfaces });
}

function syncGlobalSearchFilterSurfaces(controller) {
  syncGlobalSearchFilters(controller);
}

function createGlobalSearchSavedFilterEntry(savedFilter, index) {
  const title = savedFilter.name || getGlobalSearchSavedFilterName(savedFilter.filters);
  const searchText = normalizeGlobalSearchText(
    `${title} Saved Filters saved filter ${getGlobalSearchFilterSignature(savedFilter.filters)}`
  );
  return {
    id: `saved-filter:${savedFilter.id}`,
    kind: "saved-filter",
    group: "Saved Filters",
    title,
    subtitle: "Saved filter",
    iconSvg: searchIconSvg,
    weight: UI_GLOBAL_SEARCH_SAVED_FILTER_WEIGHT_BASE - index,
    payload: {
      savedFilterId: savedFilter.id
    },
    searchText,
    querySearchText: searchText,
    titleSearchText: normalizeGlobalSearchText(title)
  };
}

function getGlobalSearchEntriesForCurrentState(controller) {
  const savedFilterEntries = (Array.isArray(controller.savedFilters) ? controller.savedFilters : [])
    .map(createGlobalSearchSavedFilterEntry);
  return [
    ...savedFilterEntries,
    ...getCachedGlobalSearchEntries()
  ];
}

function syncGlobalSearchResults(controller, query = "") {
  cancelGlobalSearchResultsRender(controller);
  syncGlobalSearchClearButton(controller, query);
  controller.nodes.results?.classList?.remove?.("global-search-results--pending");
  controller.nodes.results?.setAttribute?.("aria-busy", "false");
  const filteredEntries = filterGlobalSearchEntries(
    getGlobalSearchEntriesForCurrentState(controller),
    query,
    undefined,
    controller.filters
  );
  controller.hiddenResultCount = filteredEntries.filter((entry) => controller.hiddenEntryIds.has(entry.id)).length;
  controller.currentEntries = filteredEntries.filter((entry) => !controller.hiddenEntryIds.has(entry.id));
  if (!controller.currentEntries.some((entry) => entry.id === controller.activeEntryId)) {
    controller.activeEntryId = controller.currentEntries[0]?.id || "";
  }
  clearGlobalSearchResultNodes(controller);
  if (!controller.currentEntries.length) {
    syncGlobalSearchComboboxState(controller);
    syncGlobalSearchMatchCount(controller, query);
    renderEmptyGlobalSearchState(controller.nodes.results);
    renderGlobalSearchHiddenResultsRestore(controller.nodes.results, controller);
    syncGlobalSearchSelectionControls(controller);
    return;
  }
  renderGlobalSearchResultGroups(controller, groupGlobalSearchEntries(controller.currentEntries), query);
}

function clearGlobalSearchDebounce(controller) {
  if (controller.searchDebounceTimer !== null) {
    globalThis.clearTimeout(controller.searchDebounceTimer);
    controller.searchDebounceTimer = null;
  }
}

function flushGlobalSearchPendingResults(controller) {
  if (controller.searchDebounceTimer === null) {return false;}
  clearGlobalSearchDebounce(controller);
  syncGlobalSearchResults(controller, controller.nodes.input?.value || "");
  return true;
}

function scheduleGlobalSearchResultsSync(controller, query = "") {
  clearGlobalSearchDebounce(controller);
  controller.searchDebounceTimer = globalThis.setTimeout(() => {
    controller.searchDebounceTimer = null;
    if (controller.disposed) {return;}
    syncGlobalSearchResults(controller, query);
  }, GLOBAL_SEARCH_DEBOUNCE_MS);
}

function isGlobalSearchFilterEntry(entry) {
  return entry?.kind === "search-filter" && typeof entry?.payload?.query === "string";
}

function isGlobalSearchSavedFilterEntry(entry) {
  return entry?.kind === "saved-filter" && typeof entry?.payload?.savedFilterId === "string";
}

function isGlobalSearchEntryDisabled(entry) {
  return entry?.kind === "task" && Boolean(entry?.payload?.completed);
}

function applyGlobalSearchFilterEntry(controller, entry) {
  const query = entry.payload.query;
  controller.nodes.input.value = query;
  controller.filters = {};
  controller.filtersOpen = false;
  controller.openFilterCategoryId = "";
  controller.deadlineCustomOpen = false;
  syncGlobalSearchFilterSurfaces(controller);
  controller.activeEntryId = "";
  syncGlobalSearchResults(controller, query);
  focusGlobalSearchInput(controller);
}

function openGlobalSearch(controller) {
  controller.dismissal = null;
  hideActiveTooltip();
  clearGlobalSearchDebounce(controller);
  prepareGlobalSearchSelectionRoot(controller);
  refreshGlobalSearchSavedFiltersFromSettings(controller);
  controller.nodes.input.value = "";
  controller.filters = {};
  controller.filtersOpen = false;
  controller.openFilterCategoryId = "";
  controller.deadlineCustomOpen = false;
  controller.hiddenEntryIds.clear();
  controller.expandedTaskDetails.clear();
  syncGlobalSearchFilterSurfaces(controller);
  controller.activeEntryId = "";
  syncGlobalSearchClearButton(controller);
  syncGlobalSearchResults(controller, "");
  setGlobalSearchModalVisibility(controller, true);
  syncGlobalSearchComboboxState(controller);
  focusGlobalSearchInput(controller);
}

function closeGlobalSearch(controller) {
  clearGlobalSearchDebounce(controller);
  cancelGlobalSearchResultsRender(controller);
  if (controller.searchBulkEditOpen) {controller.closeBulkEditBannerFn?.(); controller.searchBulkEditOpen = false;}
  clearGlobalSearchSelection();
  // Closing the overlay can fire mouseover on the trigger while the pointer is still.
  dismissTooltipUntilInteraction(controller.nodes.trigger);
  setGlobalSearchModalVisibility(controller, false);
  controller.activeEntryId = "";
  syncGlobalSearchComboboxState(controller);
  function finishDismissal() {
    if (controller.disposed || controller.dismissal !== finishDismissal) {return;}
    controller.dismissal = null;
    clearDismissedSearch(controller);
  }
  controller.dismissal = finishDismissal;
  afterModalExit(controller.nodes.modal, finishDismissal);
}

function clearDismissedSearch(controller) {
  controller.nodes.input.value = "";
  controller.filters = {};
  controller.filtersOpen = false;
  controller.openFilterCategoryId = "";
  controller.deadlineCustomOpen = false;
  controller.hiddenEntryIds.clear();
  syncGlobalSearchFilterSurfaces(controller);
  controller.currentEntries = [];
  clearGlobalSearchResultNodes(controller);
  syncGlobalSearchMatchCount(controller, "");
  syncGlobalSearchClearButton(controller);
}

function moveGlobalSearchActiveResult(controller, direction) {
  if (!controller.currentEntries.length) {return;}
  const currentIndex = Math.max(
    0,
    controller.currentEntries.findIndex((entry) => entry.id === controller.activeEntryId)
  );
  const nextIndex =
    (currentIndex + direction + controller.currentEntries.length) % controller.currentEntries.length;
  const previousEntryId = controller.activeEntryId;
  controller.activeEntryId = controller.currentEntries[nextIndex].id;
  syncGlobalSearchActiveButton(controller, previousEntryId);
  ensureGlobalSearchActiveResultVisible(controller);
}

async function activateGlobalSearchResult(controller, entryId = controller.activeEntryId) {
  const entry =
    controller.currentEntries.find((item) => item.id === entryId) || controller.currentEntries[0];
  if (!entry) {return;}
  if (isGlobalSearchFilterEntry(entry)) {
    applyGlobalSearchFilterEntry(controller, entry);
    return;
  }
  if (isGlobalSearchSavedFilterEntry(entry)) {
    applySavedGlobalSearchFilter(controller, entry.payload.savedFilterId, null, createGlobalSearchSavedFilterActions());
    return;
  }
  if (entry.kind === "task") {return;}
  if (isGlobalSearchEntryDisabled(entry)) {return;}
  closeGlobalSearch(controller);
  await activateGlobalSearchEntry(entry);
}

function handleGlobalSearchShortcut(event, controller) {
  const key = String(event.key || "").toLowerCase();
  const shortcutPressed = (event.ctrlKey || event.metaKey) && key === "k";
  if (!shortcutPressed) {return false;}
  consumeGlobalSearchEvent(event);
  if (isGlobalSearchModalOpen(controller)) {
    focusGlobalSearchInput(controller);
    return true;
  }
  openGlobalSearch(controller);
  return true;
}

function handleGlobalSearchOpenModalKeydown(event, controller) {
  if (!shouldHandleGlobalSearchModalKeydown(event, controller.nodes.modal)) {return false;}
  if (event.key === "Escape") {
      consumeGlobalSearchEvent(event);
      if (controller.filtersOpen) {
        controller.filtersOpen = false;
        syncGlobalSearchFilterSurfaces(controller);
        return true;
      }
    closeGlobalSearch(controller);
    return true;
  }
  if (event.key === "ArrowDown") {
    consumeGlobalSearchEvent(event);
    flushGlobalSearchPendingResults(controller);
    moveGlobalSearchActiveResult(controller, ACTIVE_RESULT_NEXT);
    return true;
  }
  if (event.key === "ArrowUp") {
    consumeGlobalSearchEvent(event);
    flushGlobalSearchPendingResults(controller);
    moveGlobalSearchActiveResult(controller, ACTIVE_RESULT_PREVIOUS);
    return true;
  }
  if (event.key === "Enter" && !event.shiftKey && !event.target?.closest?.("[data-global-search-dismiss]")) {
    consumeGlobalSearchEvent(event);
    flushGlobalSearchPendingResults(controller);
    void activateGlobalSearchResult(controller);
    return true;
  }
  return false;
}

function createGlobalSearchController({ saveSettingsFn = null, openBulkEditBannerFn = openGlobalSearchBulkEditBanner, closeBulkEditBannerFn = closeGlobalSearchBulkEditBanner } = {}) {
  const { savedFilters, savedFilterIdCounter } = getPersistentGlobalSearchSavedFilterState(state.settingsCache);
  return {
    nodes: {
      trigger: domRefs.globalSearchTrigger,
      modal: domRefs.globalSearchModal,
      input: domRefs.globalSearchInput,
      clear: domRefs.globalSearchClear,
      matchCount: domRefs.globalSearchMatchCount,
      filterToggle: domRefs.globalSearchFilterToggle,
    filters: domRefs.globalSearchFilters,
      results: domRefs.globalSearchResults,
      selectedCount: domRefs.globalSearchSelectedCount,
      selectAll: domRefs.globalSearchSelectAll,
      bulkEdit: domRefs.globalSearchBulkEdit
    },
    filters: {},
    savedFilters,
    savedFilterIdCounter,
    renamingSavedFilterId: "",
    filtersOpen: false,
    openFilterCategoryId: "",
    deadlineCustomOpen: false,
    moreOptionsOpen: false,
    activeEntryId: "",
    currentEntries: [],
    hiddenEntryIds: new Set(),
    hiddenResultCount: 0,
    expandedTaskDetails: new Set(),
    taskDetailCleanup: new Map(),
    renderedButtons: new Map(),
    searchDebounceTimer: null,
    resultsRenderFrameId: null,
    resultsRenderToken: 0,
    resultsRenderingPending: false,
    resultsVirtualizer: null,
    deadlineRangePickerCleanup: null,
    draggingSavedFilterId: "",
    savedFilterDropTarget: null,
    savedFilterDropAfter: false,
    saveSettingsFn,
    openBulkEditBannerFn,
    closeBulkEditBannerFn,
    disposed: false,
    dismissal: null,
    bodyWasLocked: false,
    searchBulkEditOpen: false
  };
}

function getGlobalSearchSavedFiltersStateSignature(savedFilters = []) {
  return JSON.stringify(Array.isArray(savedFilters) ? savedFilters : []);
}

function refreshGlobalSearchSavedFiltersFromSettings(controller) {
  const { savedFilters, savedFilterIdCounter } = getPersistentGlobalSearchSavedFilterState(state.settingsCache);
  controller.savedFilterIdCounter = Math.max(controller.savedFilterIdCounter || 0, savedFilterIdCounter);
  if (getGlobalSearchSavedFiltersStateSignature(controller.savedFilters) === getGlobalSearchSavedFiltersStateSignature(savedFilters)) {
    return;
  }
  controller.savedFilters = savedFilters;
  if (controller.renamingSavedFilterId && !savedFilters.some((entry) => entry.id === controller.renamingSavedFilterId)) {
    controller.renamingSavedFilterId = "";
  }
}

function applyGlobalSearchFilterState(controller, nextFilters = {}, { focusInput = true } = {}) {
  controller.filters = nextFilters;
  syncGlobalSearchFilterSurfaces(controller);
  controller.activeEntryId = "";
  syncGlobalSearchResults(controller, controller.nodes.input?.value || "");
  if (focusInput) {
    focusGlobalSearchInput(controller);
  }
}

function clearGlobalSearchFilters(controller, event) {
  consumeGlobalSearchEvent(event);
  controller.deadlineCustomOpen = false;
  controller.moreOptionsOpen = false;
  controller.openFilterCategoryId = "";
  applyGlobalSearchFilterState(controller, {});
}

function clearGlobalSearchQuery(controller, event) {
  consumeGlobalSearchEvent(event);
  clearGlobalSearchDebounce(controller);
  controller.nodes.input.value = "";
  controller.activeEntryId = "";
  syncGlobalSearchClearButton(controller);
  syncGlobalSearchResults(controller, "");
  focusGlobalSearchInput(controller);
}

function handleGlobalSearchTaskMenuClick(controller, event) {
  if (handleGlobalSearchResultMenuClick(event, {
    closeSearch: () => closeGlobalSearch(controller),
    hideResult: (entryId) => {
      if (!entryId) {return;}
      controller.hiddenEntryIds.add(entryId);
      clearGlobalSearchSelection();
      controller.activeEntryId = "";
      syncGlobalSearchResults(controller, controller.nodes.input?.value || "");
      focusGlobalSearchInput(controller);
    }
  })) {
    return true;
  }
  return handleGlobalSearchTaskCardControlClick(event, {
    closeSearch: () => closeGlobalSearch(controller),
    toggleDetails: (taskId) => toggleGlobalSearchTaskDetails(controller, taskId)
  });
}

function handleGlobalSearchModalClick(controller, event) {
  if (event.target?.closest?.("[data-global-search-dismiss]")) {
    consumeGlobalSearchEvent(event);
    closeGlobalSearch(controller);
    controller.nodes.trigger.focus?.({ preventScroll: true });
    return;
  }
  if (event.target?.closest?.("#date-picker-modal")) {return;}
  if (!controller.openFilterCategoryId || event.target?.closest?.("[data-global-search-filter-category]")) {return;}
  controller.openFilterCategoryId = "";
  syncGlobalSearchFilterSurfaces(controller);
}

function getGlobalSearchFilterEventDeps() {
  return {
    consumeEvent: consumeGlobalSearchEvent,
    applyFilterState: applyGlobalSearchFilterState,
    syncFilterSurfaces: syncGlobalSearchFilterSurfaces,
    refreshSavedFiltersFromSettings: refreshGlobalSearchSavedFiltersFromSettings,
    createSavedFilterActions: createGlobalSearchSavedFilterActions,
    clearFilters: clearGlobalSearchFilters
  };
}

function handleGlobalSearchResultClick(event, controller) {
  if (event.target?.closest?.(TASK_NOTES_INTERACTION_SELECTOR)) {return;}
  const unhideButton = event.target?.closest?.("[data-global-search-unhide-results]");
  if (unhideButton?.dataset?.globalSearchUnhideResults === "true") {
    consumeGlobalSearchEvent(event);
    controller.hiddenEntryIds.clear();
    controller.activeEntryId = "";
    syncGlobalSearchResults(controller, controller.nodes.input?.value || "");
    focusGlobalSearchInput(controller);
    return;
  }
  const bulkEditButton = event.target?.closest?.('[data-test-skedpal="global-search-bulk-edit"]');
  if (bulkEditButton) {
    if (openGlobalSearchBulkEdit(controller, event, { consumeEvent: consumeGlobalSearchEvent, triggerElement: bulkEditButton })) {controller.searchBulkEditOpen = true;}
    return;
  }
  if (handleGlobalSearchTaskSelectionClick(controller, event)) {return;}
  if (handleGlobalSearchTaskMenuClick(controller, event)) {return;}
  const button = event.target?.closest?.("[data-global-search-entry-id]");
  if (!button) {return;}
  void activateGlobalSearchResult(controller, button.dataset.globalSearchEntryId || "");
}

function registerGlobalSearchListeners(controller) {
  const { trigger, modal, input, clear, filterToggle, filters, results, selectAll, bulkEdit } = controller.nodes;

  function handleTriggerClick(event) {
    consumeGlobalSearchEvent(event);
    if (isGlobalSearchModalOpen(controller)) {
      focusGlobalSearchInput(controller);
      return;
    }
    openGlobalSearch(controller);
  }

  function handleModalClick(event) { handleGlobalSearchModalClick(controller, event); }

  function handleInput(event) {
    const query = event.currentTarget?.value || "";
    syncGlobalSearchClearButton(controller, query);
    scheduleGlobalSearchResultsSync(controller, query);
  }

  function handleClearClick(event) { clearGlobalSearchQuery(controller, event); }

  function handleSelectAllClick(event) { selectAllGlobalSearchTaskResults(controller, event, { consumeEvent: consumeGlobalSearchEvent }); }
  function handleFilterToggleClick(event) { toggleGlobalSearchFilters(controller, event, getGlobalSearchFilterEventDeps()); }

  function handleBulkEditClick(event) { if (openGlobalSearchBulkEdit(controller, event, { consumeEvent: consumeGlobalSearchEvent, triggerElement: event.currentTarget })) {controller.searchBulkEditOpen = true;} }

  function handleFiltersClick(event) { handleGlobalSearchFiltersClick(event, controller, getGlobalSearchFilterEventDeps()); }

  function handleFiltersInput(event) { handleGlobalSearchFiltersInput(event, controller, getGlobalSearchFilterEventDeps()); }

  function handleFiltersChange(event) { handleGlobalSearchFiltersChange(event, controller, getGlobalSearchFilterEventDeps()); }

  function handleFiltersKeydown(event) { handleGlobalSearchFiltersKeydown(event, controller, getGlobalSearchFilterEventDeps()); }

  function handleResultsClick(event) { handleGlobalSearchResultClick(event, controller); }

  function handleResultsContextMenu(event) {
    handleGlobalSearchResultContextMenu(event, controller, consumeGlobalSearchEvent);
  }

  function handleResultsInput(event) { handleGlobalSearchResultMenuInput(event); }

  function handleDocumentKeydown(event) {
    if (handleGlobalSearchShortcut(event, controller)) {return;}
    if (!isGlobalSearchModalOpen(controller)) {return;}
    handleGlobalSearchOpenModalKeydown(event, controller);
  }

  function handleTaskCacheUpdated(event) { if (shouldRefreshGlobalSearchResults(controller, event)) {syncGlobalSearchResults(controller, controller.nodes.input?.value || "");} }
  trigger.addEventListener("click", handleTriggerClick);
  modal.addEventListener("click", handleModalClick);
  input.addEventListener("input", handleInput);
  clear?.addEventListener("click", handleClearClick);
  selectAll?.addEventListener("click", handleSelectAllClick);
  filterToggle?.addEventListener("click", handleFilterToggleClick);
  bulkEdit?.addEventListener("click", handleBulkEditClick);
  filters?.addEventListener("click", handleFiltersClick);
  filters?.addEventListener("input", handleFiltersInput);
  filters?.addEventListener("change", handleFiltersChange); filters?.addEventListener("focusout", handleFiltersChange);
  filters?.addEventListener("keydown", handleFiltersKeydown);
  const cleanupSavedFilterDragListeners = registerGlobalSearchSavedFilterDragListeners(filters, controller, createGlobalSearchSavedFilterActions);
  results.addEventListener("click", handleResultsClick);
  results.addEventListener("contextmenu", handleResultsContextMenu);
  results.addEventListener("input", handleResultsInput);
  document.addEventListener("keydown", handleDocumentKeydown);
  window.addEventListener?.(TASK_CACHE_UPDATED_EVENT, handleTaskCacheUpdated);

  return () => {
    controller.disposed = true;
    clearGlobalSearchDebounce(controller);
    cancelGlobalSearchResultsRender(controller);
    clearGlobalSearchResultNodes(controller);
    controller.deadlineRangePickerCleanup?.();
    controller.deadlineRangePickerCleanup = null;
    clearGlobalSearchSelection();
    trigger.removeEventListener("click", handleTriggerClick);
    modal.removeEventListener("click", handleModalClick);
    input.removeEventListener("input", handleInput);
    clear?.removeEventListener("click", handleClearClick);
    selectAll?.removeEventListener("click", handleSelectAllClick);
    filterToggle?.removeEventListener("click", handleFilterToggleClick);
    bulkEdit?.removeEventListener("click", handleBulkEditClick);
    filters?.removeEventListener("click", handleFiltersClick);
    filters?.removeEventListener("input", handleFiltersInput);
    filters?.removeEventListener("change", handleFiltersChange);
    filters?.removeEventListener("focusout", handleFiltersChange);
    filters?.removeEventListener("keydown", handleFiltersKeydown);
    cleanupSavedFilterDragListeners();
    results.removeEventListener("click", handleResultsClick);
    results.removeEventListener("contextmenu", handleResultsContextMenu);
    results.removeEventListener("input", handleResultsInput);
    document.removeEventListener("keydown", handleDocumentKeydown);
    window.removeEventListener?.(TASK_CACHE_UPDATED_EVENT, handleTaskCacheUpdated);
  };
}

export function initGlobalSearch(options = {}) {
  const controller = createGlobalSearchController(options);
  if (!controller.nodes.trigger || !controller.nodes.modal || !controller.nodes.input || !controller.nodes.results) {
    return () => {};
  }
  controller.nodes.input.setAttribute("role", "combobox");
  controller.nodes.input.setAttribute("aria-autocomplete", "list");
  controller.nodes.input.setAttribute("aria-controls", "global-search-results");
  controller.nodes.results.setAttribute("role", "listbox");
  syncGlobalSearchClearButton(controller);
  syncGlobalSearchFilterSurfaces(controller);
  syncGlobalSearchComboboxState(controller);
  const cleanupListeners = registerGlobalSearchListeners(controller);
  const cleanupSelectionSync = registerGlobalSearchSelectionSync(controller);
  return () => {
    cleanupListeners();
    cleanupSelectionSync();
  };
}
