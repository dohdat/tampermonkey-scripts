import {
  EXTERNAL_CALENDAR_TIMEMAP_PREFIX,
  TASK_REPEAT_NONE,
  caretDownIconSvg,
  caretRightIconSvg,
  checkboxCheckedIconSvg,
  checkboxIconSvg,
  calendarIconSvg,
  duplicateIconSvg,
  editIconSvg,
  eyeIconSvg,
  eyeOffIconSvg,
  noteIconSvg,
  openInNewTabIconSvg,
  paperclipIconSvg,
  plusIconSvg,
  reminderIconSvg,
  removeIconSvg,
  TASK_CHILD_INDENT_PX,
  TASK_CHILD_SPLIT_INDENT_PX
} from "../constants.js";
import {
  formatDateTime,
  isExternalCalendarTimeMapId,
  isStartFromNotToday
} from "../utils.js";
import { formatDurationShort } from "../duration-utils.js";
import { getRepeatSummary } from "../repeat.js";
import { themeColors } from "../theme.js";
import { getRepeatStreak } from "../../core/scheduler/repeat-streaks.js";
import { buildTaskCreatedHelper, buildTaskNotesDetails } from "./task-card-details.js";
import { hasTaskNotesContent } from "./task-notes.js";
import { getOverdueReminders } from "./task-reminders.js";
import { applyTaskBackgroundStyle } from "./task-card-styles.js";
import { prependTaskChild } from "./task-card-dom.js";
import { buildTaskDragHandle } from "./task-card-drag-handle.js";
import {
  buildRepeatStreakBadge,
  buildSummaryIconFlags,
  buildTaskSummaryRow
} from "./task-card-summary.js";
import { buildDetailItemElement, buildTaskMeta } from "./task-card-detail-meta.js";
import { applyCompletedTaskVisualState } from "./task-completion-feedback.js";
import {
  buildTaskTitleModifiedTimeMapIcon,
  buildTaskTitleText
} from "./task-title-elements.js";
import { state } from "../state/page-state.js";
import {
  buildDurationTaskMenuItem,
  buildMinDurationTaskMenuItem,
  buildMoveTaskMenuItem,
  buildPriorityTaskMenuItem
} from "./task-action-menu-submenus.js";


function resolveExternalCalendarLabel(timeMapId) {
  const calendarId = String(timeMapId || "").slice(EXTERNAL_CALENDAR_TIMEMAP_PREFIX.length);
  if (!calendarId) {return "External calendar";}
  const cached = Array.isArray(state.googleCalendarListCache)
    ? state.googleCalendarListCache
    : [];
  const entry = cached.find((calendar) => calendar.id === calendarId);
  return entry?.summary || calendarId || "External calendar";
}
function buildTitleMarkup(task) {
  if (!task.link) {
    return task.title;
  }
  return `<a href="${task.link}" target="_blank" rel="noopener noreferrer" data-test-skedpal="task-title-link" class="task-title-link inline-flex items-center gap-2 text-lime-300 hover:text-lime-200 underline decoration-lime-400">
          <span data-test-skedpal="task-title-link-text" class="task-title-link-text">${task.title}</span>
          <span data-test-skedpal="task-title-link-icon" aria-hidden="true" class="open-in-new-tab-icon inline-flex shrink-0 items-center">${openInNewTabIconSvg}</span>
        </a>`;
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
  menuToggleBtn.innerHTML = `<svg aria-hidden="true" viewBox="0 0 20 20" width="14" height="14" fill="currentColor"><circle cx="4" cy="10" r="1.6"></circle><circle cx="10" cy="10" r="1.6"></circle><circle cx="16" cy="10" r="1.6"></circle></svg>`;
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
    "flex w-full items-center gap-2 rounded-lg border-slate-800 px-2 py-1 text-left text-xs text-slate-200 hover:border-lime-400";
  btn.setAttribute("data-skedpal-tooltip", label);
  btn.setAttribute("data-test-skedpal", testAttr);
  btn.innerHTML = `${iconSvg}<span>${label}</span>`;
  if (color) {
    btn.style.borderColor = color;
    btn.style.color = color;
  }
  return btn;
}

function buildTaskActionsMenu(task) {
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
    ...buildPriorityTaskMenuItem(task),
    ...buildDurationTaskMenuItem(task),
    ...buildMinDurationTaskMenuItem(task),
    ...buildMoveTaskMenuItem(task, state.settingsCache),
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
    }),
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
  detailsToggleBtn.innerHTML = detailsOpen ? eyeOffIconSvg : eyeIconSvg;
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
      showFutureStartIcon: options.showFutureStartIcon
    });
  }
  const actionsWrap = buildTaskSummaryWrap(summaryRow);
  titleCluster.appendChild(titleWrap);
  titleCluster.appendChild(durationPill);
  if (streakBadge) {
    titleCluster.appendChild(streakBadge);
  }
  titleCluster.appendChild(titleActions);
  header.appendChild(titleCluster);
  header.appendChild(actionsWrap);
  return header;
}

