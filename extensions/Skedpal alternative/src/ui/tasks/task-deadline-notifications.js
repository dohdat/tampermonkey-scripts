import {
  MS_PER_DAY,
  MS_PER_MINUTE,
  REMINDER_CADENCE_ONCE,
  TASK_DEADLINE_NOTIFICATION_DEFAULT_UNIT,
  TASK_DEADLINE_NOTIFICATION_DEFAULT_VALUE,
  TASK_DEADLINE_NOTIFICATION_SOURCE,
  TASK_DEADLINE_NOTIFICATION_UNIT_OPTIONS,
  closeIconSvg,
  domRefs,
  reminderIconSvg
} from "../constants.js";
import { parseLocalDateInput, uuid } from "../utils.js";

const DEADLINE_NOTIFICATION_ROW_SELECTOR =
  '[data-test-skedpal="task-deadline-notification-row"]';
const DEADLINE_NOTIFICATION_VALUE_SELECTOR =
  '[data-test-skedpal="task-deadline-notification-value"]';
const DEADLINE_NOTIFICATION_UNIT_SELECTOR =
  '[data-test-skedpal="task-deadline-notification-unit"]';
const DEADLINE_NOTIFICATION_REMOVE_SELECTOR =
  '[data-test-skedpal="task-deadline-notification-remove"]';
const DEADLINE_NOTIFICATION_STEPPER_SELECTOR =
  '[data-deadline-notification-step]';
const UNIT_OPTION_BY_VALUE = new Map(
  TASK_DEADLINE_NOTIFICATION_UNIT_OPTIONS.map((option) => [option.value, option])
);
const DEADLINE_NOTIFICATION_REF_IDS = Object.freeze({
  field: "task-deadline-notification-field",
  wrap: "task-deadline-notification-wrap",
  add: "task-deadline-notification-add"
});

function getDeadlineNotificationRefs() {
  return Object.fromEntries(
    Object.entries(DEADLINE_NOTIFICATION_REF_IDS).map(([key, id]) => [
      key,
      document.getElementById(id)
    ])
  );
}

function isHidden(element) {
  return Boolean(element?.classList?.contains("hidden"));
}

function normalizeDeadlineNotificationUnit(unit) {
  return UNIT_OPTION_BY_VALUE.has(unit) ? unit : TASK_DEADLINE_NOTIFICATION_DEFAULT_UNIT;
}

function normalizeDeadlineNotificationValue(value) {
  const number = Number(value);
  if (!Number.isFinite(number) || number <= 0) {
    return TASK_DEADLINE_NOTIFICATION_DEFAULT_VALUE;
  }
  return Math.max(1, Math.round(number));
}

function getDeadlineNotificationOffsetDays(value, unit) {
  const normalizedUnit = normalizeDeadlineNotificationUnit(unit);
  const option = UNIT_OPTION_BY_VALUE.get(normalizedUnit);
  return normalizeDeadlineNotificationValue(value) * option.minutes / (MS_PER_DAY / MS_PER_MINUTE);
}

function resolveSafeNow(now) {
  const date = now instanceof Date ? now : new Date(now);
  return Number.isNaN(date.getTime()) ? new Date() : date;
}

export function isDeadlineNotificationReminder(entry) {
  return entry?.source === TASK_DEADLINE_NOTIFICATION_SOURCE;
}

export function buildDeadlineNotificationReminder(deadline, notification = {}, now = new Date()) {
  const deadlineIso = parseLocalDateInput(deadline);
  if (!deadlineIso) {return null;}
  const deadlineDate = new Date(deadlineIso);
  const deadlineTime = deadlineDate.getTime();
  if (!Number.isFinite(deadlineTime)) {return null;}
  const value = normalizeDeadlineNotificationValue(notification.value);
  const unit = normalizeDeadlineNotificationUnit(notification.unit);
  const offsetDays = getDeadlineNotificationOffsetDays(value, unit);
  const safeNow = resolveSafeNow(now);
  return {
    id: uuid(),
    days: offsetDays,
    remindAt: new Date(deadlineTime - offsetDays * MS_PER_DAY).toISOString(),
    createdAt: safeNow.toISOString(),
    dismissedAt: "",
    cadence: REMINDER_CADENCE_ONCE,
    repeatMode: "",
    lastRemindedAt: "",
    source: TASK_DEADLINE_NOTIFICATION_SOURCE,
    deadline: deadlineIso,
    offsetValue: value,
    offsetUnit: unit
  };
}

