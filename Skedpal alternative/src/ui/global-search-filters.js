import {
  UI_GLOBAL_SEARCH_FILTER_DEFS,
  UI_GLOBAL_SEARCH_MORE_OPTION_GROUPS,
  UI_GLOBAL_SEARCH_FILTER_OPTION_TOOLTIPS,
  UI_GLOBAL_SEARCH_SAVED_FILTER_LABEL_LIMIT,
  closeIconSvg,
  editIconSvg,
  holdIconSvg
} from "./constants.js";
import { getGlobalSearchFilterSignature } from "./global-search-saved-filters.js";
import { state } from "./state/page-state.js";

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

function getDynamicGlobalSearchFilterOptions(definition) {
  if (definition.dynamic === "sections") {
    return [
      { value: "", label: definition.label },
      ...(Array.isArray(state.settingsCache?.sections) ? state.settingsCache.sections : [])
        .map((section) => ({
          value: String(section?.id || ""),
          label: section?.name || "Untitled section"
        }))
        .filter((option) => option.value)
    ];
  }
  if (definition.dynamic === "timeMaps") {
    return [
      { value: "", label: definition.label },
      ...(Array.isArray(state.tasksTimeMapsCache) ? state.tasksTimeMapsCache : [])
        .map((timeMap) => ({
          value: String(timeMap?.id || ""),
          label: timeMap?.name || "Untitled TimeMap"
        }))
        .filter((option) => option.value)
    ];
  }
  if (definition.dynamic === "taskBatches") {
    const batches = new Map();
    (Array.isArray(state.tasksCache) ? state.tasksCache : []).forEach((task) => {
      const value = String(task?.scheduleGroupId || "").trim();
      const label = String(task?.scheduleGroupName || "").trim() || value;
      if (value && !batches.has(value)) {
        batches.set(value, { value, label });
      }
    });
    return [
      { value: "", label: definition.label },
      ...[...batches.values()].sort((a, b) => a.label.localeCompare(b.label))
    ];
  }
  if (definition.dynamic === "zones") {
    return [
      { value: "", label: definition.label },
      ...(Array.isArray(state.settingsCache?.zones) ? state.settingsCache.zones : [])
        .map((zone) => ({
          value: String(zone?.id || ""),
          label: zone?.name || "Untitled zone"
        }))
        .filter((option) => option.value)
    ];
  }
  return definition.options || [{ value: "", label: definition.label }];
}

function getGlobalSearchFilterLabel(filterId = "", value = "") {
  if (filterId === "deadlineFrom" || filterId === "deadlineTo") {return "";}
  const definition = UI_GLOBAL_SEARCH_FILTER_DEFS.find((entry) => entry.id === filterId);
  if (!definition) {return "";}
  const option = getDynamicGlobalSearchFilterOptions(definition)
    .find((entry) => String(entry.value || "") === String(value || ""));
  return option?.label || "";
}

function getGlobalSearchFilterLabels(filterId = "", value = "") {
  if (!Array.isArray(value)) {
    const label = getGlobalSearchFilterLabel(filterId, value);
    return label ? [label] : [];
  }
  return value
    .map((entry) => getGlobalSearchFilterLabel(filterId, entry))
    .filter(Boolean);
}

export function getGlobalSearchSavedFilterName(filters = {}) {
  const labels = Object.entries(filters || {})
    .flatMap(([key, value]) => getGlobalSearchFilterLabels(key, value));
  if (filters.deadlineFrom || filters.deadlineTo) {
    labels.push("Custom deadline");
  }
  if (!labels.length) {return "Saved filter";}
  const visibleLabels = labels.slice(0, UI_GLOBAL_SEARCH_SAVED_FILTER_LABEL_LIMIT);
  const remainingCount = labels.length - visibleLabels.length;
  return remainingCount > 0
    ? `${visibleLabels.join(" + ")} +${remainingCount}`
    : visibleLabels.join(" + ");
}

function getGlobalSearchFilterOptionTone(definitionId = "", value = "") {
  if (definitionId === "priority") {
    return { 0: "none", 5: "urgent", 4: "high", 3: "medium", 2: "low", 1: "lowest" }[value] || "";
  }
  if (definitionId === "status") {
    return { scheduled: "scheduled", unscheduled: "unscheduled", "on-hold": "hold" }[value] || "";
  }
  return "";
}

function getGlobalSearchFilterOptionIcon(definitionId = "", value = "") {
  if (definitionId === "deadline" || definitionId === "completed") {return "calendar";}
  if (definitionId === "status" && value === "on-hold") {return "hold";}
  if (definitionId === "status") {return "status";}
  if (definitionId === "priority") {return "dot";}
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
  }
  button.appendChild(marker);
}

