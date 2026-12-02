import {
  closeNotificationCenter,
  isNotificationCenterOpen,
  markAllNotificationCenterRead,
  openNotificationCenter,
  selectAllNotificationCenterRead,
  setNotificationActivityPage,
  setNotificationCenterTab,
  syncNotificationToggleState,
  toggleNotificationCenterSelection,
  undoNotificationActivity
} from "./notifications.js";
import { dismissRescheduleFallbackNotification } from "./tasks/reschedule-fallback-notice.js";
import { handleReportDelayClick } from "./report-delay.js";
import { state } from "./state/page-state.js";
import { domRefs } from "./constants.js";
import { closeTaskActionMenus, openTaskActionMenu } from "./tasks/task-list-menu.js";

const NOTIFICATION_CLOSE_DATASET_KEYS = [
  "zoomSection",
  "zoomSubsection",
  "zoomTask",
  "viewCalendarTask",
  "addSection",
  "addSubsection",
  "toggleSubsection",
  "addChildSubsection",
  "editSection",
  "editSubsection",
  "reviewSectionOrganization",
  "edit",
  "bulkEdit",
  "openTaskReminderPicker",
  "addSubtask"
];

function getNotificationTaskMenuPosition(btn) {
  const rect = typeof btn?.getBoundingClientRect === "function"
    ? btn.getBoundingClientRect()
    : null;
  return {
    type: "pointer",
    x: Number(rect?.left) || 0,
    y: Number(rect?.bottom) || 0
  };
}

function handleNotificationTaskMenuToggle(event) {
  const btn = event.target?.closest?.("[data-task-menu-toggle]");
  const taskId = btn?.dataset?.taskMenuToggle || "";
  if (!taskId) {return false;}
  const card = btn.closest?.('[data-test-skedpal="task-card"]') || null;
  const menu = card?.querySelector?.(`[data-task-menu="${taskId}"]`) || null;
  if (!menu) {return false;}
  if (!menu.classList?.contains?.("hidden")) {
    closeTaskActionMenus();
    return true;
  }
  openTaskActionMenu(taskId, {
    menu,
    toggleBtn: btn,
    position: getNotificationTaskMenuPosition(btn)
  });
  return true;
}

function handleNotificationTaskDetailsToggle(event) {
  const btn = event.target?.closest?.("[data-toggle-task-details]");
  const taskId = btn?.dataset?.toggleTaskDetails || "";
  if (!taskId) {return false;}
  if (state.expandedTaskDetails.has(taskId)) {
    state.expandedTaskDetails.delete(taskId);
  } else {
    state.expandedTaskDetails = new Set([taskId]);
  }
  return true;
}

function handleNotificationTaskZoom(event) {
  const card = event.target?.closest?.('[data-test-skedpal="task-card"]');
  const taskId = card?.dataset?.taskId || "";
  if (!taskId) {return false;}
  window.dispatchEvent(new CustomEvent("skedpal:notification-task-focus", {
    detail: {
      taskId,
      sectionId: card.dataset.sectionId || "",
      subsectionId: card.dataset.subsectionId || ""
    }
  }));
  return true;
}

function handleNotificationItemFocus(event) {
  const button = event.target?.closest?.("[data-focus-notification-task]");
  const taskId = button?.dataset?.taskId || button?.dataset?.focusNotificationTask || "";
  if (!taskId) {return false;}
  window.dispatchEvent(new CustomEvent("skedpal:notification-task-focus", {
    detail: {
      taskId,
      sectionId: button.dataset.sectionId || "",
      subsectionId: button.dataset.subsectionId || ""
    }
  }));
  closeNotificationCenter();
  syncNotificationToggleState();
  return true;
}

function handleNotificationSelectionToggle(event) {
  const selectButton = event.target?.closest?.("[data-notification-select]");
  const readId = selectButton?.dataset?.notificationSelect || "";
  if (!readId) {return false;}
  event?.preventDefault?.();
  toggleNotificationCenterSelection(readId);
  return true;
}

