import {
  DEFAULT_TASK_DURATION_MIN,
  DEFAULT_TASK_PRIORITY,
  EIGHT,
  FIFTEEN,
  FIVE,
  FOUR,
  NINETY,
  ONE,
  ONE_TWENTY,
  SIXTY,
  THREE,
  TWO,
  TWELVE,
  UI_PRIORITY_COLOR_HEX_BY_VALUE,
  caretRightIconSvg,
  clockIconSvg,
  priorityFlagIconSvg,
  sortIconSvg
} from "../constants.js";
import { formatDurationShort } from "../duration-utils.js";
import { themeColors } from "../theme.js";
import {
  buildBulkEditMoveOptionDefs,
  encodeBulkEditMoveTarget
} from "./task-bulk-edit-move.js";
import { getPriorityLabel } from "./task-priority-dropdown.js";

const TASK_MENU_PANEL_MAX_HEIGHT_PX = 220;
const TASK_MENU_SUBMENU_MIN_WIDTH_PX = 220;
const TASK_MENU_DURATION_VALUES = Object.freeze([
  FIFTEEN,
  DEFAULT_TASK_DURATION_MIN,
  DEFAULT_TASK_DURATION_MIN + FIFTEEN,
  SIXTY,
  NINETY,
  ONE_TWENTY,
  FIVE * DEFAULT_TASK_DURATION_MIN,
  THREE * SIXTY
]);

function getTaskActionDatasetAttrName(key = "") {
  return `data-${String(key).replace(/([A-Z])/g, "-$1").toLowerCase()}`;
}

function buildTaskActionSubmenuToggle({
  label,
  panelKey,
  iconSvg,
  testAttr,
  summary = "",
  color = ""
}) {
  const btn = document.createElement("button");
  btn.type = "button";
  btn.dataset.taskMenuPanelToggle = panelKey;
  btn.setAttribute("data-task-menu-panel-toggle", panelKey);
  btn.setAttribute("role", "menuitem");
  btn.setAttribute("aria-haspopup", "true");
  btn.setAttribute("aria-expanded", "false");
  btn.className =
    "flex w-full items-center gap-2 rounded-lg border-slate-800 px-2 py-1 text-left text-xs text-slate-200 hover:border-lime-400";
  btn.title = label;
  btn.setAttribute("data-test-skedpal", testAttr);
  if (color) {
    btn.style.color = color;
  }
  btn.innerHTML = `${iconSvg}<span class="flex min-w-0 flex-1 items-center justify-between gap-2"><span>${label}</span><span class="truncate text-[10px] text-slate-400" data-test-skedpal="${testAttr}-summary">${summary}</span></span><span class="shrink-0 text-slate-400" data-test-skedpal="${testAttr}-caret" data-task-menu-panel-caret="true">${caretRightIconSvg}</span>`;
  return btn;
}

function buildTaskActionSubmenuPanel(panelKey, testAttr, options = [], { scrollable = false } = {}) {
  const panel = document.createElement("div");
  panel.className =
    "task-actions-submenu hidden absolute z-20 rounded-lg border border-slate-800 bg-slate-900/95 p-1 shadow-2xl";
  panel.dataset.taskMenuPanel = panelKey;
  panel.setAttribute("data-task-menu-panel", panelKey);
  panel.setAttribute("data-test-skedpal", testAttr);
  panel.style.minWidth = `${TASK_MENU_SUBMENU_MIN_WIDTH_PX}px`;
  if (scrollable) {
    panel.style.maxHeight = `${TASK_MENU_PANEL_MAX_HEIGHT_PX}px`;
    panel.style.overflowY = "auto";
  }
  options.forEach((option) => panel.appendChild(option));
  return panel;
}

function buildTaskActionSubmenuItem(toggle, panel, panelKey) {
  const wrap = document.createElement("div");
  wrap.className = "task-actions-submenu-wrap relative";
  wrap.setAttribute("data-test-skedpal", `task-menu-${panelKey}-wrap`);
  wrap.appendChild(toggle);
  wrap.appendChild(panel);
  return [wrap];
}

