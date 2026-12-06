import { ENTER_KEY, ESC_KEY, INDEX_NOT_FOUND } from "../constants.js";
import { setDropdownOpen, setupAnchoredDropdown } from "./dropdown-menu.js";
import { normalizeTaskSearchDropdownText } from "./tasks/task-search-dropdown-filter.js";

function buildOption(list, name, index) {
  const option = list.ownerDocument.createElement("div");
  option.id = `${list.id}-option-${index}`;
  option.className = "priority-dropdown__option";
  option.setAttribute("role", "option");
  option.setAttribute("aria-selected", "false");
  option.setAttribute("data-test-skedpal", "task-repeat-calendar-upcoming-option");
  option.textContent = name;
  return option;
}

function getNextOptionIndex(key, activeIndex, lastIndex) {
  if (key === "ArrowDown") {return Math.min(activeIndex + 1, lastIndex);}
  return activeIndex === INDEX_NOT_FOUND ? lastIndex : Math.max(0, activeIndex - 1);
}

function getUniqueEventNames(eventNames) {
  const names = new Map();
  for (const name of eventNames) {
    const key = normalizeTaskSearchDropdownText(name);
    if (key && !names.has(key)) {names.set(key, name);}
  }
  return [...names.values()];
}

function bindTitlePickerEvents({ input, list, clearButton }, picker) {
  function handleKeydown(event) {
    if (event.isComposing) {return;}
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      if (picker.moveActiveOption(event.key)) {event.preventDefault();}
      return;
    }
    if (!picker.isOpen()) {return;}
    if (event.key === ESC_KEY) {
      event.preventDefault();
      event.stopPropagation();
      picker.close();
    } else if (event.key === ENTER_KEY && picker.getActiveOption()) {
      event.preventDefault();
      event.stopPropagation();
      picker.select(picker.getActiveOption());
    }
  }

  function getClickedOption(event) {
    const option = event.target.closest?.('[role="option"]');
    return option && list.contains(option) ? option : null;
  }

  function keepInputFocused(event) {
    if (getClickedOption(event)) {event.preventDefault();}
  }

  function handleClick(event) {
    const option = getClickedOption(event);
    if (option) {picker.select(option);}
  }

  function clearTitle() {
    input.value = "";
    picker.handleInput();
    input.focus();
  }

  const handlers = [
    [input, "focus", picker.show], [input, "click", picker.show], [input, "blur", picker.close],
    [input, "input", picker.handleInput], [input, "keydown", handleKeydown],
    [list, "mousedown", keepInputFocused], [list, "click", handleClick],
    [clearButton, "click", clearTitle]
  ];
  handlers.forEach(([node, event, handler]) => node.addEventListener(event, handler));
  return () => handlers.forEach(([node, event, handler]) => node.removeEventListener(event, handler));
}

export function registerCalendarTitlePicker({ input, clearButton, menu, list, status, getSuggestions, onTitleChange }) {
  const cleanupPopover = setupAnchoredDropdown(menu);
  let open = false, activeIndex = INDEX_NOT_FOUND;

  function setActiveOption(index) {
    const previous = list.children[activeIndex];
    previous?.setAttribute("aria-selected", "false");
    previous?.classList.remove("priority-dropdown__option--active");
    activeIndex = index;
    const option = list.children[index];
    if (!option) {input.removeAttribute("aria-activedescendant"); return;}
    option.setAttribute("aria-selected", "true");
    option.classList.add("priority-dropdown__option--active");
    input.setAttribute("aria-activedescendant", option.id);
    option.scrollIntoView?.({ block: "nearest" });
  }

  function render() {
    if (!open) {return;}
    const { eventNames, message } = getSuggestions(input.value.trim());
    setActiveOption(INDEX_NOT_FOUND);
    list.replaceChildren(...getUniqueEventNames(eventNames).map((name, index) => buildOption(list, name, index)));
    status.textContent = message;
    status.classList.toggle("hidden", !message);
  }

  function show() {
    if (open) {return;}
    open = true;
    render();
    setDropdownOpen(menu, input, true);
  }

  function close() {
    if (!open) {return;}
    open = false;
    setActiveOption(INDEX_NOT_FOUND);
    setDropdownOpen(menu, input, false);
  }

  function select(option) {
    input.value = option.textContent;
    close();
    onTitleChange();
  }

  function handleInput() {
    if (open) {render();}
    else {show();}
    onTitleChange();
  }

  function moveActiveOption(key) {
    show();
    if (!list.children.length) {return false;}
    setActiveOption(getNextOptionIndex(key, activeIndex, list.children.length - 1));
    return true;
  }

  const cleanupEvents = bindTitlePickerEvents({ input, list, clearButton }, {
    show, close, handleInput, select, moveActiveOption,
    getActiveOption: () => list.children[activeIndex], isOpen: () => open
  });

  return {
    refresh: render,
    close,
    cleanup() {
      cleanupEvents();
      close();
      cleanupPopover();
    }
  };
}
