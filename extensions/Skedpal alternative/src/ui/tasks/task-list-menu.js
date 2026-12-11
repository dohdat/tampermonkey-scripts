import { syncTaskViewportRow } from "./task-viewport-rows.js";
import { mountTaskTitleActions, releaseInactiveTaskTitleActions } from "./task-title-actions.js";
import { state } from "../state/page-state.js";
import {
  caretDownIconSvg,
  caretRightIconSvg,
  TASK_ACTION_MENU_SHORTCUT_TEST_ATTRS,
  TASK_ACTION_MENU_FALLBACK_HEIGHT_PX,
  TASK_ACTION_MENU_FALLBACK_WIDTH_PX,
  TASK_ACTION_MENU_POINTER_OFFSET_PX,
  TASK_ACTION_MENU_TOGGLE_OFFSET_PX,
  TASK_ACTION_MENU_VIEWPORT_PADDING_PX,
  TASK_FLOATING_PANEL_ANIMATION_MS,
  TASK_NOTES_INTERACTION_SELECTOR,
  UI_TOOLTIP_DEFAULT_VIEWPORT_HEIGHT_PX,
  UI_TOOLTIP_DEFAULT_VIEWPORT_WIDTH_PX
} from "../constants.js";
import { mountTaskActionMenuItems } from "./task-card-actions-menu.js";
import {
  buildReminderEditMenuPanel,
  buildTaskDateMenuPanel,
  getReminderEditOptionLabel
} from "./task-action-menu-submenus.js";
import { resetTaskMenuMovePanelFilter } from "./task-menu-move-search.js";
import { selectSingleTask } from "./task-selection-utils.js";
import { getEditableTaskReminders } from "./task-reminders-helpers.js";
import { areAnimationsEnabled } from "../theme.js";

const TASK_ACTION_SUBMENU_OFFSET_PX = 6;
const reminderMenuToggles = new WeakMap();

function getTaskMenuOpenContainers(menu) {
  const containers = [
    menu?.closest?.(".task-actions-wrap") || null,
    menu?.closest?.(".title-hover-group") || null
  ].filter(Boolean);
  return [...new Set(containers)];
}

function setTaskMenuOpenState(menu, isOpen) {
  getTaskMenuOpenContainers(menu).forEach((container) => {
    container.classList?.toggle?.("task-actions-menu-open", isOpen);
  });
}

function resetTaskActionMenuPosition(menu) {
  if (!menu?.style) {return;}
  menu.style.position = "";
  menu.style.left = "";
  menu.style.top = "";
  menu.style.marginTop = "";
  menu.style.maxHeight = "";
  menu.style.overflowY = "";
}

function getTaskActionMenuSize(menu) {
  const rect = typeof menu?.getBoundingClientRect === "function"
    ? menu.getBoundingClientRect()
    : null;
  const width = rect?.width || menu?.offsetWidth || TASK_ACTION_MENU_FALLBACK_WIDTH_PX;
  const height = rect?.height || menu?.offsetHeight || TASK_ACTION_MENU_FALLBACK_HEIGHT_PX;
  return { width, height };
}

function getTaskActionMenuViewport() {
  const docEl = document?.documentElement || null;
  return {
    width: window?.innerWidth || docEl?.clientWidth || UI_TOOLTIP_DEFAULT_VIEWPORT_WIDTH_PX,
    height: window?.innerHeight || docEl?.clientHeight || UI_TOOLTIP_DEFAULT_VIEWPORT_HEIGHT_PX
  };
}

function clampTaskActionMenuCoordinate(value, size, viewportSize) {
  const min = TASK_ACTION_MENU_VIEWPORT_PADDING_PX;
  const max = Math.max(min, viewportSize - size - TASK_ACTION_MENU_VIEWPORT_PADDING_PX);
  return Math.min(Math.max(value, min), max);
}

