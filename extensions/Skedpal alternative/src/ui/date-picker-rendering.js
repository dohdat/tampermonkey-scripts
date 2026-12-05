import { ENTER_KEY } from "../constants.js";
import {
  formatLongDateLabel,
  getMonthData,
  getMonthLabel,
  toDateInputValue
} from "./date-picker-utils.js";

export function setNodeText(node, value) {
  if (!node) {return;}
  node.textContent = value;
}

export function clearNode(node) {
  if (!node) {return;}
  if (node.replaceChildren) {
    node.replaceChildren();
    return;
  }
  while (node.firstChild) {
    node.removeChild(node.firstChild);
  }
}

export function replaceNodeChildren(node, fragment) {
  if (!node) {return;}
  if (node.replaceChildren) {
    node.replaceChildren(fragment);
    return;
  }
  clearNode(node);
  node.appendChild(fragment);
}

export function createFragment(node) {
  const doc = node?.ownerDocument || (typeof document !== "undefined" ? document : null);
  if (!doc?.createDocumentFragment) {return null;}
  return doc.createDocumentFragment();
}

function isSameDate(a, b) {
  if (!a || !b) {return false;}
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

function isSameDateValue(a, b) {
  if (!a || !b) {return false;}
  return isSameDate(a, b);
}

function createDayPlaceholder() {
  const placeholder = document.createElement("div");
  placeholder.className = "date-picker-day date-picker-day--empty";
  placeholder.setAttribute("data-test-skedpal", "date-picker-day-empty");
  placeholder.setAttribute("aria-hidden", "true");
  placeholder.setAttribute("role", "presentation");
  return placeholder;
}

function createDayButton(date, { selectedDate, today, excludedDate }) {
  const button = document.createElement("button");
  const isDisabled = isSameDateValue(date, excludedDate);
  button.type = "button";
  button.className = "date-picker-day";
  button.setAttribute("data-date-picker-day", toDateInputValue(date));
  button.setAttribute("data-test-skedpal", "date-picker-day");
  button.setAttribute("role", "gridcell");
  button.setAttribute("aria-label", formatLongDateLabel(date));
  button.textContent = `${date.getDate()}`;
  if (isDisabled) {
    button.disabled = true;
    button.classList.add("date-picker-day--disabled");
    button.setAttribute("aria-disabled", "true");
  }
  if (isSameDate(date, today)) {
    button.classList.add("date-picker-day--today");
    button.setAttribute("aria-current", "date");
  }
  if (isSameDate(date, selectedDate)) {
    button.classList.add("date-picker-day--selected");
    button.setAttribute("aria-selected", "true");
  } else {
    button.setAttribute("aria-selected", "false");
  }
  return button;
}

export function buildQuickPickMap(nodes) {
  return new Map([
    ["soon", nodes.quickSoon],
    ["month", nodes.quickMonth],
    ["later", nodes.quickLater]
  ]);
}

export function bindDatePickerYearInput(state, nodes) {
  const input = nodes.yearInput;
  if (!input) {return () => {};}
  function commitYear() {
    const previousYear = state.viewDate.getFullYear();
    if (!/^[1-9]\d{3}$/.test(input.value)) {
      input.value = String(previousYear);
      return;
    }
    const year = Number(input.value);
    if (year === previousYear) {return;}
    state.viewDate = new Date(year, state.viewDate.getMonth(), 1);
    renderCalendar(state, nodes);
  }
  function handleYearKeydown(event) {
    if (event.key !== ENTER_KEY || event.isComposing) {return;}
    event.preventDefault();
    commitYear();
  }
  function selectYear() {input.select();}
  input.addEventListener("change", commitYear);
  input.addEventListener("keydown", handleYearKeydown);
  input.addEventListener("focus", selectYear);
  return () => {
    input.removeEventListener("change", commitYear);
    input.removeEventListener("keydown", handleYearKeydown);
    input.removeEventListener("focus", selectYear);
  };
}

export function renderCalendar(state, nodes) {
  if (!nodes.grid || !nodes.monthLabel) {return;}
  const { year, monthIndex, daysInMonth, startWeekday } = getMonthData(state.viewDate);
  setNodeText(nodes.monthLabel, getMonthLabel(state.viewDate));
  setNodeText(nodes.monthName, state.viewDate.toLocaleDateString(undefined, { month: "long" }));
  if (nodes.yearInput) {nodes.yearInput.value = String(year);}
  const fragment = createFragment(nodes.grid);
  for (let i = 0; i < startWeekday; i += 1) {
    if (fragment) {
      fragment.appendChild(createDayPlaceholder());
    } else {
      nodes.grid.appendChild(createDayPlaceholder());
    }
  }
  const today = new Date();
  for (let day = 1; day <= daysInMonth; day += 1) {
    const date = new Date(year, monthIndex, day);
    if (fragment) {
      fragment.appendChild(createDayButton(date, { selectedDate: state.selectedDate, today, excludedDate: state.excludedDate }));
    } else {
      nodes.grid.appendChild(createDayButton(date, { selectedDate: state.selectedDate, today, excludedDate: state.excludedDate }));
    }
  }
  if (!fragment) {return;}
  replaceNodeChildren(nodes.grid, fragment);
}
