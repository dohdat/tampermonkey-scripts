import {
  domRefs,
  GLOBAL_SEARCH_DEBOUNCE_MS,
  holdIconSvg,
  searchIconSvg
} from "./constants.js";
import { activateGlobalSearchEntry } from "./global-search-actions.js";
import { formatDurationShort } from "./duration-utils.js";
import { state } from "./state/page-state.js";
import { applyTaskBackgroundStyle } from "./tasks/task-card-styles.js";
import { syncGlobalSearchFilters } from "./global-search-filters.js";
import { buildGlobalSearchSavedFilterActions, getPersistentGlobalSearchSavedFilterState } from "./global-search-saved-filter-persistence.js";
import {
  handleGlobalSearchSavedFilterClick,
  handleGlobalSearchSavedFilterInput,
  handleGlobalSearchSavedFilterKeydown
} from "./global-search-saved-filters.js";
import {
  getCachedGlobalSearchEntries,
  filterGlobalSearchEntries,
  groupGlobalSearchEntries
} from "./global-search-index.js";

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
  return Object.values(controller.filters || {}).some((value) => String(value || "").trim());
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

function focusGlobalSearchSavedFilterRenameInput(controller, savedFilterId = "") {
  const selector = `[data-global-search-saved-filter-rename-input-id="${savedFilterId}"]`;
  const input = controller.nodes.filters?.querySelector?.(selector); input?.focus?.(); input?.select?.();
}

function createGlobalSearchSavedFilterActions() {
  return buildGlobalSearchSavedFilterActions({ applyFilterState: applyGlobalSearchFilterState, consumeEvent: consumeGlobalSearchEvent, focusInput: focusGlobalSearchInput, focusSavedFilterRenameInput: focusGlobalSearchSavedFilterRenameInput, hasActiveFilters: hasGlobalSearchActiveFilters, syncFilters: syncGlobalSearchFilters });
}

function getGlobalSearchResultId(entryId = "") {
  return entryId ? `global-search-result-${entryId}` : "";
}

function getGlobalSearchHoldLabel(entry) {
  return String(entry?.payload?.holdLabel || "").trim();
}

function createGlobalSearchHoldBadge(holdLabel) {
  const badge = document.createElement("span");
  badge.className = "global-search-result-hold-badge";
  badge.innerHTML = holdIconSvg;
  badge.title = holdLabel;
  badge.setAttribute("aria-label", holdLabel || "On hold");
  badge.setAttribute("data-test-skedpal", "global-search-result-hold-badge");
  return badge;
}

function formatGlobalSearchTaskDuration(minutes) {
  const duration = Math.round(Number(minutes));
  if (!Number.isFinite(duration) || duration <= 0) {return "";}
  return formatDurationShort(duration);
}

function createGlobalSearchTaskMetaChip(label, className, testAttr) {
  const chip = document.createElement("span");
  chip.className = `global-search-result-task-meta-chip ${className}`;
  chip.textContent = label;
  chip.setAttribute("data-test-skedpal", testAttr);
  return chip;
}

function createGlobalSearchTaskMeta(entry) {
  if (entry?.kind !== "task") {return null;}
  const durationLabel = formatGlobalSearchTaskDuration(entry?.payload?.durationMin);
  if (!durationLabel) {return null;}

  const meta = document.createElement("span");
  meta.className = "global-search-result-task-meta";
  meta.setAttribute("data-test-skedpal", "global-search-result-task-meta");

  meta.appendChild(createGlobalSearchTaskMetaChip(
    durationLabel,
    "global-search-result-duration",
    "global-search-result-duration"
  ));

  return meta;
}

function buildGlobalSearchTimeMapById() {
  return new Map(
    (Array.isArray(state.tasksTimeMapsCache) ? state.tasksTimeMapsCache : [])
      .map((timeMap) => [timeMap.id, timeMap])
  );
}

function applyGlobalSearchTaskResultBackground(button, entry) {
  if (entry?.kind !== "task") {return;}
  const priority = Number(entry?.payload?.priority) || 0;
  const task = {
    priority,
    timeMapIds: Array.isArray(entry?.payload?.timeMapIds) ? entry.payload.timeMapIds : []
  };
  button.dataset.globalSearchTaskPriority = String(priority);
  button.setAttribute("data-global-search-task-priority", String(priority));
  applyTaskBackgroundStyle(button, task, buildGlobalSearchTimeMapById());
}

