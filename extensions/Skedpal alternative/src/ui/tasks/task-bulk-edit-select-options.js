import { normalizeTaskCalendarPattern } from "../../core/task-calendar-pattern.js";
import { CALENDAR_PATTERN_SEARCH_DEBOUNCE_MS } from "../../core/constants.js";
import { priorityFlagFilledIconSvg } from "../constants.js";
import { debounce } from "../debounce.js";
import { buildCalendarPatternPreview } from "./task-calendar-pattern.js";
import { filterTaskSearchDropdownOptions } from "./task-search-dropdown-filter.js";

const searchUpdates = new WeakMap();

export function getBulkEditSelectSearch(root) {
  return root?.querySelector?.("[data-bulk-edit-select-search]") || null;
}

function filterBulkEditSelectSearch(input) {
  const field = input?.parentNode;
  return filterTaskSearchDropdownOptions({
    optionsWrap: field?.querySelector?.("[data-bulk-edit-select-list]"),
    emptyState: field?.querySelector?.("[data-bulk-edit-select-empty]")
  }, input?.value);
}

export function scheduleBulkEditSelectSearch(input) {
  searchUpdates.get(input)?.();
}

function flushBulkEditSelectSearch(input) {
  searchUpdates.get(input)?.cancel();
  filterBulkEditSelectSearch(input);
}

export function resetBulkEditSelectSearch(panel) {
  const input = getBulkEditSelectSearch(panel);
  if (!input) {return;}
  input.value = "";
  flushBulkEditSelectSearch(input);
}

export function handleBulkEditSelectSearchKeydown(event, panel, options) {
  const input = getBulkEditSelectSearch(panel);
  if (!input || event.target !== input) {return false;}
  if (event.key === "Home" || event.key === "End") {return true;}
  if (event.key === "ArrowDown" || event.key === "ArrowUp") {flushBulkEditSelectSearch(input);}
  if (event.key !== "Enter" || event.ctrlKey || event.metaKey) {return false;}
  event.preventDefault?.();
  event.stopPropagation?.();
  flushBulkEditSelectSearch(input);
  [...options].find((option) => !option.disabled && !option.hidden)?.click();
  return true;
}

function addBulkEditSelectSearch(field, list, def) {
  const input = document.createElement("input");
  input.type = "search";
  input.className = "field-input task-bulk-edit-select-search";
  input.placeholder = def.searchPrompt;
  input.setAttribute("autocomplete", "off");
  input.setAttribute("aria-label", def.searchPrompt);
  input.setAttribute("aria-controls", def.selectListTestId);
  input.setAttribute("data-bulk-edit-select-search", def.key);
  input.setAttribute("data-test-skedpal", `${def.panelTestId}-search`);
  searchUpdates.set(input, debounce(() => filterBulkEditSelectSearch(input), CALENDAR_PATTERN_SEARCH_DEBOUNCE_MS));
  list.id = def.selectListTestId;
  field.insertBefore(input, list);

  const empty = document.createElement("p");
  empty.className = "dropdown-empty hidden";
  empty.textContent = "No matching patterns";
  empty.setAttribute("role", "status");
  empty.setAttribute("data-bulk-edit-select-empty", def.key);
  empty.setAttribute("data-test-skedpal", `${def.panelTestId}-empty`);
  field.appendChild(empty);
}

export function ensureBulkEditSelectOptionList(field, select, def) {
  if (!select || select.tagName !== "SELECT") {return;}
  select.classList.add("task-bulk-edit-select-native");
  if (def.key === "timeMap") {return;}
  if (!field) {return;}
  let list = field.querySelector?.(`[data-test-skedpal="${def.selectListTestId}"]`);
  if (!list) {
    list = document.createElement("div");
    list.className = "task-bulk-edit-select-list";
    list.setAttribute("data-bulk-edit-select-list", def.key);
    list.setAttribute("data-test-skedpal", def.selectListTestId);
    select.parentNode?.insertBefore?.(list, select.nextSibling);
    if (def.searchPrompt) {addBulkEditSelectSearch(field, list, def);}
  }
  list.innerHTML = "";
  const showKeep = def.key === "calendarPattern";
  Array.from(select.children || []).filter((option) => showKeep || option.value !== "").forEach((option) => {
    const optionLabel = String(option.textContent || "").trim();
    const button = document.createElement("button");
    button.type = "button";
    button.className = "task-bulk-edit-select-option";
    button.disabled = Boolean(option.disabled);
    button.setAttribute("aria-label", optionLabel);
    if (def.searchPrompt) {button.dataset.searchDropdownText = optionLabel;}
    button.setAttribute("aria-pressed", option.value === select.value ? "true" : "false");
    button.setAttribute("data-bulk-edit-select-option", def.key);
    button.setAttribute("data-bulk-edit-select-value", option.value || "");
    button.setAttribute("data-test-skedpal", `${def.selectListTestId}-option`);
    if (def.key === "priority") {
      button.classList.add("priority-dropdown__option");
      button.setAttribute("data-priority", option.value || "");
      const icon = document.createElement("span");
      icon.className = "priority-dropdown__icon";
      icon.setAttribute("aria-hidden", "true");
      icon.setAttribute("data-test-skedpal", `${def.selectListTestId}-option-icon`);
      icon.innerHTML = priorityFlagFilledIconSvg;
      button.appendChild(icon);
      const label = document.createElement("span");
      label.className = "priority-dropdown__label";
      label.textContent = optionLabel;
      label.setAttribute("data-test-skedpal", `${def.selectListTestId}-option-label`);
      button.appendChild(label);
    } else {
      button.textContent = optionLabel;
      const pattern = showKeep && normalizeTaskCalendarPattern(option.value);
      if (pattern) {
        button.appendChild(buildCalendarPatternPreview(document, pattern, `${def.selectListTestId}-${pattern}-preview`));
      }
    }
    list.appendChild(button);
  });
  if (def.searchPrompt) {filterBulkEditSelectSearch(getBulkEditSelectSearch(field));}
}