function createGlobalSearchFilterOptionButton(definition, option, selectedValue) {
  const button = document.createElement("button");
  const selected = Array.isArray(selectedValue)
    ? selectedValue.map((entry) => String(entry || "")).includes(String(option.value || ""))
    : option.value === selectedValue;
  const tone = getGlobalSearchFilterOptionTone(definition.id, option.value);
  button.type = "button";
  button.className = selected
    ? "global-search-filter-option global-search-filter-option--selected"
    : "global-search-filter-option";
  if (tone) {
    button.className += ` global-search-filter-option--${tone}`;
  }
  if (option.meta) {
    button.className += " global-search-filter-option--has-meta";
  }
  if (option.wide) {
    button.className += " global-search-filter-option--wide";
  }
  const tooltip = getGlobalSearchFilterOptionTooltip(definition.id, option.value);
  if (tooltip) {
    button.setAttribute("data-skedpal-tooltip", tooltip);
  }
  appendGlobalSearchFilterOptionMarker(button, getGlobalSearchFilterOptionIcon(definition.id, option.value));

  const text = document.createElement("span");
  text.className = "global-search-filter-option-text";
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
  button.setAttribute("data-global-search-filter", definition.id);
  button.setAttribute("data-global-search-filter-value", option.value);
  button.setAttribute("data-test-skedpal", "global-search-filter-option");
  button.setAttribute("data-global-search-filter-option-test", `global-search-filter-option-${definition.id}`);
  button.setAttribute("role", "option");
  button.setAttribute("aria-selected", selected ? "true" : "false");
  return button;
}

function appendGlobalSearchDeadlineOptions(section, definition, selectedValue) {
  const optionsByValue = new Map(getDynamicGlobalSearchFilterOptions(definition).map((option) => [option.value, option]));
  const list = document.createElement("div");
  list.className = "global-search-filter-options global-search-filter-deadline-options";
  list.setAttribute("data-test-skedpal", "global-search-filter-deadline-options");
  list.setAttribute("role", "listbox");
  list.setAttribute("aria-multiselectable", "true");
  list.setAttribute("aria-label", "Deadline options");
  GLOBAL_SEARCH_DEADLINE_FILTER_VALUES.forEach((value) => {
    const option = optionsByValue.get(value);
    if (option) {
      list.appendChild(createGlobalSearchFilterOptionButton(definition, option, selectedValue));
    }
  });
  section.appendChild(list);
}

function appendGlobalSearchCompletedOptions(section, definition, selectedValue) {
  const optionsByValue = new Map(getDynamicGlobalSearchFilterOptions(definition).map((option) => [option.value, option]));
  const list = document.createElement("div");
  list.className = "global-search-filter-options global-search-filter-completed-options";
  list.setAttribute("data-test-skedpal", "global-search-filter-completed-options");
  list.setAttribute("role", "listbox");
  list.setAttribute("aria-multiselectable", "true");
  list.setAttribute("aria-label", "Completed options");
  GLOBAL_SEARCH_COMPLETED_FILTER_VALUES.forEach((value) => {
    const option = optionsByValue.get(value);
    if (option) {
      list.appendChild(createGlobalSearchFilterOptionButton(definition, option, selectedValue));
    }
  });
  section.appendChild(list);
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

    const input = document.createElement("input");
    input.type = "date";
    input.className = "global-search-filter-date-input";
    input.value = String(controller.filters?.[key] || "");
    input.dataset.globalSearchDeadlineRangeField = key;
    input.setAttribute("data-global-search-deadline-range-field", key);
    input.setAttribute("data-test-skedpal", "global-search-filter-date-input");
    label.appendChild(input);
    range.appendChild(label);
  });
  section.appendChild(range);
}

function createGlobalSearchDeadlineGroup(controller, definition) {
  const selectedValue = controller.filters?.[definition.id] || "";
  const section = createGlobalSearchFilterGroupShell(definition);
  appendGlobalSearchFilterGroupLabel(section, definition.label);
  appendGlobalSearchDeadlineOptions(section, definition, selectedValue);
  appendGlobalSearchDeadlineCustomRange(section, controller);
  return section;
}

function createGlobalSearchCompletedGroup(controller, definition) {
  const selectedValue = controller.filters?.[definition.id] || "";
  const section = createGlobalSearchFilterGroupShell(definition);
  appendGlobalSearchFilterGroupLabel(section, definition.label);
  appendGlobalSearchCompletedOptions(section, definition, selectedValue);
  return section;
}

