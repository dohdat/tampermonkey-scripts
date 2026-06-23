import { TASK_SCHEDULE_GROUP_MODE_SAME_DAY } from "../../constants.js";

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
}

function buildTaskScheduleGroupOption(group, optionTestId = "task-schedule-group-option") {
  const option = document.createElement("button");
  option.type = "button";
  option.className = "task-subsection-search-option block w-full px-3 py-1 text-left text-sm text-slate-100";
  option.dataset.scheduleGroupId = group.id;
  option.dataset.scheduleGroupName = group.name;
  option.dataset.scheduleGroupSearchText = group.name;
  option.setAttribute("data-task-schedule-group-option", "true");
  option.setAttribute("data-test-skedpal", optionTestId);
  option.setAttribute("role", "option");
  option.textContent = group.name;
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
  getTaskScheduleGroups(tasks).forEach((group) => {
    optionContainer.appendChild(buildTaskScheduleGroupOption(group, options.optionTestId));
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
