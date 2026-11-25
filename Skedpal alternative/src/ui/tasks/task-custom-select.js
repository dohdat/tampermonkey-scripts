let taskCustomSelectCleanup = null;
let taskCustomSelectNodes = [];
const TASK_CUSTOM_SELECT_QUERY = [
  ".task-modal__panel--task select.field-input:not(.sr-only)",
  ".subsection-modal__form select.field-input:not(.sr-only)",
  "#repeat-modal select.field-input:not(.sr-only)",
  "#settings select.field-input:not(.sr-only)"
].join(", ");

function getSelectedOption(select) {
  return select?.selectedOptions?.[0] || Array.from(select?.options || []).find((entry) => entry.value === select.value);
}

function appendOptionPreview(target, option) {
  const preview = option?.querySelector?.(".task-calendar-pattern-preview");
  if (preview) {target.appendChild(preview.cloneNode(true));}
}

function getSelectKey(select) {
  return select?.getAttribute?.("data-test-skedpal") || select?.id || "task-select";
}

function closeSelect(nodes) {
  if (nodes.usePopover && nodes.menu.matches(":popover-open")) {
    nodes.menu.hidePopover();
  }
  nodes.menu.classList.add("hidden");
  nodes.trigger.setAttribute("aria-expanded", "false");
}

function openSelect(nodes) {
  syncCustomSelect(nodes);
  nodes.menu.classList.remove("hidden");
  if (nodes.usePopover) {
    nodes.menu.showPopover();
  }
  nodes.trigger.setAttribute("aria-expanded", "true");
}

function setSelectOpen(nodes, isOpen) {
  if (isOpen) {
    openSelect(nodes);
    return;
  }
  closeSelect(nodes);
}

function buildOptionButton(nodes, option) {
  const button = document.createElement("button");
  const isSelected = option.value === nodes.select.value;
  button.type = "button";
  button.className = "task-custom-select__option priority-dropdown__option";
  button.disabled = Boolean(option.disabled);
  button.dataset.value = option.value || "";
  button.setAttribute("data-test-skedpal", `${nodes.key}-option`);
  button.setAttribute("role", "option");
  button.setAttribute("aria-selected", isSelected ? "true" : "false");
  button.textContent = option.textContent || "";
  appendOptionPreview(button, option);
  if (isSelected) {
    button.classList.add("priority-dropdown__option--active");
  }
  return button;
}

function buildCaretIcon(key) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
  svg.setAttribute("viewBox", "0 0 20 20");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("data-test-skedpal", `${key}-custom-caret-svg`);
  path.setAttribute("d", "m5 7 5 5 5-5");
  path.setAttribute("fill", "none");
  path.setAttribute("stroke", "currentColor");
  path.setAttribute("stroke-width", "1.6");
  path.setAttribute("stroke-linecap", "round");
  path.setAttribute("stroke-linejoin", "round");
  path.setAttribute("data-test-skedpal", `${key}-custom-caret-path`);
  svg.appendChild(path);
  return svg;
}

function syncCustomSelect(nodes) {
  const selectedOption = getSelectedOption(nodes.select);
  const valueLabel = selectedOption?.textContent?.trim() || "";
  nodes.triggerLabel.textContent = valueLabel;
  appendOptionPreview(nodes.triggerLabel, selectedOption);
  nodes.trigger.disabled = nodes.select.disabled;
  const accessibleName = nodes.select.getAttribute("aria-label");
  if (accessibleName) {
    nodes.trigger.setAttribute("aria-label", valueLabel ? `${accessibleName}, ${valueLabel}` : accessibleName);
  }
  nodes.menu.innerHTML = "";
  Array.from(nodes.select.options || []).forEach((option) => {
    if (option.hidden) {return;}
    nodes.menu.appendChild(buildOptionButton(nodes, option));
  });
}

function enhanceSelect(select) {
  const parent = select?.parentNode;
  if (!parent || select.dataset.taskCustomSelectEnhanced === "true") {return null;}
  const key = getSelectKey(select);
  const wrap = document.createElement("div");
  const trigger = document.createElement("button");
  const triggerLabel = document.createElement("span");
  const caret = document.createElement("span");
  const menu = document.createElement("div");
  const menuId = `${select.id || key}-custom-menu`;
  const usePopover = Boolean(select.closest?.("#repeat-modal")) &&
    typeof menu.showPopover === "function" &&
    globalThis.CSS?.supports("position-area", "block-end span-inline-end");

  wrap.className = "task-custom-select";
  wrap.setAttribute("data-test-skedpal", `${key}-custom-select`);
  trigger.type = "button";
  trigger.className = "task-custom-select__trigger field-input";
  trigger.setAttribute("data-test-skedpal", `${key}-custom-trigger`);
  trigger.setAttribute("aria-haspopup", "listbox");
  trigger.setAttribute("aria-expanded", "false");
  trigger.setAttribute("aria-controls", menuId);
  triggerLabel.className = "task-custom-select__label";
  triggerLabel.id = `${menuId}-value`;
  triggerLabel.setAttribute("data-test-skedpal", `${key}-custom-label`);
  const labelledBy = select.getAttribute("aria-labelledby");
  if (labelledBy) {
    trigger.setAttribute("aria-labelledby", `${labelledBy} ${triggerLabel.id}`);
  }
  caret.className = "priority-dropdown__caret task-custom-select__caret";
  caret.setAttribute("data-test-skedpal", `${key}-custom-caret`);
  caret.setAttribute("aria-hidden", "true");
  caret.appendChild(buildCaretIcon(key));
  menu.id = menuId;
  menu.className = "task-custom-select__menu priority-dropdown__menu hidden";
  menu.setAttribute("data-test-skedpal", `${key}-custom-menu`);
  menu.setAttribute("role", "listbox");
  if (usePopover) {
    menu.setAttribute("popover", "manual");
  }

  parent.insertBefore(wrap, select);
  wrap.appendChild(select);
  trigger.append(triggerLabel, caret);
  wrap.append(trigger, menu);
  select.classList.add("sr-only", "task-custom-select__native");
  select.dataset.taskCustomSelectEnhanced = "true";

  const nodes = { caret, key, menu, select, trigger, triggerLabel, usePopover, wrap };
  syncCustomSelect(nodes);
  return nodes;
}

