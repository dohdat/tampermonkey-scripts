import { normalizeAvailabilityRules } from "../../core/scheduler/availability-utils.js";
import {
  TASK_AVAILABILITY_DEFAULT_END,
  TASK_AVAILABILITY_DEFAULT_START,
  dayOptions,
  domRefs,
  removeIconSvg
} from "../constants.js";

function getAvailabilityNodes() {
  return {
    enabled: domRefs.taskAvailabilityEnabled || document.getElementById("task-availability-enabled"),
    rowsWrap:
      domRefs.taskAvailabilityRulesWrap || document.getElementById("task-availability-rules-wrap"),
    rows:
      domRefs.taskAvailabilityRuleRows || document.getElementById("task-availability-rule-rows"),
    addBtn: domRefs.taskAvailabilityAddBtn || document.getElementById("task-availability-add")
  };
}

function createDayChip(ruleIndex, option, selectedDays) {
  const label = document.createElement("label");
  label.className =
    "inline-flex items-center gap-1 rounded-lg border border-slate-700 px-2 py-1 text-[11px] text-slate-200";
  label.setAttribute("data-test-skedpal", "task-availability-day-label");

  const input = document.createElement("input");
  input.type = "checkbox";
  input.value = String(option.value);
  input.checked = selectedDays.includes(option.value);
  input.className = "h-3 w-3 rounded border-slate-600 bg-slate-900 text-lime-400";
  input.dataset.availabilityDay = "true";
  input.setAttribute("data-test-skedpal", "task-availability-day-input");
  input.id = `task-availability-${ruleIndex}-day-${option.value}`;

  const text = document.createElement("span");
  text.textContent = option.label;
  text.setAttribute("data-test-skedpal", "task-availability-day-text");

  label.htmlFor = input.id;
  label.appendChild(input);
  label.appendChild(text);
  return label;
}

function createTimeInput(ruleIndex, field, value, labelText) {
  const label = document.createElement("label");
  label.className = "field min-w-[96px]";
  label.setAttribute("data-test-skedpal", `task-availability-${field}-field`);

  const text = document.createElement("span");
  text.className = "field-label";
  text.textContent = labelText;
  text.setAttribute("data-test-skedpal", `task-availability-${field}-label`);

  const input = document.createElement("input");
  input.type = "time";
  input.value = value;
  input.className = "field-input field-input--compact text-xs";
  input.dataset.availabilityTime = field;
  input.setAttribute("data-test-skedpal", `task-availability-${field}-input`);

  label.appendChild(text);
  label.appendChild(input);
  return label;
}

function createRemoveButton() {
  const button = document.createElement("button");
  button.type = "button";
  button.className =
    "inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-700 text-slate-300 hover:border-red-400 hover:text-red-200";
  button.dataset.availabilityRemove = "true";
  button.setAttribute("data-test-skedpal", "task-availability-remove");
  button.setAttribute("title", "Remove availability window");
  button.setAttribute("aria-label", "Remove availability window");
  button.innerHTML = removeIconSvg;
  return button;
}

function createAvailabilityRuleRow(rule = {}, index = 0) {
  const normalized = normalizeAvailabilityRules([rule])[0] || {
    days: Array.isArray(rule.days) ? rule.days : [],
    startTime: rule.startTime || TASK_AVAILABILITY_DEFAULT_START,
    endTime: rule.endTime || TASK_AVAILABILITY_DEFAULT_END
  };
  const row = document.createElement("div");
  row.className =
    "rounded-lg border border-slate-800 bg-slate-900/70 p-2";
  row.dataset.availabilityRuleRow = "true";
  row.setAttribute("data-test-skedpal", "task-availability-rule-row");

  const body = document.createElement("div");
  body.className = "flex flex-wrap items-end gap-2";
  body.setAttribute("data-test-skedpal", "task-availability-rule-body");

  const dayGroup = document.createElement("div");
  dayGroup.className = "flex min-w-[180px] flex-1 flex-wrap gap-1";
  dayGroup.setAttribute("data-test-skedpal", "task-availability-day-group");
  dayOptions.forEach((option) => {
    dayGroup.appendChild(createDayChip(index, option, normalized.days || []));
  });

  body.appendChild(dayGroup);
  body.appendChild(createTimeInput(index, "start", normalized.startTime, "Start"));
  body.appendChild(createTimeInput(index, "end", normalized.endTime, "End"));
  body.appendChild(createRemoveButton());
  row.appendChild(body);
  return row;
}

