import {
  UI_GLOBAL_SEARCH_FILTER_DEFS,
  UI_GLOBAL_SEARCH_MORE_OPTION_GROUPS,
  UI_GLOBAL_SEARCH_FILTER_OPTION_TOOLTIPS,
  caretDownIconSvg,
  closeIconSvg,
  holdIconSvg,
  priorityFlagFilledIconSvg
} from "./constants.js";
import { getDynamicGlobalSearchFilterOptions } from "./global-search-filter-options.js";
import {
  createGlobalSearchFilterEmptyState,
  filterGlobalSearchFilterCategoryOptions,
  normalizeGlobalSearchFilterOptionSearchText
} from "./global-search-filter-search.js";
import {
  createGlobalSearchSavedFilterActions,
  createGlobalSearchSavedFiltersSection
} from "./global-search-filter-saved-section.js";
import { toDateInputValue } from "./date-picker-utils.js";

export { getGlobalSearchSavedFilterName } from "./global-search-filter-options.js";

const GLOBAL_SEARCH_DEADLINE_FILTER_VALUES = Object.freeze([
  "overdue",
  "none",
  "today",
  "tomorrow",
  "this-week",
  "next-week",
  "this-month"
]);

const GLOBAL_SEARCH_COMPLETED_FILTER_VALUES = Object.freeze([
  "any",
  "today",
  "yesterday",
  "last-week",
  "last-2-weeks",
  "last-month"
]);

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

function getGlobalSearchActiveFilterCount(filters = {}) {
  const activeKeys = Object.entries(filters || {})
    .filter(([, value]) => Array.isArray(value)
      ? value.some((entry) => String(entry || "").trim())
      : String(value || "").trim())
    .map(([key]) => key);
  const deadlineRangeActive = activeKeys.includes("deadlineFrom") || activeKeys.includes("deadlineTo");
  return activeKeys
    .filter((key) => key !== "deadlineFrom" && key !== "deadlineTo")
    .length + (deadlineRangeActive ? 1 : 0);
}

function getGlobalSearchFilterOptionTone(definitionId = "", value = "") {
  if (definitionId === "status") {
    return { scheduled: "scheduled", unscheduled: "unscheduled", "on-hold": "hold" }[value] || "";
  }
  return "";
}

function getGlobalSearchFilterOptionIcon(definitionId = "", value = "") {
  if (definitionId === "deadline" || definitionId === "completed") {return "calendar";}
  if (definitionId === "status" && value === "on-hold") {return "hold";}
  if (definitionId === "status") {return "status";}
  if (definitionId === "priority") {return "priority";}
  return "";
}

function getGlobalSearchFilterOptionTooltip(definitionId = "", value = "") {
  return UI_GLOBAL_SEARCH_FILTER_OPTION_TOOLTIPS[`${definitionId}:${value}`] ||
    UI_GLOBAL_SEARCH_FILTER_OPTION_TOOLTIPS[`${definitionId}:*`] ||
    "";
}

function appendGlobalSearchCalendarMarker(marker) {
  marker.innerHTML =
    '<svg viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="5" width="12" height="11" rx="2"></rect><path d="M7 3v4M13 3v4M4 9h12"></path></svg>';
}

function appendGlobalSearchHoldMarker(marker) {
  marker.innerHTML = holdIconSvg;
}

function appendGlobalSearchPriorityMarker(marker) {
  marker.innerHTML = priorityFlagFilledIconSvg;
}

function appendGlobalSearchFilterOptionMarker(button, iconType) {
  if (!iconType) {return;}
  const marker = document.createElement("span");
  marker.className = `global-search-filter-option-marker global-search-filter-option-marker--${iconType}`;
  marker.setAttribute("aria-hidden", "true");
  marker.setAttribute("data-test-skedpal", "global-search-filter-option-marker");
  if (iconType === "calendar") {
    appendGlobalSearchCalendarMarker(marker);
  } else if (iconType === "hold") {
    appendGlobalSearchHoldMarker(marker);
  } else if (iconType === "priority") {
    marker.className += " priority-dropdown__icon";
    appendGlobalSearchPriorityMarker(marker);
  }
  button.appendChild(marker);
}

function getGlobalSearchFilterOptionSearchText(option) {
  return normalizeGlobalSearchFilterOptionSearchText(`${option.label || ""} ${option.meta || ""}`);
}

