import {
  DELETE_ACTION_LABEL,
  caretRightIconSvg,
  holdIconSvg,
  sparklesIconSvg,
  linkIconSvg,
  priorityFlagFilledIconSvg,
  reminderIconSvg,
  TASK_DATE_QUICK_OPTIONS,
  TIME_MAP_MODE_REPLACE
} from "../constants.js";
import { openDatePickerForInput } from "../date-picker.js";
import { handleDropdownKeydown, setDropdownOpen, setupAnchoredDropdown } from "../dropdown-menu.js";
import { collectSelectedValues } from "../time-maps.js";
import { formatDurationLong, parseMinutesInputValue } from "../duration-utils.js";
import {
  getBulkEditDateMode,
  BULK_EDIT_DATE_MODE_CLEAR,
  BULK_EDIT_DATE_MODE_SET,
  updateTimeMapMode
} from "./task-bulk-edit-form.js";
import {
  ensureBulkEditDateQuickOptions,
  handleBulkEditDateQuickOptionClick,
  syncBulkEditDateClearClick,
  syncBulkEditDateInputChange,
  syncBulkEditDateQuickOptions
} from "./task-bulk-edit-date-options.js";
import { closeBulkEditMovePopover } from "./task-bulk-edit-move-ui.js";
import { setupTaskDurationControls } from "./task-duration-listeners.js";
import { FIELD_DEFS, MORE_FIELD_KEYS } from "./task-bulk-edit-popover-fields.js";

const BULK_EDIT_VALUE_SEPARATOR = " \u00b7 ";

function getFieldNode(nodes, def) {
  return nodes?.[def.inputKey]?.closest?.(`[data-test-skedpal="${def.fieldTestId}"]`) || null;
}

function getPopoverWrapper(nodes, def) {
  return nodes?.banner?.querySelector?.(`[data-bulk-edit-popover="${def.key}"]`) || null;
}

function getPopoverTrigger(nodes, def) {
  return nodes?.banner?.querySelector?.(`[data-bulk-edit-popover-trigger="${def.key}"]`) || null;
}

function getPopoverPanel(nodes, def) {
  return nodes?.banner?.querySelector?.(`[data-bulk-edit-popover-panel="${def.key}"]`) || null;
}

function getMoreMenu(nodes) {
  return nodes?.banner?.querySelector?.('[data-test-skedpal="task-bulk-edit-more-menu"]') || null;
}

function getMoreTrigger(nodes) {
  return nodes?.banner?.querySelector?.('[data-test-skedpal="task-bulk-edit-more-trigger"]') || null;
}

function getMorePanel(nodes) {
  return nodes?.banner?.querySelector?.('[data-test-skedpal="task-bulk-edit-more-panel"]') || null;
}

function setHidden(node, hidden) {
  node?.classList?.toggle?.("hidden", Boolean(hidden));
}

function getSelectedOptionLabel(select) {
  const value = select?.value || "";
  if (!value) {return "";}
  const option = Array.from(select?.children || []).find((child) => child.value === value);
  return String(option?.textContent || value).trim();
}

function getMinutesSummary(input) {
  const minutes = parseMinutesInputValue(input?.value, { allowBlank: true });
  if (!Number.isFinite(minutes)) {return "";}
  return formatDurationLong(minutes);
}

function getDateSummary(input) {
  const mode = getBulkEditDateMode(input);
  if (mode === BULK_EDIT_DATE_MODE_CLEAR) {return DELETE_ACTION_LABEL;}
  if (mode !== BULK_EDIT_DATE_MODE_SET) {return "";}
  return String(input?.value || "").trim();
}

function getTimeMapSummary(nodes) {
  if ((nodes?.timeMapMode?.value || "keep") !== "replace") {return "";}
  const selectedCount = collectSelectedValues(nodes?.timeMapOptions).length;
  return selectedCount ? `${selectedCount} selected` : "Replace";
}

