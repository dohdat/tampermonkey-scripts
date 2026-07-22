import {
  domRefs,
  GLOBAL_SEARCH_DEBOUNCE_MS,
  TASK_CACHE_UPDATED_EVENT,
  UI_GLOBAL_SEARCH_SAVED_FILTER_WEIGHT_BASE,
  searchIconSvg
} from "./constants.js";
import { activateGlobalSearchEntry } from "./global-search-actions.js";
import { getGlobalSearchSavedFilterName, syncGlobalSearchFilters } from "./global-search-filters.js";
import { state } from "./state/page-state.js";
import {
  handleGlobalSearchResultContextMenu,
  handleGlobalSearchResultMenuClick,
  handleGlobalSearchResultMenuInput,
  handleGlobalSearchTaskCardControlClick
} from "./global-search-task-menu.js";
import {
  createGlobalSearchGroup,
  renderEmptyGlobalSearchState,
  syncGlobalSearchActiveButton,
  syncGlobalSearchComboboxState
} from "./global-search-results.js";
import { buildGlobalSearchSavedFilterActions, getPersistentGlobalSearchSavedFilterState } from "./global-search-saved-filter-persistence.js";
import {
  applySavedGlobalSearchFilter,
  getGlobalSearchFilterSignature,
  handleGlobalSearchSavedFilterClick,
  handleGlobalSearchSavedFilterInput,
  handleGlobalSearchSavedFilterKeydown
} from "./global-search-saved-filters.js";
import { registerGlobalSearchSavedFilterDragListeners } from "./global-search-saved-filter-drag-listeners.js";
import {
  getCachedGlobalSearchEntries,
  filterGlobalSearchEntries,
  groupGlobalSearchEntries,
  invalidateGlobalSearchEntriesCache,
  normalizeGlobalSearchText
} from "./global-search-index.js";
import { registerGlobalSearchScrollGuards, shouldHandleGlobalSearchModalKeydown } from "./global-search-keyboard.js";

const ACTIVE_RESULT_PREVIOUS = -1;
const ACTIVE_RESULT_NEXT = 1;

function clearElementChildren(node) {
  if (!node) {return;}
  if (typeof node.replaceChildren === "function") {
    node.replaceChildren();
    return;
  }
  node.innerHTML = "";
  if (Array.isArray(node.children)) {
    node.children.length = 0;
  }
}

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

function ensureGlobalSearchActiveResultVisible(controller) {
  controller.renderedButtons.get(controller.activeEntryId)?.scrollIntoView?.({ block: "nearest" });
}

function hasGlobalSearchVisibleQuery(controller, query = "") {
  return Boolean(String(query || "").trim()) || hasGlobalSearchActiveFilters(controller);
}

function syncGlobalSearchMatchCount(controller, query = "") {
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
  syncGlobalSearchClearButton(controller, query);
  controller.nodes.results?.classList?.remove?.("global-search-results--pending");
  controller.nodes.results?.setAttribute?.("aria-busy", "false");
  controller.currentEntries = filterGlobalSearchEntries(
    getGlobalSearchEntriesForCurrentState(controller),
    query,
    undefined,
    controller.filters
  );
  if (!controller.currentEntries.some((entry) => entry.id === controller.activeEntryId)) {
    controller.activeEntryId = controller.currentEntries[0]?.id || "";
  }
  controller.renderedButtons = new Map();
  clearElementChildren(controller.nodes.results);
  if (!controller.currentEntries.length) {
    syncGlobalSearchComboboxState(controller);
    syncGlobalSearchMatchCount(controller, query);
    renderEmptyGlobalSearchState(controller.nodes.results);
    return;
  }
  groupGlobalSearchEntries(controller.currentEntries).forEach((group) => {
    controller.nodes.results.appendChild(createGlobalSearchGroup(controller, group));
  });
  syncGlobalSearchComboboxState(controller);
  syncGlobalSearchMatchCount(controller, query);
  ensureGlobalSearchActiveResultVisible(controller);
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
  controller.deadlineCustomOpen = false;
  syncGlobalSearchFilterSurfaces(controller);
  controller.activeEntryId = "";
  syncGlobalSearchResults(controller, query);
  focusGlobalSearchInput(controller);
}

function openGlobalSearch(controller) {
  clearGlobalSearchDebounce(controller);
  refreshGlobalSearchSavedFiltersFromSettings(controller);
  controller.nodes.input.value = "";
  controller.filters = {};
  controller.filtersOpen = false;
  controller.deadlineCustomOpen = false;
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
  setGlobalSearchModalVisibility(controller, false);
  controller.nodes.input.value = "";
  controller.filters = {};
  controller.filtersOpen = false;
  controller.deadlineCustomOpen = false;
  syncGlobalSearchFilterSurfaces(controller);
  controller.activeEntryId = "";
  controller.currentEntries = [];
  controller.renderedButtons = new Map();
  clearElementChildren(controller.nodes.results);
  syncGlobalSearchMatchCount(controller, "");
  syncGlobalSearchComboboxState(controller);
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
  if (event.key === "Enter" && !event.shiftKey) {
    consumeGlobalSearchEvent(event);
    flushGlobalSearchPendingResults(controller);
    void activateGlobalSearchResult(controller);
    return true;
  }
  return false;
}

