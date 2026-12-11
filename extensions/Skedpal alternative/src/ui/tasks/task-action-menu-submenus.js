import {
  DEFAULT_TASK_DURATION_MIN,
  DEFAULT_TASK_PRIORITY,
  EIGHT,
  FIVE,
  FOUR,
  ONE,
  SEVEN,
  THREE,
  TWO,
  TWELVE,
  ZERO,
  TASK_ACTION_MENU_DURATION_PRESET_COUNT,
  TASK_DATE_QUICK_OPTIONS,
  TASK_START_FROM_QUICK_OPTIONS,
  TASK_DURATION_PRESET_MINUTES,
  TASK_MIN_BLOCK_LABEL,
  TASK_FIELD_LABELS,
  UI_PRIORITY_COLOR_VAR_BY_VALUE,
  caretRightIconSvg,
  calendarIconSvg,
  clockIconSvg,
  deferIconSvg,
  grammarSuccessIconSvg,
  priorityFlagFilledIconSvg,
  priorityFlagIconSvg,
  reminderIconSvg,
  sortIconSvg
} from "../constants.js";
import { formatDurationShort } from "../duration-utils.js";
import { themeColors } from "../theme.js";
import { formatDate, parseLocalDateInput } from "../utils.js";
import {
  buildBulkEditMoveOptionDefs,
  encodeBulkEditMoveTarget
} from "./task-bulk-edit-move.js";
import { getCurrentMinBlock } from "./task-duration-rules.js";
import { getPriorityShortLabel } from "./task-priority-dropdown.js";
import { getActiveReminderTypeSummary, getEditableTaskReminders, getRemindersAfterClear } from "./task-reminders-helpers.js";
import { buildReminderLabel } from "./task-reminder-preview.js";
import { buildReminderDeleteButton } from "./task-card-detail-controls.js";

const TASK_MENU_PANEL_MAX_HEIGHT_PX = 220;
const TASK_MENU_SUBMENU_MIN_WIDTH_PX = 220;
const TASK_MENU_DURATION_PRESET_OPTIONS = Object.freeze(
  TASK_DURATION_PRESET_MINUTES.slice(ZERO, TASK_ACTION_MENU_DURATION_PRESET_COUNT)
);
const TASK_MENU_CUSTOM_DURATION_LABEL = "Custom...";
const taskMenuMinBlockIconSvg = `<svg aria-hidden="true" viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="4" y="5" width="12" height="4" rx="1.5"></rect><rect x="4" y="11" width="12" height="4" rx="1.5"></rect></svg>`;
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
  btn.className = "task-action-menu-item";
  btn.setAttribute("data-test-skedpal", testAttr);
  if (color) {
    btn.style.color = color;
  }
  btn.innerHTML = `${iconSvg}<span class="flex min-w-0 flex-1 items-center justify-between gap-2" data-test-skedpal="${testAttr}-content"><span data-test-skedpal="${testAttr}-label">${label}</span><span class="task-action-menu-summary truncate" data-test-skedpal="${testAttr}-summary">${summary}</span></span><span class="shrink-0 text-slate-400" data-test-skedpal="${testAttr}-caret" data-task-menu-panel-caret="true">${caretRightIconSvg}</span>`;
  return btn;
}

