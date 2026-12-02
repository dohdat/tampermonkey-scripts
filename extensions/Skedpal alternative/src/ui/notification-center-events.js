import { domRefs, reminderIconSvg } from "./constants.js";
import { handleTaskMenuMoveSearchInput } from "./tasks/task-menu-move-search.js";
import {
  handleNotificationCenterClick,
  handleNotificationCenterDocumentClick,
  handleNotificationCenterDoubleClick,
  handleNotificationMarkAllReadClick,
  handleNotificationSelectAllClick,
  handleNotificationToggleClick
} from "./notification-center-listeners.js";

function getSelectAllButton() {
  return typeof document?.getElementById === "function"
    ? document.getElementById("notification-center-select-all")
    : null;
}

function getMarkReadButton() {
  return typeof document?.getElementById === "function"
    ? document.getElementById("notification-center-mark-read")
    : null;
}

function getNotificationToggleButtons() {
  const queried = typeof document?.querySelectorAll === "function"
    ? [...document.querySelectorAll("[data-notification-toggle]")]
    : [];
  return [
    ...new Set([
      ...queried,
      ...(domRefs.notificationToggleButtons || []),
      domRefs.notificationToggleButton
    ].filter(Boolean))
  ];
}

function addManagedListener(cleanupFns, node, type, handler) {
  if (typeof node?.addEventListener !== "function") {return;}
  node.addEventListener(type, handler);
  cleanupFns.push(() => node.removeEventListener?.(type, handler));
}

export function registerNotificationCenterHandlers() {
  const cleanupFns = [];
  const selectAllButton = getSelectAllButton();
  const markReadButton = getMarkReadButton();
  getNotificationToggleButtons().forEach((notificationToggleButton) => {
    const icon = notificationToggleButton.querySelector?.("[data-notification-toggle-icon]");
    if (icon) {icon.innerHTML = reminderIconSvg;}
    addManagedListener(
      cleanupFns,
      notificationToggleButton,
      "click",
      handleNotificationToggleClick
    );
  });
  if (domRefs.notificationCenterPanel) {
    addManagedListener(
      cleanupFns,
      domRefs.notificationCenterPanel,
      "click",
      handleNotificationCenterClick
    );
    addManagedListener(
      cleanupFns,
      domRefs.notificationCenterPanel,
      "dblclick",
      handleNotificationCenterDoubleClick
    );
    addManagedListener(
      cleanupFns,
      domRefs.notificationCenterPanel,
      "input",
      handleTaskMenuMoveSearchInput
    );
  }
  if (markReadButton) {
    addManagedListener(cleanupFns, markReadButton, "click", handleNotificationMarkAllReadClick);
  }
  if (selectAllButton) {
    addManagedListener(cleanupFns, selectAllButton, "click", handleNotificationSelectAllClick);
  }
  document.addEventListener("mousedown", handleNotificationCenterDocumentClick);
  cleanupFns.push(() =>
    document.removeEventListener("mousedown", handleNotificationCenterDocumentClick)
  );
  return () => {
    cleanupFns.forEach((cleanup) => cleanup());
  };
}
