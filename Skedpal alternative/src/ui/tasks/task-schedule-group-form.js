import {
  TASK_SCHEDULE_GROUP_MODE_SAME_DAY,
  TASK_SCHEDULE_GROUP_PANEL_OFFSET_PX,
  TASK_SCHEDULE_GROUP_PANEL_VIEWPORT_PADDING_PX,
  TWO
} from "../constants.js";
import { collectTaskBatches } from "../task-batches.js";
import {
  buildTaskSearchDropdownOptionButton,
  filterTaskSearchDropdownOptions,
  normalizeTaskSearchDropdownText
} from "./task-subsection-search.js";

const panelPortalState = new WeakMap();

function getTaskScheduleGroups(tasks = []) {
  return collectTaskBatches(tasks).map((batch) => ({
    id: batch.id,
    name: batch.name
  }));
}

function findScheduleGroupByName(tasks, name) {
  const normalizedName = normalizeTaskSearchDropdownText(name);
  if (!normalizedName) {return null;}
  return getTaskScheduleGroups(tasks).find((group) => (
    normalizeTaskSearchDropdownText(group.name) === normalizedName
  )) || null;
}

function getTaskScheduleGroupSearchInput(domRefs) {
  return domRefs.taskScheduleGroupSearchInput || domRefs.taskScheduleGroupNameInput;
}

function getTaskScheduleGroupAnchor(domRefs) {
  return domRefs.taskScheduleGroupTrigger || domRefs.taskScheduleGroupNameInput;
}

function syncTaskScheduleGroupSummary(domRefs) {
  if (!domRefs.taskScheduleGroupSummary) {return;}
  const name = String(domRefs.taskScheduleGroupNameInput?.value || "").trim();
  domRefs.taskScheduleGroupSummary.textContent = name || "No task batch";
}

function setTaskScheduleGroupSearchClearButtonVisibility(domRefs, query) {
  const clearBtn = domRefs.taskScheduleGroupSearchClearBtn;
  if (!clearBtn) {return;}
  const isVisible = Boolean(String(query || "").trim());
  clearBtn.classList?.toggle?.("hidden", !isVisible);
  if ("hidden" in clearBtn) {
    clearBtn.hidden = !isVisible;
  }
}

function setTaskScheduleGroupPanelOpen(domRefs, isOpen) {
  domRefs.taskScheduleGroupPanel?.classList?.toggle?.("hidden", !isOpen);
  getTaskScheduleGroupAnchor(domRefs)?.setAttribute?.("aria-expanded", isOpen ? "true" : "false");
  if (!isOpen) {
    resetTaskScheduleGroupPanelPosition(domRefs.taskScheduleGroupPanel);
    restoreTaskScheduleGroupPanel(domRefs.taskScheduleGroupPanel);
  }
}