function createGlobalSearchFilterOptionButton(definition, option, selectedValue) {
  const button = document.createElement("button");
  const isPriority = definition.id === "priority";
  const selected = Array.isArray(selectedValue)
    ? selectedValue.map((entry) => String(entry || "")).includes(String(option.value || ""))
    : option.value === selectedValue;
  const tone = getGlobalSearchFilterOptionTone(definition.id, option.value);
  button.type = "button";
  button.className = selected
    ? "priority-dropdown__option task-custom-select__option global-search-filter-option priority-dropdown__option--active"
    : "priority-dropdown__option task-custom-select__option global-search-filter-option";
  if (tone) {
    button.className += ` global-search-filter-option--${tone}`;
  }
  if (isPriority) {
    button.setAttribute("data-priority", option.value);
  }
  const tooltip = getGlobalSearchFilterOptionTooltip(definition.id, option.value);
  if (tooltip) {
    button.setAttribute("data-skedpal-tooltip", tooltip);
  }
  appendGlobalSearchFilterOptionMarker(button, getGlobalSearchFilterOptionIcon(definition.id, option.value));

  const text = document.createElement("span");
  text.className = isPriority
    ? "global-search-filter-option-text priority-dropdown__label"
    : "global-search-filter-option-text";
  text.textContent = option.label;
  text.setAttribute("data-test-skedpal", "global-search-filter-option-text");
  button.appendChild(text);
  if (option.meta) {
    const meta = document.createElement("span");
    meta.className = "global-search-filter-option-meta";
    meta.textContent = option.meta;
    meta.setAttribute("data-test-skedpal", "global-search-filter-option-meta");
    button.appendChild(meta);
  }

  button.dataset.globalSearchFilter = definition.id;
  button.dataset.globalSearchFilterValue = option.value;
  button.dataset.globalSearchFilterOptionSearchText = getGlobalSearchFilterOptionSearchText(option);
  button.setAttribute("data-global-search-filter", definition.id);
  button.setAttribute("data-global-search-filter-value", option.value);
  button.setAttribute("data-global-search-filter-option-search-text", button.dataset.globalSearchFilterOptionSearchText);
  button.setAttribute("data-test-skedpal", "global-search-filter-option");
  button.setAttribute("data-global-search-filter-option-test", `global-search-filter-option-${definition.id}`);
  button.setAttribute("role", "option");
  button.setAttribute("aria-selected", selected ? "true" : "false");
  return button;
}

function appendGlobalSearchDeadlineCustomRange(section, controller) {
  const rangeOpen = Boolean(
    controller.deadlineCustomOpen ||
    controller.filters?.deadlineFrom ||
    controller.filters?.deadlineTo
  );
  const button = document.createElement("button");
  button.type = "button";
  button.className = "global-search-filter-deadline-custom";
  button.textContent = "Custom range ->";
  button.dataset.globalSearchDeadlineCustomToggle = "true";
  button.setAttribute("data-global-search-deadline-custom-toggle", "true");
  button.setAttribute("data-test-skedpal", "global-search-filter-deadline-custom");
  button.setAttribute("aria-expanded", rangeOpen ? "true" : "false");
  section.appendChild(button);
  if (!rangeOpen) {return;}

  const range = document.createElement("div");
  range.className = "global-search-filter-date-range";
  range.setAttribute("data-test-skedpal", "global-search-filter-date-range");
  const useDraftFrom = Boolean(controller.deadlineCustomOpen && !controller.filters?.deadlineFrom && !controller.filters?.deadlineTo);
  [
    ["deadlineFrom", "From"],
    ["deadlineTo", "To"]
  ].forEach(([key, labelText]) => {
    const label = document.createElement("label");
    label.className = "global-search-filter-date-field";
    label.setAttribute("data-test-skedpal", `global-search-filter-${key}`);

    const labelSpan = document.createElement("span");
    labelSpan.className = "global-search-filter-date-label";
    labelSpan.textContent = labelText;
    labelSpan.setAttribute("data-test-skedpal", "global-search-filter-date-label");
    label.appendChild(labelSpan);

    const inputWrap = document.createElement("div");
    inputWrap.className = "field-input-wrap global-search-filter-date-input-wrap";
    inputWrap.setAttribute("data-test-skedpal", "global-search-filter-date-input-wrap");

    const input = document.createElement("input");
    input.type = "text";
    input.readOnly = true;
    input.className = "field-input field-input--clearable global-search-filter-date-input";
    input.value = String(controller.filters?.[key] || (useDraftFrom && key === "deadlineFrom" ? toDateInputValue(new Date()) : ""));
    input.placeholder = "Pick date";
    input.dataset.datePicker = "true";
    input.dataset.datePickerManual = "true";
    input.dataset.globalSearchDeadlineRangeField = key;
    if (useDraftFrom && key === "deadlineFrom") {
      input.dataset.globalSearchDeadlineRangeDraft = "true";
      input.setAttribute("data-global-search-deadline-range-draft", "true");
    }
    input.setAttribute("aria-label", `Pick deadline ${labelText.toLowerCase()} date`);
    input.setAttribute("data-date-picker", "true");
    input.setAttribute("data-date-picker-manual", "true");
    input.setAttribute("data-global-search-deadline-range-field", key);
    input.setAttribute("data-test-skedpal", "global-search-filter-date-input");
    inputWrap.appendChild(input);

    const icon = document.createElement("span");
    icon.className = "field-date-icon global-search-filter-date-icon";
    icon.setAttribute("aria-hidden", "true");
    icon.setAttribute("data-test-skedpal", "global-search-filter-date-icon");
    appendGlobalSearchCalendarMarker(icon);
    inputWrap.appendChild(icon);

    label.appendChild(inputWrap);
    range.appendChild(label);
  });
  section.appendChild(range);
}

