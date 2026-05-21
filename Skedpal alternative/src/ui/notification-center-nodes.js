import { domRefs } from "./constants.js";

function getById(id) {
  return typeof document?.getElementById === "function"
    ? document.getElementById(id)
    : null;
}

function queryAll(selector) {
  return typeof document?.querySelectorAll === "function"
    ? [...document.querySelectorAll(selector)]
    : [];
}

function uniqueNodes(nodes) {
  return [...new Set(nodes.filter(Boolean))];
}

export function getNotificationNodes() {
  return {
    banner: getById("notification-banner") || domRefs.notificationBanner,
    message: getById("notification-message") || domRefs.notificationMessage,
    undoButton: getById("notification-undo") || domRefs.notificationUndoButton,
    closeButton: getById("notification-close") || domRefs.notificationCloseButton
  };
}

export function getNotificationToggleNodes() {
  return {
    buttons: uniqueNodes([
      ...queryAll("[data-notification-toggle]"),
      ...(domRefs.notificationToggleButtons || []),
      getById("notification-toggle"),
      domRefs.notificationToggleButton
    ]),
    badges: uniqueNodes([
      ...queryAll("[data-notification-toggle-badge]"),
      ...(domRefs.notificationToggleBadges || []),
      getById("notification-toggle-badge"),
      domRefs.notificationToggleBadge
    ])
  };
}

export function getNotificationCenterNodes() {
  return {
    panel: getById("notification-center-panel") || domRefs.notificationCenterPanel,
    content: getById("notification-center-content") || domRefs.notificationCenterContent,
    notificationsTab: getById("notification-center-tab-notifications") ||
      domRefs.notificationCenterNotificationsTab,
    activitiesTab: getById("notification-center-tab-activities") ||
      domRefs.notificationCenterActivitiesTab,
    selectAllButton: getById("notification-center-select-all"),
    markReadButton: getById("notification-center-mark-read")
  };
}

export function setNodeAttribute(node, name, value) {
  if (!node) {return;}
  if (typeof node.setAttribute === "function") {
    node.setAttribute(name, value);
    return;
  }
  if (node.attributes) {
    node.attributes[name] = value;
  }
}

export function toggleNodeClass(node, className, force) {
  if (!node?.classList) {return;}
  if (typeof node.classList.toggle === "function") {
    node.classList.toggle(className, force);
    return;
  }
  if (force) {
    node.classList.add?.(className);
  } else {
    node.classList.remove?.(className);
  }
}

export function clearNodeChildren(node) {
  if (!node) {return;}
  if (typeof node.replaceChildren === "function") {
    node.replaceChildren();
    return;
  }
  node.children = [];
  node.textContent = "";
}

export function setNodeDisabled(node, disabled) {
  if (!node) {return;}
  node.disabled = Boolean(disabled);
  setNodeAttribute(node, "aria-disabled", disabled ? "true" : "false");
}
