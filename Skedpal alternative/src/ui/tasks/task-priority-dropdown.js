import { priorityFlagFilledIconSvg } from "../constants.js";
import { handleDropdownKeydown, setDropdownOpen, setupAnchoredDropdown } from "../dropdown-menu.js";

const PRIORITY_META = {
  "5": { label: "P1 - highest priority", shortLabel: "P1", meta: "" },
  "4": { label: "P2 - high priority", shortLabel: "P2", meta: "" },
  "3": { label: "P3 - medium priority", shortLabel: "P3", meta: "" },
  "2": { label: "P4 - low priority", shortLabel: "P4", meta: "" },
  "1": { label: "P5 - lowest priority", shortLabel: "P5", meta: "" }
};

let taskPriorityDropdownCleanup = null;

function resolvePriorityDropdownFromWrap(wrap) {
  if (!wrap) {return null;}
  const trigger = wrap.querySelector(".priority-dropdown__trigger");
  const menu = wrap.querySelector(".priority-dropdown__menu");
  const select = wrap.querySelector("select.priority-select");
  if (!trigger || !menu || !select) {return null;}
  return { wrap, trigger, menu, select };
}

function resolvePriorityDropdowns() {
  if (typeof document?.querySelectorAll !== "function") {return [];}
  return [...document.querySelectorAll(".priority-dropdown")]
    .map((wrap) => resolvePriorityDropdownFromWrap(wrap))
    .filter(Boolean);
}

function setMenuOpen(nodes, open) {
  setDropdownOpen(nodes.menu, nodes.trigger, open);
}

function setOptionSelected(option, selected) {
  option.setAttribute("aria-selected", selected ? "true" : "false");
  option.classList.toggle("priority-dropdown__option--active", selected);
}

function updatePriorityIcon(icon) {
  if (!icon) {return;}
  icon.innerHTML = priorityFlagFilledIconSvg;
}

function normalizePriorityDropdownIcons(nodes) {
  updatePriorityIcon(nodes.trigger.querySelector(".priority-dropdown__icon"));
  const optionIcons = nodes.menu.querySelectorAll(".priority-dropdown__icon") || [];
  optionIcons.forEach((icon) => updatePriorityIcon(icon));
}

function updatePriorityTriggerContent(nodes, fallback, option) {
  const iconMarkup = option.querySelector(".priority-dropdown__icon")?.innerHTML || "";
  const meta = option.querySelector(".priority-dropdown__meta")?.textContent || fallback.meta;
  const triggerIcon = nodes.trigger.querySelector(".priority-dropdown__icon");
  const triggerLabel = nodes.trigger.querySelector(".priority-dropdown__label");
  const triggerMeta = nodes.trigger.querySelector(".priority-dropdown__meta");
  const triggerValue = nodes.trigger.querySelector(".priority-dropdown__value");
  if (triggerIcon) {triggerIcon.innerHTML = iconMarkup;}
  if (triggerLabel) {triggerLabel.textContent = fallback.shortLabel || fallback.label;}
  if (triggerMeta) {triggerMeta.textContent = meta;}
  if (triggerValue) {triggerValue.textContent = "";}
}

function updateTriggerFromValue(nodes, value) {
  const option = nodes.menu.querySelector(`[data-value="${value}"]`);
  if (!option) {return;}
  const fallback = PRIORITY_META[value] || PRIORITY_META["3"];
  updatePriorityTriggerContent(nodes, fallback, option);
  nodes.wrap.dataset.priority = value;
  const options = [...nodes.menu.querySelectorAll(".priority-dropdown__option")];
  options.forEach((opt) => {
    setOptionSelected(opt, opt.dataset.value === value);
  });
}

function closeOtherPriorityMenus(activeWrap = null) {
  resolvePriorityDropdowns().forEach((nodes) => {
    if (activeWrap && nodes.wrap === activeWrap) {return;}
    setMenuOpen(nodes, false);
  });
}

function handleTriggerClick(event) {
  const btn = event?.currentTarget;
  const wrap = btn?.closest?.(".priority-dropdown");
  if (!wrap) {return;}
  const nodes = resolvePriorityDropdownFromWrap(wrap);
  if (!nodes) {return;}
  const open = nodes.trigger.getAttribute("aria-expanded") === "true";
  closeOtherPriorityMenus(open ? null : wrap);
  setMenuOpen(nodes, !open);
}

