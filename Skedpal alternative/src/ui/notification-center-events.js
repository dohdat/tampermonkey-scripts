import { domRefs } from "./constants.js";
import {
  handleNotificationCenterClick,
  handleNotificationCenterDocumentClick,
  handleNotificationCenterDoubleClick,
  handleNotificationMarkAllReadClick,
  handleNotificationToggleClick
} from "./notification-center-listeners.js";

function getMarkReadButton() {
  return typeof document?.getElementById === "function"
    ? document.getElementById("notification-center-mark-read")
    : null;
}

export function registerNotificationCenterHandlers() {
  const cleanupFns = [];
  const markReadButton = getMarkReadButton();
  if (domRefs.notificationToggleButton) {
    domRefs.notificationToggleButton.addEventListener("click", handleNotificationToggleClick);
    cleanupFns.push(() =>
      domRefs.notificationToggleButton.removeEventListener("click", handleNotificationToggleClick)
    );
  }
  if (domRefs.notificationCenterPanel) {
    domRefs.notificationCenterPanel.addEventListener("click", handleNotificationCenterClick);
    domRefs.notificationCenterPanel.addEventListener("dblclick", handleNotificationCenterDoubleClick);
    cleanupFns.push(() =>
      domRefs.notificationCenterPanel.removeEventListener("click", handleNotificationCenterClick)
    );
    cleanupFns.push(() =>
      domRefs.notificationCenterPanel.removeEventListener("dblclick", handleNotificationCenterDoubleClick)
    );
  }
  if (markReadButton) {
    markReadButton.addEventListener("click", handleNotificationMarkAllReadClick);
    cleanupFns.push(() =>
      markReadButton.removeEventListener("click", handleNotificationMarkAllReadClick)
    );
  }
  document.addEventListener("mousedown", handleNotificationCenterDocumentClick);
  cleanupFns.push(() =>
    document.removeEventListener("mousedown", handleNotificationCenterDocumentClick)
  );
  return () => {
    cleanupFns.forEach((cleanup) => cleanup());
  };
}
