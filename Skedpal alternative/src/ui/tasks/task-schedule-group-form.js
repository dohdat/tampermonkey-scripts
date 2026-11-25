import { TASK_SCHEDULE_GROUP_MODE_SAME_DAY } from "../constants.js";
import { positionFloatingDropdown, resetFloatingDropdown } from "../floating-dropdown.js";
import { collectTaskBatches } from "../task-batches.js";
import { buildTaskSearchDropdownOptionButton } from "./task-subsection-search.js";
import { filterTaskSearchDropdownOptions, normalizeTaskSearchDropdownText } from "./task-search-dropdown-filter.js";

const floatingClass = "task-schedule-group-panel--floating";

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
  const summary = domRefs.taskScheduleGroupSummary;
  if (!summary) {return;}
  const name = String(domRefs.taskScheduleGroupNameInput?.value || "").trim();
  summary.textContent = name || "No task batch";
  summary.classList.toggle("task-schedule-group-summary--placeholder", !name);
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
    resetFloatingDropdown(domRefs.taskScheduleGroupPanel, floatingClass);
  }
}

export function positionTaskScheduleGroupPanel(domRefs) {
  return positionFloatingDropdown(getTaskScheduleGroupAnchor(domRefs), domRefs.taskScheduleGroupPanel, floatingClass);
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