function syncGlobalSearchComboboxState(controller) {
  const expanded = isGlobalSearchModalOpen(controller);
  controller.nodes.input.setAttribute("aria-expanded", expanded ? "true" : "false");
  const activeDescendant = controller.activeEntryId
    ? getGlobalSearchResultId(controller.activeEntryId)
    : "";
  if (activeDescendant) {
    controller.nodes.input.setAttribute("aria-activedescendant", activeDescendant);
    return;
  }
  if (typeof controller.nodes.input.removeAttribute === "function") {
    controller.nodes.input.removeAttribute("aria-activedescendant");
    return;
  }
  if (controller.nodes.input.attributes) {
    delete controller.nodes.input.attributes["aria-activedescendant"];
  }
}

function createGlobalSearchResultButton(entry, active) {
  const button = document.createElement("button");
  const resultId = getGlobalSearchResultId(entry.id);
  const holdLabel = getGlobalSearchHoldLabel(entry);
  button.type = "button";
  button.id = resultId;
  button.className = active
    ? "global-search-result global-search-result--active flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left"
    : "global-search-result flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left";
  button.setAttribute("id", resultId);
  button.setAttribute("role", "option");
  button.dataset.globalSearchEntryId = entry.id;
  button.setAttribute("data-global-search-entry-id", entry.id);
  button.setAttribute("data-test-skedpal", "global-search-result");
  button.setAttribute("aria-selected", active ? "true" : "false");
  applyGlobalSearchTaskResultBackground(button, entry);
  if (holdLabel) {
    button.dataset.globalSearchOnHold = "true";
    button.setAttribute("data-global-search-on-hold", "true");
    button.setAttribute("aria-label", `${entry.title}, ${holdLabel}`);
  }

  const iconWrap = document.createElement("span");
  iconWrap.className = "global-search-result-icon inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg";
  iconWrap.setAttribute("aria-hidden", "true");
  iconWrap.setAttribute("data-test-skedpal", "global-search-result-icon");
  iconWrap.innerHTML = entry.iconSvg || searchIconSvg;

  const textWrap = document.createElement("span");
  textWrap.className = "min-w-0 flex-1";
  textWrap.setAttribute("data-test-skedpal", "global-search-result-text");

  const titleRow = document.createElement("span");
  titleRow.className = "flex min-w-0 items-center gap-2";
  titleRow.setAttribute("data-test-skedpal", "global-search-result-title-row");

  const title = document.createElement("span");
  title.className = "block min-w-0 flex-1 truncate text-[13px] font-medium leading-5";
  title.textContent = entry.title;
  title.setAttribute("data-test-skedpal", "global-search-result-title");

  titleRow.appendChild(title);
  const taskMeta = createGlobalSearchTaskMeta(entry);
  if (taskMeta) {
    titleRow.appendChild(taskMeta);
  }
  if (holdLabel) {
    titleRow.appendChild(createGlobalSearchHoldBadge(holdLabel));
  }
  textWrap.appendChild(titleRow);
  button.appendChild(iconWrap);
  button.appendChild(textWrap);
  return button;
}

function createGlobalSearchGroup(controller, group) {
  const section = document.createElement("section");
  section.className = "global-search-group px-1 py-1";
  section.dataset.globalSearchGroup = group.group;
  section.setAttribute("data-global-search-group", group.group);
  section.setAttribute("data-test-skedpal", "global-search-group");

  const label = document.createElement("div");
  label.className = "global-search-group-label px-2 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-[0.18em]";
  label.textContent = group.group;
  label.setAttribute("data-test-skedpal", "global-search-group-label");
  section.appendChild(label);

  const list = document.createElement("div");
  list.className = "grid gap-1";
  list.setAttribute("data-test-skedpal", "global-search-group-list");
  group.entries.forEach((entry) => {
    const button = createGlobalSearchResultButton(entry, entry.id === controller.activeEntryId);
    controller.renderedButtons.set(entry.id, button);
    list.appendChild(button);
  });
  section.appendChild(list);
  return section;
}

function renderEmptyGlobalSearchState(resultsNode) {
  const empty = document.createElement("div");
  empty.className = "global-search-empty px-4 py-8 text-center text-sm";
  empty.textContent = "No matching results.";
  empty.setAttribute("data-test-skedpal", "global-search-empty");
  resultsNode.appendChild(empty);
}