function setAvailabilityEnabled(enabled) {
  const { enabled: input, rowsWrap } = getAvailabilityNodes();
  if (input) {input.checked = Boolean(enabled);}
  rowsWrap?.classList.toggle("hidden", !enabled);
}

function ensureAtLeastOneRule() {
  const { rows } = getAvailabilityNodes();
  if (!rows || rows.querySelector("[data-availability-rule-row='true']")) {return;}
  rows.appendChild(
    createAvailabilityRuleRow({
      days: dayOptions.map((option) => option.value),
      startTime: TASK_AVAILABILITY_DEFAULT_START,
      endTime: TASK_AVAILABILITY_DEFAULT_END
    })
  );
}

export function renderTaskAvailabilityRules(rules = []) {
  const { rows } = getAvailabilityNodes();
  if (!rows) {return;}
  rows.innerHTML = "";
  const normalized = normalizeAvailabilityRules(rules);
  normalized.forEach((rule, index) => {
    rows.appendChild(createAvailabilityRuleRow(rule, index));
  });
  setAvailabilityEnabled(normalized.length > 0);
}

export function resetTaskAvailabilityRules() {
  renderTaskAvailabilityRules([]);
}

export function collectTaskAvailabilityRules() {
  const { enabled, rows } = getAvailabilityNodes();
  if (!enabled?.checked || !rows?.querySelectorAll) {return [];}
  return [...rows.querySelectorAll("[data-availability-rule-row='true']")].map((row) => {
    const days = [...row.querySelectorAll("[data-availability-day='true']:checked")]
      .map((input) => Number(input.value));
    return {
      days,
      startTime: row.querySelector("[data-availability-time='start']")?.value || "",
      endTime: row.querySelector("[data-availability-time='end']")?.value || ""
    };
  });
}

function handleTaskAvailabilityToggleChange() {
  const { enabled } = getAvailabilityNodes();
  setAvailabilityEnabled(Boolean(enabled?.checked));
  if (enabled?.checked) {
    ensureAtLeastOneRule();
  }
}

function handleTaskAvailabilityAddClick() {
  const { rows } = getAvailabilityNodes();
  if (!rows) {return;}
  rows.appendChild(
    createAvailabilityRuleRow({
      days: dayOptions.map((option) => option.value),
      startTime: TASK_AVAILABILITY_DEFAULT_START,
      endTime: TASK_AVAILABILITY_DEFAULT_END
    }, rows.children.length)
  );
  setAvailabilityEnabled(true);
}

function handleTaskAvailabilityRowsClick(event) {
  const button = event.target?.closest?.("[data-availability-remove='true']");
  if (!button) {return;}
  button.closest("[data-availability-rule-row='true']")?.remove();
  ensureAtLeastOneRule();
}

export function initTaskAvailabilityRules() {
  const { enabled, rows, addBtn } = getAvailabilityNodes();
  const cleanupFns = [];
  if (enabled) {
    enabled.addEventListener("change", handleTaskAvailabilityToggleChange);
    cleanupFns.push(() =>
      enabled.removeEventListener("change", handleTaskAvailabilityToggleChange)
    );
  }
  if (addBtn) {
    addBtn.addEventListener("click", handleTaskAvailabilityAddClick);
    cleanupFns.push(() => addBtn.removeEventListener("click", handleTaskAvailabilityAddClick));
  }
  if (rows) {
    rows.addEventListener("click", handleTaskAvailabilityRowsClick);
    cleanupFns.push(() => rows.removeEventListener("click", handleTaskAvailabilityRowsClick));
  }
  return () => cleanupFns.forEach((cleanup) => cleanup());
}
