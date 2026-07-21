import { UI_PRIORITY_COLOR_HEX_BY_VALUE, holdIconSvg, searchIconSvg } from "./constants.js";
import { formatDurationShort } from "./duration-utils.js";
import { createGlobalSearchTaskActionMenu } from "./global-search-task-menu.js";
import { state } from "./state/page-state.js";
import { applyTaskBackgroundStyle } from "./tasks/task-card-styles.js";

function getGlobalSearchResultId(entryId = "") {
  return entryId ? `global-search-result-${entryId}` : "";
}

function getGlobalSearchHoldLabel(entry) {
  return String(entry?.payload?.holdLabel || "").trim();
}

function createGlobalSearchHoldBadge(holdLabel) {
  const badge = document.createElement("span");
  badge.className = "global-search-result-hold-badge";
  badge.innerHTML = holdIconSvg;
  badge.title = holdLabel;
  badge.setAttribute("aria-label", holdLabel || "On hold");
  badge.setAttribute("data-test-skedpal", "global-search-result-hold-badge");
  return badge;
}

function formatGlobalSearchTaskDuration(minutes) {
  const duration = Math.round(Number(minutes));
  if (!Number.isFinite(duration) || duration <= 0) {return "";}
  return formatDurationShort(duration);
}

function createGlobalSearchTaskMetaChip(label, className, testAttr) {
  const chip = document.createElement("span");
  chip.className = `global-search-result-task-meta-chip ${className}`;
  chip.textContent = label;
  chip.setAttribute("data-test-skedpal", testAttr);
  return chip;
}

function createGlobalSearchTaskMeta(entry) {
  if (entry?.kind !== "task") {return null;}
  const durationLabel = formatGlobalSearchTaskDuration(entry?.payload?.durationMin);
  if (!durationLabel) {return null;}

  const meta = document.createElement("span");
  meta.className = "global-search-result-task-meta";
  meta.setAttribute("data-test-skedpal", "global-search-result-task-meta");

  meta.appendChild(createGlobalSearchTaskMetaChip(
    durationLabel,
    "global-search-result-duration",
    "global-search-result-duration"
  ));

  return meta;
}

function buildGlobalSearchTimeMapById() {
  return new Map(
    (Array.isArray(state.tasksTimeMapsCache) ? state.tasksTimeMapsCache : [])
      .map((timeMap) => [timeMap.id, timeMap])
  );
}

function applyGlobalSearchTaskResultBackground(button, entry) {
  if (entry?.kind !== "task") {return;}
  const priority = Number(entry?.payload?.priority) || 0;
  const task = {
    priority,
    timeMapIds: Array.isArray(entry?.payload?.timeMapIds) ? entry.payload.timeMapIds : []
  };
  button.dataset.globalSearchTaskPriority = String(priority);
  button.setAttribute("data-global-search-task-priority", String(priority));
  applyTaskBackgroundStyle(button, task, buildGlobalSearchTimeMapById());
}

function isGlobalSearchResultDisabled(entry) {
  return entry?.kind === "task" && Boolean(entry?.payload?.completed);
}

function isGlobalSearchModalOpen(controller) {
  return !controller.nodes.modal.classList.contains("hidden");
}

function createGlobalSearchTaskPriorityDot(entry) {
  const iconWrap = document.createElement("span");
  const priority = Number(entry?.payload?.priority) || 0;
  iconWrap.className = "global-search-result-priority-dot";
  if (priority) {
    iconWrap.style.backgroundColor = UI_PRIORITY_COLOR_HEX_BY_VALUE[priority] || "";
  }
  iconWrap.setAttribute("aria-hidden", "true");
  iconWrap.setAttribute("data-test-skedpal", "global-search-result-priority-dot");
  return iconWrap;
}

function createGlobalSearchResultIcon(entry) {
  if (entry?.kind === "task") {
    return createGlobalSearchTaskPriorityDot(entry);
  }
  const iconWrap = document.createElement("span");
  iconWrap.className = "global-search-result-icon inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg";
  iconWrap.setAttribute("aria-hidden", "true");
  iconWrap.setAttribute("data-test-skedpal", "global-search-result-icon");
  iconWrap.innerHTML = entry.iconSvg || searchIconSvg;
  return iconWrap;
}

export function syncGlobalSearchComboboxState(controller, modalOpen = isGlobalSearchModalOpen(controller)) {
  controller.nodes.input.setAttribute("aria-expanded", modalOpen ? "true" : "false");
  const activeDescendant = controller.activeEntryId
    ? getGlobalSearchResultId(controller.activeEntryId)
    : "";
  if (activeDescendant) {
    controller.nodes.input.setAttribute("aria-activedescendant", activeDescendant);
    return;
  }
  if (typeof controller.nodes.input.removeAttribute === "function") {
    controller.nodes.input.removeAttribute("aria-activedescendant");
    return;
  }
  if (controller.nodes.input.attributes) {
    delete controller.nodes.input.attributes["aria-activedescendant"];
  }
}

