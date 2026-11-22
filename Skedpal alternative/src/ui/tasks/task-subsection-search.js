import { EIGHT, TWELVE } from "../constants.js";
import { handleDropdownKeydown } from "../dropdown-menu.js";
import { positionFloatingDropdown, resetFloatingDropdown } from "../floating-dropdown.js";

export function normalizeTaskSearchDropdownText(value = "") {
  return String(value).toLowerCase().replace(/\s+/g, " ").trim();
}

function getSubsectionOptionLabel(option) {
  return String(option?.textContent || "").replace(/^(--\s)+/, "");
}

function getSubsectionOptionIndent(option) {
  const matches = String(option?.textContent || "").match(/^(--\s)+/);
  if (!matches) {return 0;}
  return matches[0].trim().split(/\s+/).length;
}

function getSubsectionOptions(select) {
  return Array.from(select?.children || []).filter((option) => option?.tagName === "OPTION");
}

function getSelectedSubsectionOption(select) {
  return getSubsectionOptions(select).find((option) => option.value === (select?.value || ""));
}

function clearOptions(optionsWrap) {
  if (!optionsWrap) {return;}
  optionsWrap.innerHTML = "";
  if (Array.isArray(optionsWrap.children)) {
    optionsWrap.children.length = 0;
  }
}

function resolveRefs(refs = {}) {
  return {
    select: refs.select || document.getElementById("task-subsection"),
    trigger: refs.trigger || document.getElementById("task-subsection-trigger"),
    summary: refs.summary || document.getElementById("task-subsection-summary"),
    panel: refs.panel || document.getElementById("task-subsection-panel"),
    searchInput: refs.searchInput || document.getElementById("task-subsection-search"),
    clearButton: refs.clearButton || document.getElementById("task-subsection-search-clear"),
    optionsWrap: refs.optionsWrap || document.getElementById("task-subsection-options"),
    emptyState: refs.emptyState || document.getElementById("task-subsection-empty")
  };
}

function syncSummary(refs) {
  if (!refs.summary) {return;}
  const selected = getSelectedSubsectionOption(refs.select);
  refs.summary.textContent = selected ? getSubsectionOptionLabel(selected) : "No subsection";
}

const floatingClass = "task-subsection-search-panel--floating";

function positionSubsectionPanel({ trigger, select, panel }) {
  positionFloatingDropdown(trigger || select, panel, floatingClass);
}

function setPanelOpen(refs, isOpen) {
  refs.panel?.classList?.toggle?.("hidden", !isOpen);
  refs.trigger?.setAttribute?.("aria-expanded", isOpen ? "true" : "false");
  if (isOpen) {
    positionSubsectionPanel(refs);
  } else {
    resetFloatingDropdown(refs.panel, floatingClass);
  }
}

function updateClearButton(refs) {
  refs.clearButton?.classList?.toggle?.("hidden", !refs.searchInput?.value);
}

function dispatchSelectChange(select) {
  if (!select?.dispatchEvent) {return;}
  select.dispatchEvent(new Event("change", { bubbles: true }));
}

function stopEnterKeydown(event) {
  if (event?.key !== "Enter") {return;}
  event.preventDefault?.();
  event.stopPropagation?.();
}

export function buildTaskSearchDropdownOptionButton({
  label = "",
  searchText = label,
  active = false,
  disabled = false,
  indent = 0,
  dataset = {},
  attributes = {},
  optionTestId = "task-subsection-option-button"
} = {}) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "task-subsection-search-option block w-full px-3 py-1 text-left text-sm text-slate-100";
  Object.entries(dataset).forEach(([key, dataValue]) => {
    button.dataset[key] = String(dataValue || "");
  });
  Object.entries(attributes).forEach(([name, attributeValue]) => {
    button.setAttribute(name, String(attributeValue || ""));
  });
  button.setAttribute("data-test-skedpal", optionTestId);
  if (button.style) {
    button.style.paddingLeft = `${EIGHT + indent * TWELVE}px`;
  }
  button.textContent = label;
  button.disabled = Boolean(disabled);
  if (disabled) {
    if (button.style) {
      button.style.opacity = "0.65";
      button.style.cursor = "default";
    }
  }
  if (active) {
    button.classList?.add?.("task-subsection-search-option--active");
  }
  if (!button.dataset.searchDropdownText) {
    button.dataset.searchDropdownText = searchText;
  }
  return button;
}

