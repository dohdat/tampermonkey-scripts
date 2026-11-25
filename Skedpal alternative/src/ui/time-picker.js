import { HOURS_PER_DAY, MINUTES_PER_HOUR, TWELVE, TWO } from "../constants.js";
import { TIME_MAP_MINUTES_IN_DAY, TIME_PICKER_STEP_MINUTES, clockIconSvg } from "./constants.js";
import { handleDropdownKeydown, setDropdownOpen, setupAnchoredDropdown } from "./dropdown-menu.js";
import { buildIconButton } from "./icon-button.js";

export function formatTimePickerValue(minutes) {
  if (minutes === TIME_MAP_MINUTES_IN_DAY) {return "24:00";}
  const hour = Math.floor(minutes / MINUTES_PER_HOUR);
  const minute = String(minutes % MINUTES_PER_HOUR).padStart(TWO, "0");
  return `${hour % TWELVE || TWELVE}:${minute} ${hour < TWELVE ? "AM" : "PM"}`;
}

export function parseTimePickerValue(value, allowEndOfDay = false) {
  const text = String(value).trim();
  if (allowEndOfDay && text === "24:00") {return TIME_MAP_MINUTES_IN_DAY;}
  const match = text.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)?$/i);
  if (!match) {return null;}
  const [, hourText, minuteText, period] = match;
  const hour = Number(hourText);
  const minute = Number(minuteText);
  if (minute >= MINUTES_PER_HOUR || hour >= HOURS_PER_DAY) {return null;}
  if (!period) {return hour * MINUTES_PER_HOUR + minute;}
  if (hour < 1 || hour > TWELVE) {return null;}
  const offset = period.toUpperCase() === "PM" ? TWELVE : 0;
  return (hour % TWELVE + offset) * MINUTES_PER_HOUR + minute;
}

function buildTimeOption(minutes, selectedMinutes, testId) {
  const option = document.createElement("button");
  option.type = "button";
  option.tabIndex = -1;
  option.className = "priority-dropdown__option task-custom-select__option";
  option.textContent = formatTimePickerValue(minutes);
  option.setAttribute("data-test-skedpal", `${testId}-option`);
  option.setAttribute("role", "option");
  option.setAttribute("aria-selected", String(minutes === selectedMinutes));
  option.classList.toggle("priority-dropdown__option--active", minutes === selectedMinutes);
  return option;
}

function renderTimeOptions(menu, selectedMinutes, testId, allowEndOfDay) {
  const fragment = document.createDocumentFragment();
  const lastMinute = allowEndOfDay ? TIME_MAP_MINUTES_IN_DAY : TIME_MAP_MINUTES_IN_DAY - TIME_PICKER_STEP_MINUTES;
  let currentOption = null;
  for (let minutes = 0; minutes <= lastMinute; minutes += TIME_PICKER_STEP_MINUTES) {
    const option = buildTimeOption(minutes, selectedMinutes, testId);
    fragment.appendChild(option);
    if (minutes <= (selectedMinutes ?? 0)) {currentOption = option;}
  }
  menu.replaceChildren(fragment);
  return currentOption;
}

export function setupTimePicker(input, menu, { label, testId, allowEndOfDay = false }) {
  const picker = input?.parentElement;
  if (!picker || !menu) {return null;}
  const trigger = buildIconButton({
    label,
    iconSvg: clockIconSvg,
    className: "title-icon-btn time-picker__trigger",
    testId: `${testId}-trigger`,
    iconTestId: `${testId}-trigger-icon`,
    labelTestId: `${testId}-trigger-label`
  });
  trigger.setAttribute("aria-haspopup", "listbox");
  trigger.setAttribute("aria-controls", menu.id);
  trigger.setAttribute("aria-expanded", "false");
  picker.insertBefore(trigger, menu);
  const cleanupPopover = setupAnchoredDropdown(menu);

  function isOpen() { return trigger.getAttribute("aria-expanded") === "true"; }
  function close() {
    if (!isOpen()) {return;}
    setDropdownOpen(menu, trigger, false);
    menu.replaceChildren();
  }

  function open() {
    const currentOption = renderTimeOptions(menu, parseTimePickerValue(input.value, allowEndOfDay), testId, allowEndOfDay);
    setDropdownOpen(menu, trigger, true);
    currentOption.focus();
  }

  function onTriggerClick() {
    if (isOpen()) {close(); return;}
    open();
  }

  function onOptionClick(event) {
    const option = event.target.closest('[role="option"]');
    if (!option) {return;}
    input.value = option.textContent;
    input.dispatchEvent(new Event("change", { bubbles: true }));
    close();
    trigger.focus({ preventScroll: true });
  }

  function onKeydown(event) {
    if (isOpen()) {
      handleDropdownKeydown(event, { trigger, options: menu.children, close });
    } else if (event.key === "ArrowDown") {
      event.preventDefault();
      open();
    }
  }

  function onFocusOut(event) {
    if (!picker.contains(event.relatedTarget)) {close();}
  }

  function onTimeChange() {
    const minutes = parseTimePickerValue(input.value, allowEndOfDay);
    if (minutes !== null) {input.value = formatTimePickerValue(minutes);}
  }

  trigger.addEventListener("click", onTriggerClick);
  menu.addEventListener("click", onOptionClick);
  picker.addEventListener("keydown", onKeydown);
  picker.addEventListener("focusout", onFocusOut);
  input.addEventListener("change", onTimeChange);
  function cleanup() {
    close();
    cleanupPopover();
    trigger.removeEventListener("click", onTriggerClick);
    menu.removeEventListener("click", onOptionClick);
    picker.removeEventListener("keydown", onKeydown);
    picker.removeEventListener("focusout", onFocusOut);
    input.removeEventListener("change", onTimeChange);
    trigger.remove();
  }

  return { close, cleanup };
}
