import {
  getGlobalSearchSubsectionFilterParts,
  getGlobalSearchSubsectionFilterValue
} from "./global-search-filter-options.js";
import { filterGlobalSearchFilterCategoryOptions } from "./global-search-filter-search.js";
import { state } from "./state/page-state.js";
import {
  handleGlobalSearchSavedFilterClick,
  handleGlobalSearchSavedFilterInput,
  handleGlobalSearchSavedFilterKeydown
} from "./global-search-saved-filters.js";
import { openDatePickerForInput } from "./date-picker.js";
import { handleDropdownKeydown } from "./dropdown-menu.js";
import { ENTER_KEY, ESC_KEY, SPACE_KEY } from "../constants.js";

function getGlobalSearchFilterOptionId(option) {
  return option.dataset?.globalSearchFilter || option.getAttribute?.("data-global-search-filter") || "";
}

function getGlobalSearchFilterOptionValue(option) {
  return option.dataset?.globalSearchFilterValue || option.getAttribute?.("data-global-search-filter-value") || "";
}

function getGlobalSearchFilterCategoryId(node) {
  return node?.dataset?.globalSearchFilterCategory ||
    node?.getAttribute?.("data-global-search-filter-category") ||
    "";
}

function getClosestGlobalSearchFilterCategoryId(target) {
  return getGlobalSearchFilterCategoryId(target?.closest?.("[data-global-search-filter-category]"));
}

function findGlobalSearchFilterToggle(controller, categoryId) {
  const toggles = controller.nodes?.filters?.querySelectorAll?.("[data-global-search-filter-category-toggle]") || [];
  return [...toggles].find((node) => getGlobalSearchFilterCategoryId(node) === categoryId);
}

function getOpenGlobalSearchFilterOptions(controller) {
  const selector = `[data-global-search-filter-category-popover="${controller.openFilterCategoryId}"]`;
  const popover = controller.nodes?.filters?.querySelector?.(selector);
  return [...(popover?.querySelectorAll?.("[data-global-search-filter-value]") || [])];
}

function focusGlobalSearchFilterOption(controller, filterId, value) {
  const option = getOpenGlobalSearchFilterOptions(controller).find((node) =>
    getGlobalSearchFilterOptionId(node) === filterId && getGlobalSearchFilterOptionValue(node) === value
  );
  option?.focus?.({ preventScroll: true });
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
  if (!value) {
    delete nextFilters[filterId];
    return;
  }
  nextFilters[filterId] = toggleGlobalSearchMultiFilterValue(currentValue, value);
}

function pruneEmptyGlobalSearchFilter(nextFilters, filterId) {
  const value = nextFilters[filterId];
  if (Array.isArray(value) ? value.length > 0 : Boolean(value)) {return;}
  delete nextFilters[filterId];
}

function isLegacySubsectionFilterAllowed(subsectionId, sectionIds) {
  return sectionIds.some((sectionId) => {
    const subsections = state.settingsCache?.subsections?.[sectionId] || [];
    return (Array.isArray(subsections) ? subsections : [])
      .some((subsection) => String(subsection?.id || "") === subsectionId);
  });
}

function isSubsectionFilterAllowed(value, sectionIds) {
  const { sectionId, subsectionId } = getGlobalSearchSubsectionFilterParts(value);
  if (!subsectionId || !sectionIds.length) {return false;}
  return sectionId
    ? sectionIds.includes(sectionId)
    : isLegacySubsectionFilterAllowed(subsectionId, sectionIds);
}

function normalizeSubsectionFilterValue(value, sectionIds) {
  const { sectionId, subsectionId } = getGlobalSearchSubsectionFilterParts(value);
  if (sectionId || !sectionIds.length) {return value;}
  return getGlobalSearchSubsectionFilterValue(sectionIds[0], subsectionId);
}