function buildOptionButton(option, select) {
  const label = getSubsectionOptionLabel(option);
  const value = option.value || "";
  return buildTaskSearchDropdownOptionButton({
    value,
    label,
    searchText: label,
    active: value === (select?.value || ""),
    disabled: Boolean(option.disabled),
    indent: getSubsectionOptionIndent(option),
    dataset: {
      taskSubsectionOption: "true",
      subsectionValue: value,
      subsectionSearchText: label
    },
    attributes: {
      "data-task-subsection-option": "true",
      "data-subsection-value": value,
      role: "option",
      "aria-selected": String(value === (select?.value || ""))
    },
    optionTestId: "task-subsection-option-button"
  });
}

export function filterTaskSearchDropdownOptions({
  optionsWrap = null,
  emptyState = null,
  searchTextDatasetKey = "searchDropdownText"
} = {}, query = "") {
  if (!optionsWrap) {return false;}
  const normalizedQuery = normalizeTaskSearchDropdownText(query);
  let hasMatches = false;
  Array.from(optionsWrap.children || []).forEach((button) => {
    const label = normalizeTaskSearchDropdownText(
      button.dataset?.[searchTextDatasetKey] || button.dataset?.searchDropdownText || ""
    );
    const hidden = Boolean(normalizedQuery && !label.includes(normalizedQuery));
    button.hidden = hidden;
    button.classList?.toggle?.("hidden", hidden);
    button.setAttribute?.("aria-hidden", hidden ? "true" : "false");
    hasMatches = hasMatches || !hidden;
  });
  emptyState?.classList?.toggle?.("hidden", hasMatches);
  if (emptyState && "hidden" in emptyState) {
    emptyState.hidden = hasMatches;
  }
  return true;
}

export function filterTaskSubsectionSelect(refs = {}, query = "") {
  const resolved = resolveRefs(refs);
  if (!resolved.select || !resolved.optionsWrap) {return false;}
  return filterTaskSearchDropdownOptions({
    optionsWrap: resolved.optionsWrap,
    emptyState: resolved.emptyState,
    searchTextDatasetKey: "subsectionSearchText"
  }, query);
}

export function renderTaskSubsectionSearchOptions(refs = {}) {
  const resolved = resolveRefs(refs);
  if (!resolved.select || !resolved.optionsWrap) {return false;}
  clearOptions(resolved.optionsWrap);
  getSubsectionOptions(resolved.select).forEach((option) => {
    resolved.optionsWrap.appendChild(buildOptionButton(option, resolved.select));
  });
  syncSummary(resolved);
  return filterTaskSubsectionSelect(resolved, resolved.searchInput?.value || "");
}

export function resetTaskSubsectionSearch(refs = {}) {
  const resolved = resolveRefs(refs);
  if (resolved.searchInput) {
    resolved.searchInput.value = "";
  }
  updateClearButton(resolved);
  setPanelOpen(resolved, false);
  renderTaskSubsectionSearchOptions(resolved);
  return filterTaskSubsectionSelect(resolved, "");
}

function syncSubsectionSearchInput(refs) {
  updateClearButton(refs);
  filterTaskSubsectionSelect(refs, refs.searchInput?.value || "");
  if (refs.trigger?.getAttribute?.("aria-expanded") === "true") {
    positionSubsectionPanel(refs);
  }
}

function setupSubsectionDropdownNavigation(refs) {
  function handleNavigation(event) {
    if (event.target === refs.searchInput && ["Home", "End"].includes(event.key)) {return;}
    handleDropdownKeydown(event, {
      trigger: refs.trigger,
      options: refs.optionsWrap?.children || [],
      close: () => setPanelOpen(refs, false)
    });
  }
  refs.trigger?.addEventListener?.("keydown", handleNavigation);
  refs.panel?.addEventListener?.("keydown", handleNavigation);
  return () => {
    refs.trigger?.removeEventListener?.("keydown", handleNavigation);
    refs.panel?.removeEventListener?.("keydown", handleNavigation);
  };
}

