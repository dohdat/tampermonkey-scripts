import {
  closeIconSvg,
  editIconSvg
} from "./constants.js";
import { getGlobalSearchSavedFilterName } from "./global-search-filter-options.js";
import { getGlobalSearchFilterSignature } from "./global-search-saved-filters.js";

function createGlobalSearchFilterClearButton() {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "btn muted global-search-filter-clear";
  button.textContent = "Clear";
  button.dataset.globalSearchFilterClear = "true";
  button.setAttribute("data-global-search-filter-clear", "true");
  button.setAttribute("data-test-skedpal", "global-search-filter-clear");
  return button;
}

function createGlobalSearchSavedFilterSaveButton(currentFilterSaved) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "btn primary global-search-saved-filter-save";
  button.textContent = "Save filter";
  button.disabled = currentFilterSaved;
  button.dataset.globalSearchSavedFilterSave = "true";
  button.setAttribute("data-global-search-saved-filter-save", "true");
  button.setAttribute("data-test-skedpal", "global-search-saved-filter-save");
  return button;
}

export function createGlobalSearchSavedFilterActions(controller) {
  const activeSignature = getGlobalSearchFilterSignature(controller.filters);
  const savedFilters = Array.isArray(controller.savedFilters) ? controller.savedFilters : [];
  const currentFilterSaved = savedFilters.some((savedFilter) => (
    getGlobalSearchFilterSignature(savedFilter.filters) === activeSignature
  ));
  const actions = document.createElement("div");
  actions.className = "global-search-saved-filter-actions";
  actions.setAttribute("data-test-skedpal", "global-search-saved-filter-actions");
  actions.appendChild(createGlobalSearchFilterClearButton());
  actions.appendChild(createGlobalSearchSavedFilterSaveButton(currentFilterSaved));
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

export function createGlobalSearchSavedFiltersSection(controller) {
  const savedFilters = Array.isArray(controller.savedFilters) ? controller.savedFilters : [];
  if (!savedFilters.length) {return null;}
  const activeSignature = getGlobalSearchFilterSignature(controller.filters);
  const section = document.createElement("section");
  section.className = "global-search-saved-filters";
  section.setAttribute("data-test-skedpal", "global-search-saved-filters");

  const title = document.createElement("div");
  title.id = "global-search-saved-filters-title";
  title.className = "global-search-filter-group-label global-search-saved-filters-title";
  title.textContent = "Saved filters";
  title.setAttribute("data-test-skedpal", "global-search-saved-filters-title");
  section.setAttribute("aria-labelledby", title.id);
  section.appendChild(title);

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