export function resolveDeadlineNotificationReminders(
  baseReminders = [],
  values = {},
  now = new Date()
) {
  const notification = values.deadlineNotification;
  if (!notification || typeof notification.enabled !== "boolean") {
    return baseReminders;
  }
  const withoutDeadlineNotification = Array.isArray(baseReminders)
    ? baseReminders.filter((entry) => !isDeadlineNotificationReminder(entry))
    : [];
  if (!notification.enabled) {
    return withoutDeadlineNotification;
  }
  const notifications = Array.isArray(notification.notifications)
    ? notification.notifications
    : [notification];
  const deadlineNotifications = notifications
    .map((entry) => buildDeadlineNotificationReminder(values.deadline, entry, now))
    .filter(Boolean);
  if (!deadlineNotifications.length) {
    return withoutDeadlineNotification;
  }
  return [...withoutDeadlineNotification, ...deadlineNotifications];
}

function getDeadlineNotificationRows() {
  const { wrap } = getDeadlineNotificationRefs();
  return Array.from(wrap?.querySelectorAll?.(DEADLINE_NOTIFICATION_ROW_SELECTOR) || []);
}

function setTestAttribute(element, value) {
  element?.setAttribute?.("data-test-skedpal", value);
}

function setInnerIconTestAttributes(element, svgTestId, pathTestId) {
  const svg = element?.querySelector?.("svg");
  setTestAttribute(svg, svgTestId);
  const paths = Array.from(element?.querySelectorAll?.("path") || []);
  paths.forEach((path, index) =>
    setTestAttribute(path, `${pathTestId}-${index + 1}`)
  );
}

function buildDeadlineNotificationUnitSelect(unit) {
  const select = document.createElement("select");
  select.className = "field-input task-deadline-notification-unit";
  select.setAttribute("aria-label", "Deadline notification unit");
  setTestAttribute(select, "task-deadline-notification-unit");
  TASK_DEADLINE_NOTIFICATION_UNIT_OPTIONS.forEach((option) => {
    const unitOption = document.createElement("option");
    unitOption.value = option.value;
    unitOption.textContent = option.label;
    setTestAttribute(unitOption, `task-deadline-notification-unit-${option.value}`);
    select.appendChild(unitOption);
  });
  select.value = normalizeDeadlineNotificationUnit(unit);
  return select;
}

function buildDeadlineNotificationRow(notification = {}) {
  const row = document.createElement("div");
  row.className = "task-deadline-notification-row";
  setTestAttribute(row, "task-deadline-notification-row");

  const icon = document.createElement("span");
  icon.className = "text-slate-400";
  icon.setAttribute("aria-hidden", "true");
  icon.innerHTML = reminderIconSvg;
  setTestAttribute(icon, "task-deadline-notification-icon");
  setInnerIconTestAttributes(
    icon,
    "task-deadline-notification-icon-svg",
    "task-deadline-notification-icon-path"
  );

  const valueWrap = document.createElement("div");
  valueWrap.className = "field-input-wrap task-deadline-notification-value-wrap";
  setTestAttribute(valueWrap, "task-deadline-notification-value-wrap");

  const value = document.createElement("input");
  value.type = "number";
  value.min = "1";
  value.step = "1";
  value.value = String(normalizeDeadlineNotificationValue(notification.value));
  value.className = "field-input task-deadline-notification-value";
  value.setAttribute("aria-label", "Deadline notification amount");
  setTestAttribute(value, "task-deadline-notification-value");

  const stepper = document.createElement("div");
  stepper.className = "field-stepper";
  setTestAttribute(stepper, "task-deadline-notification-stepper");

  const increase = document.createElement("button");
  increase.type = "button";
  increase.className = "field-stepper-btn field-stepper-btn--up";
  increase.dataset.deadlineNotificationStep = "1";
  increase.setAttribute("aria-label", "Increase deadline notification amount");
  setTestAttribute(increase, "task-deadline-notification-increase");

  const decrease = document.createElement("button");
  decrease.type = "button";
  decrease.className = "field-stepper-btn field-stepper-btn--down";
  decrease.dataset.deadlineNotificationStep = "-1";
  decrease.setAttribute("aria-label", "Decrease deadline notification amount");
  setTestAttribute(decrease, "task-deadline-notification-decrease");

  stepper.appendChild(increase);
  stepper.appendChild(decrease);
  valueWrap.appendChild(value);
  valueWrap.appendChild(stepper);

  const unit = buildDeadlineNotificationUnitSelect(notification.unit);

  const remove = document.createElement("button");
  remove.type = "button";
  remove.className = "modal-close-btn";
  remove.setAttribute("aria-label", "Remove deadline notification");
  setTestAttribute(remove, "task-deadline-notification-remove");
  remove.innerHTML = `${closeIconSvg}<span class="sr-only">Remove deadline notification</span>`;
  remove.querySelector?.("svg")?.classList?.add("modal-close-icon");
  setInnerIconTestAttributes(
    remove,
    "task-deadline-notification-remove-icon",
    "task-deadline-notification-remove-icon-path"
  );
  setTestAttribute(
    remove.querySelector?.(".sr-only"),
    "task-deadline-notification-remove-label"
  );

  row.appendChild(icon);
  row.appendChild(valueWrap);
  row.appendChild(unit);
  row.appendChild(remove);
  return row;
}