function createGlobalSearchFilterGroupShell(definition, categoryId = definition.id, open = false) {
  const section = document.createElement("section");
  section.className = open
    ? `task-custom-select priority-dropdown priority-dropdown--compact global-search-filter-group global-search-filter-group--${definition.id} global-search-filter-group--open`
    : `task-custom-select priority-dropdown priority-dropdown--compact global-search-filter-group global-search-filter-group--${definition.id}`;
  section.setAttribute("data-test-skedpal", "global-search-filter-group");
  section.setAttribute("data-global-search-filter-group", definition.id);
  section.setAttribute("data-global-search-filter-category", categoryId);
  return section;
}

function getGlobalSearchFilterValues(value) {
  return (Array.isArray(value) ? value : [value])
    .map((entry) => String(entry || ""))
    .filter(Boolean);
}

function getOrderedGlobalSearchFilterOptions(definition, controller) {
  const options = getDynamicGlobalSearchFilterOptions(definition, controller.filters).filter((option) => option.value);
  if (definition.id !== "deadline" && definition.id !== "completed") {return options;}
  const order = definition.id === "deadline" ? GLOBAL_SEARCH_DEADLINE_FILTER_VALUES : GLOBAL_SEARCH_COMPLETED_FILTER_VALUES;
  const optionsByValue = new Map(options.map((option) => [option.value, option]));
  return order.map((value) => optionsByValue.get(value)).filter(Boolean);
}

function countGlobalSearchFilterCategorySelections(controller, category) {
  const values = getGlobalSearchFilterValues(controller.filters?.[category.definition.id]);
  const optionValues = new Set(category.options.map((option) => String(option.value || "")));
  const optionCount = values.filter((value) => optionValues.has(value)).length;
  return category.definition.id === "deadline" && (controller.filters?.deadlineFrom || controller.filters?.deadlineTo)
    ? optionCount + 1
    : optionCount;
}

function createGlobalSearchFilterCategoryToggle(category, activeCount, open) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "task-custom-select__trigger field-input global-search-filter-category-toggle";
  button.dataset.globalSearchFilterCategory = category.id;
  button.dataset.globalSearchFilterActiveCount = String(activeCount);
  button.setAttribute("data-global-search-filter-category", category.id);
  button.setAttribute("data-global-search-filter-active-count", String(activeCount));
  button.setAttribute("data-global-search-filter-category-toggle", "true");
  button.setAttribute("data-test-skedpal", "global-search-filter-category-toggle");
  button.setAttribute("aria-haspopup", "listbox");
  button.setAttribute("aria-controls", `global-search-filter-${category.id}-options`);
  button.setAttribute("aria-expanded", open ? "true" : "false");
  button.setAttribute("aria-label", activeCount ? `${category.label}, ${activeCount} active` : category.label);

  const text = document.createElement("span");
  text.className = "task-custom-select__label global-search-filter-category-label";
  text.textContent = category.label;
  text.setAttribute("data-test-skedpal", "global-search-filter-category-label");
  button.setAttribute("data-skedpal-tooltip-overflow-target", '[data-test-skedpal="global-search-filter-category-label"]');
  if (open) {
    button.setAttribute("data-skedpal-tooltip-ignore", "true");
  }
  button.appendChild(text);

  if (activeCount) {
    const count = document.createElement("span");
    count.className = "global-search-filter-category-count";
    count.textContent = String(activeCount);
    count.setAttribute("aria-hidden", "true");
    count.setAttribute("data-test-skedpal", "global-search-filter-category-count");
    button.appendChild(count);
  }

  const caret = document.createElement("span");
  caret.className = "priority-dropdown__caret task-custom-select__caret global-search-filter-category-caret";
  caret.innerHTML = caretDownIconSvg;
  caret.setAttribute("aria-hidden", "true");
  caret.setAttribute("data-test-skedpal", "global-search-filter-category-caret");
  button.appendChild(caret);
  return button;
}