function getFieldSummary(nodes, def) {
  const input = nodes?.[def.inputKey];
  if (def.key === "duration" || def.key === "minBlock") {return getMinutesSummary(input);}
  if (def.key === "deadline" || def.key === "startFrom") {return getDateSummary(input);}
  if (def.key === "timeMap") {return getTimeMapSummary(nodes);}
  return getSelectedOptionLabel(input);
}

function buildPillText(label, summary) {
  return summary ? `${label}${BULK_EDIT_VALUE_SEPARATOR}${summary}` : label;
}

function appendFieldCaret(button, def) {
  const caret = document.createElement("span");
  caret.className = "task-bulk-edit-field-caret";
  caret.setAttribute("aria-hidden", "true");
  caret.setAttribute("data-test-skedpal", `${def.triggerTestId}-caret`);
  caret.innerHTML = caretRightIconSvg;
  button.appendChild(caret);
}

function createPillTrigger(def) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "task-bulk-edit-pill";
  button.setAttribute("aria-haspopup", "true");
  button.setAttribute("aria-expanded", "false");
  button.setAttribute("data-bulk-edit-popover-trigger", def.key);
  button.setAttribute("data-test-skedpal", def.triggerTestId);

  const icon = document.createElement("span");
  icon.className = "task-bulk-edit-pill__icon";
  icon.setAttribute("aria-hidden", "true");
  icon.setAttribute("data-test-skedpal", `${def.triggerTestId}-icon`);
  icon.innerHTML = def.iconSvg || "";
  button.appendChild(icon);

  const label = document.createElement("span");
  label.className = "task-bulk-edit-pill__label";
  label.textContent = def.label;
  label.setAttribute("data-test-skedpal", `${def.triggerTestId}-label`);
  button.appendChild(label);
  if (MORE_FIELD_KEYS.has(def.key)) {appendFieldCaret(button, def);}
  return button;
}

function createPopoverPanel(def) {
  const panel = document.createElement("div");
  panel.className = "task-bulk-edit-popover hidden";
  panel.setAttribute("data-bulk-edit-popover-panel", def.key);
  panel.setAttribute("data-test-skedpal", def.panelTestId);
  if (MORE_FIELD_KEYS.has(def.key)) {setupAnchoredDropdown(panel);}
  return panel;
}

function createPopoverWrapper(def) {
  const wrapper = document.createElement("div");
  wrapper.className = "task-bulk-edit-popover-field";
  wrapper.setAttribute("data-bulk-edit-popover", def.key);
  wrapper.setAttribute("data-test-skedpal", `${def.triggerTestId}-wrap`);
  return wrapper;
}

function createMoreMenu() {
  const wrapper = document.createElement("div");
  wrapper.className = "task-bulk-edit-more-menu";
  wrapper.setAttribute("data-bulk-edit-more-menu", "true");
  wrapper.setAttribute("data-test-skedpal", "task-bulk-edit-more-menu");

  const trigger = document.createElement("button");
  trigger.type = "button";
  trigger.className = "task-bulk-edit-more-trigger";
  trigger.textContent = "More";
  trigger.setAttribute("aria-haspopup", "true");
  trigger.setAttribute("aria-expanded", "false");
  trigger.setAttribute("aria-label", "More bulk edit actions");
  trigger.setAttribute("aria-controls", "task-bulk-edit-more-panel");
  trigger.setAttribute("data-test-skedpal", "task-bulk-edit-more-trigger");
  wrapper.appendChild(trigger);

  const panel = document.createElement("div");
  panel.id = "task-bulk-edit-more-panel";
  panel.className = "task-bulk-edit-more-panel hidden";
  panel.setAttribute("data-test-skedpal", "task-bulk-edit-more-panel");
  wrapper.appendChild(panel);

  return wrapper;
}

function moveTimemapOptionsIntoPanel(nodes, panel) {
  const wrap = nodes?.timeMapOptions?.closest?.('[data-test-skedpal="task-bulk-edit-timemap-wrap"]');
  if (wrap && wrap.parentNode !== panel) {
    panel.appendChild(wrap);
  }
}