function getTaskActionToggleRect(toggleBtn) {
  const rect = typeof toggleBtn?.getBoundingClientRect === "function"
    ? toggleBtn.getBoundingClientRect()
    : null;
  const left = rect?.left || 0;
  const top = rect?.top || 0;
  const width = rect?.width || toggleBtn?.offsetWidth || 0;
  const height = rect?.height || toggleBtn?.offsetHeight || 0;
  return {
    left,
    top,
    right: rect?.right || left + width,
    bottom: rect?.bottom || top + height,
    width,
    height
  };
}

function applyTaskActionMenuViewportBounds(menu, viewport) {
  const maxHeight = Math.max(
    TASK_ACTION_MENU_FALLBACK_HEIGHT_PX,
    viewport.height -
      TASK_ACTION_MENU_VIEWPORT_PADDING_PX -
      TASK_ACTION_MENU_VIEWPORT_PADDING_PX
  );
  menu.style.maxHeight = `${maxHeight}px`;
  menu.style.overflowY = "auto";
}

function getTaskActionMenuToggleTop(toggleRect, menuHeight, viewportHeight) {
  const belowTop = toggleRect.bottom + TASK_ACTION_MENU_TOGGLE_OFFSET_PX;
  const aboveTop = toggleRect.top - menuHeight - TASK_ACTION_MENU_TOGGLE_OFFSET_PX;
  const viewportBottom = viewportHeight - TASK_ACTION_MENU_VIEWPORT_PADDING_PX;
  const hasRoomBelow = belowTop + menuHeight <= viewportBottom;
  const hasRoomAbove = aboveTop >= TASK_ACTION_MENU_VIEWPORT_PADDING_PX;
  return !hasRoomBelow && hasRoomAbove ? aboveTop : belowTop;
}

function applyTaskActionMenuPosition(menu, position = null) {
  if (!menu) {return;}
  if (!position || !["pointer", "toggle"].includes(position.type)) {
    resetTaskActionMenuPosition(menu);
    return;
  }
  const { width, height } = getTaskActionMenuSize(menu);
  const viewport = getTaskActionMenuViewport();
  const toggleRect = position.type === "toggle"
    ? getTaskActionToggleRect(position.toggleBtn)
    : null;
  const rawLeft = toggleRect
    ? toggleRect.left
    : Number(position.x) + TASK_ACTION_MENU_POINTER_OFFSET_PX;
  const rawTop = toggleRect
    ? getTaskActionMenuToggleTop(toggleRect, height, viewport.height)
    : Number(position.y) + TASK_ACTION_MENU_POINTER_OFFSET_PX;
  menu.style.position = "fixed";
  menu.style.left = `${clampTaskActionMenuCoordinate(rawLeft, width, viewport.width)}px`;
  menu.style.top = `${clampTaskActionMenuCoordinate(rawTop, height, viewport.height)}px`;
  menu.style.marginTop = "0";
  applyTaskActionMenuViewportBounds(menu, viewport);
}

function getTaskActionSubmenuSize(panel) {
  const rect = typeof panel?.getBoundingClientRect === "function"
    ? panel.getBoundingClientRect()
    : null;
  return {
    width: rect?.width || panel?.offsetWidth || TASK_ACTION_MENU_FALLBACK_WIDTH_PX,
    height: rect?.height || panel?.offsetHeight || TASK_ACTION_MENU_FALLBACK_HEIGHT_PX
  };
}

function getParentTaskActionSubmenu(panel) {
  return panel.parentElement?.closest?.("[data-task-menu-panel]");
}