function buildTaskActionSubmenuSearchInput(testAttr, dataset = {}) {
  const input = document.createElement("input");
  input.type = "text";
  Object.entries(dataset).forEach(([key, value]) => {
    input.dataset[key] = value;
    input.setAttribute(getTaskActionDatasetAttrName(key), value);
  });
  input.className =
    "mb-1 w-full rounded-lg border border-slate-700 bg-slate-950/80 px-2 py-1 text-xs text-slate-100 outline-none placeholder:text-slate-500 focus:border-lime-400";
  input.placeholder = "Type to search";
  input.setAttribute("aria-label", "Type to search destinations");
  input.setAttribute("data-skedpal-tooltip-ignore", "true");
  input.setAttribute("autocomplete", "off");
  input.setAttribute("data-test-skedpal", testAttr);
  return input;
}

function buildTaskActionSubmenuEmptyState(testAttr, label) {
  const emptyState = document.createElement("div");
  emptyState.className = "hidden px-2 py-2 text-xs text-slate-400";
  emptyState.textContent = label;
  emptyState.setAttribute("data-test-skedpal", testAttr);
  return emptyState;
}

function buildTaskActionSubmenuOptionButton({
  label,
  dataset,
  testAttr,
  active = false,
  disabled = false,
  indentLevel = 0,
  color = ""
}) {
  const btn = document.createElement("button");
  btn.type = "button";
  Object.entries(dataset || {}).forEach(([key, value]) => {
    btn.dataset[key] = value;
    btn.setAttribute(getTaskActionDatasetAttrName(key), value);
  });
  btn.className =
    "flex w-full items-center rounded-lg border border-transparent px-2 py-1 text-left text-xs text-slate-200 hover:border-lime-400";
  btn.setAttribute("data-test-skedpal", testAttr);
  btn.textContent = label;
  btn.disabled = disabled;
  btn.style.paddingLeft = `${EIGHT + indentLevel * TWELVE}px`;
  if (color) {
    btn.style.color = color;
  }
  if (disabled) {
    btn.style.opacity = "0.5";
    btn.style.cursor = "not-allowed";
  }
  if (active) {
    btn.style.borderColor = themeColors.lime400;
    btn.style.backgroundColor = `${themeColors.slate800}d9`;
    btn.setAttribute("aria-pressed", "true");
  }
  return btn;
}

function buildTaskMenuMoveSubsectionMap(sectionId, settings = {}) {
  const subsectionList = Array.isArray(settings?.subsections?.[sectionId])
    ? settings.subsections[sectionId]
    : [];
  return new Map(
    subsectionList.filter((entry) => entry?.id).map((entry) => [entry.id, entry])
  );
}

function buildTaskMenuMoveSubsectionLabels(sectionId, subsectionId, settings = {}) {
  const labels = [];
  const subsectionById = buildTaskMenuMoveSubsectionMap(sectionId, settings);
  let currentId = subsectionId || "";
  while (currentId) {
    const current = subsectionById.get(currentId);
    if (!current) {break;}
    labels.unshift(current.name || "Untitled subsection");
    currentId = current.parentId || "";
  }
  return labels;
}

function buildTaskMenuMoveSummary(task, settings = {}) {
  const sectionId = task.section || "";
  const subsectionId = task.subsection || "";
  if (!sectionId) {return "No section";}
  const sections = Array.isArray(settings.sections) ? settings.sections : [];
  const section = sections.find((entry) => entry?.id === sectionId);
  const sectionLabel = section?.name || "Section";
  const subsectionLabels = buildTaskMenuMoveSubsectionLabels(sectionId, subsectionId, settings);
  if (!subsectionLabels.length) {return sectionLabel;}
  return `${sectionLabel} / ${subsectionLabels.join(" / ")}`;
}

function getMoveTaskMenuOptionIndent(label = "") {
  const matches = String(label).match(/^(--\s)+/);
  if (!matches) {return 0;}
  return matches[0].trim().split(/\s+/).length;
}

function getMoveTaskMenuOptionLabel(label = "") {
  return String(label).replace(/^(--\s)+/, "");
}