function pruneInvalidSubsectionFilters(nextFilters) {
  const sectionIds = getGlobalSearchMultiFilterValues(nextFilters.section);
  const subsectionValues = getGlobalSearchMultiFilterValues(nextFilters.subsection)
    .filter((value) => isSubsectionFilterAllowed(value, sectionIds))
    .map((value) => normalizeSubsectionFilterValue(value, sectionIds));
  if (subsectionValues.length) {
    nextFilters.subsection = subsectionValues;
  } else {
    delete nextFilters.subsection;
  }
}

function removeGlobalSearchMultiFilterValue(currentValue, value) {
  return getGlobalSearchMultiFilterValues(currentValue).filter((entry) => entry !== value);
}

function selectGlobalSearchFilterOption(controller, option, event, deps) {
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
  if (filterId === "section") {
    pruneInvalidSubsectionFilters(nextFilters);
  }
  deps.consumeEvent(event);
  deps.applyFilterState(controller, nextFilters, { focusInput: false });
  focusGlobalSearchFilterOption(controller, filterId, value);
  return true;
}

export function toggleGlobalSearchFilters(controller, event, deps) {
  controller.filtersOpen = !controller.filtersOpen;
  deps.consumeEvent(event);
  deps.refreshSavedFiltersFromSettings(controller);
  deps.syncFilterSurfaces(controller);
  return true;
}

function toggleGlobalSearchDeadlineCustomRange(controller, event, deps) {
  controller.deadlineCustomOpen = !controller.deadlineCustomOpen;
  deps.consumeEvent(event);
  deps.syncFilterSurfaces(controller);
  return true;
}

function toggleGlobalSearchFilterCategory(controller, toggle, event, deps) {
  const categoryId = getGlobalSearchFilterCategoryId(toggle);
  if (!categoryId) {return false;}
  const opening = controller.openFilterCategoryId !== categoryId;
  controller.openFilterCategoryId = opening ? categoryId : "";
  deps.consumeEvent(event);
  deps.syncFilterSurfaces(controller);
  if (opening) {
    const searchInput = controller.nodes?.filters?.querySelector?.(`[data-global-search-filter-option-search-input-category="${categoryId}"]`);
    if (searchInput) {
      searchInput.focus?.({ preventScroll: true });
      searchInput.select?.();
      return true;
    }
  }
  findGlobalSearchFilterToggle(controller, categoryId)?.focus?.({ preventScroll: true });
  return true;
}

function selectGlobalSearchDeadlineRange(controller, input, event, deps) {
  const filterId = input.dataset?.globalSearchDeadlineRangeField ||
    input.getAttribute?.("data-global-search-deadline-range-field") ||
    "";
  if (!filterId) {return false;}
  const nextFilters = { ...controller.filters };
  delete nextFilters.deadline;
  const range = input.closest?.("[data-test-skedpal='global-search-filter-date-range']");
  ["deadlineFrom", "deadlineTo"].forEach((key) => {
    const rangeInput = range?.querySelector?.(`[data-global-search-deadline-range-field="${key}"]`);
    const value = String(rangeInput?.value || (key === filterId ? input.value : "") || "").trim();
    const draft = rangeInput?.dataset?.globalSearchDeadlineRangeDraft === "true";
    const shouldCommit = Boolean(value) && (!draft || key === filterId || filterId === "deadlineTo");
    if (shouldCommit) {
      nextFilters[key] = value;
    } else {
      delete nextFilters[key];
    }
  });
  controller.deadlineCustomOpen = true;
  deps.consumeEvent(event);
  deps.applyFilterState(controller, nextFilters, { focusInput: false });
  return true;
}

function clearGlobalSearchFilterCategorySearch(clearButton, event, deps) {
  const popover = clearButton?.closest?.("[data-global-search-filter-category-popover]");
  const input = popover?.querySelector?.("[data-global-search-filter-option-search-input]");
  if (!input) {return false;}
  input.value = "";
  deps.consumeEvent(event);
  filterGlobalSearchFilterCategoryOptions(input);
  input.focus?.({ preventScroll: true });
  return true;
}