function positionTaskActionSubmenu(panel, toggleBtn) {
  if (!panel?.style || !toggleBtn) {return;}
  const viewport = getTaskActionMenuViewport();
  const panelSize = getTaskActionSubmenuSize(panel);
  const toggleRect = getTaskActionToggleRect(toggleBtn);
  const left = toggleRect.left - TASK_ACTION_SUBMENU_OFFSET_PX - panelSize.width;
  const right = toggleRect.right + TASK_ACTION_SUBMENU_OFFSET_PX;
  const prefersLeft = getParentTaskActionSubmenu(panel)?.dataset.taskMenuSide === "left";
  const openLeft = right + panelSize.width > viewport.width - TASK_ACTION_MENU_VIEWPORT_PADDING_PX ||
    (prefersLeft && left >= TASK_ACTION_MENU_VIEWPORT_PADDING_PX);
  const desiredLeft = openLeft ? left : right;
  const desiredTop = clampTaskActionMenuCoordinate(
    toggleRect.top,
    panelSize.height,
    viewport.height
  );
  panel.style.position = "fixed";
  panel.style.left = `${clampTaskActionMenuCoordinate(desiredLeft, panelSize.width, viewport.width)}px`;
  panel.style.right = "auto";
  panel.style.top = `${desiredTop}px`;
  panel.dataset.taskMenuSide = openLeft ? "left" : "right";
}

function focusTaskActionSubmenuSearchInput(panel) {
  const searchInput =
    panel?.querySelector?.('[data-test-skedpal="task-menu-move-search"]') || null;
  if (typeof searchInput?.focus !== "function") {return;}
  searchInput.focus();
}

function resolveTaskContextMenuTarget(event) {
  const taskCard = event?.target?.closest?.('[data-test-skedpal="task-card"]') || null;
  const taskId = taskCard?.dataset?.taskId || "";
  if (!taskId) {return null;}
  mountTaskTitleActions(taskCard);
  const menu = taskCard.querySelector?.(`[data-task-menu="${taskId}"]`) || null;
  const toggleBtn = taskCard.querySelector?.(`[data-task-menu-toggle="${taskId}"]`) || null;
  if (!menu || !toggleBtn) {return null;}
  return { taskId, menu, toggleBtn };
}

function cleanupTaskMenuListeners() {
  const cleanup = state.taskMenuCleanup;
  state.taskMenuCleanup = null;
  state.taskMenuOpenId = "";
  cleanup?.();
}

function setTaskActionSubmenuToggleState(toggleBtn, isOpen) {
  if (!toggleBtn) {return;}
  toggleBtn.setAttribute("aria-expanded", isOpen ? "true" : "false");
  toggleBtn.classList?.toggle?.("task-actions-submenu-toggle-open", isOpen);
  const caret = toggleBtn.querySelector?.("[data-task-menu-panel-caret]") || null;
  if (caret) {
    caret.innerHTML = isOpen ? caretDownIconSvg : caretRightIconSvg;
  }
}

function getTaskActionSubmenuToggle(menu, panelKey) {
  return menu.querySelector?.(`[data-task-menu-panel-toggle="${panelKey}"]`) || null;
}

export function closeTaskActionSubmenus(menu, exceptPanelKey = "") {
  if (!menu?.querySelectorAll) {return false;}
  const retainedPanel = exceptPanelKey ? menu.querySelector?.(`[data-task-menu-panel="${exceptPanelKey}"]`) : null;
  let closedAny = false;
  const panels = menu.querySelectorAll("[data-task-menu-panel]") || [];
  panels.forEach((panel) => {
    const shouldStayOpen = panel === retainedPanel || Boolean(retainedPanel && panel.contains(retainedPanel));
    const isOpen = !panel.classList.contains("hidden");
    panel.classList.toggle("hidden", !shouldStayOpen);
    const toggleBtn = getTaskActionSubmenuToggle(menu, panel.dataset.taskMenuPanel);
    setTaskActionSubmenuToggleState(toggleBtn, shouldStayOpen);
    if (shouldStayOpen && !isOpen) {
      resetTaskMenuMovePanelFilter(panel);
      positionTaskActionSubmenu(panel, toggleBtn);
    }
    if (isOpen && !shouldStayOpen) {
      closedAny = true;
    }
  });
  return closedAny;
}