function getGlobalSearchVisibleCategoryOptions(category) {
  return category.options;
}

function isGlobalSearchSearchableFilterCategory(category) {
  return category.definition.id === "taskBatch";
}

function createGlobalSearchFilterCategorySearch(category) {
  const wrap = document.createElement("div");
  wrap.className = "global-search-filter-option-search-wrap";
  wrap.setAttribute("data-test-skedpal", "global-search-filter-option-search-wrap");

  const input = document.createElement("input");
  input.type = "text";
  input.className = "field-input global-search-filter-option-search-input";
  input.placeholder = `Search ${category.label.toLowerCase()}`;
  input.dataset.globalSearchFilterOptionSearchInput = "true";
  input.dataset.globalSearchFilterOptionSearchInputCategory = category.id;
  input.setAttribute("data-global-search-filter-option-search-input", "true");
  input.setAttribute("data-global-search-filter-option-search-input-category", category.id);
  input.setAttribute("data-test-skedpal", "global-search-filter-option-search-input");
  input.setAttribute("aria-label", `Search ${category.label}`);
  input.setAttribute("autocomplete", "off");
  input.setAttribute("data-skedpal-tooltip-ignore", "true");
  wrap.appendChild(input);

  const clear = document.createElement("button");
  clear.type = "button";
  clear.className = "global-search-filter-option-search-clear hidden";
  clear.innerHTML = closeIconSvg;
  clear.dataset.globalSearchFilterOptionSearchClear = "true";
  clear.setAttribute("data-global-search-filter-option-search-clear", "true");
  clear.setAttribute("data-test-skedpal", "global-search-filter-option-search-clear");
  clear.setAttribute("aria-label", `Clear ${category.label} search`);
  wrap.appendChild(clear);

  const empty = createGlobalSearchFilterEmptyState();
  empty.className += " hidden";
  empty.hidden = true;
  empty.dataset.globalSearchFilterOptionSearchEmpty = "true";
  empty.setAttribute("data-global-search-filter-option-search-empty", "true");
  empty.setAttribute("data-test-skedpal", "global-search-filter-option-search-empty");
  wrap.appendChild(empty);

  return wrap;
}

function createGlobalSearchFilterCategoryOptions(category, controller) {
  const options = getGlobalSearchVisibleCategoryOptions(category);
  const list = document.createElement("div");
  list.id = `global-search-filter-${category.id}-options`;
  list.className = "global-search-filter-options";
  list.setAttribute("data-test-skedpal", "global-search-filter-options");
  list.setAttribute("role", "listbox");
  list.setAttribute("aria-multiselectable", "true");
  list.setAttribute("aria-label", `${category.label} options`);
  options.forEach((option) => {
    list.appendChild(createGlobalSearchFilterOptionButton(
      category.definition,
      option,
      controller.filters?.[category.definition.id] || ""
    ));
  });
  return list;
}

function createGlobalSearchFilterCategoryPopover(category, controller, open) {
  const popover = document.createElement("div");
  popover.className = open
    ? "priority-dropdown__menu task-custom-select__menu global-search-filter-popover"
    : "priority-dropdown__menu task-custom-select__menu global-search-filter-popover hidden";
  popover.setAttribute("data-test-skedpal", "global-search-filter-popover");
  popover.setAttribute("data-global-search-filter-category-popover", category.id);
  const showCustomRange = category.definition.id === "deadline";
  const optionsList = createGlobalSearchFilterCategoryOptions(category, controller);
  if (!optionsList.children.length && !showCustomRange) {
    optionsList.appendChild(createGlobalSearchFilterEmptyState());
    popover.appendChild(optionsList);
    return popover;
  }
  if (open && isGlobalSearchSearchableFilterCategory(category)) {
    popover.appendChild(createGlobalSearchFilterCategorySearch(category));
  }
  popover.appendChild(optionsList);
  if (open && isGlobalSearchSearchableFilterCategory(category)) {
    const searchInput = popover.querySelector?.("[data-global-search-filter-option-search-input]");
    filterGlobalSearchFilterCategoryOptions(searchInput);
  }
  if (showCustomRange) {
    appendGlobalSearchDeadlineCustomRange(popover, controller);
  }
  return popover;
}