function cleanupGlobalSearchDeadlineRangePicker(controller) {
  controller.deadlineRangePickerCleanup?.();
  controller.deadlineRangePickerCleanup = null;
}

function bindGlobalSearchDeadlineRangePickerInput(controller, input, deps) {
  cleanupGlobalSearchDeadlineRangePicker(controller);

  function cleanupDeadlineRangePickerInput() {
    input.removeEventListener("change", handleDeadlineRangePickerChange);
    input.removeEventListener("date-picker-close", handleDeadlineRangePickerClose);
    if (controller.deadlineRangePickerCleanup === cleanupDeadlineRangePickerInput) {
      controller.deadlineRangePickerCleanup = null;
    }
  }

  function handleDeadlineRangePickerChange(event) {
    selectGlobalSearchDeadlineRange(controller, input, event, deps);
    cleanupDeadlineRangePickerInput();
  }

  function handleDeadlineRangePickerClose() {
    cleanupDeadlineRangePickerInput();
  }

  input.addEventListener("change", handleDeadlineRangePickerChange);
  input.addEventListener("date-picker-close", handleDeadlineRangePickerClose);
  controller.deadlineRangePickerCleanup = cleanupDeadlineRangePickerInput;
}

function openGlobalSearchDeadlineRangePicker(controller, input, event, deps) {
  const filterId = input?.dataset?.globalSearchDeadlineRangeField ||
    input?.getAttribute?.("data-global-search-deadline-range-field") ||
    "";
  if (!filterId) {return false;}
  controller.deadlineCustomOpen = true;
  deps.consumeEvent(event);
  bindGlobalSearchDeadlineRangePickerInput(controller, input, deps);
  if (!openDatePickerForInput(input)) {
    cleanupGlobalSearchDeadlineRangePicker(controller);
    input.focus?.({ preventScroll: true });
  }
  return true;
}

function removeGlobalSearchActiveFilter(controller, chip, event, deps) {
  const filterId = chip.dataset?.globalSearchActiveFilterRemove ||
    chip.getAttribute?.("data-global-search-active-filter-remove") ||
    "";
  if (!filterId) {return false;}
  const value = chip.dataset?.globalSearchActiveFilterValue ||
    chip.getAttribute?.("data-global-search-active-filter-value") ||
    "";
  const nextFilters = { ...controller.filters };
  if (filterId === "deadlineRange") {
    delete nextFilters.deadlineFrom;
    delete nextFilters.deadlineTo;
    controller.deadlineCustomOpen = false;
  } else if (Array.isArray(nextFilters[filterId])) {
    nextFilters[filterId] = removeGlobalSearchMultiFilterValue(nextFilters[filterId], value);
    pruneEmptyGlobalSearchFilter(nextFilters, filterId);
  } else {
    delete nextFilters[filterId];
  }
  if (filterId === "section") {
    pruneInvalidSubsectionFilters(nextFilters);
  }
  controller.openFilterCategoryId = "";
  deps.consumeEvent(event);
  deps.applyFilterState(controller, nextFilters, { focusInput: false });
  return true;
}

function closeOpenGlobalSearchFilterCategoryFromOutsideClick(event, controller, deps) {
  if (!controller.openFilterCategoryId) {return false;}
  if (event.target?.closest?.("#date-picker-modal")) {return false;}
  const categoryId = getClosestGlobalSearchFilterCategoryId(event.target);
  if (categoryId === controller.openFilterCategoryId) {return false;}
  controller.openFilterCategoryId = "";
  deps.syncFilterSurfaces(controller);
  return true;
}

