import {
  closeNotificationCenter,
  isNotificationCenterOpen,
  openNotificationCenter,
  setNotificationCenterTab
} from "./notifications.js";

export function handleNotificationToggleClick() {
  openNotificationCenter({ tab: "notifications" });
}

export function handleNotificationCenterClick(event) {
  const tabButton = event.target?.closest?.("[data-notification-center-tab]");
  const tab = tabButton?.dataset?.notificationCenterTab || "";
  if (!tab) {return;}
  setNotificationCenterTab(tab);
}

export function handleNotificationCenterDocumentClick(event) {
  if (!isNotificationCenterOpen()) {return;}
  const target = event.target;
  if (target?.closest?.("#notification-center-panel")) {return;}
  if (target?.closest?.("#notification-toggle")) {return;}
  closeNotificationCenter();
}

export function handleNotificationCenterEscape(event) {
  if (event.key !== "Escape" || !isNotificationCenterOpen()) {return false;}
  closeNotificationCenter();
  return true;
}