export function buildPriorityTaskMenuItem(task) {
  const currentPriority = Number(task.priority) || DEFAULT_TASK_PRIORITY;
  const toggle = buildTaskActionSubmenuToggle({
    label: "Priority",
    panelKey: "priority",
    iconSvg: priorityFlagIconSvg,
    testAttr: "task-menu-priority",
    summary: getPriorityLabel(currentPriority)
  });
  const options = [FIVE, FOUR, THREE, TWO, ONE].map((priority) =>
    buildTaskActionSubmenuOptionButton({
      label: getPriorityLabel(priority),
      dataset: {
        setTaskPriority: task.id,
        priorityValue: String(priority)
      },
      testAttr: `task-menu-priority-option-${priority}`,
      active: priority === currentPriority,
      color: UI_PRIORITY_COLOR_HEX_BY_VALUE[priority] || ""
    })
  );
  const panel = buildTaskActionSubmenuPanel("priority", "task-menu-priority-panel", options);
  return buildTaskActionSubmenuItem(toggle, panel, "priority");
}

function buildDurationTaskMenuOptions(task) {
  const currentDuration = Number(task.durationMin) || DEFAULT_TASK_DURATION_MIN;
  const optionValues = [...TASK_MENU_DURATION_VALUES];
  if (!optionValues.includes(currentDuration)) {
    optionValues.push(currentDuration);
    optionValues.sort((a, b) => a - b);
  }
  return optionValues.map((duration) =>
    buildTaskActionSubmenuOptionButton({
      label: formatDurationShort(duration),
      dataset: {
        setTaskDuration: task.id,
        durationValue: String(duration)
      },
      testAttr: `task-menu-duration-option-${duration}`,
      active: duration === currentDuration
    })
  );
}

export function buildDurationTaskMenuItem(task) {
  const toggle = buildTaskActionSubmenuToggle({
    label: "Duration",
    panelKey: "duration",
    iconSvg: clockIconSvg,
    testAttr: "task-menu-duration",
    summary: formatDurationShort(Number(task.durationMin) || DEFAULT_TASK_DURATION_MIN)
  });
  const panel = buildTaskActionSubmenuPanel(
    "duration",
    "task-menu-duration-panel",
    buildDurationTaskMenuOptions(task)
  );
  return buildTaskActionSubmenuItem(toggle, panel, "duration");
}

export function buildMoveTaskMenuItem(task, settings = {}) {
  const moveOptionDefs = buildBulkEditMoveOptionDefs(settings)
    .filter((optionDef) => optionDef.value !== "");
  const currentMoveValue = encodeBulkEditMoveTarget(
    task.section || "",
    task.section ? task.subsection || "" : ""
  );
  const searchInput = buildTaskActionSubmenuSearchInput("task-menu-move-search", {
    taskMenuMoveSearch: "true"
  });
  const moveOptions = moveOptionDefs
    .map((optionDef) =>
      buildTaskActionSubmenuOptionButton({
        label: getMoveTaskMenuOptionLabel(optionDef.label),
        dataset: {
          setTaskMove: task.id,
          moveValue: optionDef.value
        },
        testAttr: optionDef.testId,
        active: optionDef.value === currentMoveValue,
        disabled: optionDef.disabled,
        indentLevel: getMoveTaskMenuOptionIndent(optionDef.label)
      })
    );
  moveOptions.forEach((option, index) => {
    option.dataset.taskMenuMoveSearchText =
      getMoveTaskMenuOptionLabel(moveOptionDefs[index]?.label || option.textContent || "");
    option.setAttribute(
      "data-task-menu-move-search-text",
      option.dataset.taskMenuMoveSearchText
    );
  });
  const moveOptionsWrap = document.createElement("div");
  moveOptionsWrap.setAttribute("data-test-skedpal", "task-menu-move-options");
  moveOptionsWrap.style.maxHeight = `${TASK_MENU_PANEL_MAX_HEIGHT_PX}px`;
  moveOptionsWrap.style.overflowY = "auto";
  moveOptions.forEach((option) => moveOptionsWrap.appendChild(option));
  const emptyState = buildTaskActionSubmenuEmptyState(
    "task-menu-move-empty",
    "No matching destinations"
  );
  const toggle = buildTaskActionSubmenuToggle({
    label: "Move to",
    panelKey: "move",
    iconSvg: sortIconSvg,
    testAttr: "task-menu-move",
    summary: buildTaskMenuMoveSummary(task, settings)
  });
  const panel = buildTaskActionSubmenuPanel(
    "move",
    "task-menu-move-panel",
    [searchInput, moveOptionsWrap, emptyState],
    { scrollable: false }
  );
  return buildTaskActionSubmenuItem(toggle, panel, "move");
}