function ensureGlobalSearchActiveResultVisible(controller) {
  controller.renderedButtons.get(controller.activeEntryId)?.scrollIntoView?.({ block: "nearest" });
}

function updateGlobalSearchResultButtonState(button, active) {
  if (!button) {return;}
  button.className = active
    ? "global-search-result global-search-result--active flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left"
    : "global-search-result flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left";
  button.setAttribute("aria-selected", active ? "true" : "false");
}

function syncGlobalSearchActiveButton(controller, previousEntryId = "") {
  if (previousEntryId && previousEntryId !== controller.activeEntryId) {
    updateGlobalSearchResultButtonState(controller.renderedButtons.get(previousEntryId), false);
  }
  updateGlobalSearchResultButtonState(
    controller.renderedButtons.get(controller.activeEntryId),
    Boolean(controller.activeEntryId)
  );
  syncGlobalSearchComboboxState(controller);
}

function syncGlobalSearchMatchCount(controller, query = "") {
  const node = controller.nodes.matchCount;
  if (!node) {return;}
  const shouldShow = Boolean(String(query || "").trim()) || hasGlobalSearchActiveFilters(controller);
  node.classList?.toggle("hidden", !shouldShow);
  node.textContent = shouldShow
    ? `${controller.currentEntries.length} ${controller.currentEntries.length === 1 ? "match" : "matches"}`
    : "";
}