function enhanceDurationPanel(nodes, def, field) {
  if (!["duration", "minBlock"].includes(def.key)) {return;}
  if (field.querySelector?.(`[data-test-skedpal="${def.stepValueTestId}"]`)) {return;}
  const input = nodes?.[def.inputKey];
  const increaseBtn = def.key === "duration" ? nodes?.durationIncreaseBtn : nodes?.minBlockIncreaseBtn;
  const decreaseBtn = def.key === "duration" ? nodes?.durationDecreaseBtn : nodes?.minBlockDecreaseBtn;
  if (!increaseBtn || !decreaseBtn) {return;}
  const inputWrap = input?.closest?.(".field-input-wrap") || field;
  const stepper = document.createElement("div");
  stepper.className = "task-bulk-edit-duration-stepper";
  stepper.setAttribute("data-test-skedpal", `${def.triggerTestId}-stepper`);
  const value = document.createElement("span");
  value.className = "task-bulk-edit-duration-stepper__value";
  value.textContent = "-";
  value.setAttribute("data-test-skedpal", def.stepValueTestId);
  stepper.appendChild(decreaseBtn);
  stepper.appendChild(value);
  stepper.appendChild(increaseBtn);
  inputWrap.parentNode?.insertBefore?.(stepper, inputWrap);
}

function ensureSelectOptionList(nodes, def) {
  const select = nodes?.[def.inputKey];
  if (!select || select.tagName !== "SELECT") {return;}
  select.classList.add("task-bulk-edit-select-native");
  if (def.key === "timeMap") {return;}
  const field = getFieldNode(nodes, def);
  if (!field) {return;}
  let list = field.querySelector?.(`[data-test-skedpal="${def.selectListTestId}"]`);
  if (!list) {
    list = document.createElement("div");
    list.className = "task-bulk-edit-select-list";
    list.setAttribute("data-bulk-edit-select-list", def.key);
    list.setAttribute("data-test-skedpal", def.selectListTestId);
    select.parentNode?.insertBefore?.(list, select.nextSibling);
  }
  list.innerHTML = "";
  Array.from(select.children || []).filter((option) => option.value !== "").forEach((option) => {
    const optionLabel = String(option.textContent || "").trim();
    const button = document.createElement("button");
    button.type = "button";
    button.className = "task-bulk-edit-select-option";
    button.disabled = Boolean(option.disabled);
    button.setAttribute("aria-label", optionLabel);
    button.setAttribute("aria-pressed", option.value === select.value ? "true" : "false");
    button.setAttribute("data-bulk-edit-select-option", def.key);
    button.setAttribute("data-bulk-edit-select-value", option.value || "");
    button.setAttribute("data-test-skedpal", `${def.selectListTestId}-option`);
    if (def.key === "priority") {
      button.classList.add("priority-dropdown__option");
      button.setAttribute("data-priority", option.value || "");
      const icon = document.createElement("span");
      icon.className = "priority-dropdown__icon";
      icon.setAttribute("aria-hidden", "true");
      icon.setAttribute("data-test-skedpal", `${def.selectListTestId}-option-icon`);
      icon.innerHTML = priorityFlagFilledIconSvg;
      button.appendChild(icon);
      const label = document.createElement("span");
      label.className = "priority-dropdown__label";
      label.textContent = optionLabel;
      label.setAttribute("data-test-skedpal", `${def.selectListTestId}-option-label`);
      button.appendChild(label);
    } else {
      button.textContent = optionLabel;
    }
    list.appendChild(button);
  });
}