function buildTaskScheduleDetails(task) {
  const scheduledStart = task.scheduledStart ? formatDateTime(task.scheduledStart) : "";
  const scheduledEnd = task.scheduledEnd ? formatDateTime(task.scheduledEnd) : "";
  if (!scheduledStart && !scheduledEnd) {
    return null;
  }
  const rangeMarkup =
    scheduledStart && scheduledEnd
      ? `${scheduledStart} → ${scheduledEnd}`
      : scheduledStart || scheduledEnd;
  const statusRow = document.createElement("div");
  statusRow.className = "task-details__schedule";
  statusRow.setAttribute("data-test-skedpal", "task-status-details");
  const { item, valueEl } = buildDetailItemElement({
    key: "schedule",
    label: "Schedule",
    iconSvg: calendarIconSvg,
    extraClass: "task-details__item--schedule"
  });
  valueEl.textContent = rangeMarkup;
  if (scheduledStart) {
    const legacyStart = document.createElement("span");
    legacyStart.className = "sr-only";
    legacyStart.setAttribute("data-test-skedpal", "task-scheduled-start");
    legacyStart.textContent = scheduledStart;
    valueEl.appendChild(legacyStart);
  }
  if (scheduledEnd) {
    const legacyEnd = document.createElement("span");
    legacyEnd.className = "sr-only";
    legacyEnd.setAttribute("data-test-skedpal", "task-scheduled-end");
    legacyEnd.textContent = scheduledEnd;
    valueEl.appendChild(legacyEnd);
  }
  statusRow.appendChild(item);
  return statusRow;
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

function buildTimeMapOptions(task, timeMapById) {
  const options = [];
  const seen = new Set();
  const entries = Array.from(timeMapById.entries()).map(([id, timeMap]) => ({
    id,
    label: timeMap?.name || "Untitled"
  }));
  entries.sort((a, b) => a.label.localeCompare(b.label));
  entries.forEach((entry) => {
    if (seen.has(entry.id)) {return;}
    seen.add(entry.id);
    options.push(entry);
  });
  const taskIds = Array.isArray(task.timeMapIds) ? task.timeMapIds : [];
  taskIds.forEach((id) => {
    if (seen.has(id)) {return;}
    const label = isExternalCalendarTimeMapId(id)
      ? resolveExternalCalendarLabel(id)
      : timeMapById.get(id)?.name || "Unknown";
    seen.add(id);
    options.push({ id, label });
  });
  return options;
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
}

function maybeAppendTaskDetails(
  taskCardSurface,
  task,
  timeMapOptions,
  repeatSummary,
  streak,
  detailsOpen,
  disableInteractions
) {
  if (!detailsOpen) {return;}
  const detailsWrap = document.createElement("div");
  detailsWrap.className = "task-details";
  detailsWrap.setAttribute("data-test-skedpal", "task-details");
  const { meta, cleanup } = buildTaskMeta(task, timeMapOptions, repeatSummary, streak, {
    disableInteractions
  });
  detailsWrap.appendChild(meta);
  const notesDetails = buildTaskNotesDetails(task, { disableInteractions });
  if (notesDetails.item) {
    detailsWrap.appendChild(notesDetails.item);
  }
  const isRepeating = task.repeat && task.repeat.type !== TASK_REPEAT_NONE;
  if (!isRepeating) {
    const statusRow = buildTaskScheduleDetails(task);
    if (statusRow) {
      detailsWrap.appendChild(statusRow);
    }
  }
  const createdHelper = buildTaskCreatedHelper(task);
  if (createdHelper) {
    detailsWrap.appendChild(createdHelper);
  }
  taskCardSurface.appendChild(detailsWrap);
  if (typeof cleanup === "function" && !disableInteractions) {
    const existingCleanup = state.taskDetailCleanup.get(task.id);
    if (typeof existingCleanup === "function") {
      existingCleanup();
    }
    state.taskDetailCleanup.set(task.id, () => {
      cleanup();
      notesDetails.cleanup?.();
    });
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
  const timeMapOptions = buildTimeMapOptions(task, timeMapById);
  const repeatSummary = getRepeatSummary(task.repeat);
  const streak = getRepeatStreak(task);
  const taskCard = buildTaskCardShell(task, { depth, timeMapById, hasChildren });
  const dragHandle = buildTaskDragHandle(task.id);
  const taskCardSurface = taskCard.children[0];
  prependTaskChild(taskCard, dragHandle, taskCardSurface);
  if (hasChildren) {
    prependTaskChild(taskCard, buildTaskCollapseButton(task, isCollapsed), taskCardSurface);
  }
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
  const header = buildTaskHeader(task, {
    hasChildren,
    isCollapsed,
    isSubtask: depth > 0,
    titleMarkup,
    detailsOpen,
    displayDurationMin,
    streak,
    hideSummaryRow,
    showFutureStartIcon,
    showOutOfRangeIcon,
    showUnscheduledIcon
  });
  taskCardSurface.appendChild(header);
  if (task.completed) {
    taskCard.classList.add("task-card--completed");
  }
  if (task.completed) {
    const titleTextWrap = header.querySelector?.('[data-test-skedpal="task-title"]') || null;
    const completeBtn = header.querySelector?.('[data-test-skedpal="task-complete-btn"]') || null;
    applyCompletedTaskVisualState(taskCard, titleTextWrap, completeBtn);
  }
  maybeAppendTaskDetails(
    taskCardSurface,
    task,
    timeMapOptions,
    repeatSummary,
    streak,
    detailsOpen,
    disableInteractions
  );
  return taskCard;
}