function createGlobalSearchController({ saveSettingsFn = null } = {}) {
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
      results: domRefs.globalSearchResults
    },
    filters: {},
    savedFilters,
    savedFilterIdCounter,
    renamingSavedFilterId: "",
    filtersOpen: false,
    deadlineCustomOpen: false,
    moreOptionsOpen: false,
    activeEntryId: "",
    currentEntries: [],
    renderedButtons: new Map(),
    searchDebounceTimer: null,
    draggingSavedFilterId: "",
    savedFilterDropTarget: null,
    savedFilterDropAfter: false,
    saveSettingsFn,
    disposed: false,
    bodyWasLocked: false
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

function getGlobalSearchFilterOptionId(option) {
  return option.dataset?.globalSearchFilter || option.getAttribute?.("data-global-search-filter") || "";
}

function getGlobalSearchFilterOptionValue(option) {
  return option.dataset?.globalSearchFilterValue || option.getAttribute?.("data-global-search-filter-value") || "";
}

function getGlobalSearchMultiFilterValues(value) {
  return (Array.isArray(value) ? value : [value])
    .map((entry) => String(entry || "").trim())
    .filter(Boolean);
}

function toggleGlobalSearchMultiFilterValue(currentValue, value) {
  const currentValues = getGlobalSearchMultiFilterValues(currentValue);
  return currentValues.includes(value)
    ? currentValues.filter((entry) => entry !== value)
    : [...currentValues, value];
}

function setGlobalSearchFilterValue(nextFilters, filterId, currentValue, value) {
  if (filterId === "moreOptions") {
    nextFilters[filterId] = toggleGlobalSearchMultiFilterValue(currentValue, value);
    return;
  }
  nextFilters[filterId] = currentValue === value ? "" : value;
}

function pruneEmptyGlobalSearchFilter(nextFilters, filterId) {
  const value = nextFilters[filterId];
  if (Array.isArray(value) ? value.length > 0 : Boolean(value)) {return;}
  delete nextFilters[filterId];
}

function selectGlobalSearchFilterOption(controller, option, event) {
  const filterId = getGlobalSearchFilterOptionId(option);
  if (!filterId) {return false;}
  const value = getGlobalSearchFilterOptionValue(option);
  const nextFilters = { ...controller.filters };
  setGlobalSearchFilterValue(nextFilters, filterId, controller.filters?.[filterId], value);
  if (filterId === "deadline") {
    delete nextFilters.deadlineFrom;
    delete nextFilters.deadlineTo;
    controller.deadlineCustomOpen = false;
  }
  pruneEmptyGlobalSearchFilter(nextFilters, filterId);
  consumeGlobalSearchEvent(event);
  applyGlobalSearchFilterState(controller, nextFilters);
  return true;
}

function toggleGlobalSearchFilters(controller, event) {
  controller.filtersOpen = !controller.filtersOpen;
  consumeGlobalSearchEvent(event);
  refreshGlobalSearchSavedFiltersFromSettings(controller);
  syncGlobalSearchFilterSurfaces(controller);
  return true;
}

function toggleGlobalSearchDeadlineCustomRange(controller, event) {
  controller.deadlineCustomOpen = !controller.deadlineCustomOpen;
  consumeGlobalSearchEvent(event);
  syncGlobalSearchFilterSurfaces(controller);
  return true;
}

function toggleGlobalSearchMoreOptions(controller, event) {
  controller.moreOptionsOpen = !controller.moreOptionsOpen;
  consumeGlobalSearchEvent(event);
  syncGlobalSearchFilterSurfaces(controller);
  return true;
}

function selectGlobalSearchDeadlineRange(controller, input, event) {
  const filterId = input.dataset?.globalSearchDeadlineRangeField ||
    input.getAttribute?.("data-global-search-deadline-range-field") ||
    "";
  if (!filterId) {return false;}
  const value = String(input.value || "").trim();
  const nextFilters = { ...controller.filters };
  delete nextFilters.deadline;
  if (value) {
    nextFilters[filterId] = value;
  } else {
    delete nextFilters[filterId];
  }
  controller.deadlineCustomOpen = true;
  consumeGlobalSearchEvent(event);
  applyGlobalSearchFilterState(controller, nextFilters, { focusInput: false });
  return true;
}

function handleGlobalSearchFiltersInput(event, controller) {
  const deadlineRange = event.target?.closest?.("[data-global-search-deadline-range-field]");
  if (deadlineRange) {
    selectGlobalSearchDeadlineRange(controller, deadlineRange, event);
  }
}