function ensureFieldPopover(nodes, def) {
  if (!nodes?.banner || getPopoverWrapper(nodes, def)) {return;}
  if (def.key === "reminder") {
    ensureBulkEditReminderPopover(nodes.reminderBtn, def);
    return;
  }
  const field = getFieldNode(nodes, def);
  if (!field?.parentNode) {return;}
  const wrapper = createPopoverWrapper(def);
  const trigger = createPillTrigger(def);
  const panel = createPopoverPanel(def);
  field.parentNode.insertBefore(wrapper, field);
  wrapper.appendChild(trigger);
  wrapper.appendChild(panel);
  panel.appendChild(field);
  if (def.appendKey === "timeMapOptions") {
    moveTimemapOptionsIntoPanel(nodes, panel);
  }
  ensureBulkEditDateQuickOptions(nodes, def, field);
  enhanceDurationPanel(nodes, def, field);
}

function ensureBulkEditReminderPopover(trigger, def) {
  if (!trigger?.parentNode) {return;}
  const icon = trigger.querySelector('[data-test-skedpal="task-bulk-edit-reminder-icon"]');
  if (icon) {icon.innerHTML = reminderIconSvg;}
  appendFieldCaret(trigger, def);
  const wrapper = createPopoverWrapper(def);
  const panel = createPopoverPanel(def);
  panel.id = def.panelTestId;
  trigger.parentNode.insertBefore(wrapper, trigger);
  wrapper.appendChild(trigger);
  wrapper.appendChild(panel);
  const presets = TASK_DATE_QUICK_OPTIONS.filter(({ offsetDays }) => offsetDays !== null);
  [...presets, { label: "Custom...", offsetDays: "custom" }].forEach(({ label, offsetDays }) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "task-bulk-edit-select-option task-bulk-edit-date-option";
    button.textContent = label;
    button.setAttribute("data-bulk-edit-reminder-option", String(offsetDays));
    button.setAttribute("data-test-skedpal", `task-bulk-edit-reminder-option-${offsetDays}`);
    panel.appendChild(button);
  });
}

function appendToMorePanel(panel, node) {
  if (!panel || !node || node.parentNode === panel) {return;}
  panel.appendChild(node);
}

function ensureBulkEditMoreMenu(nodes) {
  if (!nodes?.banner) {return;}
  let menu = getMoreMenu(nodes);
  if (!menu) {
    menu = createMoreMenu();
    const actions = nodes.banner.querySelector?.('[data-test-skedpal="task-bulk-edit-actions"]');
    if (actions) {
      actions.insertBefore(menu, actions.firstChild);
    } else {
      nodes.banner.appendChild(menu);
    }
  }
  const panel = getMorePanel(nodes);
  FIELD_DEFS.forEach((def) => {
    if (MORE_FIELD_KEYS.has(def.key) && def.key !== "reminder") {
      appendToMorePanel(panel, getPopoverWrapper(nodes, def));
    }
  });
  appendToMorePanel(panel, nodes.moveToTrigger?.closest?.('[data-test-skedpal="task-bulk-edit-move-to-field"]'));
  appendToMorePanel(panel, nodes.banner.querySelector?.('[data-test-skedpal="task-bulk-edit-footer-actions"]'));
  const holdIcon = nodes.banner.querySelector?.('[data-test-skedpal="task-bulk-edit-hold-icon"]');
  if (holdIcon) {holdIcon.innerHTML = holdIconSvg;}
  const grammarIcon = nodes.banner.querySelector?.('[data-test-skedpal="task-bulk-edit-fix-grammar-icon"]');
  if (grammarIcon) {grammarIcon.innerHTML = sparklesIconSvg;}
}

function syncFieldPill(nodes, def) {
  const trigger = getPopoverTrigger(nodes, def);
  if (!trigger) {return;}
  const summary = getFieldSummary(nodes, def);
  const label = trigger.querySelector?.(`[data-test-skedpal="${def.triggerTestId}-label"]`);
  if (label) {
    label.textContent = buildPillText(def.label, summary);
  }
  trigger.classList?.toggle?.("task-bulk-edit-pill--set", Boolean(summary));
  const stepValue = nodes?.banner?.querySelector?.(`[data-test-skedpal="${def.stepValueTestId}"]`);
  if (stepValue) {
    stepValue.textContent = summary || "-";
  }
  ensureSelectOptionList(nodes, def);
  syncBulkEditDateQuickOptions(nodes, def, getPopoverPanel(nodes, def));
}

