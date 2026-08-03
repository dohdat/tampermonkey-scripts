import {
  caretDownIconSvg,
  caretRightIconSvg,
  checkboxCheckedIconSvg,
  checkboxIconSvg,
  completionHistoryIconSvg,
  duplicateIconSvg,
  editIconSvg,
  favoriteIconSvg,
  holdIconSvg,
  moreHorizontalIconSvg,
  noteIconSvg,
  openInNewTabIconSvg,
  paperclipIconSvg,
  plusIconSvg,
  reminderIconSvg,
  removeIconSvg,
  releaseHoldIconSvg,
  TASK_CHILD_INDENT_PX,
  TASK_CHILD_SPLIT_INDENT_PX
} from "../constants.js";
import { isStartFromNotToday } from "../utils.js";
import { formatDurationShort } from "../duration-utils.js";
import { themeColors } from "../theme.js";
import { getRepeatStreak } from "../../core/scheduler/repeat-streaks.js";
import { hasTaskNotesContent } from "./task-notes.js";
import { getOverdueReminders } from "./task-reminders.js";
import { applyTaskBackgroundStyle } from "./task-card-styles.js";
import { prependTaskChild } from "./task-card-dom.js";
import { buildTaskDragHandle } from "./task-card-drag-handle.js";
import { formatTaskOnHoldLabel, getTaskOnHoldReleaseOptions } from "./task-card-hold.js";
import { getTaskLinks } from "./task-links.js";
import {
  buildRepeatStreakBadge,
  buildSummaryIconFlags,
  buildTaskDueReminderBadge,
  buildTaskMissedBadge,
  buildTaskSummaryRow
} from "./task-card-summary.js";
import { appendTaskDetailsToSurface } from "./task-card-details-panel.js";
import { applyCompletedTaskVisualState } from "./task-completion-feedback.js";
import {
  buildTaskTitleModifiedTimeMapIcon,
  buildTaskTitleText
} from "./task-title-elements.js";
import { state } from "../state/page-state.js";
import {
  buildCustomTaskMenuSubmenuItem,
  buildDurationTaskMenuItem,
  buildDueTaskMenuItem,
  buildMinDurationTaskMenuItem,
  buildMoveTaskMenuItem,
  buildPriorityTaskMenuItem,
  buildStartFromTaskMenuItem
} from "./task-action-menu-submenus.js";
import {
  getSchedulingHoldUntil,
  isSchedulingOnHold
} from "../../core/scheduler/subsection-scheduling-utils.js";