function handleGlobalSearchFiltersClick(event, controller) {
  if (handleGlobalSearchSavedFilterClick(event, controller, createGlobalSearchSavedFilterActions())) {return;}
  const clearButton = event.target?.closest?.("[data-global-search-filter-clear]");
  if (clearButton) {
    clearGlobalSearchFilters(controller, event);
    return;
  }
  const customDeadlineToggle = event.target?.closest?.("[data-global-search-deadline-custom-toggle]");
  if (customDeadlineToggle && toggleGlobalSearchDeadlineCustomRange(controller, event)) {return;}
  const moreOptionsToggle = event.target?.closest?.("[data-global-search-more-options-toggle]");
  if (moreOptionsToggle && toggleGlobalSearchMoreOptions(controller, event)) {return;}
  const option = event.target?.closest?.("[data-global-search-filter-value]");
  if (option && selectGlobalSearchFilterOption(controller, option, event)) {return;}
}

function handleGlobalSearchTaskMenuClick(controller, event) {
  if (handleGlobalSearchResultMenuClick(event, {
    closeSearch: () => closeGlobalSearch(controller)
  })) {
    return true;
  }
  return handleGlobalSearchTaskCardControlClick(event, {
    closeSearch: () => closeGlobalSearch(controller)
  });
}

function handleGlobalSearchResultClick(event, controller) {
  if (handleGlobalSearchTaskMenuClick(controller, event)) {return;}
  const button = event.target?.closest?.("[data-global-search-entry-id]");
  if (!button) {return;}
  void activateGlobalSearchResult(controller, button.dataset.globalSearchEntryId || "");
}

function registerGlobalSearchListeners(controller) {
  const { trigger, modal, input, clear, filterToggle, filters, results } = controller.nodes;

  function handleTriggerClick(event) {
    consumeGlobalSearchEvent(event);
    if (isGlobalSearchModalOpen(controller)) {
      focusGlobalSearchInput(controller);
      return;
    }
    openGlobalSearch(controller);
  }

  function handleModalClick(event) {
    if (event.target !== modal) {return;}
    closeGlobalSearch(controller);
  }

  function handleInput(event) {
    const query = event.currentTarget?.value || "";
    syncGlobalSearchClearButton(controller, query);
    scheduleGlobalSearchResultsSync(controller, query);
  }

  function handleClearClick(event) { clearGlobalSearchQuery(controller, event); }

  function handleFilterToggleClick(event) { toggleGlobalSearchFilters(controller, event); }

  function handleFiltersClick(event) { handleGlobalSearchFiltersClick(event, controller); }

  function handleFiltersInput(event) { handleGlobalSearchFiltersInput(event, controller); }

  function handleFiltersChange(event) {
    if (handleGlobalSearchSavedFilterInput(event, controller, createGlobalSearchSavedFilterActions())) {return;}
    handleGlobalSearchFiltersInput(event, controller);
  }

  function handleFiltersKeydown(event) { handleGlobalSearchSavedFilterKeydown(event, controller, createGlobalSearchSavedFilterActions()); }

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

  function handleTaskCacheUpdated() { if (controller.disposed || !isGlobalSearchModalOpen(controller)) {return;} invalidateGlobalSearchEntriesCache(); syncGlobalSearchResults(controller, controller.nodes.input?.value || ""); }
  trigger.addEventListener("click", handleTriggerClick);
  modal.addEventListener("click", handleModalClick);
  input.addEventListener("input", handleInput);
  clear?.addEventListener("click", handleClearClick);
  filterToggle?.addEventListener("click", handleFilterToggleClick);
  filters?.addEventListener("click", handleFiltersClick);
  filters?.addEventListener("input", handleFiltersInput);
  filters?.addEventListener("change", handleFiltersChange); filters?.addEventListener("focusout", handleFiltersChange);
  filters?.addEventListener("keydown", handleFiltersKeydown);
  const cleanupSavedFilterDragListeners = registerGlobalSearchSavedFilterDragListeners(filters, controller, createGlobalSearchSavedFilterActions), cleanupScrollGuards = registerGlobalSearchScrollGuards(modal);
  results.addEventListener("click", handleResultsClick);
  results.addEventListener("contextmenu", handleResultsContextMenu);
  results.addEventListener("input", handleResultsInput);
  document.addEventListener("keydown", handleDocumentKeydown);
  window.addEventListener?.(TASK_CACHE_UPDATED_EVENT, handleTaskCacheUpdated);

  return () => {
    controller.disposed = true;
    clearGlobalSearchDebounce(controller);
    trigger.removeEventListener("click", handleTriggerClick);
    modal.removeEventListener("click", handleModalClick);
    input.removeEventListener("input", handleInput);
    clear?.removeEventListener("click", handleClearClick);
    filterToggle?.removeEventListener("click", handleFilterToggleClick);
    filters?.removeEventListener("click", handleFiltersClick);
    filters?.removeEventListener("input", handleFiltersInput);
    filters?.removeEventListener("change", handleFiltersChange);
    filters?.removeEventListener("focusout", handleFiltersChange);
    filters?.removeEventListener("keydown", handleFiltersKeydown);
    cleanupSavedFilterDragListeners(); cleanupScrollGuards();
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
  return registerGlobalSearchListeners(controller);
}