function closeInnermostTaskActionSubmenu(menu) {
  const panels = Array.from(menu.querySelectorAll?.("[data-task-menu-panel]") || []);
  const panel = panels.findLast((entry) => !entry.classList.contains("hidden"));
  if (!panel) {return false;}
  closeTaskActionSubmenus(menu, getParentTaskActionSubmenu(panel)?.dataset.taskMenuPanel);
  getTaskActionSubmenuToggle(menu, panel.dataset.taskMenuPanel)?.focus?.({ preventScroll: true });
  return true;
}

function toggleTaskActionSubmenu(menu, panelKey) {
  if (!menu || !panelKey) {return false;}
  const panel = menu.querySelector?.(`[data-task-menu-panel="${panelKey}"]`) || null;
  const toggleBtn = getTaskActionSubmenuToggle(menu, panelKey);
  if (!panel || !toggleBtn) {return false;}
  const shouldOpen = panel.classList.contains("hidden");
  const retainedPanelKey = shouldOpen ? panelKey : getParentTaskActionSubmenu(panel)?.dataset.taskMenuPanel;
  closeTaskActionSubmenus(menu, retainedPanelKey);
  if (shouldOpen) {focusTaskActionSubmenuSearchInput(panel);}
  return true;
}

export function handleTaskMenuPanelToggle(action, btn) {
  const panelKey = action.taskMenuPanelToggleId || btn?.dataset?.taskMenuPanelToggle || "";
  if (!panelKey) {return false;}
  const menu = btn?.closest?.("[data-task-menu]") || null;
  if (!menu) {return false;}
  return toggleTaskActionSubmenu(menu, panelKey);
}

function getTaskMenuToggle(options) {
  return options.getToggle?.() || options.toggleBtn;
}

function getPriorityTaskMenuShortcut(menu, key) {
  const panel = menu.querySelector?.('[data-task-menu-panel="priority"]');
  if (!panel || panel.classList.contains("hidden")) {return null;}
  const button = panel.querySelector?.(`[aria-keyshortcuts="${key}"]`);
  return button?.disabled ? null : button;
}

function createTaskMenuHandlers(taskId, options = {}) {
  const scopedMenu = options.menu || null;
  function isEditableTarget(target) {
    if (!(target instanceof HTMLElement)) {return false;}
    if (target.isContentEditable) {return true;}
    if (target.closest(TASK_NOTES_INTERACTION_SELECTOR)) {return true;}
    const tag = target.tagName?.toLowerCase?.();
    return tag === "input" || tag === "textarea" || tag === "select";
  }

  function getMenuActionButton(menu, key, event) {
    if (event.ctrlKey || event.metaKey || event.altKey) {return null;}
    if (/^[1-5]$/u.test(key)) {
      return event.repeat ? null : getPriorityTaskMenuShortcut(menu, key);
    }
    const testAttr = TASK_ACTION_MENU_SHORTCUT_TEST_ATTRS[key];
    if (!testAttr) {return null;}
    return menu.querySelector?.(`[data-test-skedpal="${testAttr}"]`) || null;
  }

  function onTaskMenuPointerDown(event) {
    const menu = scopedMenu || document.querySelector?.(`[data-task-menu="${taskId}"]`);
    const toggleBtn =
      getTaskMenuToggle(options) || document.querySelector?.(`[data-task-menu-toggle="${taskId}"]`);
    const target = event.target;
    if (menu?.contains?.(target)) {return;}
    if (toggleBtn?.contains?.(target)) {return;}
    closeTaskActionMenus();
  }

  function onTaskMenuKeyDown(event) {
    if (isEditableTarget(event.target)) {return;}
    const key = event.key.toLowerCase();
    const menu = scopedMenu || document.querySelector?.(`[data-task-menu="${taskId}"]`);
    if (!menu || menu.classList.contains("hidden")) {return;}
    if (key === "escape") {
      if (closeInnermostTaskActionSubmenu(menu)) {
        event.preventDefault();
        return;
      }
      const toggleBtn = getTaskMenuToggle(options);
      closeTaskActionMenus();
      if (options.focusToggleOnEscape) {
        event.preventDefault();
        toggleBtn?.focus({ preventScroll: true });
      }
      return;
    }
    const actionButton = getMenuActionButton(menu, key, event);
    if (!actionButton) {return;}
    event.preventDefault();
    actionButton.click();
  }

  return { onTaskMenuPointerDown, onTaskMenuKeyDown };
}