function createGlobalSearchFilterGroupShell(definition) {
  const section = document.createElement("section");
  section.className = `global-search-filter-group global-search-filter-group--${definition.id}`;
  section.setAttribute("data-test-skedpal", "global-search-filter-group");
  section.setAttribute("data-global-search-filter-group", definition.id);
  return section;
}

function appendGlobalSearchFilterGroupLabel(section, labelText) {
  const label = document.createElement("div");
  label.className = "global-search-filter-group-label";
  label.textContent = labelText;
  label.setAttribute("data-test-skedpal", "global-search-filter-group-label");
  section.appendChild(label);
}

function createGlobalSearchFilterGroup(controller, definition) {
  const selectedValue = controller.filters?.[definition.id] || "";
  const options = getDynamicGlobalSearchFilterOptions(definition).filter((option) => option.value);
  if (definition.id === "deadline") {
    return createGlobalSearchDeadlineGroup(controller, definition);
  }
  if (definition.id === "completed") {
    return createGlobalSearchCompletedGroup(controller, definition);
  }
  if (definition.id === "moreOptions") {
    return createGlobalSearchMoreOptionsGroup(controller, definition, options, selectedValue);
  }
  const section = createGlobalSearchFilterGroupShell(definition);
  appendGlobalSearchFilterGroupLabel(section, definition.label);

  const list = document.createElement("div");
  list.className = "global-search-filter-options";
  list.setAttribute("data-test-skedpal", "global-search-filter-options");
  list.setAttribute("role", "listbox");
  list.setAttribute("aria-multiselectable", "true");
  list.setAttribute("aria-label", `${definition.label} options`);
  options.forEach((option) => {
    list.appendChild(createGlobalSearchFilterOptionButton(definition, option, selectedValue));
  });
  section.appendChild(list);
  return section;
}

function createGlobalSearchMoreOptionsToggle(controller, active) {
  const open = Boolean(controller.moreOptionsOpen);
  const button = document.createElement("button");
  button.type = "button";
  button.className = active
    ? "global-search-filter-more-toggle global-search-filter-more-toggle--active"
    : "global-search-filter-more-toggle";
  button.textContent = "More options";
  button.dataset.globalSearchMoreOptionsToggle = "true";
  button.setAttribute("data-global-search-more-options-toggle", "true");
  button.setAttribute("data-test-skedpal", "global-search-filter-more-toggle");
  button.setAttribute("aria-expanded", open ? "true" : "false");
  return button;
}

function createGlobalSearchMoreOptionsCluster(definition, labelText, options, selectedValue) {
  const cluster = document.createElement("div");
  cluster.className = "global-search-more-options-cluster";
  cluster.setAttribute("data-test-skedpal", "global-search-more-options-cluster");

  const label = document.createElement("div");
  label.className = "global-search-more-options-cluster-label";
  label.textContent = labelText;
  label.setAttribute("data-test-skedpal", "global-search-more-options-cluster-label");
  cluster.appendChild(label);

  const list = document.createElement("div");
  list.className = "global-search-filter-options";
  list.setAttribute("data-test-skedpal", "global-search-filter-options");
  list.setAttribute("role", "listbox");
  list.setAttribute("aria-multiselectable", "true");
  list.setAttribute("aria-label", `${definition.label} ${labelText} options`);
  options.forEach((option) => {
    list.appendChild(createGlobalSearchFilterOptionButton(definition, option, selectedValue));
  });
  cluster.appendChild(list);
  return cluster;
}

function createGlobalSearchMoreOptionsClusters(definition, options, selectedValue) {
  const optionsByValue = new Map(options.map((option) => [option.value, option]));
  const usedValues = new Set();
  const clusters = document.createElement("div");
  clusters.className = "global-search-more-options-clusters";
  clusters.setAttribute("data-test-skedpal", "global-search-more-options-clusters");

  UI_GLOBAL_SEARCH_MORE_OPTION_GROUPS.forEach((group) => {
    const groupOptions = group.values
      .map((value) => optionsByValue.get(value))
      .filter(Boolean);
    if (!groupOptions.length) {return;}
    groupOptions.forEach((option) => usedValues.add(option.value));
    clusters.appendChild(createGlobalSearchMoreOptionsCluster(
      definition,
      group.label,
      groupOptions,
      selectedValue
    ));
  });

  const remainingOptions = options.filter((option) => !usedValues.has(option.value));
  if (remainingOptions.length) {
    clusters.appendChild(createGlobalSearchMoreOptionsCluster(definition, "Other", remainingOptions, selectedValue));
  }
  return clusters;
}

