const SAVED_FILTER_DROP_MIDPOINT_RATIO = 0.5;

export function getGlobalSearchFilterSignature(filters = {}) {
  const entries = Object.entries(filters || {})
    .map(([key, value]) => [
      key,
      Array.isArray(value)
        ? value.map((entry) => String(entry || "").trim()).filter(Boolean).sort()
        : String(value || "").trim()
    ])
    .filter(([, value]) => Array.isArray(value) ? value.length > 0 : Boolean(value))
    .sort(([a], [b]) => a.localeCompare(b));
  return entries.length ? JSON.stringify(entries) : "";
}

function cloneGlobalSearchFilters(filters = {}) {
  return Object.fromEntries(
    Object.entries(filters || {})
      .map(([key, value]) => [
        key,
        Array.isArray(value)
          ? [...new Set(value.map((entry) => String(entry || "").trim()).filter(Boolean))]
          : String(value || "").trim()
      ])
      .filter(([, value]) => Array.isArray(value) ? value.length > 0 : Boolean(value))
  );
}

export function normalizeGlobalSearchSavedFilters(savedFilters = []) {
  if (!Array.isArray(savedFilters)) {return [];}
  const ids = new Set();
  const signatures = new Set();
  const normalized = [];
  savedFilters.forEach((savedFilter) => {
    const id = String(savedFilter?.id || "").trim();
    const filters = cloneGlobalSearchFilters(savedFilter?.filters);
    const signature = getGlobalSearchFilterSignature(filters);
    if (!id || !signature || ids.has(id) || signatures.has(signature)) {return;}
    ids.add(id);
    signatures.add(signature);
    const name = String(savedFilter?.name || "").trim();
    normalized.push(name ? { id, filters, name } : { id, filters });
  });
  return normalized;
}

export function getGlobalSearchSavedFilterIdCounter(savedFilters = []) {
  return normalizeGlobalSearchSavedFilters(savedFilters).reduce((maxId, savedFilter) => {
    const match = /^session-(\d+)$/.exec(savedFilter.id);
    return match ? Math.max(maxId, Number(match[1])) : maxId;
  }, 0);
}

function getEventTargetDataValue(target, dataKey, attrName) {
  return target?.dataset?.[dataKey] || target?.getAttribute?.(attrName) || "";
}

function getSavedGlobalSearchFilterRow(target) {
  return target?.closest?.("[data-global-search-saved-filter-row-id]") || null;
}

function getSavedGlobalSearchFilterRowId(row) {
  return getEventTargetDataValue(
    row,
    "globalSearchSavedFilterRowId",
    "data-global-search-saved-filter-row-id"
  );
}

function clearSavedGlobalSearchFilterDropTarget(controller) {
  const target = controller.savedFilterDropTarget;
  target?.classList?.remove("global-search-saved-filter-row--drop-before");
  target?.classList?.remove("global-search-saved-filter-row--drop-after");
  controller.savedFilterDropTarget = null;
}

function saveCurrentGlobalSearchFilters(controller, event, actions) {
  if (!actions.hasActiveFilters(controller)) {return false;}
  const signature = getGlobalSearchFilterSignature(controller.filters);
  if (!signature) {return false;}
  actions.consumeEvent(event);
  if (!controller.savedFilters.some((savedFilter) => getGlobalSearchFilterSignature(savedFilter.filters) === signature)) {
    controller.savedFilterIdCounter += 1;
    controller.savedFilters = [
      ...controller.savedFilters,
      {
        id: `session-${controller.savedFilterIdCounter}`,
        filters: cloneGlobalSearchFilters(controller.filters)
      }
    ];
    actions.persistSavedFilters?.(controller);
  }
  actions.syncFilters(controller);
  actions.focusInput(controller);
  return true;
}

function reorderSavedGlobalSearchFilters(controller, sourceId = "", targetId = "", placeAfter = false) {
  if (!sourceId || !targetId || sourceId === targetId || !Array.isArray(controller.savedFilters)) {return false;}
  const originalOrder = controller.savedFilters.map((entry) => entry.id).join("\n");
  const sourceIndex = controller.savedFilters.findIndex((entry) => entry.id === sourceId);
  const targetIndex = controller.savedFilters.findIndex((entry) => entry.id === targetId);
  if (sourceIndex < 0 || targetIndex < 0) {return false;}
  const nextSavedFilters = [...controller.savedFilters];
  const [moved] = nextSavedFilters.splice(sourceIndex, 1);
  const targetIndexAfterRemoval = nextSavedFilters.findIndex((entry) => entry.id === targetId);
  const insertIndex = targetIndexAfterRemoval + (placeAfter ? 1 : 0);
  nextSavedFilters.splice(insertIndex, 0, moved);
  if (nextSavedFilters.map((entry) => entry.id).join("\n") === originalOrder) {return false;}
  controller.savedFilters = nextSavedFilters;
  return true;
}