export function setupTaskSubsectionSearch(refs = {}) {
  const resolved = resolveRefs(refs);
  const cleanupNavigation = setupSubsectionDropdownNavigation(resolved);

  function handleTriggerClick() {
    const isOpen = resolved.trigger?.getAttribute?.("aria-expanded") === "true";
    if (isOpen) {
      setPanelOpen(resolved, false);
      return;
    }
    renderTaskSubsectionSearchOptions(resolved);
    setPanelOpen(resolved, true);
    resolved.searchInput?.focus?.({ preventScroll: true });
  }

  function handleSearchInput() {
    syncSubsectionSearchInput(resolved);
  }

  function handleClearSearchClick(event) {
    event?.preventDefault?.();
    if (resolved.searchInput) {
      resolved.searchInput.value = "";
    }
    handleSearchInput();
    resolved.searchInput?.focus?.({ preventScroll: true });
  }

  function handleOptionClick(event) {
    const option = event?.target?.closest?.('[data-task-subsection-option="true"]');
    if (!option || option.disabled || !resolved.select) {return;}
    resolved.select.value = option.dataset?.subsectionValue || "";
    renderTaskSubsectionSearchOptions(resolved);
    setPanelOpen(resolved, false);
    dispatchSelectChange(resolved.select);
    resolved.trigger?.focus?.({ preventScroll: true });
  }

  function handleSelectChange() {
    renderTaskSubsectionSearchOptions(resolved);
  }

  function handleOptionsUpdated() {
    renderTaskSubsectionSearchOptions(resolved);
    if (resolved.trigger?.getAttribute?.("aria-expanded") === "true") {
      positionSubsectionPanel(resolved);
    }
  }

  function repositionOpenPanel(event) {
    if (resolved.panel?.classList?.contains?.("hidden")) {return;}
    if (resolved.panel?.contains?.(event?.target)) {return;}
    positionSubsectionPanel(resolved);
  }

  function handleDocumentMouseDown(event) {
    if (event?.target?.closest?.('[data-test-skedpal="task-subsection-search-wrap"]')) {return;}
    if (resolved.panel?.contains?.(event?.target)) {return;}
    setPanelOpen(resolved, false);
  }

  resolved.trigger?.addEventListener?.("click", handleTriggerClick);
  resolved.searchInput?.addEventListener?.("input", handleSearchInput);
  resolved.searchInput?.addEventListener?.("keydown", stopEnterKeydown);
  resolved.clearButton?.addEventListener?.("click", handleClearSearchClick);
  resolved.optionsWrap?.addEventListener?.("click", handleOptionClick);
  resolved.select?.addEventListener?.("change", handleSelectChange);
  document.addEventListener("mousedown", handleDocumentMouseDown);
  window.addEventListener("skedpal:task-subsection-options-updated", handleOptionsUpdated);
  window.addEventListener("resize", repositionOpenPanel);
  window.addEventListener("scroll", repositionOpenPanel, true);
  renderTaskSubsectionSearchOptions(resolved);
  updateClearButton(resolved);

  return () => {
    cleanupNavigation();
    resolved.trigger?.removeEventListener?.("click", handleTriggerClick);
    resolved.searchInput?.removeEventListener?.("input", handleSearchInput);
    resolved.searchInput?.removeEventListener?.("keydown", stopEnterKeydown);
    resolved.clearButton?.removeEventListener?.("click", handleClearSearchClick);
    resolved.optionsWrap?.removeEventListener?.("click", handleOptionClick);
    resolved.select?.removeEventListener?.("change", handleSelectChange);
    document.removeEventListener("mousedown", handleDocumentMouseDown);
    window.removeEventListener("skedpal:task-subsection-options-updated", handleOptionsUpdated);
    window.removeEventListener("resize", repositionOpenPanel);
    window.removeEventListener("scroll", repositionOpenPanel, true);
    resetFloatingDropdown(resolved.panel, floatingClass);
  };
}