function createGlobalSearchFilterCategory(controller, category) {
  if (category.definition.id === "subsection" && !category.options.length && !controller.filters?.subsection) {
    return null;
  }
  const activeCount = countGlobalSearchFilterCategorySelections(controller, category);
  const open = controller.openFilterCategoryId === category.id;
  const section = createGlobalSearchFilterGroupShell(category.definition, category.id, open);
  section.appendChild(createGlobalSearchFilterCategoryToggle(category, activeCount, open));
  section.appendChild(createGlobalSearchFilterCategoryPopover(category, controller, open));
  return section;
}

function createGlobalSearchStandardFilterCategory(controller, definition) {
  return {
    id: definition.id,
    label: definition.label,
    definition,
    options: getOrderedGlobalSearchFilterOptions(definition, controller)
  };
}

function createGlobalSearchMoreOptionCategories(controller, definition) {
  const categories = [];
  const options = getOrderedGlobalSearchFilterOptions(definition, controller);
  const optionsByValue = new Map(options.map((option) => [option.value, option]));
  const usedValues = new Set();
  UI_GLOBAL_SEARCH_MORE_OPTION_GROUPS.forEach((group) => {
    const groupOptions = group.values
      .map((value) => optionsByValue.get(value))
      .filter(Boolean);
    if (!groupOptions.length) {return;}
    groupOptions.forEach((option) => usedValues.add(option.value));
    categories.push({
      id: `moreOptions:${group.label}`,
      label: group.label,
      definition,
      options: groupOptions
    });
  });
  const remainingOptions = options.filter((option) => !usedValues.has(option.value));
  if (remainingOptions.length) {
    categories.push({ id: "moreOptions:Other", label: "Other", definition, options: remainingOptions });
  }
  return categories;
}

function getGlobalSearchFilterCategories(controller) {
  const topCategories = UI_GLOBAL_SEARCH_FILTER_DEFS
    .filter((definition) => !definition.parent && definition.id !== "moreOptions")
    .map((definition) => createGlobalSearchStandardFilterCategory(controller, definition));
  const moreOptionsDefinition = UI_GLOBAL_SEARCH_FILTER_DEFS.find((definition) => definition.id === "moreOptions");
  const childCategories = UI_GLOBAL_SEARCH_FILTER_DEFS
    .filter((definition) => definition.parent === "moreOptions")
    .map((definition) => createGlobalSearchStandardFilterCategory(controller, definition));
  return [
    ...topCategories,
    ...(moreOptionsDefinition ? createGlobalSearchMoreOptionCategories(controller, moreOptionsDefinition) : []),
    ...childCategories
  ];
}

function createGlobalSearchActiveFilterChip(category, filterId, value, labelText) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "global-search-active-filter-chip";
  button.dataset.globalSearchActiveFilterRemove = filterId;
  button.dataset.globalSearchActiveFilterValue = value;
  button.setAttribute("data-global-search-active-filter-remove", filterId);
  button.setAttribute("data-global-search-active-filter-value", value);
  button.setAttribute("data-test-skedpal", "global-search-active-filter-chip");
  button.setAttribute("aria-label", `Remove ${category.label} filter: ${labelText}`);

  const group = document.createElement("span");
  group.className = "global-search-active-filter-chip__group";
  group.setAttribute("data-test-skedpal", "global-search-active-filter-chip-group");
  group.textContent = category.label;

  const valueText = document.createElement("span");
  valueText.className = "global-search-active-filter-chip__value";
  valueText.setAttribute("data-test-skedpal", "global-search-active-filter-chip-value");
  valueText.textContent = labelText;

  const remove = document.createElement("span");
  remove.className = "global-search-active-filter-chip__remove";
  remove.setAttribute("data-test-skedpal", "global-search-active-filter-chip-remove");
  remove.setAttribute("aria-hidden", "true");
  remove.innerHTML = closeIconSvg;

  button.appendChild(group);
  button.appendChild(valueText);
  button.appendChild(remove);
  return button;
}