export function applySavedGlobalSearchFilter(controller, savedFilterId = "", event, actions) {
  const savedFilter = controller.savedFilters.find((entry) => entry.id === savedFilterId);
  if (!savedFilter) {return false;}
  actions.consumeEvent(event);
  controller.filtersOpen = true;
  controller.deadlineCustomOpen = Boolean(savedFilter.filters?.deadlineFrom || savedFilter.filters?.deadlineTo);
  controller.moreOptionsOpen = Boolean(
    savedFilter.filters?.moreOptions ||
    savedFilter.filters?.completed ||
    savedFilter.filters?.taskBatch ||
    savedFilter.filters?.zone ||
    savedFilter.filters?.streak
  );
  actions.applyFilterState(controller, { ...savedFilter.filters });
  return true;
}

function deleteSavedGlobalSearchFilter(controller, savedFilterId = "", event, actions) {
  if (!savedFilterId) {return false;}
  const nextSavedFilters = controller.savedFilters.filter((entry) => entry.id !== savedFilterId);
  if (nextSavedFilters.length === controller.savedFilters.length) {return false;}
  actions.consumeEvent(event);
  controller.savedFilters = nextSavedFilters;
  if (controller.renamingSavedFilterId === savedFilterId) {
    controller.renamingSavedFilterId = "";
  }
  actions.persistSavedFilters?.(controller);
  actions.syncFilters(controller);
  actions.focusInput(controller);
  return true;
}

function beginRenameSavedGlobalSearchFilter(controller, savedFilterId = "", event, actions) {
  if (!controller.savedFilters.some((entry) => entry.id === savedFilterId)) {return false;}
  actions.consumeEvent(event);
  controller.renamingSavedFilterId = savedFilterId;
  actions.syncFilters(controller);
  actions.focusSavedFilterRenameInput?.(controller, savedFilterId);
  return true;
}

function commitRenameSavedGlobalSearchFilter(controller, input, event, actions) {
  const savedFilterId = getEventTargetDataValue(
    input,
    "globalSearchSavedFilterRenameInputId",
    "data-global-search-saved-filter-rename-input-id"
  );
  if (!savedFilterId) {return false;}
  const savedFilter = controller.savedFilters.find((entry) => entry.id === savedFilterId);
  if (!savedFilter) {return false;}
  actions.consumeEvent(event);
  const nextName = String(input.value || "").trim();
  const changed = nextName ? savedFilter.name !== nextName : Boolean(savedFilter.name);
  controller.savedFilters = controller.savedFilters.map((entry) => {
    if (entry.id !== savedFilterId) {return entry;}
    const nextEntry = { ...entry };
    if (nextName) {
      nextEntry.name = nextName;
    } else {
      delete nextEntry.name;
    }
    return nextEntry;
  });
  controller.renamingSavedFilterId = "";
  if (changed) {
    actions.persistSavedFilters?.(controller);
  }
  actions.syncFilters(controller);
  return true;
}

function cancelRenameSavedGlobalSearchFilter(controller, input, event, actions) {
  if (!getEventTargetDataValue(
    input,
    "globalSearchSavedFilterRenameInputId",
    "data-global-search-saved-filter-rename-input-id"
  )) {return false;}
  actions.consumeEvent(event);
  controller.renamingSavedFilterId = "";
  actions.syncFilters(controller);
  actions.focusInput(controller);
  return true;
}