function setupTaskMenuListeners(taskId, options = {}) {
  const { menu, releaseItems, onClose, focusToggleOnEscape = false } = options;
  const { onTaskMenuPointerDown, onTaskMenuKeyDown } = createTaskMenuHandlers(taskId, options);
  document.addEventListener("pointerdown", onTaskMenuPointerDown, true);
  document.addEventListener("keydown", onTaskMenuKeyDown, focusToggleOnEscape);
  const ownerDocument = menu.ownerDocument;
  const ownerWindow = ownerDocument?.defaultView;
  let observer;
  if (ownerDocument?.body && typeof ownerWindow?.MutationObserver === "function") {
    observer = new ownerWindow.MutationObserver(function onTaskMenuRemoved() {
      if (!menu.isConnected) {cleanupTaskMenuListeners();}
    });
    observer.observe(ownerDocument.body, { childList: true, subtree: true });
  }
  state.taskMenuCleanup = () => {
    document.removeEventListener("pointerdown", onTaskMenuPointerDown, true);
    document.removeEventListener("keydown", onTaskMenuKeyDown, focusToggleOnEscape);
    observer?.disconnect();
    closeTaskActionSubmenus(menu);
    menu.classList.add("hidden");
    resetTaskActionMenuPosition(menu);
    setTaskMenuOpenState(menu, false);
    const toggleBtn = getTaskMenuToggle(options);
    toggleBtn?.setAttribute("aria-expanded", "false");
    releaseItems?.();
    onClose?.(toggleBtn);
    const header = menu.closest?.('[data-test-skedpal="task-title-row"]');
    const card = header?.closest('[data-test-skedpal="task-card"]');
    queueMicrotask(() => {
      releaseInactiveTaskTitleActions(header);
      syncTaskViewportRow(card);
    });
  };
  state.taskMenuOpenId = taskId;
}

function resolveTaskMenuElements(taskId, options = {}) {
  const selector = `[data-task-menu="${taskId}"]`;
  let menu = options.menu || document.querySelector?.(selector);
  if (!menu) {
    const card = document.querySelector?.(`[data-test-skedpal="task-card"][data-task-id="${taskId}"]`);
    mountTaskTitleActions(card);
    menu = card?.querySelector?.(selector);
  }
  const toggleSelector = `[data-task-menu-toggle="${taskId}"]`;
  return {
    menu,
    toggleBtn: options.toggleBtn || menu?.parentElement?.querySelector?.(toggleSelector) ||
      document.querySelector?.(toggleSelector)
  };
}

export function openTaskActionMenu(taskId, options = {}) {
  if (!taskId) {return false;}
  const { menu, toggleBtn } = resolveTaskMenuElements(taskId, options);
  if (!menu) {return false;}
  closeTaskActionMenus();
  const releaseItems = mountTaskActionMenuItems(menu);
  closeTaskActionSubmenus(menu);
  menu.classList.remove("hidden");
  applyTaskActionMenuPosition(
    menu,
    options.position || (toggleBtn ? { type: "toggle", toggleBtn } : null)
  );
  setTaskMenuOpenState(menu, true);
  toggleBtn?.setAttribute("aria-expanded", "true");
  setupTaskMenuListeners(taskId, { ...options, menu, toggleBtn, releaseItems });
  return true;
}