function syncGlobalSearchResults(controller, query = "") {
  controller.currentEntries = filterGlobalSearchEntries(
    getCachedGlobalSearchEntries(),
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
  if (!controller.searchDebounceTimer) {return;}
  globalThis.clearTimeout(controller.searchDebounceTimer);
  controller.searchDebounceTimer = null;
}

function scheduleGlobalSearchResultsSync(controller, query = "") {
  clearGlobalSearchDebounce(controller);
  controller.searchDebounceTimer = globalThis.setTimeout(() => {
    controller.searchDebounceTimer = null;
    syncGlobalSearchResults(controller, query);
  }, GLOBAL_SEARCH_DEBOUNCE_MS);
}

function isGlobalSearchFilterEntry(entry) {
  return entry?.kind === "search-filter" && typeof entry?.payload?.query === "string";
}

function applyGlobalSearchFilterEntry(controller, entry) {
  const query = entry.payload.query;
  controller.nodes.input.value = query;
  controller.filters = {};
  controller.filtersOpen = false;
  controller.deadlineCustomOpen = false;
  syncGlobalSearchFilters(controller);
  controller.activeEntryId = "";
  syncGlobalSearchResults(controller, query);
  focusGlobalSearchInput(controller);
}

function openGlobalSearch(controller) {
  clearGlobalSearchDebounce(controller);
  controller.nodes.input.value = "";
  controller.filters = {};
  controller.filtersOpen = false;
  controller.deadlineCustomOpen = false;
  syncGlobalSearchFilters(controller);
  controller.activeEntryId = "";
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
  syncGlobalSearchFilters(controller);
  controller.activeEntryId = "";
  controller.currentEntries = [];
  controller.renderedButtons = new Map();
  clearElementChildren(controller.nodes.results);
  syncGlobalSearchMatchCount(controller, "");
  syncGlobalSearchComboboxState(controller);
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
  if (event.key === "Escape") {
    consumeGlobalSearchEvent(event);
    if (controller.filtersOpen) {
      controller.filtersOpen = false;
      syncGlobalSearchFilters(controller);
      return true;
    }
    closeGlobalSearch(controller);
    return true;
  }
  if (event.key === "ArrowDown") {
    consumeGlobalSearchEvent(event);
    moveGlobalSearchActiveResult(controller, ACTIVE_RESULT_NEXT);
    return true;
  }
  if (event.key === "ArrowUp") {
    consumeGlobalSearchEvent(event);
    moveGlobalSearchActiveResult(controller, ACTIVE_RESULT_PREVIOUS);
    return true;
  }
  if (event.key === "Enter" && !event.shiftKey) {
    consumeGlobalSearchEvent(event);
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
    saveSettingsFn,
    bodyWasLocked: false
  };
}

function applyGlobalSearchFilterState(controller, nextFilters = {}, { focusInput = true } = {}) {
  controller.filters = nextFilters;
  syncGlobalSearchFilters(controller);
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

function selectGlobalSearchFilterOption(controller, option, event) {
  const filterId = option.dataset?.globalSearchFilter || option.getAttribute?.("data-global-search-filter") || "";
  if (!filterId) {return false;}
  const value = option.dataset?.globalSearchFilterValue || option.getAttribute?.("data-global-search-filter-value") || "";
  const nextFilters = {
    ...controller.filters,
    [filterId]: controller.filters?.[filterId] === value ? "" : value
  };
  if (filterId === "deadline") {
    delete nextFilters.deadlineFrom;
    delete nextFilters.deadlineTo;
    controller.deadlineCustomOpen = false;
  }
  if (!nextFilters[filterId]) {
    delete nextFilters[filterId];
  }
  consumeGlobalSearchEvent(event);
  applyGlobalSearchFilterState(controller, nextFilters);
  return true;
}

function toggleGlobalSearchFilters(controller, event) {
  controller.filtersOpen = !controller.filtersOpen;
  consumeGlobalSearchEvent(event);
  syncGlobalSearchFilters(controller);
  return true;
}

function toggleGlobalSearchDeadlineCustomRange(controller, event) {
  controller.deadlineCustomOpen = !controller.deadlineCustomOpen;
  consumeGlobalSearchEvent(event);
  syncGlobalSearchFilters(controller);
  return true;
}

function toggleGlobalSearchMoreOptions(controller, event) {
  controller.moreOptionsOpen = !controller.moreOptionsOpen;
  consumeGlobalSearchEvent(event);
  syncGlobalSearchFilters(controller);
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

function registerGlobalSearchListeners(controller) {
  const { trigger, modal, input, filterToggle, filters, results } = controller.nodes;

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
    scheduleGlobalSearchResultsSync(controller, event.currentTarget?.value || "");
  }

  function handleFilterToggleClick(event) {
    toggleGlobalSearchFilters(controller, event);
  }

  function handleFiltersClick(event) {
    handleGlobalSearchFiltersClick(event, controller);
  }

  function handleFiltersInput(event) {
    handleGlobalSearchFiltersInput(event, controller);
  }

  function handleFiltersChange(event) {
    if (handleGlobalSearchSavedFilterInput(event, controller, createGlobalSearchSavedFilterActions())) {return;}
    handleGlobalSearchFiltersInput(event, controller);
  }

  function handleFiltersKeydown(event) {
    handleGlobalSearchSavedFilterKeydown(event, controller, createGlobalSearchSavedFilterActions());
  }

  function handleResultsClick(event) {
    const button = event.target?.closest?.("[data-global-search-entry-id]");
    if (!button) {return;}
    void activateGlobalSearchResult(controller, button.dataset.globalSearchEntryId || "");
  }

  function handleDocumentKeydown(event) {
    if (handleGlobalSearchShortcut(event, controller)) {return;}
    if (!isGlobalSearchModalOpen(controller)) {return;}
    handleGlobalSearchOpenModalKeydown(event, controller);
  }

  trigger.addEventListener("click", handleTriggerClick);
  modal.addEventListener("click", handleModalClick);
  input.addEventListener("input", handleInput);
  filterToggle?.addEventListener("click", handleFilterToggleClick);
  filters?.addEventListener("click", handleFiltersClick);
  filters?.addEventListener("input", handleFiltersInput);
  filters?.addEventListener("change", handleFiltersChange); filters?.addEventListener("focusout", handleFiltersChange);
  filters?.addEventListener("keydown", handleFiltersKeydown);
  results.addEventListener("click", handleResultsClick);
  document.addEventListener("keydown", handleDocumentKeydown);

  return () => {
    clearGlobalSearchDebounce(controller);
    trigger.removeEventListener("click", handleTriggerClick);
    modal.removeEventListener("click", handleModalClick);
    input.removeEventListener("input", handleInput);
    filterToggle?.removeEventListener("click", handleFilterToggleClick);
    filters?.removeEventListener("click", handleFiltersClick);
    filters?.removeEventListener("input", handleFiltersInput);
    filters?.removeEventListener("change", handleFiltersChange);
    filters?.removeEventListener("focusout", handleFiltersChange);
    filters?.removeEventListener("keydown", handleFiltersKeydown);
    results.removeEventListener("click", handleResultsClick);
    document.removeEventListener("keydown", handleDocumentKeydown);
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
  syncGlobalSearchFilters(controller);
  syncGlobalSearchComboboxState(controller);
  return registerGlobalSearchListeners(controller);
}
