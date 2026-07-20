import {
  TASK_SCHEDULE_GROUP_MODE_SAME_DAY,
  TASK_SCHEDULE_GROUP_PANEL_OFFSET_PX,
  TASK_SCHEDULE_GROUP_PANEL_VIEWPORT_PADDING_PX,
  TWO
} from "../constants.js";

const panelPortalState = new WeakMap();

function getTaskScheduleGroups(tasks = []) {
  const groups = new Map();
  (Array.isArray(tasks) ? tasks : []).forEach((task) => {
    const id = String(task?.scheduleGroupId || "").trim();
    const name = String(task?.scheduleGroupName || "").trim();
    if (!id || !name || groups.has(id)) {return;}
    groups.set(id, { id, name });
  });
  return [...groups.values()].sort((a, b) => a.name.localeCompare(b.name));
}

function findScheduleGroupByName(tasks, name) {
  const normalizedName = String(name || "").trim().toLowerCase();
  if (!normalizedName) {return null;}
  return getTaskScheduleGroups(tasks).find((group) => (
    group.name.toLowerCase() === normalizedName
  )) || null;
}

function normalizeTaskScheduleGroupSearchText(value = "") {
  return String(value).toLowerCase().replace(/\s+/g, " ").trim();
}

function setTaskScheduleGroupEmptyState(domRefs, hasMatches) {
  domRefs.taskScheduleGroupEmptyState?.classList?.toggle?.("hidden", hasMatches);
}

function setTaskScheduleGroupPanelOpen(domRefs, isOpen) {
  domRefs.taskScheduleGroupPanel?.classList?.toggle?.("hidden", !isOpen);
  domRefs.taskScheduleGroupNameInput?.setAttribute?.("aria-expanded", isOpen ? "true" : "false");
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
  const input = domRefs.taskScheduleGroupNameInput;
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
  const option = document.createElement("button");
  option.type = "button";
  option.className = "task-subsection-search-option block w-full px-3 py-1 text-left text-sm text-slate-100";
  option.dataset.scheduleGroupId = group.id;
  option.dataset.scheduleGroupName = group.name;
  option.dataset.scheduleGroupSearchText = group.name;
  option.setAttribute("data-task-schedule-group-option", "true");
  option.setAttribute("data-test-skedpal", optionTestId);
  option.setAttribute("role", "option");
  option.setAttribute("aria-selected", group.id === selectedGroupId ? "true" : "false");
  option.textContent = group.name;
  if (group.id === selectedGroupId) {
    option.classList?.add?.("task-subsection-search-option--active");
  }
  return option;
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
  filterTaskScheduleGroupOptions(domRefs, domRefs.taskScheduleGroupNameInput?.value || "");
}

export function filterTaskScheduleGroupOptions(domRefs, rawQuery = "") {
  const options = domRefs.taskScheduleGroupOptions;
  if (!options) {return false;}
  const query = normalizeTaskScheduleGroupSearchText(rawQuery);
  let hasMatches = false;
  Array.from(options.children || []).forEach((option) => {
    const haystack = normalizeTaskScheduleGroupSearchText(option.dataset?.scheduleGroupSearchText || "");
    const isMatch = !query || haystack.includes(query);
    option.classList?.toggle?.("hidden", !isMatch);
    hasMatches = hasMatches || isMatch;
  });
  setTaskScheduleGroupEmptyState(domRefs, hasMatches);
  return true;
}

export function closeTaskScheduleGroupPanel(domRefs) {
  setTaskScheduleGroupPanelOpen(domRefs, false);
}

export function openTaskScheduleGroupPanel(domRefs) {
  filterTaskScheduleGroupOptions(domRefs, domRefs.taskScheduleGroupNameInput?.value || "");
  setTaskScheduleGroupPanelOpen(domRefs, true);
  positionTaskScheduleGroupPanel(domRefs);
}

export function syncTaskScheduleGroupIdFromName(domRefs, tasks = []) {
  const input = domRefs.taskScheduleGroupNameInput;
  const idInput = domRefs.taskScheduleGroupIdInput;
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