function portalTaskScheduleGroupPanel(panel) {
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

function restoreTaskScheduleGroupPanel(panel) {
  const state = panel ? panelPortalState.get(panel) : null;
  if (!panel || !state?.parent) {return;}
  if (state.nextSibling?.parentNode === state.parent) {
    state.parent.insertBefore?.(panel, state.nextSibling);
  } else {
    state.parent.appendChild?.(panel);
  }
  panelPortalState.delete(panel);
}

function getViewportSize() {
  const root = globalThis.document?.documentElement || {};
  const win = globalThis.window || {};
  return {
    width: Number.isFinite(win.innerWidth) ? win.innerWidth : root.clientWidth,
    height: Number.isFinite(win.innerHeight) ? win.innerHeight : root.clientHeight
  };
}

function clampPanelLeft(left, width, viewportWidth) {
  const padding = TASK_SCHEDULE_GROUP_PANEL_VIEWPORT_PADDING_PX;
  const maxLeft = Math.max(padding, viewportWidth - width - padding);
  return Math.min(Math.max(left, padding), maxLeft);
}

function resetTaskScheduleGroupPanelPosition(panel) {
  if (!panel?.style) {return;}
  panel.classList?.toggle?.("task-schedule-group-panel--floating", false);
  panel.style.left = "";
  panel.style.top = "";
  panel.style.width = "";
  panel.style.maxHeight = "";
}

export function positionTaskScheduleGroupPanel(domRefs) {
  const input = getTaskScheduleGroupAnchor(domRefs);
  const panel = domRefs.taskScheduleGroupPanel;
  if (!input?.getBoundingClientRect || !panel?.style) {return false;}
  portalTaskScheduleGroupPanel(panel);
  const rect = input.getBoundingClientRect();
  const viewport = getViewportSize();
  const padding = TASK_SCHEDULE_GROUP_PANEL_VIEWPORT_PADDING_PX;
  const offset = TASK_SCHEDULE_GROUP_PANEL_OFFSET_PX;
  const width = Math.min(rect.width, Math.max(0, viewport.width - padding * TWO));
  const left = clampPanelLeft(rect.left, width, viewport.width);
  const top = Math.min(
    Math.max(rect.bottom + offset, padding),
    Math.max(padding, viewport.height - padding)
  );
  const maxHeight = Math.max(padding, viewport.height - top - padding);
  panel.classList?.toggle?.("task-schedule-group-panel--floating", true);
  panel.style.left = `${left}px`;
  panel.style.top = `${top}px`;
  panel.style.width = `${width}px`;
  panel.style.maxHeight = `${maxHeight}px`;
  return true;
}

function buildTaskScheduleGroupOption(group, optionTestId = "task-schedule-group-option", selectedGroupId = "") {
  return buildTaskSearchDropdownOptionButton({
    label: group.name,
    searchText: group.name,
    active: group.id === selectedGroupId,
    dataset: {
      scheduleGroupId: group.id,
      scheduleGroupName: group.name,
      scheduleGroupSearchText: group.name
    },
    attributes: {
      "data-task-schedule-group-option": "true",
      role: "option",
      "aria-selected": group.id === selectedGroupId ? "true" : "false"
    },
    optionTestId
  });
}

function setTaskScheduleGroupClearButtonVisibility(clearBtn, isVisible) {
  clearBtn.classList?.toggle?.("hidden", !isVisible);
  if ("hidden" in clearBtn) {
    clearBtn.hidden = !isVisible;
  }
}

export function syncTaskScheduleGroupClearButton(input, clearBtn, toggleClearButtonVisibility, idInput = null) {
  if (!input || !clearBtn) {return;}
  if (idInput) {
    const hasSelectedGroup = Boolean((idInput.value || "").trim());
    setTaskScheduleGroupClearButtonVisibility(clearBtn, hasSelectedGroup);
    return;
  }
  const hasValue = toggleClearButtonVisibility(input, clearBtn);
  setTaskScheduleGroupClearButtonVisibility(clearBtn, hasValue);
}

export function renderTaskScheduleGroupOptions(domRefs, tasks = [], options = {}) {
  const optionContainer = domRefs.taskScheduleGroupOptions;
  if (!optionContainer) {return;}
  optionContainer.innerHTML = "";
  const selectedGroupId = String(domRefs.taskScheduleGroupIdInput?.value || "").trim();
  getTaskScheduleGroups(tasks).forEach((group) => {
    optionContainer.appendChild(buildTaskScheduleGroupOption(group, options.optionTestId, selectedGroupId));
  });
  syncTaskScheduleGroupSummary(domRefs);
  filterTaskScheduleGroupOptions(domRefs, getTaskScheduleGroupSearchInput(domRefs)?.value || "");
}

export function filterTaskScheduleGroupOptions(domRefs, rawQuery = "") {
  const options = domRefs.taskScheduleGroupOptions;
  if (!options) {return false;}
  const didFilter = filterTaskSearchDropdownOptions({
    optionsWrap: options,
    emptyState: domRefs.taskScheduleGroupEmptyState,
    searchTextDatasetKey: "scheduleGroupSearchText"
  }, rawQuery);
  setTaskScheduleGroupSearchClearButtonVisibility(domRefs, normalizeTaskSearchDropdownText(rawQuery));
  return didFilter;
}

export function closeTaskScheduleGroupPanel(domRefs) {
  setTaskScheduleGroupPanelOpen(domRefs, false);
}

export function openTaskScheduleGroupPanel(domRefs) {
  filterTaskScheduleGroupOptions(domRefs, getTaskScheduleGroupSearchInput(domRefs)?.value || "");
  setTaskScheduleGroupPanelOpen(domRefs, true);
  positionTaskScheduleGroupPanel(domRefs);
  if (domRefs.taskScheduleGroupSearchInput) {
    domRefs.taskScheduleGroupSearchInput.focus?.({ preventScroll: true });
    domRefs.taskScheduleGroupSearchInput.select?.();
  }
}

export function syncTaskScheduleGroupIdFromName(domRefs, tasks = []) {
  const input = domRefs.taskScheduleGroupNameInput;
  const idInput = domRefs.taskScheduleGroupIdInput;
  syncTaskScheduleGroupSummary(domRefs);
  if (!input || !idInput) {return;}
  const name = String(input.value || "").trim();
  if (!name) {
    idInput.value = "";
    return;
  }
  const group = findScheduleGroupByName(tasks, name);
  if (group) {
    idInput.value = group.id;
  }
}

export function setTaskScheduleGroupValue(domRefs, values = {}, toggleClearButtonVisibility) {
  const { scheduleGroupId = "", scheduleGroupName = "" } = values;
  if (domRefs.taskScheduleGroupIdInput) {
    domRefs.taskScheduleGroupIdInput.value = scheduleGroupId || "";
  }
  if (domRefs.taskScheduleGroupNameInput) {
    domRefs.taskScheduleGroupNameInput.value = scheduleGroupName || "";
  }
  syncTaskScheduleGroupSummary(domRefs);
  syncTaskScheduleGroupClearButton(
    domRefs.taskScheduleGroupNameInput,
    domRefs.taskScheduleGroupClearBtn,
    toggleClearButtonVisibility,
    domRefs.taskScheduleGroupIdInput
  );
}

export function getTaskScheduleGroupFormValues(domRefs) {
  const scheduleGroupName = (domRefs.taskScheduleGroupNameInput?.value || "").trim();
  return {
    scheduleGroupId: scheduleGroupName
      ? (domRefs.taskScheduleGroupIdInput?.value || "").trim()
      : "",
    scheduleGroupName,
    scheduleGroupMode: scheduleGroupName ? TASK_SCHEDULE_GROUP_MODE_SAME_DAY : ""
  };
}

export function getTaskScheduleGroupEditValues(task) {
  return {
    scheduleGroupId: task?.scheduleGroupId || "",
    scheduleGroupName: task?.scheduleGroupName || ""
  };
}