function createGlobalSearchMoreOptionsGroup(controller, definition, options, selectedValue) {
  const section = createGlobalSearchFilterGroupShell(definition);
  const open = Boolean(controller.moreOptionsOpen);
  const childDefinitions = UI_GLOBAL_SEARCH_FILTER_DEFS.filter((entry) => entry.parent === definition.id);
  const childActive = childDefinitions.some((entry) => Boolean(controller.filters?.[entry.id]));
  const selected = Array.isArray(selectedValue) ? selectedValue.length > 0 : Boolean(selectedValue);
  section.appendChild(createGlobalSearchMoreOptionsToggle(controller, Boolean(selected || childActive)));
  if (!open) {return section;}

  section.appendChild(createGlobalSearchMoreOptionsClusters(definition, options, selectedValue));
  childDefinitions.forEach((childDefinition) => {
    section.appendChild(createGlobalSearchFilterGroup(controller, childDefinition));
  });
  return section;
}

function createGlobalSearchFilterHeader(activeCount) {
  const header = document.createElement("div");
  header.className = "global-search-filter-panel-header";
  header.setAttribute("data-test-skedpal", "global-search-filter-panel-header");

  const title = document.createElement("div");
  title.className = "global-search-filter-panel-title";
  title.textContent = activeCount > 0 ? `Filters (${activeCount})` : "Filters";
  title.setAttribute("data-test-skedpal", "global-search-filter-panel-title");
  header.appendChild(title);
  return header;
}

function createGlobalSearchFilterClearButton() {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "global-search-filter-clear";
  button.textContent = "Clear";
  button.dataset.globalSearchFilterClear = "true";
  button.setAttribute("data-global-search-filter-clear", "true");
  button.setAttribute("data-test-skedpal", "global-search-filter-clear");
  return button;
}

function createGlobalSearchSavedFilterSaveButton(activeCount, currentFilterSaved = false) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "global-search-saved-filter-save";
  button.textContent = "Save current";
  button.disabled = activeCount <= 0 || currentFilterSaved;
  button.dataset.globalSearchSavedFilterSave = "true";
  button.setAttribute("data-global-search-saved-filter-save", "true");
  button.setAttribute("data-test-skedpal", "global-search-saved-filter-save");
  return button;
}

function createGlobalSearchSavedFilterActions(activeCount, currentFilterSaved = false) {
  const actions = document.createElement("div");
  actions.className = "global-search-saved-filter-actions";
  actions.setAttribute("data-test-skedpal", "global-search-saved-filter-actions");
  if (activeCount > 0) {actions.appendChild(createGlobalSearchFilterClearButton());}
  actions.appendChild(createGlobalSearchSavedFilterSaveButton(activeCount, currentFilterSaved));
  return actions;
}

function createGlobalSearchSavedFilterChip(savedFilter, activeSignature) {
  const row = document.createElement("div");
  row.className = "global-search-saved-filter-row";
  row.draggable = true;
  row.dataset.globalSearchSavedFilterRowId = savedFilter.id;
  row.setAttribute("data-global-search-saved-filter-row-id", savedFilter.id);
  row.setAttribute("data-test-skedpal", "global-search-saved-filter-row");

  const filterSignature = getGlobalSearchFilterSignature(savedFilter.filters);
  const selected = filterSignature && filterSignature === activeSignature;
  const labelText = savedFilter.name || getGlobalSearchSavedFilterName(savedFilter.filters);
  const button = document.createElement("button");
  button.type = "button";
  button.className = selected
    ? "global-search-saved-filter global-search-saved-filter--selected"
    : "global-search-saved-filter";
  button.dataset.globalSearchSavedFilterId = savedFilter.id;
  button.setAttribute("data-global-search-saved-filter-id", savedFilter.id);
  button.setAttribute("data-test-skedpal", "global-search-saved-filter");
  button.setAttribute("aria-pressed", selected ? "true" : "false");

  const label = document.createElement("span");
  label.className = "global-search-saved-filter-label";
  label.textContent = labelText;
  label.setAttribute("data-test-skedpal", "global-search-saved-filter-label");
  button.appendChild(label);

  const rename = document.createElement("button");
  rename.type = "button";
  rename.className = "global-search-saved-filter-rename";
  rename.innerHTML = editIconSvg;
  rename.dataset.globalSearchSavedFilterRenameId = savedFilter.id;
  rename.setAttribute("data-global-search-saved-filter-rename-id", savedFilter.id);
  rename.setAttribute("data-test-skedpal", "global-search-saved-filter-rename");
  rename.setAttribute("aria-label", `Rename ${labelText}`);

  const remove = document.createElement("button");
  remove.type = "button";
  remove.className = "global-search-saved-filter-delete";
  remove.innerHTML = closeIconSvg;
  remove.dataset.globalSearchSavedFilterDeleteId = savedFilter.id;
  remove.setAttribute("data-global-search-saved-filter-delete-id", savedFilter.id);
  remove.setAttribute("data-test-skedpal", "global-search-saved-filter-delete");
  remove.setAttribute("aria-label", `Delete ${labelText}`);

  row.appendChild(button);
  row.appendChild(rename);
  row.appendChild(remove);
  return row;
}