export function ensureBulkEditPopoverUi(nodes) {
  FIELD_DEFS.forEach((def) => ensureFieldPopover(nodes, def));
  if (nodes?.moveToTrigger) {
    nodes.moveToTrigger.classList.add("task-bulk-edit-pill", "task-bulk-edit-pill--move");
    if (!nodes.moveToTrigger.querySelector?.('[data-test-skedpal="task-bulk-edit-move-to-trigger-icon"]')) {
      const icon = document.createElement("span");
      icon.className = "task-bulk-edit-pill__icon";
      icon.setAttribute("aria-hidden", "true");
      icon.setAttribute("data-test-skedpal", "task-bulk-edit-move-to-trigger-icon");
      icon.innerHTML = linkIconSvg;
      nodes.moveToTrigger.insertBefore?.(icon, nodes.moveToTrigger.firstChild);
    }
  }
  ensureBulkEditMoreMenu(nodes);
}

function setBulkEditFieldPopoverOpen(nodes, def, isOpen) {
  const panel = getPopoverPanel(nodes, def);
  const trigger = getPopoverTrigger(nodes, def);
  if (panel && trigger) {setDropdownOpen(panel, trigger, isOpen);}
}

export function closeBulkEditNestedFieldPopovers(nodes) {
  FIELD_DEFS.forEach((def) => setBulkEditFieldPopoverOpen(nodes, def, false));
}

export function closeBulkEditFieldPopovers(nodes) {
  closeBulkEditNestedFieldPopovers(nodes);
  closeBulkEditMovePopover(nodes);
  setBulkEditMoreOpen(nodes, false);
}

export function setBulkEditMoreOpen(nodes, isOpen) {
  setHidden(getMorePanel(nodes), !isOpen);
  getMoreTrigger(nodes)?.setAttribute?.("aria-expanded", String(isOpen));
}

export function syncBulkEditFieldPills(nodes) {
  FIELD_DEFS.forEach((def) => syncFieldPill(nodes, def));
}

export function resetBulkEditFieldPills(nodes) {
  closeBulkEditFieldPopovers(nodes);
  syncBulkEditFieldPills(nodes);
}

export function focusBulkEditFieldPill(nodes, fieldKey = "") {
  const def = FIELD_DEFS.find((candidate) => candidate.key === fieldKey);
  if (!def) {return false;}
  const trigger = getPopoverTrigger(nodes, def);
  if (!trigger) {return false;}
  openBulkEditFieldPopover(nodes, def);
  const input = nodes?.[def.inputKey];
  if (typeof input?.focus === "function") {
    input.focus({ preventScroll: true });
  } else {
    trigger.focus?.({ preventScroll: true });
  }
  return true;
}

function openBulkEditFieldPopover(nodes, def) {
  closeBulkEditNestedFieldPopovers(nodes);
  closeBulkEditMovePopover(nodes);
  setBulkEditMoreOpen(nodes, MORE_FIELD_KEYS.has(def.key));
  setBulkEditFieldPopoverOpen(nodes, def, true);
}

function handleTriggerClick(nodes, event) {
  const trigger = event?.target?.closest?.("[data-bulk-edit-popover-trigger]");
  if (!trigger) {return false;}
  const def = FIELD_DEFS.find((candidate) => candidate.key === trigger.dataset.bulkEditPopoverTrigger);
  if (!def) {return false;}
  const panel = getPopoverPanel(nodes, def);
  const willOpen = panel?.classList?.contains?.("hidden");
  if (willOpen) {
    openBulkEditFieldPopover(nodes, def);
  } else {
    setBulkEditFieldPopoverOpen(nodes, def, false);
  }
  return true;
}

