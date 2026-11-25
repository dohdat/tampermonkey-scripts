import {
  ADD_TASK_GRAMMAR_DEFAULT_LABEL,
  TASK_ACTION_MENU_SHORTCUT_TEST_ATTRS,
  completionHistoryIconSvg,
  duplicateIconSvg,
  editIconSvg,
  favoriteIconSvg,
  holdIconSvg,
  moreHorizontalIconSvg,
  plusIconSvg,
  reminderIconSvg,
  removeIconSvg,
  releaseHoldIconSvg,
  sparklesIconSvg
} from "../constants.js";
import { state } from "../state/page-state.js";
import { themeColors } from "../theme.js";
import { getSchedulingHoldUntil, isSchedulingOnHold } from "../../core/scheduler/subsection-scheduling-utils.js";
import {
  buildCustomTaskMenuSubmenuItem,
  buildDurationTaskMenuItem,
  buildDueTaskMenuItem,
  buildMinDurationTaskMenuItem,
  buildMoveTaskMenuItem,
  buildPriorityTaskMenuItem,
  buildStartFromTaskMenuItem
} from "./task-action-menu-submenus.js";
import { isGrammarFixEnabled } from "./task-grammar-feature.js";

const taskActionMenus = new WeakMap();

export function buildMenuToggleButton(taskId, menuId) {
  const menuToggleBtn = document.createElement("button");
  menuToggleBtn.type = "button";
  menuToggleBtn.dataset.taskMenuToggle = taskId;
  menuToggleBtn.className = "title-icon-btn";
  menuToggleBtn.setAttribute("aria-label", "More actions");
  menuToggleBtn.setAttribute("aria-haspopup", "menu");
  menuToggleBtn.setAttribute("aria-expanded", "false");
  if (menuId) {
    menuToggleBtn.setAttribute("aria-controls", menuId);
  }
  menuToggleBtn.setAttribute("data-test-skedpal", "task-actions-menu-toggle");
  menuToggleBtn.innerHTML = moreHorizontalIconSvg;
  return menuToggleBtn;
}

function buildTaskActionButton({ label, dataset, iconSvg, testAttr, color, showShortcutHint = true }) {
  const btn = document.createElement("button");
  const shortcut = Object.keys(TASK_ACTION_MENU_SHORTCUT_TEST_ATTRS)
    .find((key) => TASK_ACTION_MENU_SHORTCUT_TEST_ATTRS[key] === testAttr)?.toUpperCase();
  const shortcutHint = showShortcutHint ? shortcut : "";
  btn.type = "button";
  Object.entries(dataset || {}).forEach(([key, value]) => {
    btn.dataset[key] = value;
  });
  btn.setAttribute("role", "menuitem");
  btn.className = "task-action-menu-item";
  btn.setAttribute("data-skedpal-tooltip", shortcutHint ? `${label} (${shortcutHint})` : label);
  btn.setAttribute("data-test-skedpal", testAttr);
  btn.innerHTML = `${iconSvg}<span data-test-skedpal="${testAttr}-label">${label}</span>`;
  if (shortcut) {
    btn.setAttribute("aria-keyshortcuts", shortcut);
  }
  if (shortcutHint) {
    const key = document.createElement("kbd");
    key.className = "task-action-menu-shortcut";
    key.setAttribute("aria-hidden", "true");
    key.setAttribute("data-test-skedpal", `${testAttr}-shortcut`);
    key.textContent = shortcutHint;
    btn.appendChild(key);
  }
  if (color) {btn.style.color = color;}
  return btn;
}

function buildTaskActionMenuDivider() {
  const divider = document.createElement("div");
  divider.className = "task-action-menu-divider";
  divider.setAttribute("aria-hidden", "true");
  divider.setAttribute("data-test-skedpal", "task-menu-delete-divider");
  return divider;
}

