import {
  caretDownIconSvg,
  caretRightIconSvg,
  checkboxCheckedIconSvg,
  checkboxIconSvg,
  noteIconSvg,
  openInNewTabIconSvg,
  paperclipIconSvg,
  TASK_CHILD_INDENT_PX,
  TASK_CHILD_SPLIT_INDENT_PX,
  TASK_QUICK_ADD_CLASS
} from "../constants.js";
import { isStartFromInFuture } from "../utils.js";
import { formatDurationShort } from "../duration-utils.js";
import { getRepeatStreak } from "../../core/scheduler/repeat-streaks.js";
import { hasTaskNotesContent } from "./task-notes.js";
import { getTaskNotesTitleDisplayTask } from "./task-checklist-title.js";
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
import { buildMenuToggleButton, buildTaskActionsMenu } from "./task-card-actions-menu.js";
import { registerTaskTitleActions } from "./task-title-actions.js";
import { getTaskChecklistCompletionState } from "./task-checklist-title.js";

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
  taskCardSurface.className = "task-card-surface rounded-2xl border-slate-800 bg-slate-900 shadow";
  taskCardSurface.setAttribute("data-test-skedpal", "task-card-surface");
  taskCardSurface.style.padding = "2px";
  if (depth > 0) {
    taskCardSurface.style.borderStyle = "dashed";
  }
  applyTaskBackgroundStyle(taskCardSurface, task, timeMapById);
  return taskCardSurface;
}
function applyTaskAddAnimation(taskCard, task, animationIds) {
  if (!animationIds?.has?.(task.id)) {return;}
  taskCard.classList.add(TASK_QUICK_ADD_CLASS);
  taskCard.dataset.taskQuickAddAnimation = "true";
  state.taskAddAnimationIds.delete(task.id);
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
  const { disabled: completionBlocked, tooltip: tooltipText } = getTaskChecklistCompletionState(task);
  const completeBtn = document.createElement("button");
  completeBtn.type = "button";
  completeBtn.dataset.completeTask = task.id;
  completeBtn.className = "title-icon-btn task-complete-btn";
  completeBtn.setAttribute("data-test-skedpal", "task-complete-btn");
  completeBtn.setAttribute("data-skedpal-tooltip", tooltipText);
  completeBtn.setAttribute("aria-label", tooltipText);
  completeBtn.setAttribute("aria-pressed", task.completed ? "true" : "false");
  completeBtn.disabled = completionBlocked;
  completeBtn.setAttribute("aria-disabled", completionBlocked ? "true" : "false");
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
    isSubtask,
    titleMarkup,
    detailsOpen,
    displayDurationMin
  } = options;
  const titleWrap = document.createElement("h3");
  const titleSizeClass = isSubtask ? "text-sm" : "text-base";
  titleWrap.className = `task-title-main ${titleSizeClass} font-normal`;
  titleWrap.setAttribute("data-test-skedpal", "task-title-wrap");
  titleWrap.appendChild(buildTaskCompleteButton(task));
  titleWrap.appendChild(buildTaskTitleText(task, titleMarkup, isSubtask));
  const modifiedTimeMapIcon = buildTaskTitleModifiedTimeMapIcon(task);
  if (modifiedTimeMapIcon) {
    titleWrap.appendChild(modifiedTimeMapIcon);
  }
  return { titleWrap, displayDurationMin, detailsOpen };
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