function handleMoreTriggerClick(nodes, event) {
  const trigger = event?.target?.closest?.('[data-test-skedpal="task-bulk-edit-more-trigger"]');
  if (!trigger) {return false;}
  const panel = getMorePanel(nodes);
  const willOpen = panel?.classList?.contains?.("hidden");
  closeBulkEditFieldPopovers(nodes);
  if (willOpen) {
    setBulkEditMoreOpen(nodes, true);
  }
  return true;
}

function handleSelectOptionClick(nodes, event) {
  const option = event?.target?.closest?.("[data-bulk-edit-select-option]");
  if (!option || option.disabled) {return false;}
  const def = FIELD_DEFS.find((candidate) => candidate.key === option.dataset.bulkEditSelectOption);
  const select = def ? nodes?.[def.inputKey] : null;
  if (!select) {return false;}
  select.value = option.dataset.bulkEditSelectValue || "";
  select.dispatchEvent?.(new Event("change", { bubbles: true }));
  syncBulkEditFieldPills(nodes);
  if (def.key === "timeMap") {return true;}
  closeBulkEditFieldPopovers(nodes);
  return true;
}

function shouldKeepPopoverOpen(target) {
  return Boolean(target?.closest?.("[data-bulk-edit-popover]") || target?.closest?.("[data-bulk-edit-more-menu]"));
}

function addBulkEditFieldListener(cleanupFns, element, type, handler) {
  if (!element) {return;}
  element.addEventListener(type, handler);
  cleanupFns.push(() => element.removeEventListener(type, handler));
}

export function setupBulkEditFieldControlListeners(nodes) {
  const cleanupFns = [];

  function handleTimeMapModeChange() {
    updateTimeMapMode(nodes);
    syncBulkEditFieldPills(nodes);
  }

  function handleDeadlineInputChange() {
    syncBulkEditDateInputChange(nodes?.deadlineInput, nodes?.deadlineClearBtn, () => syncBulkEditFieldPills(nodes));
  }

  function handleStartFromInputChange() {
    syncBulkEditDateInputChange(nodes?.startFromInput, nodes?.startFromClearBtn, () => syncBulkEditFieldPills(nodes));
  }

  function handleDeadlineClearClick() {
    syncBulkEditDateClearClick(nodes?.deadlineInput, nodes?.deadlineClearBtn, () => syncBulkEditFieldPills(nodes));
  }

  function handleStartFromClearClick() {
    syncBulkEditDateClearClick(nodes?.startFromInput, nodes?.startFromClearBtn, () => syncBulkEditFieldPills(nodes));
  }

  function handleDurationSyncToggle() {
    if (nodes?.durationSyncBtn?.dataset) {
      nodes.durationSyncBtn.dataset.bulkEditSyncTouched = "true";
    }
    syncBulkEditFieldPills(nodes);
  }

  function handleTimeMapOptionsInteraction(event) {
    if (
      event?.type === "click" &&
      !event.target?.closest?.("button") &&
      !event.target?.closest?.("input")
    ) {
      return;
    }
    if (nodes?.timeMapMode) {
      nodes.timeMapMode.value = TIME_MAP_MODE_REPLACE;
    }
    updateTimeMapMode(nodes);
    syncBulkEditFieldPills(nodes);
  }

  addBulkEditFieldListener(cleanupFns, nodes?.timeMapMode, "change", handleTimeMapModeChange);
  addBulkEditFieldListener(cleanupFns, nodes?.deadlineInput, "input", handleDeadlineInputChange);
  addBulkEditFieldListener(cleanupFns, nodes?.deadlineInput, "change", handleDeadlineInputChange);
  addBulkEditFieldListener(cleanupFns, nodes?.deadlineClearBtn, "click", handleDeadlineClearClick);
  addBulkEditFieldListener(cleanupFns, nodes?.startFromInput, "input", handleStartFromInputChange);
  addBulkEditFieldListener(cleanupFns, nodes?.startFromInput, "change", handleStartFromInputChange);
  addBulkEditFieldListener(cleanupFns, nodes?.startFromClearBtn, "click", handleStartFromClearClick);
  addBulkEditFieldListener(cleanupFns, nodes?.timeMapOptions, "click", handleTimeMapOptionsInteraction);
  addBulkEditFieldListener(cleanupFns, nodes?.timeMapOptions, "change", handleTimeMapOptionsInteraction);
  cleanupFns.push(setupTaskDurationControls({
    durationInput: nodes?.durationInput,
    durationIncreaseBtn: nodes?.durationIncreaseBtn,
    durationDecreaseBtn: nodes?.durationDecreaseBtn,
    minBlockInput: nodes?.minBlockInput,
    minBlockIncreaseBtn: nodes?.minBlockIncreaseBtn,
    minBlockDecreaseBtn: nodes?.minBlockDecreaseBtn,
    syncButton: nodes?.durationSyncBtn,
    enforceMinBlockBound: false,
    allowBlank: true,
    onSyncToggle: handleDurationSyncToggle
  }));

  return () => {
    cleanupFns.forEach((cleanup) => cleanup());
  };
}