async function handleNotificationActivityUndo(event) {
  const undoActivityButton = event.target?.closest?.("[data-undo-activity-id]");
  const undoActivityId = undoActivityButton?.dataset?.undoActivityId || "";
  if (!undoActivityId) {return false;}
  event?.preventDefault?.();
  await undoNotificationActivity(undoActivityId);
  return true;
}

function handleNotificationActivityPagination(event) {
  const pageButton = event.target?.closest?.("[data-notification-activity-page]");
  const page = Number(pageButton?.dataset?.notificationActivityPage);
  if (!Number.isInteger(page) || page < 1 || pageButton?.disabled) {return false;}
  event?.preventDefault?.();
  setNotificationActivityPage(page);
  return true;
}

function handleNotificationCenterControlClick(event) {
  if (handleNotificationSelectionToggle(event)) {return true;}
  if (handleNotificationActivityPagination(event)) {return true;}
  const tabButton = event.target?.closest?.("[data-notification-center-tab]");
  const tab = tabButton?.dataset?.notificationCenterTab || "";
  if (tab) {
    setNotificationCenterTab(tab);
    return true;
  }
  const dismissFallbackButton = event.target?.closest?.("[data-dismiss-reschedule-fallback]");
  if (dismissFallbackButton) {
    dismissRescheduleFallbackNotification();
    return true;
  }
  return handleNotificationItemFocus(event);
}

export function shouldCloseNotificationCenterForButton(button) {
  const dataset = button?.dataset || {};
  return NOTIFICATION_CLOSE_DATASET_KEYS.some((key) => dataset[key] !== undefined);
}

export async function dispatchNotificationCenterTaskButtonClick(
  event,
  button,
  handleTaskClick
) {
  if (shouldCloseNotificationCenterForButton(button)) {
    closeNotificationCenter();
  }
  await handleTaskClick(event, { switchView: false });
  if (!button?.dataset?.taskMenuPanelToggle) {
    syncNotificationToggleState();
  }
}

export function handleNotificationToggleClick() {
  window.dispatchEvent?.(new CustomEvent("skedpal:notification-center-open"));
  openNotificationCenter({ tab: "notifications" });
}

export async function handleNotificationMarkAllReadClick(event) {
  event?.preventDefault?.();
  event?.stopPropagation?.();
  await markAllNotificationCenterRead();
}

export function handleNotificationSelectAllClick(event) {
  event?.preventDefault?.();
  event?.stopPropagation?.();
  selectAllNotificationCenterRead();
}

export async function handleNotificationCenterClick(event) {
  if (handleNotificationCenterControlClick(event)) {return;}
  if (handleNotificationTaskMenuToggle(event)) {
    return;
  }
  if (handleReportDelayClick(event)) {
    syncNotificationToggleState();
    return;
  }
  if (handleNotificationTaskDetailsToggle(event)) {
    syncNotificationToggleState();
    return;
  }
  if (await handleNotificationActivityUndo(event)) {return;}
  const button = event.target?.closest?.("button");
  if (!button) {return;}
  const { handleTaskListClick } = await import("./tasks/task-list-actions.js");
  await dispatchNotificationCenterTaskButtonClick(event, button, handleTaskListClick);
}

export function handleNotificationCenterDoubleClick(event) {
  if (handleNotificationTaskZoom(event)) {
    closeNotificationCenter();
    syncNotificationToggleState();
  }
}

export function handleNotificationCenterDocumentClick(event) {
  if (!isNotificationCenterOpen()) {return;}
  if (domRefs.appShell?.dataset?.activeView === "notifications") {return;}
  const target = event.target;
  if (target?.closest?.("#notification-center-panel")) {return;}
  if (target?.closest?.("[data-notification-toggle]")) {return;}
  closeNotificationCenter();
}

export function handleNotificationCenterEscape(event) {
  if (event.key !== "Escape" || !isNotificationCenterOpen()) {return false;}
  if (domRefs.appShell?.dataset?.activeView === "notifications") {return false;}
  closeNotificationCenter();
  return true;
}