function resolveNativeTaskSelects(root = document) {
  if (typeof root?.querySelectorAll !== "function") {return [];}
  return [...root.querySelectorAll(TASK_CUSTOM_SELECT_QUERY)];
}

function closeOtherSelects(nodesList, activeNodes = null) {
  nodesList.forEach((nodes) => {
    if (nodes === activeNodes) {return;}
    closeSelect(nodes);
  });
}

function setupCustomSelect(nodes) {
  function handleTriggerClick() {
    const isOpen = nodes.trigger.getAttribute("aria-expanded") === "true";
    closeOtherSelects(taskCustomSelectNodes, isOpen ? null : nodes);
    setSelectOpen(nodes, !isOpen);
  }

  function handleMenuClick(event) {
    const option = event.target?.closest?.(".task-custom-select__option");
    if (!option || option.disabled) {return;}
    nodes.select.value = option.dataset.value || "";
    nodes.select.dispatchEvent(new Event("change", { bubbles: true }));
    syncCustomSelect(nodes);
    closeSelect(nodes);
  }

  function handleSelectChange() {
    syncCustomSelect(nodes);
  }

  nodes.trigger.addEventListener("click", handleTriggerClick);
  nodes.menu.addEventListener("click", handleMenuClick);
  nodes.select.addEventListener("change", handleSelectChange);
  nodes.cleanup = () => {
    nodes.trigger.removeEventListener("click", handleTriggerClick);
    nodes.menu.removeEventListener("click", handleMenuClick);
    nodes.select.removeEventListener("change", handleSelectChange);
    closeSelect(nodes);
    nodes.select.classList.remove("sr-only", "task-custom-select__native");
    delete nodes.select.dataset.taskCustomSelectEnhanced;
    nodes.wrap.replaceWith(nodes.select);
  };
}

function addCustomSelects(root) {
  resolveNativeTaskSelects(root).forEach((select) => {
    const nodes = enhanceSelect(select);
    if (!nodes) {return;}
    setupCustomSelect(nodes);
    taskCustomSelectNodes.push(nodes);
  });
}

export function refreshTaskCustomSelects(root) {
  if (!taskCustomSelectCleanup) {return;}
  taskCustomSelectNodes = taskCustomSelectNodes.filter((nodes) => {
    if (nodes.select.isConnected) {return true;}
    nodes.cleanup();
    return false;
  });
  addCustomSelects(root);
}

export function initTaskCustomSelects() {
  if (taskCustomSelectCleanup) {return taskCustomSelectCleanup;}
  if (globalThis.CSS?.supports?.("appearance", "base-select")
    && globalThis.CSS.supports("selector(select::picker(select))")) {return () => {};}
  addCustomSelects();
  if (!taskCustomSelectNodes.length) {return () => {};}

  function handleDocumentClick(event) {
    taskCustomSelectNodes.forEach((nodes) => {
      if (nodes.wrap.contains(event.target)) {return;}
      closeSelect(nodes);
    });
  }

  function handleDocumentKeydown(event) {
    if (event.key !== "Escape") {return;}
    closeOtherSelects(taskCustomSelectNodes);
  }

  document.addEventListener("click", handleDocumentClick);
  document.addEventListener("keydown", handleDocumentKeydown);

  taskCustomSelectCleanup = () => {
    document.removeEventListener("click", handleDocumentClick);
    document.removeEventListener("keydown", handleDocumentKeydown);
    taskCustomSelectNodes.forEach((nodes) => nodes.cleanup());
    taskCustomSelectNodes = [];
    taskCustomSelectCleanup = null;
  };
  return taskCustomSelectCleanup;
}

export function syncTaskCustomSelects() {
  taskCustomSelectNodes.forEach((nodes) => syncCustomSelect(nodes));
}

export function closeTaskCustomSelectMenus() {
  closeOtherSelects(taskCustomSelectNodes);
}

export function cleanupTaskCustomSelects() {
  if (!taskCustomSelectCleanup) {return;}
  taskCustomSelectCleanup();
}