function buildTaskHoldMenuButton(task) {
  const holdUntil = getSchedulingHoldUntil(task);
  const isOnHold = isSchedulingOnHold(task);
  return buildTaskActionButton({
    taskId: task.id,
    label: isOnHold ? "Release hold" : "Put on hold",
    dataset: {
      setTaskHold: task.id,
      taskHoldActive: isOnHold ? "true" : "false",
      taskHoldUntil: holdUntil
    },
    iconSvg: isOnHold ? releaseHoldIconSvg : holdIconSvg,
    testAttr: "task-menu-hold",
    color: isOnHold ? themeColors.lime400 : null
  });
}

function buildTaskMoreMenuItem(task) {
  return buildCustomTaskMenuSubmenuItem({
    label: "More...",
    panelKey: "more",
    iconSvg: moreHorizontalIconSvg,
    testAttr: "task-menu-more",
    options: [
      buildTaskHoldMenuButton(task),
      buildTaskActionButton({
        taskId: task.id,
        label: "Completion history",
        dataset: { openCompletionModal: task.id },
        iconSvg: completionHistoryIconSvg,
        testAttr: "task-menu-completion-modal"
      }),
      buildTaskActionButton({
        taskId: task.id,
        label: "Duplicate",
        dataset: { duplicateTask: task.id },
        iconSvg: duplicateIconSvg,
        testAttr: "task-menu-duplicate"
      }),
      buildTaskActionButton({
        taskId: task.id,
        label: "Remind me",
        dataset: { remindTask: task.id },
        iconSvg: reminderIconSvg,
        testAttr: "task-menu-remind"
      })
    ]
  });
}

export function buildTaskActionsMenu(task) {
  const menu = document.createElement("div");
  menu.className = "task-actions-menu absolute left-0 top-full z-20 mt-2 hidden";
  menu.dataset.taskMenu = task.id;
  menu.id = `task-actions-menu-${task.id}`;
  menu.setAttribute("role", "menu");
  menu.setAttribute("data-test-skedpal", "task-actions-menu");
  taskActionMenus.set(menu, { task });
  return menu;
}

export function setTaskActionMenuExtraAction(menu, buildAction) {
  const menuData = taskActionMenus.get(menu);
  if (menuData) {menuData.buildExtraAction = buildAction;}
}

function buildTaskActionMenuItems(task) {
  return [
    buildTaskActionButton({
      taskId: task.id,
      label: "Add subtask",
      dataset: { addSubtask: task.id },
      iconSvg: plusIconSvg,
      testAttr: "task-menu-add-subtask"
    }),
    buildTaskActionButton({
      taskId: task.id,
      label: "Edit",
      dataset: { edit: task.id },
      iconSvg: editIconSvg,
      testAttr: "task-menu-edit"
    }),
    ...(isGrammarFixEnabled() ? [buildTaskActionButton({
      label: ADD_TASK_GRAMMAR_DEFAULT_LABEL,
      dataset: { fixTaskGrammar: task.id },
      iconSvg: sparklesIconSvg,
      testAttr: "task-menu-fix-grammar"
    })] : []),
    buildTaskActionButton({
      taskId: task.id,
      label: task.favorite ? "Remove favorite" : "Favorite",
      dataset: { favoriteTask: task.id },
      iconSvg: favoriteIconSvg,
      testAttr: "task-menu-favorite",
      color: task.favorite ? themeColors.lime400 : null
    }),
    ...buildPriorityTaskMenuItem(task),
    ...buildStartFromTaskMenuItem(task),
    ...buildDueTaskMenuItem(task),
    ...buildDurationTaskMenuItem(task),
    ...buildMinDurationTaskMenuItem(task),
    ...buildMoveTaskMenuItem(task, state.settingsCache),
    ...buildTaskMoreMenuItem(task),
    buildTaskActionMenuDivider(),
    buildTaskActionButton({
      taskId: task.id,
      label: "Delete",
      dataset: { delete: task.id },
      iconSvg: removeIconSvg,
      testAttr: "task-menu-delete",
      showShortcutHint: false
    })
  ];
}

export function mountTaskActionMenuItems(menu) {
  const menuData = taskActionMenus.get(menu);
  if (!menuData) {return undefined;}
  const items = buildTaskActionMenuItems(menuData.task);
  if (menuData.buildExtraAction) {items.push(menuData.buildExtraAction());}
  menu.replaceChildren(...items);
  return () => menu.replaceChildren();
}
