import {
  completionHistoryIconSvg,
  duplicateIconSvg,
  editIconSvg,
  favoriteIconSvg,
  holdIconSvg,
  moreHorizontalIconSvg,
  plusIconSvg,
  reminderIconSvg,
  removeIconSvg,
  releaseHoldIconSvg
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

function buildTaskActionButton({ label, dataset, iconSvg, testAttr, color }) {
  const btn = document.createElement("button");
  btn.type = "button";
  Object.entries(dataset || {}).forEach(([key, value]) => {
    btn.dataset[key] = value;
  });
  btn.setAttribute("role", "menuitem");
  btn.className =
    "task-action-menu-item flex w-full items-center gap-2 rounded-lg border-slate-800 px-2 py-1 text-left text-xs text-slate-200 hover:border-lime-400";
  btn.setAttribute("data-skedpal-tooltip", label);
  btn.setAttribute("data-test-skedpal", testAttr);
  btn.innerHTML = `${iconSvg}<span>${label}</span>`;
  if (color) {
    btn.style.borderColor = color;
    btn.style.color = color;
  }
  return btn;
}

function buildTaskActionMenuDivider() {
  const divider = document.createElement("div");
  divider.className = "task-action-menu-divider my-1 border-t border-slate-700/80";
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
        label: "Duplicate (D)",
        dataset: { duplicateTask: task.id },
        iconSvg: duplicateIconSvg,
        testAttr: "task-menu-duplicate"
      }),
      buildTaskActionButton({
        taskId: task.id,
        label: "Remind me (R)",
        dataset: { remindTask: task.id },
        iconSvg: reminderIconSvg,
        testAttr: "task-menu-remind"
      })
    ]
  });
}

export function buildTaskActionsMenu(task) {
  const menu = document.createElement("div");
  menu.className =
    "task-actions-menu absolute left-0 top-full z-20 mt-2 hidden w-56 rounded-xl border-slate-800 bg-slate-950/90 p-2 text-xs text-slate-200 shadow-lg";
  menu.dataset.taskMenu = task.id;
  menu.id = `task-actions-menu-${task.id}`;
  menu.setAttribute("role", "menu");
  menu.setAttribute("data-test-skedpal", "task-actions-menu");
  [
    buildTaskActionButton({
      taskId: task.id,
      label: "Add subtask (A)",
      dataset: { addSubtask: task.id },
      iconSvg: plusIconSvg,
      testAttr: "task-menu-add-subtask"
    }),
    buildTaskActionButton({
      taskId: task.id,
      label: "Edit (E)",
      dataset: { edit: task.id },
      iconSvg: editIconSvg,
      testAttr: "task-menu-edit",
      color: themeColors.green500
    }),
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
      label: "Delete (X)",
      dataset: { delete: task.id },
      iconSvg: removeIconSvg,
      testAttr: "task-menu-delete",
      color: themeColors.red600
    })
  ].forEach((btn) => menu.appendChild(btn));
  return menu;
}