function handleGlobalSearchFilterPanelCommand(event, controller, deps) {
  const clearButton = event.target?.closest?.("[data-global-search-filter-clear]");
  if (clearButton) {
    deps.clearFilters(controller, event);
    return true;
  }
  const optionSearchClear = event.target?.closest?.("[data-global-search-filter-option-search-clear]");
  if (optionSearchClear) {return clearGlobalSearchFilterCategorySearch(optionSearchClear, event, deps);}
  const customDeadlineToggle = event.target?.closest?.("[data-global-search-deadline-custom-toggle]");
  if (customDeadlineToggle) {return toggleGlobalSearchDeadlineCustomRange(controller, event, deps);}
  const deadlineRange = event.target?.closest?.("[data-global-search-deadline-range-field]");
  if (deadlineRange) {return openGlobalSearchDeadlineRangePicker(controller, deadlineRange, event, deps);}
  const activeFilterRemove = event.target?.closest?.("[data-global-search-active-filter-remove]");
  if (activeFilterRemove) {return removeGlobalSearchActiveFilter(controller, activeFilterRemove, event, deps);}
  const categoryToggle = event.target?.closest?.("[data-global-search-filter-category-toggle]");
  if (categoryToggle) {return toggleGlobalSearchFilterCategory(controller, categoryToggle, event, deps);}
  return false;
}

export function handleGlobalSearchFiltersInput(event, controller, deps) {
  const optionSearch = event.target?.closest?.("[data-global-search-filter-option-search-input]");
  if (optionSearch) {
    filterGlobalSearchFilterCategoryOptions(optionSearch);
    return;
  }
  const deadlineRange = event.target?.closest?.("[data-global-search-deadline-range-field]");
  if (deadlineRange) {
    selectGlobalSearchDeadlineRange(controller, deadlineRange, event, deps);
  }
}

export function handleGlobalSearchFiltersClick(event, controller, deps) {
  const clickedOpenCategory = getClosestGlobalSearchFilterCategoryId(event.target) === controller.openFilterCategoryId;
  if (handleGlobalSearchSavedFilterClick(event, controller, deps.createSavedFilterActions())) {
    if (!clickedOpenCategory) {
      closeOpenGlobalSearchFilterCategoryFromOutsideClick(event, controller, deps);
    }
    return;
  }
  if (handleGlobalSearchFilterPanelCommand(event, controller, deps)) {return;}
  const option = event.target?.closest?.("[data-global-search-filter-value]");
  if (option && selectGlobalSearchFilterOption(controller, option, event, deps)) {return;}
  closeOpenGlobalSearchFilterCategoryFromOutsideClick(event, controller, deps);
}

export function handleGlobalSearchFiltersChange(event, controller, deps) {
  if (handleGlobalSearchSavedFilterInput(event, controller, deps.createSavedFilterActions())) {return;}
  handleGlobalSearchFiltersInput(event, controller, deps);
}

function handleGlobalSearchFilterMenuKeydown(event, controller, deps) {
  const categoryId = controller.openFilterCategoryId;
  if (!categoryId) {return;}
  const trigger = findGlobalSearchFilterToggle(controller, categoryId);
  const onDropdown = event.target === trigger || event.target?.closest?.("[data-global-search-filter-value]");
  if (event.key !== ESC_KEY && !onDropdown) {return;}
  handleDropdownKeydown(event, {
    trigger,
    options: getOpenGlobalSearchFilterOptions(controller),
    close() {
      controller.openFilterCategoryId = "";
      deps.syncFilterSurfaces(controller);
      findGlobalSearchFilterToggle(controller, categoryId)?.focus?.({ preventScroll: true });
    }
  });
  if (event.defaultPrevented) {event.stopPropagation?.();}
}

export function handleGlobalSearchFiltersKeydown(event, controller, deps) {
  if (handleGlobalSearchSavedFilterKeydown(event, controller, deps.createSavedFilterActions())) {return;}
  const deadlineRange = event.target?.closest?.("[data-global-search-deadline-range-field]");
  if (deadlineRange && (event.key === ENTER_KEY || event.key === SPACE_KEY)) {
    openGlobalSearchDeadlineRangePicker(controller, deadlineRange, event, deps);
    return;
  }
  if (event.key === ENTER_KEY && event.target?.tagName === "BUTTON") {
    event.stopPropagation?.();
    return;
  }
  handleGlobalSearchFilterMenuKeydown(event, controller, deps);
}
