import {
  getGlobalSearchSubsectionFilterParts,
  getGlobalSearchSubsectionFilterValue
} from "./global-search-filter-options.js";
import { state } from "./state/page-state.js";
import {
  handleGlobalSearchSavedFilterClick,
  handleGlobalSearchSavedFilterInput,
  handleGlobalSearchSavedFilterKeydown
} from "./global-search-saved-filters.js";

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
  deps.applyFilterState(controller, nextFilters);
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

function toggleGlobalSearchMoreOptions(controller, event, deps) {
  controller.moreOptionsOpen = !controller.moreOptionsOpen;
  deps.consumeEvent(event);
  deps.syncFilterSurfaces(controller);
  return true;
}

function selectGlobalSearchDeadlineRange(controller, input, event, deps) {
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
  deps.consumeEvent(event);
  deps.applyFilterState(controller, nextFilters, { focusInput: false });
  return true;
}

export function handleGlobalSearchFiltersInput(event, controller, deps) {
  const deadlineRange = event.target?.closest?.("[data-global-search-deadline-range-field]");
  if (deadlineRange) {
    selectGlobalSearchDeadlineRange(controller, deadlineRange, event, deps);
  }
}

export function handleGlobalSearchFiltersClick(event, controller, deps) {
  if (handleGlobalSearchSavedFilterClick(event, controller, deps.createSavedFilterActions())) {return;}
  const clearButton = event.target?.closest?.("[data-global-search-filter-clear]");
  if (clearButton) {
    deps.clearFilters(controller, event);
    return;
  }
  const customDeadlineToggle = event.target?.closest?.("[data-global-search-deadline-custom-toggle]");
  if (customDeadlineToggle && toggleGlobalSearchDeadlineCustomRange(controller, event, deps)) {return;}
  const moreOptionsToggle = event.target?.closest?.("[data-global-search-more-options-toggle]");
  if (moreOptionsToggle && toggleGlobalSearchMoreOptions(controller, event, deps)) {return;}
  const option = event.target?.closest?.("[data-global-search-filter-value]");
  if (option && selectGlobalSearchFilterOption(controller, option, event, deps)) {return;}
}

export function handleGlobalSearchFiltersChange(event, controller, deps) {
  if (handleGlobalSearchSavedFilterInput(event, controller, deps.createSavedFilterActions())) {return;}
  handleGlobalSearchFiltersInput(event, controller, deps);
}

export function handleGlobalSearchFiltersKeydown(event, controller, deps) {
  handleGlobalSearchSavedFilterKeydown(event, controller, deps.createSavedFilterActions());
}