export function handleGlobalSearchSavedFilterClick(event, controller, actions) {
  const savedFilterDelete = event.target?.closest?.("[data-global-search-saved-filter-delete-id]");
  if (savedFilterDelete) {
    return deleteSavedGlobalSearchFilter(
      controller,
      getEventTargetDataValue(
        savedFilterDelete,
        "globalSearchSavedFilterDeleteId",
        "data-global-search-saved-filter-delete-id"
      ),
      event,
      actions
    );
  }

  const savedFilterRename = event.target?.closest?.("[data-global-search-saved-filter-rename-id]");
  if (savedFilterRename) {
    return beginRenameSavedGlobalSearchFilter(
      controller,
      getEventTargetDataValue(
        savedFilterRename,
        "globalSearchSavedFilterRenameId",
        "data-global-search-saved-filter-rename-id"
      ),
      event,
      actions
    );
  }

  const savedFilter = event.target?.closest?.("[data-global-search-saved-filter-id]");
  if (savedFilter) {
    return applySavedGlobalSearchFilter(
      controller,
      getEventTargetDataValue(savedFilter, "globalSearchSavedFilterId", "data-global-search-saved-filter-id"),
      event,
      actions
    );
  }

  const savedFilterSave = event.target?.closest?.("[data-global-search-saved-filter-save]");
  return savedFilterSave ? saveCurrentGlobalSearchFilters(controller, event, actions) : false;
}

export function handleGlobalSearchSavedFilterDragStart(event, controller) {
  const row = getSavedGlobalSearchFilterRow(event.target);
  const savedFilterId = getSavedGlobalSearchFilterRowId(row);
  if (!row || !savedFilterId || controller.renamingSavedFilterId === savedFilterId) {return false;}
  event.dataTransfer?.setData?.("text/plain", savedFilterId);
  if (event.dataTransfer) {
    event.dataTransfer.effectAllowed = "move";
  }
  controller.draggingSavedFilterId = savedFilterId;
  row.classList?.add("global-search-saved-filter-row--dragging");
  return true;
}

export function handleGlobalSearchSavedFilterDragOver(event, controller) {
  const draggingId = controller.draggingSavedFilterId || event.dataTransfer?.getData?.("text/plain") || "";
  if (!draggingId) {return false;}
  const row = getSavedGlobalSearchFilterRow(event.target);
  const targetId = getSavedGlobalSearchFilterRowId(row);
  if (!row || !targetId || targetId === draggingId) {
    clearSavedGlobalSearchFilterDropTarget(controller);
    return false;
  }
  event.preventDefault?.();
  if (event.dataTransfer) {
    event.dataTransfer.dropEffect = "move";
  }
  const rect = row.getBoundingClientRect?.();
  const placeAfter = rect
    ? event.clientY > rect.top + rect.height * SAVED_FILTER_DROP_MIDPOINT_RATIO
    : false;
  clearSavedGlobalSearchFilterDropTarget(controller);
  row.classList?.add(placeAfter
    ? "global-search-saved-filter-row--drop-after"
    : "global-search-saved-filter-row--drop-before");
  controller.savedFilterDropTarget = row;
  controller.savedFilterDropAfter = placeAfter;
  return true;
}

export function handleGlobalSearchSavedFilterDrop(event, controller, actions) {
  const draggingId = controller.draggingSavedFilterId || event.dataTransfer?.getData?.("text/plain") || "";
  const row = getSavedGlobalSearchFilterRow(event.target);
  const targetId = getSavedGlobalSearchFilterRowId(row);
  clearSavedGlobalSearchFilterDropTarget(controller);
  if (!draggingId || !targetId || draggingId === targetId) {return false;}
  actions.consumeEvent(event);
  if (!reorderSavedGlobalSearchFilters(controller, draggingId, targetId, Boolean(controller.savedFilterDropAfter))) {
    return false;
  }
  actions.persistSavedFilters?.(controller);
  actions.syncFilters(controller);
  actions.focusInput(controller);
  return true;
}

export function handleGlobalSearchSavedFilterDragEnd(event, controller) {
  const row = getSavedGlobalSearchFilterRow(event.target);
  row?.classList?.remove("global-search-saved-filter-row--dragging");
  clearSavedGlobalSearchFilterDropTarget(controller);
  controller.draggingSavedFilterId = "";
  controller.savedFilterDropAfter = false;
  return true;
}

export function handleGlobalSearchSavedFilterInput(event, controller, actions) {
  const renameInput = event.target?.closest?.("[data-global-search-saved-filter-rename-input-id]");
  return renameInput ? commitRenameSavedGlobalSearchFilter(controller, renameInput, event, actions) : false;
}

export function handleGlobalSearchSavedFilterKeydown(event, controller, actions) {
  const renameInput = event.target?.closest?.("[data-global-search-saved-filter-rename-input-id]");
  if (!renameInput) {return false;}
  if (event.key === "Enter") {
    return commitRenameSavedGlobalSearchFilter(controller, renameInput, event, actions);
  }
  if (event.key === "Escape") {
    return cancelRenameSavedGlobalSearchFilter(controller, renameInput, event, actions);
  }
  return false;
}