function handleOptionClick(event) {
  const option = event?.currentTarget;
  const wrap = option?.closest?.(".priority-dropdown");
  if (!wrap) {return;}
  const nodes = resolvePriorityDropdownFromWrap(wrap);
  if (!nodes) {return;}
  const value = option.dataset.value || "";
  if (!value) {return;}
  nodes.select.value = value;
  nodes.select.dispatchEvent(new Event("change", { bubbles: true }));
  updateTriggerFromValue(nodes, value);
  setMenuOpen(nodes, false);
  nodes.trigger.focus?.({ preventScroll: true });
}

function handleSelectChange(event) {
  const select = event?.currentTarget;
  const wrap = select?.closest?.(".priority-dropdown");
  if (!wrap) {return;}
  const nodes = resolvePriorityDropdownFromWrap(wrap);
  if (!nodes) {return;}
  updateTriggerFromValue(nodes, select.value);
}

function handleDocumentClick(event) {
  resolvePriorityDropdowns().forEach((nodes) => {
    if (nodes.wrap.contains(event.target)) {return;}
    setMenuOpen(nodes, false);
  });
}

function handleDocumentKeydown(event) {
  if (event.key !== "Escape") {return;}
  closeOtherPriorityMenus();
}

function setupPriorityDropdown(nodes, cleanupFns) {
  nodes.wrap.dataset.priority = nodes.select.value || "3";
  normalizePriorityDropdownIcons(nodes);
  updateTriggerFromValue(nodes, nodes.select.value || "3");
  const options = [...nodes.menu.querySelectorAll(".priority-dropdown__option")];
  const cleanupPopover = setupAnchoredDropdown(nodes.menu);

  function handleMenuKeydown(event) {
    handleDropdownKeydown(event, { trigger: nodes.trigger, options, close: () => setMenuOpen(nodes, false) });
  }

  nodes.wrap.addEventListener("keydown", handleMenuKeydown);
  cleanupFns.push(() => {
    nodes.wrap.removeEventListener("keydown", handleMenuKeydown);
    setMenuOpen(nodes, false);
    cleanupPopover();
  });
  nodes.trigger.addEventListener("click", handleTriggerClick);
  cleanupFns.push(() => nodes.trigger.removeEventListener("click", handleTriggerClick));
  options.forEach((option) => {
    option.addEventListener("click", handleOptionClick);
    cleanupFns.push(() => option.removeEventListener("click", handleOptionClick));
  });
  nodes.select.addEventListener("change", handleSelectChange);
  cleanupFns.push(() => nodes.select.removeEventListener("change", handleSelectChange));
}

export function initTaskPriorityDropdown() {
  if (taskPriorityDropdownCleanup) {return taskPriorityDropdownCleanup;}
  const nodesList = resolvePriorityDropdowns();
  if (!nodesList.length) {return () => {};}
  const cleanupFns = [];
  nodesList.forEach((nodes) => setupPriorityDropdown(nodes, cleanupFns));
  document.addEventListener("click", handleDocumentClick);
  cleanupFns.push(() => document.removeEventListener("click", handleDocumentClick));
  document.addEventListener("keydown", handleDocumentKeydown);
  cleanupFns.push(() => document.removeEventListener("keydown", handleDocumentKeydown));
  function handlePageHide() {
    cleanupTaskPriorityDropdown();
  }
  window.addEventListener("pagehide", handlePageHide);
  cleanupFns.push(() => window.removeEventListener("pagehide", handlePageHide));
  taskPriorityDropdownCleanup = () => {
    cleanupFns.forEach((fn) => fn());
    cleanupFns.length = 0;
    taskPriorityDropdownCleanup = null;
  };
  return taskPriorityDropdownCleanup;
}

export function cleanupTaskPriorityDropdown() {
  if (!taskPriorityDropdownCleanup) {return;}
  taskPriorityDropdownCleanup();
}

export function getPriorityMeta(value) {
  return PRIORITY_META[value] || PRIORITY_META["3"];
}

export function getPriorityLabel(value) {
  return getPriorityMeta(value).label;
}

export function getPriorityShortLabel(value) {
  return getPriorityMeta(value).shortLabel || getPriorityMeta(value).label;
}