function renderDeadlineNotificationRows(notifications = []) {
  const { wrap } = getDeadlineNotificationRefs();
  if (!wrap) {return [];}
  wrap.replaceChildren?.();
  if (!wrap.replaceChildren) {
    wrap.innerHTML = "";
  }
  notifications.forEach((notification) =>
    wrap.appendChild(buildDeadlineNotificationRow(notification))
  );
  return getDeadlineNotificationRows();
}

function hasDeadlineValue() {
  return Boolean((domRefs.taskDeadlineInput?.value || "").trim());
}

function isTaskDeadlineDatePickerOpen() {
  const modal = document.getElementById("date-picker-modal");
  return (
    modal?.dataset?.datePickerActiveInputId === "task-deadline" &&
    !modal.classList?.contains?.("hidden")
  );
}

function canEditDeadlineNotification() {
  return hasDeadlineValue() || isTaskDeadlineDatePickerOpen();
}

function getDefaultDeadlineNotification() {
  return {
    value: TASK_DEADLINE_NOTIFICATION_DEFAULT_VALUE,
    unit: TASK_DEADLINE_NOTIFICATION_DEFAULT_UNIT
  };
}

function ensureDefaultDeadlineNotificationRow() {
  if (!canEditDeadlineNotification() || getDeadlineNotificationRows().length > 0) {return null;}
  return showTaskDeadlineNotificationRow(getDefaultDeadlineNotification());
}

export function syncTaskDeadlineNotificationUi() {
  const refs = getDeadlineNotificationRefs();
  const hasDeadline = canEditDeadlineNotification();
  refs.field?.classList.toggle("hidden", !hasDeadline);
  refs.field?.setAttribute("aria-hidden", hasDeadline ? "false" : "true");
  if (!hasDeadline) {
    refs.wrap?.classList.add("hidden");
    refs.add?.classList.add("hidden");
    return;
  }
  const hasActiveNotifications = getDeadlineNotificationRows().length > 0;
  refs.wrap?.classList.toggle("hidden", !hasActiveNotifications);
  refs.add?.classList.remove("hidden");
}

export function resetTaskDeadlineNotificationUi() {
  const refs = getDeadlineNotificationRefs();
  renderDeadlineNotificationRows();
  refs.field?.classList.add("hidden");
  refs.wrap?.classList.add("hidden");
  refs.add?.classList.add("hidden");
}

export function showTaskDeadlineNotificationRow(notification = {}) {
  if (!canEditDeadlineNotification()) {
    syncTaskDeadlineNotificationUi();
    return null;
  }
  const refs = getDeadlineNotificationRefs();
  if (!refs.wrap) {return null;}
  const row = buildDeadlineNotificationRow(notification);
  refs.wrap.appendChild(row);
  refs.field?.classList.remove("hidden");
  refs.wrap?.classList.remove("hidden");
  refs.add?.classList.remove("hidden");
  return row;
}

export function hideTaskDeadlineNotificationRow() {
  renderDeadlineNotificationRows();
  syncTaskDeadlineNotificationUi();
}

export function populateTaskDeadlineNotification(reminders = [], options = {}) {
  const notifications = Array.isArray(reminders)
    ? reminders
      .filter((entry) => isDeadlineNotificationReminder(entry) && !entry.dismissedAt)
      .map((entry) => ({
        value: normalizeDeadlineNotificationValue(entry.offsetValue),
        unit: normalizeDeadlineNotificationUnit(entry.offsetUnit)
      }))
    : [];
  renderDeadlineNotificationRows(
    notifications.length || !options.ensureDefaultForDeadline
      ? notifications
      : [getDefaultDeadlineNotification()]
  );
  syncTaskDeadlineNotificationUi();
}