function createGlobalSearchActiveFiltersBar(controller, categories) {
  const chips = [];
  categories.forEach((category) => {
    const selectedValues = new Set(getGlobalSearchFilterValues(controller.filters?.[category.definition.id]));
    category.options
      .filter((option) => selectedValues.has(String(option.value || "")))
      .forEach((option) => chips.push(createGlobalSearchActiveFilterChip(
        category,
        category.definition.id,
        option.value,
        option.label
      )));
  });
  if (controller.filters?.deadlineFrom || controller.filters?.deadlineTo) {
    const deadlineCategory = categories.find((category) => category.definition.id === "deadline");
    if (deadlineCategory) {
      chips.push(createGlobalSearchActiveFilterChip(
        deadlineCategory,
        "deadlineRange",
        "range",
        `${controller.filters.deadlineFrom || "Any"} - ${controller.filters.deadlineTo || "Any"}`
      ));
    }
  }
  if (!chips.length) {return null;}
  const bar = document.createElement("div");
  bar.className = "global-search-active-filters";
  bar.setAttribute("data-test-skedpal", "global-search-active-filters");
  chips.forEach((chip) => bar.appendChild(chip));
  return bar;
}

function createGlobalSearchFilterHeader(controller, activeCount) {
  const header = document.createElement("div");
  header.className = "global-search-filter-panel-header";
  header.setAttribute("data-test-skedpal", "global-search-filter-panel-header");

  const title = document.createElement("div");
  title.className = "global-search-filter-panel-title";
  title.textContent = activeCount > 0 ? `Filters (${activeCount})` : "Filters";
  title.setAttribute("data-test-skedpal", "global-search-filter-panel-title");
  header.appendChild(title);
  if (activeCount > 0) {header.appendChild(createGlobalSearchSavedFilterActions(controller));}
  return header;
}

function syncGlobalSearchFilterToggle(controller, activeCount) {
  const toggle = controller.nodes.filterToggle;
  if (!toggle) {return;}
  toggle.className = activeCount
    ? "global-search-filter-toggle global-search-filter-toggle--active"
    : "global-search-filter-toggle";
  toggle.setAttribute("aria-expanded", controller.filtersOpen ? "true" : "false");
  const label = toggle.querySelector?.("[data-test-skedpal='global-search-filter-toggle-label']");
  if (label) {
    label.textContent = activeCount > 0 ? `Filters (${activeCount})` : "Filters";
  }
}

export function syncGlobalSearchFilters(controller) {
  const filtersNode = controller.nodes.filters;
  const activeCount = getGlobalSearchActiveFilterCount(controller.filters);
  syncGlobalSearchFilterToggle(controller, activeCount);
  if (!filtersNode) {return;}
  filtersNode.classList?.toggle("hidden", !controller.filtersOpen);
  filtersNode.setAttribute("aria-hidden", controller.filtersOpen ? "false" : "true");
  clearElementChildren(filtersNode);
  filtersNode.appendChild(createGlobalSearchFilterHeader(controller, activeCount));
  const savedFiltersSection = createGlobalSearchSavedFiltersSection(controller);
  const content = document.createElement("div");
  content.className = savedFiltersSection
    ? "global-search-filter-content global-search-filter-content--with-saved"
    : "global-search-filter-content";
  content.setAttribute("data-test-skedpal", "global-search-filter-content");
  if (savedFiltersSection) {
    content.appendChild(savedFiltersSection);
  }
  const optionsPanel = document.createElement("div");
  optionsPanel.className = "global-search-filter-options-panel";
  optionsPanel.setAttribute("data-test-skedpal", "global-search-filter-options-panel");
  const controls = document.createElement("div");
  controls.className = "global-search-filter-controls";
  controls.setAttribute("data-test-skedpal", "global-search-filter-controls");
  const categories = getGlobalSearchFilterCategories(controller);
  categories.forEach((category) => {
    const group = createGlobalSearchFilterCategory(controller, category);
    if (group) {
      controls.appendChild(group);
    }
  });
  if (!controls.children.length) {
    controls.appendChild(createGlobalSearchFilterEmptyState());
  }
  optionsPanel.appendChild(controls);
  const activeFilters = createGlobalSearchActiveFiltersBar(controller, categories);
  if (activeFilters) {
    optionsPanel.appendChild(activeFilters);
  }
  content.appendChild(optionsPanel);
  filtersNode.appendChild(content);
}