function buildTaskNotesButton(task, detailsOpen) {
  if (!hasTaskNotesContent(getTaskNotesTitleDisplayTask(task).notes || "")) {return null;}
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

function buildTaskTitleHoverActions(task, detailsOpen) {
  const hoverActions = document.createElement("div");
  hoverActions.className = "title-actions task-title-hover-actions";
  hoverActions.setAttribute("data-test-skedpal", "task-title-hover-actions");
  const menuWrap = document.createElement("div");
  menuWrap.className = "relative inline-flex";
  menuWrap.setAttribute("data-test-skedpal", "task-actions-menu-wrap");
  const menu = buildTaskActionsMenu(task);
  menuWrap.appendChild(buildMenuToggleButton(task.id, menu.id));
  menuWrap.appendChild(menu);
  hoverActions.appendChild(menuWrap);
  hoverActions.appendChild(buildDetailsToggleButton(task.id, detailsOpen));
  return hoverActions;
}

function buildTaskTitleActions(task, detailsOpen, deferTitleActions) {
  const titleActions = document.createElement("div");
  titleActions.className = "task-title-actions";
  titleActions.setAttribute("data-test-skedpal", "task-title-actions");
  const attachmentsBtn = buildTaskAttachmentsButton(task);
  const notesBtn = buildTaskNotesButton(task, detailsOpen);
  if (attachmentsBtn) {titleActions.appendChild(attachmentsBtn);}
  if (notesBtn) {titleActions.appendChild(notesBtn);}
  if (deferTitleActions) {
    registerTaskTitleActions(titleActions, () =>
      buildTaskTitleHoverActions(task, titleActions.closest
        ? Boolean(titleActions.closest('[data-test-skedpal="task-card-surface"]')
          ?.querySelector('[data-test-skedpal="task-details"]'))
        : detailsOpen)
    );
  } else {
    titleActions.appendChild(buildTaskTitleHoverActions(task, detailsOpen));
  }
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
  const titleActions = buildTaskTitleActions(task, detailsOpen, options.deferTitleActions);
  let summaryRow = null;
  if (!options.hideSummaryRow) {
    summaryRow = buildTaskSummaryRow(task, {
      showOutOfRangeIcon: options.showOutOfRangeIcon,
      showUnscheduledIcon: options.showUnscheduledIcon,
      unscheduledOccurrenceDate: options.unscheduledOccurrenceDate,
      showFutureStartIcon: options.showFutureStartIcon,
      futureStartTooltip: options.futureStartTooltip,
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

function applyTaskCardIndicators(taskCard, task, now, context = {}, options = {}) {
  const overdueReminders = getOverdueReminders(task);
  if (overdueReminders.length) {
    taskCard.classList.add("task-card--reminder-alert");
    taskCard.dataset.reminderAlert = "true";
  }
  const startsLater = isStartFromInFuture(task.startFrom, now) || Boolean(options.showFutureStartIcon);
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

const deferredTaskCards = new WeakMap();

export function buildDeferredTaskCard(task, context) {
  const card = buildTaskCardShell(task, {
    depth: context.getTaskDepthById(task.id),
    timeMapById: context.timeMapById
  });
  deferredTaskCards.set(card, { task, context });
  return card;
}

export function mountDeferredTaskCard(card, state) {
  const deferred = deferredTaskCards.get(card);
  if (!deferred || card.hidden) {return;}
  deferredTaskCards.delete(card);
  renderTaskCard(deferred.task, {
    ...deferred.context,
    collapsedTasks: state.collapsedTasks,
    expandedTaskDetails: state.expandedTaskDetails
  }, card);
}

function getChildTasks(task, context) {
  if (context.childrenByParent) {return context.childrenByParent.get(task.id) || [];}
  return context.tasks.filter((candidate) => candidate.subtaskParentId === task.id);
}

function prepareTaskCardShell(task, context, existingCard, depth, hasChildren) {
  const showCollapseHandle = hasChildren && !context.suppressCollapseTaskHandleIds?.has?.(task.id);
  const card = existingCard || buildTaskCardShell(task, { depth, timeMapById: context.timeMapById });
  if (showCollapseHandle) {card.classList.add("task-card-shell--has-collapse");}
  return card;
}

export function renderTaskCard(task, context, existingCard) {
  const {
    timeMapById,
    collapsedTasks,
    expandedTaskDetails,
    computeTotalDuration,
    getTaskDepthById,
    hideSummaryRow
  } = context;
  const now = new Date();
  const childTasks = getChildTasks(task, context);
  const hasChildren = childTasks.length > 0;
  const isCollapsed = collapsedTasks.has(task.id);
  const depth = getTaskDepthById(task.id);
  const baseDurationMin = Number(task.durationMin) || 0;
  const displayDurationMin = hasChildren ? computeTotalDuration(task) : baseDurationMin;
  const streak = getRepeatStreak(task);
  const taskCard = prepareTaskCardShell(task, context, existingCard, depth, hasChildren);
  applyTaskAddAnimation(taskCard, task, context.taskAddAnimationIds);
  const taskCardSurface = taskCard.children[0];
  prependTaskCardControls(taskCard, task, taskCardSurface, context, hasChildren, isCollapsed);
  const titleMarkup = buildTitleMarkup(task);
  const detailsOpen = expandedTaskDetails.has(task.id);
  const disableInteractions = Boolean(context?.disableTaskDetailInteractions);
  const {
    showFutureStartIcon,
    futureStartTooltip,
    futureStartDate,
    futureStartDerived,
    showOutOfRangeIcon, showUnscheduledIcon, unscheduledOccurrenceDate
  } =
    buildSummaryIconFlags(task, { childTasks, hasChildren, now, context });
  applyTaskCardIndicators(taskCard, task, now, context, { showFutureStartIcon });
  const onHoldInfo = context.schedulingOnHoldTaskInfoById?.get(task.id);
  const onHoldLabel = formatTaskOnHoldLabel(onHoldInfo?.holdUntil || "");
  const onHoldReleaseOptions = getTaskOnHoldReleaseOptions(onHoldInfo);
  const header = buildTaskHeader(task, {
    isCollapsed,
    isSubtask: depth > 0,
    titleMarkup,
    detailsOpen,
    displayDurationMin,
    missedTaskRow: context.missedTaskRowById?.get(task.id),
    streak,
    hideSummaryRow,
    deferTitleActions: context.deferTitleActions,
    showFutureStartIcon,
    futureStartTooltip,
    showOutOfRangeIcon,
    showUnscheduledIcon,
    unscheduledOccurrenceDate,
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
  appendTaskDetailsToSurface(taskCardSurface, task, timeMapById, {
    streak,
    detailsOpen,
    disableInteractions,
    hasChildren,
    derivedStartFrom: futureStartDerived
      ? { date: futureStartDate, tooltip: futureStartTooltip }
      : null
  });
  return taskCard;
}

