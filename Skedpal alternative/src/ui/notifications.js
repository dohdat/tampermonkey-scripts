import { SIX_THOUSAND_FIVE_HUNDRED, domRefs } from "./constants.js";
import { state } from "./state/page-state.js";

function setNotificationBannerPosition(banner, position = "bottom") {
  if (!banner?.classList) {return;}
  banner.classList.remove("notification-banner--top");
  if (position === "top") {
    banner.classList.add("notification-banner--top");
  }
}

function getNotificationNodes() {
  const getById = typeof document?.getElementById === "function"
    ? (id) => document.getElementById(id)
    : () => null;
  return {
    banner: getById("notification-banner") || domRefs.notificationBanner,
    message: getById("notification-message") || domRefs.notificationMessage,
    undoButton: getById("notification-undo") || domRefs.notificationUndoButton,
    closeButton: getById("notification-close") || domRefs.notificationCloseButton
  };
}

function getNotificationToggleNodes() {
  const getById = typeof document?.getElementById === "function"
    ? (id) => document.getElementById(id)
    : () => null;
  return {
    button: getById("notification-toggle") || domRefs.notificationToggleButton,
    badge: getById("notification-toggle-badge") || domRefs.notificationToggleBadge
  };
}

function setNodeAttribute(node, name, value) {
  if (!node) {return;}
  if (typeof node.setAttribute === "function") {
    node.setAttribute(name, value);
    return;
  }
  if (node.attributes) {
    node.attributes[name] = value;
  }
}

function toggleNodeClass(node, className, force) {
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

export function isNotificationBannerVisible(banner = getNotificationNodes().banner) {
  return Boolean(banner?.classList && !banner.classList.contains("hidden"));
}

export function syncNotificationToggleState() {
  const { button, badge } = getNotificationToggleNodes();
  const active = isNotificationBannerVisible() || Number(state.reminderBannerCount) > 0;
  if (button) {
    setNodeAttribute(button, "aria-pressed", active ? "true" : "false");
    toggleNodeClass(button, "border-lime-400", active);
    toggleNodeClass(button, "bg-lime-400/10", active);
    toggleNodeClass(button, "text-lime-300", active);
  }
  if (badge) {
    toggleNodeClass(badge, "hidden", !active);
  }
}

export function isTypingTarget(target) {
  if (!target) {return false;}
  const tag = target.tagName;
  if (!tag) {return false;}
  const name = tag.toLowerCase();
  return (
    target.isContentEditable ||
    name === "input" ||
    name === "textarea" ||
    name === "select" ||
    name === "option"
  );
}

export function hideNotificationBanner() {
  if (state.notificationHideTimeout) {
    clearTimeout(state.notificationHideTimeout);
    state.notificationHideTimeout = null;
  }
  const { banner, undoButton, closeButton } = getNotificationNodes();
  banner?.classList?.add("hidden");
  setNotificationBannerPosition(banner);
  if (undoButton) {
    undoButton.disabled = false;
    undoButton.classList?.remove("hidden");
    undoButton.onclick = null;
  }
  if (closeButton) {
    closeButton.classList?.add("hidden");
    closeButton.onclick = null;
  }
  state.notificationUndoHandler = null;
  syncNotificationToggleState();
}

export function showUndoBanner(message, undoHandler, options = {}) {
  const { banner, message: messageNode, undoButton, closeButton } = getNotificationNodes();
  if (!banner || !messageNode || !undoButton) {return;}
  hideNotificationBanner();
  setNotificationBannerPosition(banner, options.position);
  messageNode.textContent = message;
  state.notificationUndoHandler = undoHandler;
  state.notificationRestoreHandler = () => showUndoBanner(message, undoHandler, options);
  banner.classList?.remove("hidden");
  undoButton.classList?.remove("hidden");
  undoButton.disabled = false;
  if (closeButton) {
    closeButton.classList?.remove("hidden");
    closeButton.onclick = () => {
      hideNotificationBanner();
    };
  }
  undoButton.onclick = async () => {
    undoButton.disabled = true;
    try {
      await state.notificationUndoHandler?.();
    } catch (error) {
      console.error("Undo failed", error);
    }
    hideNotificationBanner();
  };
  state.notificationHideTimeout = window.setTimeout(() => {
    hideNotificationBanner();
  }, SIX_THOUSAND_FIVE_HUNDRED);
  syncNotificationToggleState();
}

export function showNotificationBanner(message, options = {}) {
  const { autoHideMs = 0 } = options;
  const { banner, message: messageNode, undoButton, closeButton } = getNotificationNodes();
  if (!banner || !messageNode) {return;}
  hideNotificationBanner();
  setNotificationBannerPosition(banner, options.position);
  messageNode.textContent = message;
  state.notificationRestoreHandler = () => showNotificationBanner(message, {
    ...options,
    autoHideMs: 0
  });
  if (undoButton) {
    undoButton.classList?.add("hidden");
    undoButton.disabled = true;
    undoButton.onclick = null;
  }
  if (closeButton) {
    closeButton.classList?.remove("hidden");
    closeButton.onclick = () => {
      hideNotificationBanner();
    };
  }
  banner.classList?.remove("hidden");
  if (autoHideMs > 0) {
    state.notificationHideTimeout = window.setTimeout(() => {
      hideNotificationBanner();
    }, autoHideMs);
  }
  syncNotificationToggleState();
}

export function openLatestNotification() {
  if (typeof state.notificationRestoreHandler !== "function") {return false;}
  state.notificationRestoreHandler();
  return true;
}
