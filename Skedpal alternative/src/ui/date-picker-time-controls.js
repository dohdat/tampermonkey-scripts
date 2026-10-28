import {
  buildHourQuickOptions,
  formatShortDateLabel,
  toDateInputValue,
  toDateTimeInputValue
} from "./date-picker-utils.js";
import {
  ONE,
  MINUTES_PER_HOUR,
  TWELVE,
  TWO
} from "../constants.js";

const TIME_STEP_HOUR = "hour";
const TIME_STEP_MERIDIEM = "meridiem";
const TIME_STEP_MINUTE = "minute";

function setNodeText(node, value) {
  if (!node) {return;}
  if (node.tagName === "INPUT") {
    node.value = value;
    return;
  }
  node.textContent = value;
}

function clearNode(node) {
  if (!node) {return;}
  if (node.replaceChildren) {
    node.replaceChildren();
    return;
  }
  while (node.firstChild) {
    node.removeChild(node.firstChild);
  }
}

function replaceNodeChildren(node, fragment) {
  if (!node) {return;}
  if (node.replaceChildren) {
    node.replaceChildren(fragment);
    return;
  }
  clearNode(node);
  node.appendChild(fragment);
}

function createFragment(node) {
  const doc = node?.ownerDocument || (typeof document !== "undefined" ? document : null);
  if (!doc?.createDocumentFragment) {return null;}
  return doc.createDocumentFragment();
}

function createTimeOption(option, selected = false) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "date-picker-quick-option";
  button.setAttribute("data-date-picker-time-quick", option.value);
  button.setAttribute("data-test-skedpal", "date-picker-time-option");
  button.setAttribute("aria-selected", selected ? "true" : "false");

  const label = document.createElement("span");
  label.className = "date-picker-quick-label";
  label.setAttribute("data-test-skedpal", "date-picker-quick-label");
  label.textContent = option.label;

  const meta = document.createElement("span");
  meta.className = "date-picker-quick-date";
  meta.setAttribute("data-test-skedpal", "date-picker-quick-date");
  meta.textContent = option.metaLabel || formatShortDateLabel(option.date);

  button.appendChild(label);
  button.appendChild(meta);
  return button;
}

function getDisplayHour(date) {
  return date.getHours() % TWELVE || TWELVE;
}

function getMeridiemLabel(date) {
  return date.getHours() >= TWELVE ? "PM" : "AM";
}

function padTimePart(value) {
  return `${value}`.padStart(TWO, "0");
}

function renderTimeSpinner(state, nodes) {
  if (!nodes.timeSpinner || !state.selectedDate) {return;}
  setNodeText(nodes.timeHour, padTimePart(getDisplayHour(state.selectedDate)));
  setNodeText(nodes.timeMinute, padTimePart(state.selectedDate.getMinutes()));
  setNodeText(nodes.timeMeridiem, getMeridiemLabel(state.selectedDate));
}

function shouldShowFromNowOptions(state) {
  const selectedDate = state.selectedDate;
  const now = state.timeQuickBaseDate || new Date();
  return Boolean(
    state.supportsTime &&
    state.timeEnabled &&
    selectedDate &&
    selectedDate.getFullYear() === now.getFullYear() &&
    selectedDate.getMonth() === now.getMonth() &&
    selectedDate.getDate() === now.getDate()
  );
}

export function renderTimeControls(state, nodes) {
  if (!nodes.timeSection || !nodes.timeQuick) {return;}
  const showFromNowOptions = shouldShowFromNowOptions(state);
  nodes.timeSection.classList.toggle("hidden", !state.supportsTime);
  nodes.timeSection.hidden = !state.supportsTime;
  nodes.timeToggle?.setAttribute("aria-checked", state.timeEnabled ? "true" : "false");
  nodes.timeCaption?.classList.toggle("hidden", !showFromNowOptions);
  nodes.timeCaption.hidden = !showFromNowOptions;
  nodes.timeQuick.classList.toggle("hidden", !showFromNowOptions);
  nodes.timeQuick.hidden = !showFromNowOptions;
  nodes.timeSpinner?.classList.toggle("hidden", !state.timeEnabled);
  if (nodes.timeSpinner) {nodes.timeSpinner.hidden = !state.timeEnabled;}
  renderTimeSpinner(state, nodes);
  if (!showFromNowOptions) {clearNode(nodes.timeQuick); return;}
  const fragment = createFragment(nodes.timeQuick);
  const options = buildHourQuickOptions(state.timeQuickBaseDate || new Date());
  clearNode(nodes.timeQuick);
  options.forEach((option) => {
    const selected = option.value === state.selectedValue;
    if (fragment) {fragment.appendChild(createTimeOption(option, selected)); return;}
    nodes.timeQuick.appendChild(createTimeOption(option, selected));
  });
  if (fragment) {replaceNodeChildren(nodes.timeQuick, fragment);}
}

export function stepDatePickerTime(state, part, direction) {
  if (!state.supportsTime || !state.selectedDate) {return null;}
  const date = new Date(state.selectedDate);
  if (part === TIME_STEP_HOUR) {
    date.setHours(date.getHours() + direction);
  } else if (part === TIME_STEP_MINUTE) {
    date.setMinutes(date.getMinutes() + (direction * ONE));
  } else if (part === TIME_STEP_MERIDIEM) {
    date.setHours(date.getHours() + TWELVE);
  } else {
    return null;
  }
  return date;
}

function getValidTimePartValue(part, value) {
  const numericValue = Number(value);
  if (!Number.isInteger(numericValue)) {return null;}
  if (part === TIME_STEP_HOUR && numericValue >= ONE && numericValue <= TWELVE) {
    return numericValue;
  }
  if (part === TIME_STEP_MINUTE && numericValue >= 0 && numericValue < MINUTES_PER_HOUR) {
    return numericValue;
  }
  return null;
}

export function setDatePickerTimePart(state, part, value) {
  if (!state.supportsTime || !state.selectedDate) {return null;}
  const numericValue = getValidTimePartValue(part, value);
  if (numericValue === null) {return null;}
  const date = new Date(state.selectedDate);
  if (part === TIME_STEP_HOUR) {
    const isPm = date.getHours() >= TWELVE;
    date.setHours((numericValue % TWELVE) + (isPm ? TWELVE : 0));
  } else {
    date.setMinutes(numericValue);
  }
  return date;
}

export function getTimeControlDateValue(state) {
  return state.timeEnabled ? toDateTimeInputValue(state.selectedDate) : toDateInputValue(state.selectedDate);
}