function createGlobalSearchResultButton(entry, active) {
  const button = document.createElement("button");
  const resultId = getGlobalSearchResultId(entry.id);
  const holdLabel = getGlobalSearchHoldLabel(entry);
  const disabled = isGlobalSearchResultDisabled(entry);
  let buttonClassName = "global-search-result flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left";
  if (active) {
    buttonClassName = "global-search-result global-search-result--active flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left";
  }
  if (disabled) {
    buttonClassName = "global-search-result global-search-result--disabled flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left";
  }
  button.type = "button";
  button.id = resultId;
  button.className = buttonClassName;
  button.setAttribute("id", resultId);
  button.setAttribute("role", "option");
  button.dataset.globalSearchEntryId = entry.id;
  button.setAttribute("data-global-search-entry-id", entry.id);
  button.setAttribute("data-test-skedpal", "global-search-result");
  button.setAttribute("aria-selected", active ? "true" : "false");
  if (disabled) {
    button.dataset.globalSearchDisabled = "true";
    button.setAttribute("data-global-search-disabled", "true");
    button.setAttribute("aria-disabled", "true");
    button.title = "Completed tasks cannot be zoomed to.";
  }
  applyGlobalSearchTaskResultBackground(button, entry);
  if (holdLabel) {
    button.dataset.globalSearchOnHold = "true";
    button.setAttribute("data-global-search-on-hold", "true");
    button.setAttribute("aria-label", `${entry.title}, ${holdLabel}`);
  }

  const textWrap = document.createElement("span");
  textWrap.className = "min-w-0 flex-1";
  textWrap.setAttribute("data-test-skedpal", "global-search-result-text");

  const titleRow = document.createElement("span");
  titleRow.className = "flex min-w-0 items-center gap-2";
  titleRow.setAttribute("data-test-skedpal", "global-search-result-title-row");

  const title = document.createElement("span");
  title.className = "block min-w-0 flex-1 truncate text-[13px] font-medium leading-5";
  title.textContent = entry.title;
  title.setAttribute("data-test-skedpal", "global-search-result-title");

  titleRow.appendChild(title);
  const taskMeta = createGlobalSearchTaskMeta(entry);
  if (taskMeta) {
    titleRow.appendChild(taskMeta);
  }
  if (holdLabel) {
    titleRow.appendChild(createGlobalSearchHoldBadge(holdLabel));
  }
  textWrap.appendChild(titleRow);
  button.appendChild(createGlobalSearchResultIcon(entry));
  button.appendChild(textWrap);
  return button;
}

function createGlobalSearchResultNode(controller, entry) {
  const wrap = document.createElement("div");
  wrap.className = "global-search-result-wrap relative";
  wrap.setAttribute("data-test-skedpal", "global-search-result-wrap");
  const button = createGlobalSearchResultButton(entry, entry.id === controller.activeEntryId);
  controller.renderedButtons.set(entry.id, button);
  wrap.appendChild(button);
  const menu = createGlobalSearchTaskActionMenu(entry);
  if (menu) {
    wrap.appendChild(menu);
  }
  return wrap;
}

export function createGlobalSearchGroup(controller, group) {
  const section = document.createElement("section");
  section.className = "global-search-group px-1 py-1";
  section.dataset.globalSearchGroup = group.group;
  section.setAttribute("data-global-search-group", group.group);
  section.setAttribute("data-test-skedpal", "global-search-group");

  const label = document.createElement("div");
  label.className = "global-search-group-label px-2 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-[0.18em]";
  label.textContent = group.group;
  label.setAttribute("data-test-skedpal", "global-search-group-label");
  section.appendChild(label);

  const list = document.createElement("div");
  list.className = "grid gap-1";
  list.setAttribute("data-test-skedpal", "global-search-group-list");
  group.entries.forEach((entry) => {
    list.appendChild(createGlobalSearchResultNode(controller, entry));
  });
  section.appendChild(list);
  return section;
}

export function renderEmptyGlobalSearchState(resultsNode) {
  const empty = document.createElement("div");
  empty.className = "global-search-empty px-4 py-8 text-center text-sm";
  empty.textContent = "No matching results.";
  empty.setAttribute("data-test-skedpal", "global-search-empty");
  resultsNode.appendChild(empty);
}

function updateGlobalSearchResultButtonState(button, active) {
  if (!button) {return;}
  const disabled = button.dataset?.globalSearchDisabled === "true";
  let className = "global-search-result flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left";
  if (active) {
    className = "global-search-result global-search-result--active flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left";
  }
  if (disabled) {
    className = "global-search-result global-search-result--disabled flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left";
  }
  button.className = className;
  button.setAttribute("aria-selected", active ? "true" : "false");
}

export function syncGlobalSearchActiveButton(controller, previousEntryId = "", modalOpen = isGlobalSearchModalOpen(controller)) {
  if (previousEntryId && previousEntryId !== controller.activeEntryId) {
    updateGlobalSearchResultButtonState(controller.renderedButtons.get(previousEntryId), false);
  }
  updateGlobalSearchResultButtonState(
    controller.renderedButtons.get(controller.activeEntryId),
    Boolean(controller.activeEntryId)
  );
  syncGlobalSearchComboboxState(controller, modalOpen);
}
