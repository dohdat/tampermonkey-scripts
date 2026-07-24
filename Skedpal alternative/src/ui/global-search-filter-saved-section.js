import {
  closeIconSvg,
  editIconSvg
} from "./constants.js";
import { getGlobalSearchSavedFilterName } from "./global-search-filter-options.js";
import { getGlobalSearchFilterSignature } from "./global-search-saved-filters.js";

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

export function createGlobalSearchSavedFiltersSection(controller, activeCount) {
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