export function readTaskDeadlineNotificationState() {
  const refs = getDeadlineNotificationRefs();
  const notifications = getDeadlineNotificationRows()
    .map((row) => ({
      value: normalizeDeadlineNotificationValue(
        row.querySelector?.(DEADLINE_NOTIFICATION_VALUE_SELECTOR)?.value
      ),
      unit: normalizeDeadlineNotificationUnit(
        row.querySelector?.(DEADLINE_NOTIFICATION_UNIT_SELECTOR)?.value
      )
    }));
  const firstNotification = notifications[0] || getDefaultDeadlineNotification();
  const enabled =
    hasDeadlineValue() &&
    !isHidden(refs.field) &&
    !isHidden(refs.wrap) &&
    notifications.length > 0;
  return {
    enabled,
    value: firstNotification.value,
    unit: firstNotification.unit,
    notifications
  };
}

function handleDeadlineNotificationDeadlineInput() {
  ensureDefaultDeadlineNotificationRow();
  syncTaskDeadlineNotificationUi();
}

function handleDeadlineNotificationAddClick() {
  const row = showTaskDeadlineNotificationRow();
  row?.querySelector?.(DEADLINE_NOTIFICATION_VALUE_SELECTOR)?.focus?.();
}

function handleDeadlineNotificationListClick(event) {
  const stepButton = event.target?.closest?.(DEADLINE_NOTIFICATION_STEPPER_SELECTOR);
  if (stepButton) {
    const valueInput = stepButton
      .closest?.(DEADLINE_NOTIFICATION_ROW_SELECTOR)
      ?.querySelector?.(DEADLINE_NOTIFICATION_VALUE_SELECTOR);
    const direction = Number(stepButton.dataset.deadlineNotificationStep);
    const currentValue = normalizeDeadlineNotificationValue(valueInput?.value);
    if (valueInput && Number.isFinite(direction)) {
      valueInput.value = String(Math.max(1, currentValue + direction));
      valueInput.dispatchEvent?.(new Event("input", { bubbles: true }));
      valueInput.focus?.();
    }
    return;
  }
  const removeButton = event.target?.closest?.(DEADLINE_NOTIFICATION_REMOVE_SELECTOR);
  if (!removeButton) {return;}
  removeButton.closest?.(DEADLINE_NOTIFICATION_ROW_SELECTOR)?.remove?.();
  syncTaskDeadlineNotificationUi();
  getDeadlineNotificationRefs().add?.focus?.();
}

export function setupTaskDeadlineNotificationListeners(cleanupFns = []) {
  const {
    taskDeadlineInput
  } = domRefs;
  const { add, wrap } = getDeadlineNotificationRefs();
  if (taskDeadlineInput) {
    taskDeadlineInput.addEventListener("input", handleDeadlineNotificationDeadlineInput);
    taskDeadlineInput.addEventListener("change", handleDeadlineNotificationDeadlineInput);
    taskDeadlineInput.addEventListener("date-picker-open", handleDeadlineNotificationDeadlineInput);
    taskDeadlineInput.addEventListener("date-picker-close", handleDeadlineNotificationDeadlineInput);
    cleanupFns.push(() =>
      taskDeadlineInput.removeEventListener("input", handleDeadlineNotificationDeadlineInput)
    );
    cleanupFns.push(() =>
      taskDeadlineInput.removeEventListener("change", handleDeadlineNotificationDeadlineInput)
    );
    cleanupFns.push(() =>
      taskDeadlineInput.removeEventListener("date-picker-open", handleDeadlineNotificationDeadlineInput)
    );
    cleanupFns.push(() =>
      taskDeadlineInput.removeEventListener("date-picker-close", handleDeadlineNotificationDeadlineInput)
    );
  }
  if (add) {
    add.addEventListener("click", handleDeadlineNotificationAddClick);
    cleanupFns.push(() =>
      add.removeEventListener("click", handleDeadlineNotificationAddClick)
    );
  }
  if (wrap) {
    wrap.addEventListener("click", handleDeadlineNotificationListClick);
    cleanupFns.push(() =>
      wrap.removeEventListener(
        "click",
        handleDeadlineNotificationListClick
      )
    );
  }
  syncTaskDeadlineNotificationUi();
}
