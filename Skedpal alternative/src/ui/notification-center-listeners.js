import {
  closeNotificationCenter,
  isNotificationCenterOpen,
  markAllNotificationCenterRead,
  openNotificationCenter,
  setNotificationCenterTab,
  syncNotificationToggleState,
  toggleNotificationCenterSelection
} from "./notifications.js";
import { dismissRescheduleFallbackNotification } from "./tasks/reschedule-fallback-notice.js";
import { handleReportDelayClick } from "./report-delay.js";
import { state } from "./state/page-state.js";
import { domRefs } from "./constants.js";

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
  "reviewSubsectionOrganization",
  "edit",
  "bulkEdit",
  "remindTask",
  "addSubtask"
];

function getNotificationTaskMenuOpenContainers(menu) {
  const containers = [
    menu?.closest?.(".task-actions-wrap") || null,
    menu?.closest?.(".title-hover-group") || null
  ].filter(Boolean);
  return [...new Set(containers)];
}

function setNotificationTaskMenuOpenState(menu, isOpen) {
  getNotificationTaskMenuOpenContainers(menu).forEach((container) => {
    container.classList?.toggle?.("task-actions-menu-open", isOpen);
  });
}

function closeNotificationTaskMenus(root, exceptTaskId = "") {
  const menus = root?.querySelectorAll?.("[data-task-menu]") || [];
  menus.forEach((menu) => {
    const taskId = menu?.dataset?.taskMenu || "";
    if (exceptTaskId && taskId === exceptTaskId) {return;}
    menu.classList?.add("hidden");
    setNotificationTaskMenuOpenState(menu, false);
    const toggleBtn = root?.querySelector?.(`[data-task-menu-toggle="${taskId}"]`) || null;
    toggleBtn?.setAttribute?.("aria-expanded", "false");
  });
}

function handleNotificationTaskMenuToggle(event) {
  const btn = event.target?.closest?.("[data-task-menu-toggle]");
  const taskId = btn?.dataset?.taskMenuToggle || "";
  if (!taskId) {return false;}
  const panel = btn.closest?.("#notification-center-panel") || null;
  const card = btn.closest?.('[data-test-skedpal="task-card"]') || null;
  const menu = card?.querySelector?.(`[data-task-menu="${taskId}"]`) || null;
  if (!menu) {return false;}
  const willShow = menu.classList?.contains?.("hidden");
  closeNotificationTaskMenus(panel, willShow ? taskId : "");
  menu.classList?.toggle?.("hidden", !willShow);
  setNotificationTaskMenuOpenState(menu, willShow);
  btn.setAttribute?.("aria-expanded", willShow ? "true" : "false");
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
  syncNotificationToggleState();
}

export function handleNotificationToggleClick() {
  window.dispatchEvent?.(new CustomEvent("skedpal:notification-center-open"));
  openNotificationCenter({ tab: "notifications" });
}

export async function handleNotificationMarkAllReadClick(event) {
  event?.preventDefault?.();
  await markAllNotificationCenterRead();
}

export async function handleNotificationCenterClick(event) {
  if (handleNotificationSelectionToggle(event)) {return;}
  const tabButton = event.target?.closest?.("[data-notification-center-tab]");
  const tab = tabButton?.dataset?.notificationCenterTab || "";
  if (tab) {
    setNotificationCenterTab(tab);
    return;
  }
  const dismissFallbackButton = event.target?.closest?.("[data-dismiss-reschedule-fallback]");
  if (dismissFallbackButton) {
    dismissRescheduleFallbackNotification();
    return;
  }
  if (handleNotificationItemFocus(event)) {
    return;
  }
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
  if (target?.closest?.("#notification-toggle")) {return;}
  closeNotificationCenter();
}

export function handleNotificationCenterEscape(event) {
  if (event.key !== "Escape" || !isNotificationCenterOpen()) {return false;}
  if (domRefs.appShell?.dataset?.activeView === "notifications") {return false;}
  closeNotificationCenter();
  return true;
}