function createGlobalSearchSavedFilterRenameInput(savedFilter) {
  const row = document.createElement("div");
  row.className = "global-search-saved-filter-row global-search-saved-filter-row--editing";
  row.dataset.globalSearchSavedFilterRowId = savedFilter.id;
  row.setAttribute("data-global-search-saved-filter-row-id", savedFilter.id);
  row.setAttribute("data-test-skedpal", "global-search-saved-filter-row");

  const input = document.createElement("input");
  input.type = "text";
  input.className = "global-search-saved-filter-input";
  input.value = savedFilter.name || getGlobalSearchSavedFilterName(savedFilter.filters);
  input.dataset.globalSearchSavedFilterRenameInputId = savedFilter.id;
  input.setAttribute("data-global-search-saved-filter-rename-input-id", savedFilter.id);
  input.setAttribute("data-test-skedpal", "global-search-saved-filter-rename-input");
  input.setAttribute("aria-label", "Saved filter name");
  row.appendChild(input);

  return row;
}

function createGlobalSearchSavedFiltersSection(controller, activeCount) {
  const savedFilters = Array.isArray(controller.savedFilters) ? controller.savedFilters : [];
  if (!activeCount && !savedFilters.length) {return null;}
  const activeSignature = getGlobalSearchFilterSignature(controller.filters);
  const currentFilterSaved = Boolean(activeSignature) && savedFilters.some((savedFilter) => (
    getGlobalSearchFilterSignature(savedFilter.filters) === activeSignature
  ));
  const section = document.createElement("section");
  section.className = "global-search-saved-filters";
  section.setAttribute("data-test-skedpal", "global-search-saved-filters");

  const header = document.createElement("div");
  header.className = "global-search-saved-filter-header";
  header.setAttribute("data-test-skedpal", "global-search-saved-filter-header");

  header.appendChild(createGlobalSearchSavedFilterActions(activeCount, currentFilterSaved));
  section.appendChild(header);

  if (savedFilters.length) {
    const list = document.createElement("div");
    list.className = "global-search-saved-filter-list";
    list.setAttribute("data-test-skedpal", "global-search-saved-filter-list");
    savedFilters.forEach((savedFilter) => {
      list.appendChild(
        controller.renamingSavedFilterId === savedFilter.id
          ? createGlobalSearchSavedFilterRenameInput(savedFilter)
          : createGlobalSearchSavedFilterChip(savedFilter, activeSignature)
      );
    });
    section.appendChild(list);
    return section;
  }

  const empty = document.createElement("div");
  empty.className = "global-search-saved-filter-empty";
  empty.textContent = "Save active filters for quick reuse.";
  empty.setAttribute("data-test-skedpal", "global-search-saved-filter-empty");
  section.appendChild(empty);
  return section;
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
  filtersNode.appendChild(createGlobalSearchFilterHeader(activeCount));
  const savedFiltersSection = createGlobalSearchSavedFiltersSection(controller, activeCount);
  const content = document.createElement("div");
  content.className = savedFiltersSection
    ? "global-search-filter-content global-search-filter-content--with-saved"
    : "global-search-filter-content";
  content.setAttribute("data-test-skedpal", "global-search-filter-content");
  if (savedFiltersSection) {
    content.appendChild(savedFiltersSection);
  }
  const controls = document.createElement("div");
  controls.className = "global-search-filter-controls";
  controls.setAttribute("data-test-skedpal", "global-search-filter-controls");
  UI_GLOBAL_SEARCH_FILTER_DEFS.filter((definition) => !definition.parent).forEach((definition) => {
    controls.appendChild(createGlobalSearchFilterGroup(controller, definition));
  });
  content.appendChild(controls);
  filtersNode.appendChild(content);
}