function toggleTaskActionMenu(taskId, options = {}) {
  if (!taskId) {return false;}
  const { menu, toggleBtn } = resolveTaskMenuElements(taskId, options);
  if (!menu) {return false;}
  if (menu.classList.contains("hidden")) {
    return openTaskActionMenu(taskId, { ...options, menu, toggleBtn });
  }
  closeTaskActionMenus();
  return true;
}

export function handleTaskContextMenu(event) {
  if (state.bulkEditActive) {return false;}
  if (event?.target?.closest?.(TASK_NOTES_INTERACTION_SELECTOR)) {return false;}
  const target = resolveTaskContextMenuTarget(event);
  if (!target) {return false;}
  event.preventDefault?.();
  selectSingleTask(target.taskId);
  return openTaskActionMenu(target.taskId, {
    menu: target.menu,
    toggleBtn: target.toggleBtn,
    position: {
      type: "pointer",
      x: Number(event?.clientX) || 0,
      y: Number(event?.clientY) || 0
    }
  });
}

export function closeTaskActionMenus(exceptTaskId = "") {
  if (exceptTaskId && state.taskMenuOpenId === exceptTaskId) {return;}
  cleanupTaskMenuListeners();
}

function handleMenuToggleAction(action) {
  if (action.taskMenuToggleId === undefined) {return false;}
  toggleTaskActionMenu(action.taskMenuToggleId);
  return true;
}

function handleMenuToggleActionForButton(btn) {
  const taskId = btn?.dataset?.taskMenuToggle || "";
  if (!taskId) {return false;}
  const card = btn.closest?.('[data-test-skedpal="task-card"]');
  const scopedMenu = card?.querySelector?.(`[data-task-menu="${taskId}"]`) || null;
  if (scopedMenu) {
    toggleTaskActionMenu(taskId, { menu: scopedMenu, toggleBtn: btn });
    return true;
  }
  toggleTaskActionMenu(taskId);
  return true;
}

function openTaskDetailMenu(task, panelKey, btn, anchor) {
  const menu = panelKey === "remind" ? buildReminderEditMenuPanel(task) : buildTaskDateMenuPanel(task, panelKey);
  menu.setAttribute("role", "menu");
  menu.setAttribute("aria-label", btn.getAttribute("aria-label"));
  const options = menu.querySelectorAll("button");
  options.forEach((option) => option.setAttribute("role", "menuitem"));
  if (panelKey === "remind") {reminderMenuToggles.set(menu, btn);}
  anchor.appendChild(menu);
  openTaskActionMenu(task.id, {
    menu,
    toggleBtn: btn,
    focusToggleOnEscape: true,
    getToggle: () => reminderMenuToggles.get(menu),
    onClose: (toggle) => {
      reminderMenuToggles.delete(menu);
      menu.remove();
      if (toggle && !toggle.dataset.taskDetailMenu) {
        toggle.removeAttribute("aria-haspopup");
        toggle.removeAttribute("aria-expanded");
      }
    }
  });
  options[0]?.focus({ preventScroll: true });
  return true;
}

function handleTaskDetailMenuToggle(btn) {
  const { taskDetailMenu: panelKey, taskDetailMenuTaskId: taskId } = btn.dataset;
  const anchor = btn.closest("[data-task-detail-menu-anchor]");
  const task = state.tasksCache.find((entry) => entry.id === taskId);
  if (btn.disabled || !anchor || !task) {return false;}
  if (btn.getAttribute("aria-expanded") === "true") {
    closeTaskActionMenus();
    return true;
  }
  return openTaskDetailMenu(task, panelKey, btn, anchor);
}

