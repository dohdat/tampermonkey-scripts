import {
  EIGHT,
  TASK_SCHEDULE_GROUP_PANEL_OFFSET_PX,
  TASK_SCHEDULE_GROUP_PANEL_VIEWPORT_PADDING_PX,
  TWELVE,
  TWO
} from "../constants.js";

const panelPortalState = new WeakMap();
const SUBSECTION_PANEL_PREFERRED_HEIGHT_PX = 260;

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
    optionsWrap: refs.optionsWrap || document.getElementById("task-subsection-options")
  };
}

function syncSummary(refs) {
  if (!refs.summary) {return;}
  const selected = getSelectedSubsectionOption(refs.select);
  refs.summary.textContent = selected ? getSubsectionOptionLabel(selected) : "No subsection";
}

function getViewportSize() {
  const root = globalThis.document?.documentElement || {};
  const win = globalThis.window || {};
  return {
    width: Number.isFinite(win.innerWidth) ? win.innerWidth : root.clientWidth,
    height: Number.isFinite(win.innerHeight) ? win.innerHeight : root.clientHeight
  };
}

function getSubsectionSearchAnchor(refs) {
  return refs.trigger || refs.select;
}

function portalSubsectionPanel(panel) {
  const body = globalThis.document?.body;
  if (!panel || !body || panel.parentNode === body) {return;}
  if (!panelPortalState.has(panel)) {
    panelPortalState.set(panel, {
      parent: panel.parentNode,
      nextSibling: panel.nextSibling
    });
  }
  body.appendChild?.(panel);
}

function restoreSubsectionPanel(panel) {
  const state = panel ? panelPortalState.get(panel) : null;
  if (!panel || !state?.parent) {return;}
  if (state.nextSibling?.parentNode === state.parent) {
    state.parent.insertBefore?.(panel, state.nextSibling);
  } else {
    state.parent.appendChild?.(panel);
  }
  panelPortalState.delete(panel);
}

function resetSubsectionPanelPosition(panel) {
  if (!panel?.style) {return;}
  panel.classList?.toggle?.("task-subsection-search-panel--floating", false);
  panel.style.left = "";
  panel.style.top = "";
  panel.style.width = "";
  panel.style.maxHeight = "";
}

function clampPanelLeft(left, width, viewportWidth) {
  const padding = TASK_SCHEDULE_GROUP_PANEL_VIEWPORT_PADDING_PX;
  const maxLeft = Math.max(padding, viewportWidth - width - padding);
  return Math.min(Math.max(left, padding), maxLeft);
}

function positionSubsectionPanel(refs) {
  const anchor = getSubsectionSearchAnchor(refs);
  const panel = refs.panel;
  if (!anchor?.getBoundingClientRect || !panel?.style) {return false;}
  portalSubsectionPanel(panel);
  const rect = anchor.getBoundingClientRect();
  const viewport = getViewportSize();
  const padding = TASK_SCHEDULE_GROUP_PANEL_VIEWPORT_PADDING_PX;
  const offset = TASK_SCHEDULE_GROUP_PANEL_OFFSET_PX;
  const width = Math.min(rect.width, Math.max(0, viewport.width - padding * TWO));
  const left = clampPanelLeft(rect.left, width, viewport.width);
  const spaceBelow = Math.max(0, viewport.height - rect.bottom - padding);
  const spaceAbove = Math.max(0, rect.top - padding);
  const openAbove = spaceBelow < SUBSECTION_PANEL_PREFERRED_HEIGHT_PX && spaceAbove > spaceBelow;
  const top = openAbove
    ? Math.max(padding, rect.top - offset - Math.min(SUBSECTION_PANEL_PREFERRED_HEIGHT_PX, spaceAbove))
    : Math.min(Math.max(rect.bottom + offset, padding), Math.max(padding, viewport.height - padding));
  const maxHeight = Math.max(padding, openAbove
    ? rect.top - top - offset
    : viewport.height - top - padding);
  panel.classList?.toggle?.("task-subsection-search-panel--floating", true);
  panel.style.left = `${left}px`;
  panel.style.top = `${top}px`;
  panel.style.width = `${width}px`;
  panel.style.maxHeight = `${maxHeight}px`;
  return true;
}

function setPanelOpen(refs, isOpen) {
  refs.panel?.classList?.toggle?.("hidden", !isOpen);
  refs.trigger?.setAttribute?.("aria-expanded", isOpen ? "true" : "false");
  if (isOpen) {
    positionSubsectionPanel(refs);
  } else {
    resetSubsectionPanelPosition(refs.panel);
    restoreSubsectionPanel(refs.panel);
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
      "data-subsection-value": value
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

export function setupTaskSubsectionSearch(refs = {}) {
  const resolved = resolveRefs(refs);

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
    updateClearButton(resolved);
    filterTaskSubsectionSelect(resolved, resolved.searchInput?.value || "");
  }

  function handleClearSearchClick(event) {
    event?.preventDefault?.();
    if (resolved.searchInput) {
      resolved.searchInput.value = "";
    }
    updateClearButton(resolved);
    filterTaskSubsectionSelect(resolved, "");
    resolved.searchInput?.focus?.({ preventScroll: true });
  }

  function handleOptionClick(event) {
    const option = event?.target?.closest?.('[data-task-subsection-option="true"]');
    if (!option || option.disabled || !resolved.select) {return;}
    resolved.select.value = option.dataset?.subsectionValue || "";
    renderTaskSubsectionSearchOptions(resolved);
    setPanelOpen(resolved, false);
    dispatchSelectChange(resolved.select);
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

  function repositionOpenPanel() {
    if (resolved.panel?.classList?.contains?.("hidden")) {return;}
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
    resetSubsectionPanelPosition(resolved.panel);
    restoreSubsectionPanel(resolved.panel);
  };
}