function escapeHtmlAttribute(value) {
  return String(value || "")
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function buildTitleMarkup(task) {
  const links = getTaskLinks(task);
  const primaryLink = links[0] || "";
  if (!primaryLink) {
    return task.title;
  }
  const extraLinkMarkup = links.slice(1).map((link, index) => {
    const linkIndex = index + 1;
    const tooltipText = `Open ${link} in new tab`;
    const safeLink = escapeHtmlAttribute(link);
    const safeTooltipText = escapeHtmlAttribute(tooltipText);
    return `<a href="${safeLink}" target="_blank" rel="noopener noreferrer" data-task-title-open-link="true" data-test-skedpal="task-link-open-${linkIndex}" data-skedpal-tooltip="${safeTooltipText}" aria-label="${safeTooltipText}" class="task-title-extra-link">
            <span data-test-skedpal="task-title-extra-link-icon-${linkIndex}" aria-hidden="true" class="open-in-new-tab-icon inline-flex shrink-0 items-center">${openInNewTabIconSvg}</span>
          </a>`;
  }).join("");
  const safePrimaryLink = escapeHtmlAttribute(primaryLink);
  const hasMultipleLinks = links.length > 1;
  const primaryTooltipText = hasMultipleLinks
    ? escapeHtmlAttribute(`Open ${primaryLink} in new tab`)
    : "";
  const primaryTooltipAttrs = primaryTooltipText
    ? ` aria-label="${primaryTooltipText}"`
    : "";
  const primaryIconTooltipAttrs = primaryTooltipText
    ? ` data-skedpal-tooltip="${primaryTooltipText}"`
    : "";
  return `<span data-test-skedpal="task-title-link-set" class="task-title-link-set">
          <a href="${safePrimaryLink}" target="_blank" rel="noopener noreferrer" data-test-skedpal="task-title-link"${primaryTooltipAttrs} class="task-title-link inline-flex items-center gap-2 text-lime-300 hover:text-lime-200 underline decoration-lime-400">
            <span data-test-skedpal="task-title-link-text" class="task-title-link-text">${task.title}</span>
            <span data-test-skedpal="task-title-link-icon"${primaryIconTooltipAttrs} aria-hidden="true" class="open-in-new-tab-icon inline-flex shrink-0 items-center">${openInNewTabIconSvg}</span>
          </a>
          ${extraLinkMarkup}
        </span>`;
}
function applyTaskCardBaseStyles(taskCard, task, depth, options = {}) {
  const dataTest = options.dataTest || "task-card";
  taskCard.className = "task-card-shell";
  taskCard.setAttribute("data-test-skedpal", dataTest);
  taskCard.dataset.taskId = task.id;
  taskCard.dataset.sectionId = task.section || "";
  taskCard.dataset.subsectionId = task.subsection || "";
  taskCard.tabIndex = 0;
  taskCard.style.minHeight = "fit-content";
  if (depth > 0) {
    const indentPx = state.tasksCalendarSplit ? TASK_CHILD_SPLIT_INDENT_PX : TASK_CHILD_INDENT_PX;
    taskCard.style.marginLeft = `${depth * indentPx}px`;
  }
}

function buildTaskCardSurface(task, depth, timeMapById) {
  const taskCardSurface = document.createElement("div");
  taskCardSurface.className = "task-card-surface rounded-2xl border-slate-800 bg-slate-900/70 shadow";
  taskCardSurface.setAttribute("data-test-skedpal", "task-card-surface");
  taskCardSurface.style.padding = "2px";
  if (depth > 0) {
    taskCardSurface.style.borderStyle = "dashed";
  }
  applyTaskBackgroundStyle(taskCardSurface, task, timeMapById);
  return taskCardSurface;
}
function buildTaskCollapseButton(task, isCollapsed) {
  const tooltipText = isCollapsed ? "Expand subtasks" : "Collapse subtasks";
  const collapseTaskBtn = document.createElement("button");
  collapseTaskBtn.type = "button";
  collapseTaskBtn.dataset.toggleTaskCollapse = task.id;
  collapseTaskBtn.className = "title-icon-btn task-collapse-btn";
  collapseTaskBtn.setAttribute("data-skedpal-tooltip", tooltipText);
  collapseTaskBtn.setAttribute("aria-label", tooltipText);
  collapseTaskBtn.setAttribute("aria-expanded", isCollapsed ? "false" : "true");
  collapseTaskBtn.setAttribute("data-test-skedpal", "task-collapse-btn");
  collapseTaskBtn.innerHTML = isCollapsed ? caretRightIconSvg : caretDownIconSvg;
  return collapseTaskBtn;
}

function buildTaskCompleteIcon(testId, iconSvg, extraClass = "") {
  const icon = document.createElement("span");
  icon.className = `task-complete-btn__icon ${extraClass}`.trim();
  icon.setAttribute("data-test-skedpal", testId);
  icon.setAttribute("aria-hidden", "true");
  icon.innerHTML = iconSvg;
  return icon;
}

function buildTaskCompleteButton(task) {
  const tooltipText = task.completed ? "Mark incomplete" : "Mark completed";
  const completeBtn = document.createElement("button");
  completeBtn.type = "button";
  completeBtn.dataset.completeTask = task.id;
  completeBtn.className = "title-icon-btn task-complete-btn";
  completeBtn.setAttribute("data-test-skedpal", "task-complete-btn");
  completeBtn.setAttribute("data-skedpal-tooltip", tooltipText);
  completeBtn.setAttribute("aria-label", tooltipText);
  completeBtn.setAttribute("aria-pressed", task.completed ? "true" : "false");
  if (task.completed) {
    completeBtn.classList.add("task-complete-btn--checked");
    completeBtn.appendChild(
      buildTaskCompleteIcon(
        "task-complete-icon-checked",
        checkboxCheckedIconSvg,
        "task-complete-btn__icon--checked"
      )
    );
  } else {
    completeBtn.appendChild(
      buildTaskCompleteIcon(
        "task-complete-icon-default",
        checkboxIconSvg,
        "task-complete-btn__icon--default"
      )
    );
    completeBtn.appendChild(
      buildTaskCompleteIcon(
        "task-complete-icon-hover",
        checkboxCheckedIconSvg,
        "task-complete-btn__icon--hover"
      )
    );
  }
  return completeBtn;
}

function buildTitleWrap(task, options) {
  const {
    hasChildren,
    isSubtask,
    titleMarkup,
    detailsOpen,
    displayDurationMin
  } = options;
  const titleWrap = document.createElement("h3");
  const titleWeightClass = hasChildren ? "font-semibold" : "font-normal";
  const titleSizeClass = isSubtask ? "text-sm" : "text-base";
  titleWrap.className = `task-title-main ${titleSizeClass} ${titleWeightClass}`;
  titleWrap.setAttribute("data-test-skedpal", "task-title-wrap");
  titleWrap.appendChild(buildTaskCompleteButton(task));
  titleWrap.appendChild(buildTaskTitleText(task, titleMarkup, isSubtask));
  const modifiedTimeMapIcon = buildTaskTitleModifiedTimeMapIcon(task);
  if (modifiedTimeMapIcon) {
    titleWrap.appendChild(modifiedTimeMapIcon);
  }
  return { titleWrap, displayDurationMin, detailsOpen };
}

function buildMenuToggleButton(taskId, menuId) {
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
  const menuItems = [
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
    buildTaskActionButton({
      taskId: task.id,
      label: "Delete (X)",
      dataset: { delete: task.id },
      iconSvg: removeIconSvg,
      testAttr: "task-menu-delete",
      color: themeColors.red600
    })
  ];
  menuItems.forEach((btn) => menu.appendChild(btn));
  return menu;
}

function buildDetailsToggleButton(taskId, detailsOpen) {
  const detailsToggleBtn = document.createElement("button");
  detailsToggleBtn.type = "button";
  detailsToggleBtn.dataset.toggleTaskDetails = taskId;
  detailsToggleBtn.className = "title-icon-btn";
  detailsToggleBtn.setAttribute("aria-label", detailsOpen ? "Hide details" : "Show details");
  detailsToggleBtn.setAttribute("aria-pressed", detailsOpen ? "true" : "false");
  detailsToggleBtn.setAttribute("data-test-skedpal", "task-details-toggle");
  detailsToggleBtn.innerHTML = detailsOpen ? caretDownIconSvg : caretRightIconSvg;
  return detailsToggleBtn;
}

function buildTaskAttachmentsButton(task) {
  const imageIds = Array.isArray(task?.imageIds) ? task.imageIds.filter(Boolean) : [];
  if (!imageIds.length) {return null;}
  const attachmentCount = imageIds.length;
  const tooltipText = `View ${attachmentCount} attachment${attachmentCount === 1 ? "" : "s"}`;
  const button = document.createElement("button");
  button.type = "button";
  button.dataset.viewTaskAttachments = task.id;
  button.className = "title-icon-btn task-attachments-btn";
  button.setAttribute("data-skedpal-tooltip", tooltipText);
  button.setAttribute(
    "aria-label",
    tooltipText
  );
  button.setAttribute("data-test-skedpal", "task-attachments-btn");
  const icon = document.createElement("span");
  icon.setAttribute("data-test-skedpal", "task-attachments-icon");
  icon.innerHTML = paperclipIconSvg;
  const count = document.createElement("span");
  count.className = "task-attachments-btn-count";
  count.setAttribute("data-test-skedpal", "task-attachments-count");
  count.textContent = String(attachmentCount);
  button.appendChild(icon);
  button.appendChild(count);
  return button;
}

function hasTaskNotes(task) {
  return hasTaskNotesContent(task?.notes || "");
}

function buildTaskNotesButton(task, detailsOpen) {
  if (!hasTaskNotes(task)) {return null;}
  const tooltipText = detailsOpen ? "Hide notes" : "Show notes";
  const button = document.createElement("button");
  button.type = "button";
  button.dataset.toggleTaskDetails = task.id;
  button.className = "title-icon-btn task-notes-btn";
  button.setAttribute("data-skedpal-tooltip", tooltipText);
  button.setAttribute("aria-label", tooltipText);
  button.setAttribute("aria-pressed", detailsOpen ? "true" : "false");
  button.setAttribute("data-test-skedpal", "task-notes-btn");
  const icon = document.createElement("span");
  icon.setAttribute("data-test-skedpal", "task-notes-icon");
  icon.innerHTML = noteIconSvg;
  button.appendChild(icon);
  return button;
}

function buildTaskTitleActions(task, detailsOpen) {
  const titleActions = document.createElement("div");
  titleActions.className = "task-title-actions";
  titleActions.setAttribute("data-test-skedpal", "task-title-actions");
  const hoverActions = document.createElement("div");
  hoverActions.className = "title-actions task-title-hover-actions";
  hoverActions.setAttribute("data-test-skedpal", "task-title-hover-actions");
  const menuWrap = document.createElement("div");
  menuWrap.className = "relative inline-flex";
  menuWrap.setAttribute("data-test-skedpal", "task-actions-menu-wrap");
  const menu = buildTaskActionsMenu(task);
  const menuToggleBtn = buildMenuToggleButton(task.id, menu.id);
  const attachmentsBtn = buildTaskAttachmentsButton(task);
  const notesBtn = buildTaskNotesButton(task, detailsOpen);
  const detailsToggleBtn = buildDetailsToggleButton(task.id, detailsOpen);
  menuWrap.appendChild(menuToggleBtn);
  menuWrap.appendChild(menu);
  hoverActions.appendChild(menuWrap);
  if (attachmentsBtn) {
    titleActions.appendChild(attachmentsBtn);
  }
  if (notesBtn) {
    titleActions.appendChild(notesBtn);
  }
  hoverActions.appendChild(detailsToggleBtn);
  titleActions.appendChild(hoverActions);
  return titleActions;
}

function buildTaskSummaryWrap(summaryRow) {
  const actionsWrap = document.createElement("div");
  actionsWrap.className = "task-actions-wrap relative";
  actionsWrap.setAttribute("data-test-skedpal", "task-actions-wrap");
  if (summaryRow) {
    actionsWrap.appendChild(summaryRow);
  }
  return actionsWrap;
}

function buildTaskDurationPill(displayDurationMin, isSubtask) {
  const durationPill = document.createElement("span");
  durationPill.className = isSubtask ? "pill pill-muted pill--subtask" : "pill pill-muted";
  durationPill.setAttribute("data-test-skedpal", "task-duration");
  durationPill.textContent = formatDurationShort(displayDurationMin);
  return durationPill;
}

function buildTaskHeader(task, options) {
  const header = document.createElement("div");
  header.className = "task-title-row title-hover-group";
  header.setAttribute("data-test-skedpal", "task-title-row");
  const { titleWrap, displayDurationMin, detailsOpen } = buildTitleWrap(task, options);
  const durationPill = buildTaskDurationPill(displayDurationMin, options.isSubtask);
  const dueReminderBadge = buildTaskDueReminderBadge(task);
  const missedBadge = dueReminderBadge ? null : buildTaskMissedBadge(options.missedTaskRow);
  const streakBadge = buildRepeatStreakBadge(options.streak);
  const titleCluster = document.createElement("div");
  titleCluster.className = "task-title-cluster";
  titleCluster.setAttribute("data-test-skedpal", "task-title-cluster");
  const titleActions = buildTaskTitleActions(task, detailsOpen);
  let summaryRow = null;
  if (!options.hideSummaryRow) {
    summaryRow = buildTaskSummaryRow(task, {
      showOutOfRangeIcon: options.showOutOfRangeIcon,
      showUnscheduledIcon: options.showUnscheduledIcon,
      showFutureStartIcon: options.showFutureStartIcon,
      showOnHoldIcon: options.showOnHoldIcon,
      onHoldLabel: options.onHoldLabel,
      onHoldReleaseTaskId: options.onHoldReleaseTaskId,
      onHoldReleaseSectionId: options.onHoldReleaseSectionId,
      onHoldReleaseSubsectionId: options.onHoldReleaseSubsectionId
    });
  }
  const actionsWrap = buildTaskSummaryWrap(summaryRow);
  titleCluster.appendChild(titleWrap);
  titleCluster.appendChild(durationPill);
  if (dueReminderBadge) {
    titleCluster.appendChild(dueReminderBadge);
  }
  if (missedBadge) {
    titleCluster.appendChild(missedBadge);
  }
  if (streakBadge) {
    titleCluster.appendChild(streakBadge);
  }
  titleCluster.appendChild(titleActions);
  header.appendChild(titleCluster);
  header.appendChild(actionsWrap);
  return header;
}

export function buildTaskCardShell(task, options = {}) {
  const {
    depth = 0,
    timeMapById = new Map(),
    dataTest = "task-card"
  } = options;
  const taskCard = document.createElement("div");
  applyTaskCardBaseStyles(taskCard, task, depth, { dataTest });
  const taskCardSurface = buildTaskCardSurface(task, depth, timeMapById);
  if (options.hasChildren) {
    taskCard.classList.add("task-card-shell--has-collapse");
  }
  taskCard.appendChild(taskCardSurface);
  return taskCard;
}

function applyTaskCardIndicators(taskCard, task, now, context = {}) {
  const overdueReminders = getOverdueReminders(task);
  if (overdueReminders.length) {
    taskCard.classList.add("task-card--reminder-alert");
    taskCard.dataset.reminderAlert = "true";
  }
  const startsLater = isStartFromNotToday(task.startFrom, now);
  const sequentialReason = context.sequentialFutureBlockedReasonByTaskId?.get(task.id) || "";
  if (startsLater || sequentialReason) {
    taskCard.classList.add("task-card--start-from-not-today");
  }
  if (context.schedulingOnHoldTaskInfoById?.has(task.id)) {
    taskCard.classList.add("task-card--on-hold");
    taskCard.dataset.schedulingOnHold = "true";
  }
}

function prependTaskCardControls(taskCard, task, taskCardSurface, context, hasChildren, isCollapsed) {
  const shouldSuppressZoomHandle = context.suppressZoomTaskHandleIds?.has?.(task.id);
  if (!shouldSuppressZoomHandle) {
    prependTaskChild(taskCard, buildTaskDragHandle(task), taskCardSurface);
  }
  const shouldSuppressCollapseHandle = context.suppressCollapseTaskHandleIds?.has?.(task.id);
  if (hasChildren && !shouldSuppressCollapseHandle) {
    prependTaskChild(taskCard, buildTaskCollapseButton(task, isCollapsed), taskCardSurface);
  }
}

export function renderTaskCard(task, context) {
  const {
    tasks,
    timeMapById,
    collapsedTasks,
    expandedTaskDetails,
    computeTotalDuration,
    getTaskDepthById,
    hideSummaryRow
  } = context;
  const now = new Date();
  const childTasks = tasks.filter((t) => t.subtaskParentId === task.id);
  const hasChildren = childTasks.length > 0;
  const isCollapsed = collapsedTasks.has(task.id);
  const depth = getTaskDepthById(task.id);
  const baseDurationMin = Number(task.durationMin) || 0;
  const displayDurationMin = hasChildren ? computeTotalDuration(task) : baseDurationMin;
  const streak = getRepeatStreak(task);
  const shouldSuppressCollapseHandle = context.suppressCollapseTaskHandleIds?.has?.(task.id);
  const taskCard = buildTaskCardShell(task, {
    depth,
    timeMapById,
    hasChildren: hasChildren && !shouldSuppressCollapseHandle
  });
  const taskCardSurface = taskCard.children[0];
  prependTaskCardControls(taskCard, task, taskCardSurface, context, hasChildren, isCollapsed);
  const titleMarkup = buildTitleMarkup(task);
  const detailsOpen = expandedTaskDetails.has(task.id);
  const disableInteractions = Boolean(context?.disableTaskDetailInteractions);
  applyTaskCardIndicators(taskCard, task, now, context);
  const { showFutureStartIcon, showOutOfRangeIcon, showUnscheduledIcon } = buildSummaryIconFlags(
    task,
    {
      hasChildren,
      now,
      context
    }
  );
  const onHoldInfo = context.schedulingOnHoldTaskInfoById?.get(task.id);
  const onHoldLabel = formatTaskOnHoldLabel(onHoldInfo?.holdUntil || "");
  const onHoldReleaseOptions = getTaskOnHoldReleaseOptions(onHoldInfo);
  const header = buildTaskHeader(task, {
    hasChildren,
    isCollapsed,
    isSubtask: depth > 0,
    titleMarkup,
    detailsOpen,
    displayDurationMin,
    missedTaskRow: context.missedTaskRowById?.get(task.id),
    streak,
    hideSummaryRow,
    showFutureStartIcon,
    showOutOfRangeIcon,
    showUnscheduledIcon,
    showOnHoldIcon: Boolean(onHoldInfo),
    onHoldLabel,
    ...onHoldReleaseOptions
  });
  taskCardSurface.appendChild(header);
  if (task.completed) {
    taskCard.classList.add("task-card--completed");
    const titleTextWrap = header.querySelector?.('[data-test-skedpal="task-title"]') || null;
    const completeBtn = header.querySelector?.('[data-test-skedpal="task-complete-btn"]') || null;
    applyCompletedTaskVisualState(taskCard, titleTextWrap, completeBtn);
  }
  appendTaskDetailsToSurface(
    taskCardSurface,
    task,
    timeMapById,
    {
      streak,
      detailsOpen,
      disableInteractions
    }
  );
  return taskCard;
}