function syncReminderEditMenuRows(menu, task, reminders) {
  const buttons = Array.from(menu.querySelectorAll("[data-edit-task-reminder-id]"));
  if (buttons.length === reminders.length && buttons.every((button, index) => {
    const label = button.querySelector('[data-test-skedpal="task-menu-edit-reminder-option-label"]');
    const reminder = reminders[index];
    return button.dataset.editTaskReminderId === reminder.id && label?.textContent === getReminderEditOptionLabel(reminder);
  })) {return;}
  const updatedMenu = buildReminderEditMenuPanel(task);
  updatedMenu.querySelectorAll("button").forEach((button) => button.setAttribute("role", "menuitem"));
  menu.replaceChildren(...updatedMenu.children);
}

function restoreReminderEditMenu(menu, scope, taskId, shouldFocus) {
  const task = state.tasksCache.find((entry) => entry.id === taskId);
  const reminders = getEditableTaskReminders(task);
  if (!reminders.length) {return false;}
  const card = Array.from(scope.querySelectorAll('[data-test-skedpal="task-card"]'))
    .find((entry) => entry.dataset.taskId === taskId);
  const anchor = card?.querySelector('[data-test-skedpal="task-detail-reminders"]');
  const pencil = anchor?.querySelector('[data-test-skedpal="task-reminder-edit"]');
  if (!pencil || pencil.disabled) {return false;}
  syncReminderEditMenuRows(menu, task, reminders);
  anchor.appendChild(menu);
  reminderMenuToggles.set(menu, pencil);
  pencil.setAttribute("aria-haspopup", "menu");
  pencil.setAttribute("aria-expanded", "true");
  if (shouldFocus) {menu.querySelector("button")?.focus({ preventScroll: true });}
  return true;
}

async function removeReminderMenuRow(row) {
  const allowMotion = typeof row.animate === "function" && areAnimationsEnabled() &&
    !globalThis.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
  if (allowMotion) {
    const height = row.getBoundingClientRect().height;
    row.inert = true;
    row.style.overflow = "hidden";
    const collapse = row.animate([
      { height: `${height}px`, opacity: 1 },
      { height: "0px", opacity: 0 }
    ], { duration: TASK_FLOATING_PANEL_ANIMATION_MS, easing: "ease-out", fill: "forwards" });
    await collapse.finished.catch(() => {});
    collapse.cancel();
  }
  row.remove();
}

export async function keepReminderEditMenuOpen(trigger, reload) {
  const menu = trigger?.closest?.('[data-test-skedpal="task-menu-edit-reminder-panel"]');
  const card = menu?.closest('[data-test-skedpal="task-card"]');
  const row = trigger?.closest?.('[data-test-skedpal="task-menu-edit-reminder-row"]');
  const ownerDocument = menu?.ownerDocument;
  const cleanup = state.taskMenuCleanup;
  if (!card || !row || !ownerDocument?.body || !cleanup || menu.classList.contains("hidden")) {return reload();}
  const scope = card.closest("#notification-center-panel, #global-search-results, .view") || ownerDocument;
  const { taskId } = card.dataset;
  const width = menu.getBoundingClientRect?.().width;
  if (width) {menu.style.width = `${width}px`;}
  const shouldFocus = menu.contains(ownerDocument.activeElement);
  // Keep the fixed menu mounted while the task refresh replaces its card.
  ownerDocument.body.appendChild(menu);
  const removal = removeReminderMenuRow(row);
  try {
    return await reload();
  } finally {
    await removal;
    if (state.taskMenuCleanup === cleanup && !restoreReminderEditMenu(menu, scope, taskId, shouldFocus)) {
      closeTaskActionMenus();
    }
  }
}

export function handleTaskMenuToggle(action, btn) {
  if (btn?.dataset?.taskDetailMenu) {return handleTaskDetailMenuToggle(btn);}
  if (btn?.dataset?.openTaskReminderPicker && btn.getAttribute("aria-expanded") === "true") {
    closeTaskActionMenus();
    return true;
  }
  if (action.taskMenuToggleId === undefined) {return false;}
  if (handleMenuToggleActionForButton(btn)) {return true;}
  return handleMenuToggleAction(action);
}