export function setupBulkEditPopoverListeners(nodes, options = {}) {
  const cleanupFns = [];
  const openDatePickerForInputFn = options.openDatePickerForInputFn || openDatePickerForInput;

  function handleBannerClick(event) {
    if (handleMoreTriggerClick(nodes, event)) {return;}
    if (handleTriggerClick(nodes, event)) {return;}
    const reminder = event.target?.closest?.("[data-bulk-edit-reminder-option]");
    if (reminder) {
      const offsetDays = reminder.dataset.bulkEditReminderOption;
      options.onReminderSelect?.(offsetDays === "custom" ? null : { offsetDays });
      return;
    }
    if (handleBulkEditDateQuickOptionClick(nodes, event, FIELD_DEFS, {
      openDatePickerForInput: openDatePickerForInputFn,
      onQuickSelect: () => {
        syncBulkEditFieldPills(nodes);
        closeBulkEditFieldPopovers(nodes);
      },
      onCustomSelect: () => {
        closeBulkEditFieldPopovers(nodes);
      }
    })) {return;}
    handleSelectOptionClick(nodes, event);
    syncBulkEditFieldPills(nodes);
  }

  function handleBannerInput() {
    syncBulkEditFieldPills(nodes);
  }

  function handleMoreFieldKeydown(event) {
    const key = event.target?.closest?.("[data-bulk-edit-popover]")?.dataset.bulkEditPopover;
    if (!MORE_FIELD_KEYS.has(key) || (key !== "reminder" && event.key !== "Escape")) {return;}
    const def = FIELD_DEFS.find((candidate) => candidate.key === key);
    handleDropdownKeydown(event, {
      trigger: getPopoverTrigger(nodes, def),
      options: getPopoverPanel(nodes, def)?.querySelectorAll?.("[data-bulk-edit-reminder-option]") || [],
      close: () => setBulkEditFieldPopoverOpen(nodes, def, false)
    });
  }

  function handleDocumentMouseDown(event) {
    if (shouldKeepPopoverOpen(event?.target)) {return;}
    closeBulkEditFieldPopovers(nodes);
  }

  nodes?.banner?.addEventListener?.("click", handleBannerClick);
  addBulkEditFieldListener(cleanupFns, nodes?.banner, "keydown", handleMoreFieldKeydown);
  nodes?.banner?.addEventListener?.("input", handleBannerInput);
  nodes?.banner?.addEventListener?.("change", handleBannerInput);
  document.addEventListener("mousedown", handleDocumentMouseDown);
  cleanupFns.push(() => nodes?.banner?.removeEventListener?.("click", handleBannerClick));
  cleanupFns.push(() => nodes?.banner?.removeEventListener?.("input", handleBannerInput));
  cleanupFns.push(() => nodes?.banner?.removeEventListener?.("change", handleBannerInput));
  cleanupFns.push(() => document.removeEventListener("mousedown", handleDocumentMouseDown));

  return () => {
    closeBulkEditFieldPopovers(nodes);
    cleanupFns.forEach((cleanup) => cleanup());
  };
}