function buildTaskActionSubmenuPanel(panelKey, testAttr, options = [], { scrollable = false } = {}) {
  const panel = document.createElement("div");
  panel.className = "task-actions-submenu hidden absolute z-20";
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

export function buildCustomTaskMenuSubmenuItem({
  label,
  panelKey,
  iconSvg,
  testAttr,
  options = [],
  summary = "",
  scrollable = false
}) {
  const toggle = buildTaskActionSubmenuToggle({
    label,
    panelKey,
    iconSvg,
    testAttr,
    summary
  });
  const panel = buildTaskActionSubmenuPanel(
    panelKey,
    `${testAttr}-panel`,
    options,
    { scrollable }
  );
  return buildTaskActionSubmenuItem(toggle, panel, panelKey);
}

function buildTaskActionSubmenuSearchInput(testAttr, dataset = {}) {
  const input = document.createElement("input");
  input.type = "text";
  Object.entries(dataset).forEach(([key, value]) => {
    input.dataset[key] = value;
    input.setAttribute(getTaskActionDatasetAttrName(key), value);
  });
  input.className = "task-action-menu-search";
  input.placeholder = "Search destinations…";
  input.setAttribute("aria-label", "Search destinations");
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

function buildTaskActionSubmenuDivider(testAttr) {
  const divider = document.createElement("div");
  divider.className = "task-action-menu-divider";
  divider.setAttribute("aria-hidden", "true");
  divider.setAttribute("data-test-skedpal", testAttr);
  return divider;
}

function buildTaskActionSubmenuOptionButton({
  label,
  dataset,
  testAttr,
  active = false,
  disabled = false,
  indentLevel = 0,
  destructive = false,
  color = "",
  contentNode = null
}) {
  const btn = document.createElement("button");
  btn.type = "button";
  Object.entries(dataset || {}).forEach(([key, value]) => {
    btn.dataset[key] = value;
    btn.setAttribute(getTaskActionDatasetAttrName(key), value);
  });
  btn.className = "task-action-menu-item";
  btn.setAttribute("data-test-skedpal", testAttr);
  btn.textContent = label;
  btn.disabled = disabled;
  btn.style.paddingLeft = `${EIGHT + indentLevel * TWELVE}px`;
  if (contentNode) {
    btn.textContent = "";
    btn.appendChild(contentNode);
  }
  if (color || destructive) {
    btn.style.color = color || themeColors.red400;
  }
  if (disabled) {
    btn.style.opacity = "0.5";
    btn.style.cursor = "not-allowed";
  }
  if (active) {
    btn.style.borderColor = destructive ? themeColors.red400 : themeColors.lime400;
    btn.style.backgroundColor = destructive ? `${themeColors.red400}26` : `${themeColors.slate800}d9`;
    btn.setAttribute("aria-pressed", "true");
  }
  return btn;
}

function getMoveTaskMenuOptionIndent(label = "") {
  const matches = String(label).match(/^(--\s)+/);
  if (!matches) {return 0;}
  return matches[0].trim().split(/\s+/).length;
}

function getMoveTaskMenuOptionLabel(label = "") {
  return String(label).replace(/^(--\s)+/, "");
}

function buildMoveTaskMenuOptionContent(label, testAttr, active = false) {
  const content = document.createElement("span");
  content.className = "flex w-full items-center justify-between gap-2";

  const text = document.createElement("span");
  text.className = "min-w-0 flex-1";
  if (testAttr) {
    text.setAttribute("data-test-skedpal", `${testAttr}-label`);
  }
  text.textContent = label;
  content.appendChild(text);

  if (active) {
    const check = document.createElement("span");
    check.className = "inline-flex shrink-0 items-center justify-center";
    check.setAttribute("aria-hidden", "true");
    if (testAttr) {
      check.setAttribute("data-test-skedpal", `${testAttr}-check`);
    }
    check.style.color = themeColors.slate100;
    check.innerHTML = grammarSuccessIconSvg;
    content.appendChild(check);
  }

  return content;
}

function buildPriorityTaskMenuOptionContent(priority, priorityLabel, shortcut, active) {
  const content = document.createElement("span");
  content.className = "flex w-full items-center justify-between gap-2";
  content.setAttribute("data-test-skedpal", `task-menu-priority-option-${priority}-content`);

  const leading = document.createElement("span");
  leading.className = "flex min-w-0 flex-1 items-center gap-2";
  leading.setAttribute("data-test-skedpal", `task-menu-priority-option-${priority}-leading`);

  const icon = document.createElement("span");
  icon.className = "inline-flex h-4 w-4 shrink-0 items-center justify-center";
  icon.setAttribute("data-test-skedpal", `task-menu-priority-option-${priority}-icon`);
  icon.innerHTML = priorityFlagFilledIconSvg;

  const label = document.createElement("span");
  label.className = "min-w-0 flex-1";
  label.setAttribute("data-test-skedpal", `task-menu-priority-option-${priority}-label`);
  label.textContent = priorityLabel;

  leading.appendChild(icon);
  leading.appendChild(label);
  content.appendChild(leading);

  if (active) {
    const check = document.createElement("span");
    check.className = "inline-flex shrink-0 items-center justify-center";
    check.setAttribute("aria-hidden", "true");
    check.setAttribute("data-test-skedpal", `task-menu-priority-option-${priority}-check`);
    check.style.color = themeColors.slate100;
    check.innerHTML = grammarSuccessIconSvg;
    content.appendChild(check);
  }

  const hint = document.createElement("kbd");
  hint.className = "task-action-menu-shortcut";
  hint.setAttribute("aria-hidden", "true");
  hint.setAttribute("data-test-skedpal", `task-menu-priority-option-${priority}-shortcut`);
  hint.textContent = shortcut;
  content.appendChild(hint);

  return content;
}

export function buildPriorityTaskMenuItem(task) {
  const currentPriority = Number(task.priority) || DEFAULT_TASK_PRIORITY;
  const toggle = buildTaskActionSubmenuToggle({
    label: "Priority",
    panelKey: "priority",
    iconSvg: priorityFlagIconSvg,
    testAttr: "task-menu-priority",
    summary: getPriorityShortLabel(currentPriority)
  });
  const options = [FIVE, FOUR, THREE, TWO, ONE].map((priority) => {
    const label = getPriorityShortLabel(priority);
    const shortcut = label.slice(ONE);
    const active = priority === currentPriority;
    const option = buildTaskActionSubmenuOptionButton({
      label,
      dataset: {
        setTaskPriority: task.id,
        priorityValue: String(priority)
      },
      testAttr: `task-menu-priority-option-${priority}`,
      active,
      color: UI_PRIORITY_COLOR_VAR_BY_VALUE[priority] || "",
      contentNode: buildPriorityTaskMenuOptionContent(priority, label, shortcut, active)
    });
    option.setAttribute("aria-keyshortcuts", shortcut);
    return option;
  });
  const panel = buildTaskActionSubmenuPanel("priority", "task-menu-priority-panel", options);
  return buildTaskActionSubmenuItem(toggle, panel, "priority");
}

function buildDurationTaskMenuOptions(task) {
  const currentDuration = Number(task.durationMin) || DEFAULT_TASK_DURATION_MIN;
  const options = [];
  TASK_MENU_DURATION_PRESET_OPTIONS.forEach((duration) => {
    options.push(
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
  });
  options.push(
    buildTaskActionSubmenuOptionButton({
      label: TASK_MENU_CUSTOM_DURATION_LABEL,
      dataset: {
        openTaskDurationEditor: task.id
      },
      testAttr: "task-menu-duration-option-custom"
    })
  );
  return options;
}

function buildMinBlockTaskMenuOptions(task) {
  const currentMinBlock = getCurrentMinBlock(task);
  const options = [];
  TASK_MENU_DURATION_PRESET_OPTIONS.forEach((duration) => {
    options.push(
      buildTaskActionSubmenuOptionButton({
        label: formatDurationShort(duration),
        dataset: {
          setTaskMinBlock: task.id,
          minBlockValue: String(duration)
        },
        testAttr: `task-menu-min-block-option-${duration}`,
        active: duration === currentMinBlock
      })
    );
  });
  options.push(
    buildTaskActionSubmenuOptionButton({
      label: TASK_MENU_CUSTOM_DURATION_LABEL,
      dataset: {
        openTaskMinBlockEditor: task.id
      },
      testAttr: "task-menu-min-block-option-custom"
    })
  );
  return options;
}

function formatLocalDateInput(date) {
  const year = date.getFullYear();
  const month = `${date.getMonth() + ONE}`.padStart(TWO, "0");
  const day = `${date.getDate()}`.padStart(TWO, "0");
  return `${year}-${month}-${day}`;
}

function buildTaskMenuDateValue(option) {
  if (option.offsetDays === null) {return "";}
  const date = new Date();
  date.setHours(0, 0, 0, 0);
  const offsetDays = Number.isFinite(option.offsetDays)
    ? option.offsetDays
    : Math.max(
      (option.weekday - date.getDay() + SEVEN) % SEVEN,
      option.minimumOffsetDays || ZERO
    );
  date.setDate(date.getDate() + offsetDays);
  return parseLocalDateInput(formatLocalDateInput(date)) || "";
}

function getTaskMenuDateKey(value) {
  if (!value) {return "";}
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {return "";}
  return formatLocalDateInput(date);
}

function buildDateTaskMenuOptions({ task, field, datasetKey, valueKey, testPrefix }) {
  const quickOptions = field === "startFrom"
    ? TASK_START_FROM_QUICK_OPTIONS
    : TASK_DATE_QUICK_OPTIONS;
  const currentKey = getTaskMenuDateKey(task?.[field]);
  const buildOption = (option) => {
    const value = buildTaskMenuDateValue(option);
    const optionKey = option.offsetDays === null ? "" : getTaskMenuDateKey(value);
    const suffix = option.offsetDays === null ? "clear" : option.id || `${option.offsetDays}-days`;
    return buildTaskActionSubmenuOptionButton({
      label: option.label,
      dataset: {
        [datasetKey]: task.id,
        [valueKey]: value
      },
      testAttr: `${testPrefix}-option-${suffix}`,
      active: option.offsetDays !== null && currentKey === optionKey,
      destructive: option.offsetDays === null
    });
  };
  const clearOption = quickOptions.find((option) => option.offsetDays === null);
  const options = quickOptions
    .filter((option) => option.offsetDays !== null)
    .map(buildOption);
  const pickerDatasetKey =
    field === "startFrom" ? "openTaskStartFromPicker" : "openTaskDeadlinePicker";
  options.push(buildTaskActionSubmenuOptionButton({
    label: "Custom...",
    dataset: {
      [pickerDatasetKey]: task.id
    },
    testAttr: `${testPrefix}-option-picker`
  }));
  if (clearOption && currentKey) {
    options.push(buildTaskActionSubmenuDivider(`${testPrefix}-clear-divider`));
    options.push(buildOption(clearOption));
  }
  return options;
}

function getDateTaskMenuSummary(value) {
  return value ? formatDate(value) : "None";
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

export function buildMinBlockTaskMenuItem(task) {
  const currentMinBlock = getCurrentMinBlock(task);
  const toggle = buildTaskActionSubmenuToggle({
    label: TASK_MIN_BLOCK_LABEL,
    panelKey: "min-block",
    iconSvg: taskMenuMinBlockIconSvg,
    testAttr: "task-menu-min-block",
    summary: formatDurationShort(currentMinBlock)
  });
  const panel = buildTaskActionSubmenuPanel(
    "min-block",
    "task-menu-min-block-panel",
    buildMinBlockTaskMenuOptions(task)
  );
  return buildTaskActionSubmenuItem(toggle, panel, "min-block");
}

export function buildTaskDateMenuPanel(task, panelKey) {
  const isStartFrom = panelKey === "start-from";
  const testPrefix = `task-menu-${panelKey}`;
  return buildTaskActionSubmenuPanel(panelKey, `${testPrefix}-panel`, buildDateTaskMenuOptions({
    task,
    field: isStartFrom ? "startFrom" : "deadline",
    datasetKey: isStartFrom ? "setTaskStartFrom" : "setTaskDeadline",
    valueKey: isStartFrom ? "startFromValue" : "deadlineValue",
    testPrefix
  }));
}

export function buildStartFromTaskMenuItem(task) {
  const toggle = buildTaskActionSubmenuToggle({
    label: TASK_FIELD_LABELS.startFrom,
    panelKey: "start-from",
    iconSvg: deferIconSvg,
    testAttr: "task-menu-start-from",
    summary: getDateTaskMenuSummary(task.startFrom)
  });
  return buildTaskActionSubmenuItem(toggle, buildTaskDateMenuPanel(task, "start-from"), "start-from");
}

export function buildDueTaskMenuItem(task) {
  const toggle = buildTaskActionSubmenuToggle({
    label: TASK_FIELD_LABELS.deadline,
    panelKey: "due",
    iconSvg: calendarIconSvg,
    testAttr: "task-menu-due",
    summary: getDateTaskMenuSummary(task.deadline)
  });
  return buildTaskActionSubmenuItem(toggle, buildTaskDateMenuPanel(task, "due"), "due");
}

function buildReminderTaskMenuOptions(task) {
  const options = TASK_DATE_QUICK_OPTIONS.filter(({ offsetDays }) => offsetDays !== null)
    .map(({ label, offsetDays }) => buildTaskActionSubmenuOptionButton({
      label,
      dataset: { addTaskReminder: task.id, reminderOffsetDays: String(offsetDays) },
      testAttr: `task-menu-remind-option-${offsetDays}-days`
    }));
  options.push(buildTaskActionSubmenuOptionButton({
    label: "Custom...",
    dataset: { openTaskReminderPicker: task.id },
    testAttr: "task-menu-remind-option-picker"
  }));
  if (getRemindersAfterClear(task, true)) {
    options.push(
      buildTaskActionSubmenuDivider("task-menu-remind-clear-divider"),
      buildTaskActionSubmenuOptionButton({
        label: "Delete reminders",
        dataset: { clearReminders: task.id, preserveDeadlineReminders: "true" },
        testAttr: "task-menu-remind-option-clear",
        destructive: true
      })
    );
  }
  return options;
}

export function getReminderEditOptionLabel(reminder) {
  const schedule = buildReminderLabel(reminder);
  return reminder.message ? `${schedule} · ${reminder.message}` : schedule;
}

function buildReminderEditOption(task, reminder) {
  const testAttr = "task-menu-edit-reminder-option";
  const content = document.createElement("span");
  content.className = "min-w-0 truncate";
  content.setAttribute("data-test-skedpal", `${testAttr}-label`);
  content.textContent = getReminderEditOptionLabel(reminder);
  content.setAttribute("data-skedpal-tooltip", content.textContent);
  content.setAttribute("data-skedpal-tooltip-overflow-target", "self");
  return buildTaskActionSubmenuOptionButton({
    dataset: { openTaskReminderPicker: task.id, editTaskReminderId: reminder.id },
    testAttr,
    contentNode: content
  });
}

export function buildReminderEditMenuPanel(task) {
  const options = getEditableTaskReminders(task).map((reminder) => {
    const row = document.createElement("div");
    row.className = "task-reminder-edit-menu-row";
    row.setAttribute("role", "presentation");
    row.setAttribute("data-test-skedpal", "task-menu-edit-reminder-row");
    row.appendChild(buildReminderEditOption(task, reminder));
    row.appendChild(buildReminderDeleteButton(task.id, reminder.id));
    return row;
  });
  return buildTaskActionSubmenuPanel("remind", "task-menu-edit-reminder-panel", options, { scrollable: true });
}

export function buildReminderTaskMenuItem(task) {
  return buildCustomTaskMenuSubmenuItem({
    label: TASK_FIELD_LABELS.reminders,
    panelKey: "remind",
    iconSvg: reminderIconSvg,
    testAttr: "task-menu-remind",
    summary: getActiveReminderTypeSummary(task),
    options: buildReminderTaskMenuOptions(task)
  });
}

export function buildMoveTaskMenuItem(task, settings = {}) {
  const moveOptionDefs = buildBulkEditMoveOptionDefs(settings);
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
        indentLevel: getMoveTaskMenuOptionIndent(optionDef.label),
        contentNode: buildMoveTaskMenuOptionContent(
          getMoveTaskMenuOptionLabel(optionDef.label),
          optionDef.testId,
          optionDef.value === currentMoveValue
        )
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
    testAttr: "task-menu-move"
  });
  const panel = buildTaskActionSubmenuPanel(
    "move",
    "task-menu-move-panel",
    [searchInput, moveOptionsWrap, emptyState],
    { scrollable: false }
  );
  return buildTaskActionSubmenuItem(toggle, panel, "move");
}
