import { SIX_THOUSAND_FIVE_HUNDRED, domRefs } from "./constants.js";
import { buildRescheduleFallbackNotificationItem } from "./reschedule-fallback-notification.js";
import { state } from "./state/page-state.js";
import {
  buildNotificationCenterTaskRow,
  buildNotificationTaskRowContext,
  getNotificationTaskRows
} from "./notification-center-task-rows.js";

const NOTIFICATION_CENTER_TAB_NOTIFICATIONS = "notifications";
const NOTIFICATION_CENTER_TAB_ACTIVITIES = "activities";
const NOTIFICATION_ACTIVITY_LIMIT = 12;
const NOTIFICATION_BADGE_CAP = 99;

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

function getNotificationCenterNodes() {
  const getById = typeof document?.getElementById === "function"
    ? (id) => document.getElementById(id)
    : () => null;
  return {
    panel: getById("notification-center-panel") || domRefs.notificationCenterPanel,
    content: getById("notification-center-content") || domRefs.notificationCenterContent,
    notificationsTab: getById("notification-center-tab-notifications") ||
      domRefs.notificationCenterNotificationsTab,
    activitiesTab: getById("notification-center-tab-activities") ||
      domRefs.notificationCenterActivitiesTab
  };
}

function buildNotificationToggleLabel(issueCount) {
  if (issueCount <= 0) {return "Notifications";}
  const labelCount = issueCount > NOTIFICATION_BADGE_CAP
    ? `${NOTIFICATION_BADGE_CAP}+`
    : String(issueCount);
  const noun = issueCount === 1 ? "alert" : "alerts";
  return `Notifications (${labelCount} ${noun})`;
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

function clearNodeChildren(node) {
  if (!node) {return;}
  if (typeof node.replaceChildren === "function") {
    node.replaceChildren();
    return;
  }
  node.children = [];
  node.textContent = "";
}

function appendActivity(message, kind = "info") {
  const text = String(message || "").trim();
  if (!text) {return;}
  const latest = state.notificationActivityItems?.[0];
  if (latest?.message === text && latest?.kind === kind) {return;}
  const nextItems = [
    {
      id: `activity-${Date.now()}-${kind}`,
      kind,
      message: text,
      createdAt: new Date().toISOString()
    },
    ...(state.notificationActivityItems || [])
  ];
  state.notificationActivityItems = nextItems.slice(0, NOTIFICATION_ACTIVITY_LIMIT);
}

function getOverdueReminderEntries(tasks = state.tasksCache) {
  const nowTime = Date.now();
  const entries = [];
  (tasks || []).forEach((task) => {
    if (task?.completed) {return;}
    const reminders = Array.isArray(task?.reminders) ? task.reminders : [];
    let overdueCount = 0;
    let earliestTime = Number.POSITIVE_INFINITY;
    reminders.forEach((entry) => {
      if (!entry || entry.dismissedAt) {return;}
      const remindTime = Date.parse(entry.remindAt);
      if (!Number.isFinite(remindTime) || remindTime > nowTime) {return;}
      overdueCount += 1;
      earliestTime = Math.min(earliestTime, remindTime);
    });
    if (overdueCount <= 0) {return;}
    entries.push({
      id: task?.id || `reminder-${entries.length}`,
      title: task?.title || "Untitled task",
      message: `${overdueCount} overdue reminder${overdueCount === 1 ? "" : "s"}`,
      createdAt: Number.isFinite(earliestTime) ? new Date(earliestTime).toISOString() : ""
    });
  });
  if (!entries.length && Number(state.reminderBannerCount) > 0) {
    const count = Number(state.reminderBannerCount);
    entries.push({
      id: "reminder-summary",
      title: "Overdue reminders",
      message: `You have ${count} overdue reminder${count === 1 ? "" : "s"}.`,
      createdAt: ""
    });
  }
  return entries.sort((a, b) => {
    const left = Date.parse(a.createdAt || "") || Number.POSITIVE_INFINITY;
    const right = Date.parse(b.createdAt || "") || Number.POSITIVE_INFINITY;
    return left - right;
  });
}

function getNotificationSummaryIssueCount(text) {
  const summary = String(text || "");
  if (summary.startsWith("Missed ")) {return 1;}
  if (summary === "At risk" || summary === "Last chance") {return 1;}
  if (summary.includes("overdue reminder")) {
    const [countText] = summary.split(" ");
    const count = Number(countText);
    return Number.isFinite(count) && count > 0 ? count : 1;
  }
  return 0;
}

function getNotificationTaskRowIssueCount(row) {
  if (!row) {return 0;}
  const summaryCount = (row.notificationSummaryTexts || [])
    .reduce((sum, text) => sum + getNotificationSummaryIssueCount(text), 0);
  return summaryCount + (row.firstOccurrenceUnscheduled ? 1 : 0);
}

function getNotificationTaskIssueCount(tasks = state.tasksCache) {
  const taskIssueCount = getNotificationTaskRows(tasks)
    .reduce((sum, row) => sum + getNotificationTaskRowIssueCount(row), 0);
  return taskIssueCount || Number(state.reminderBannerCount) || 0;
}

function getNotificationIssueCount() {
  return getNotificationTaskIssueCount() +
    (Number(state.needsSchedulingNoticeCount) || 0) +
    (state.rescheduleFallbackNoticeActive ? Number(state.rescheduleFallbackNoticeCount) || 0 : 0);
}

function buildNeedsSchedulingNotificationItem() {
  const count = Number(state.needsSchedulingNoticeCount) || 0;
  if (count <= 0) {return null;}
  return {
    id: "needs-scheduling",
    title: "Needs scheduling",
    message: `${count} ${count === 1 ? "task needs" : "tasks need"} scheduling.`,
    count,
    variant: "warning",
    createdAt: new Date().toISOString()
  };
}

function getNotificationCenterItems() {
  const items = getOverdueReminderEntries().filter((entry) => entry.id === "reminder-summary");
  const needsSchedulingItem = buildNeedsSchedulingNotificationItem();
  if (needsSchedulingItem) {
    items.unshift(needsSchedulingItem);
  }
  const fallbackItem = buildRescheduleFallbackNotificationItem();
  if (fallbackItem) {
    items.unshift(fallbackItem);
  }
  const { banner, message } = getNotificationNodes();
  const bannerMessage = String(message?.textContent || "").trim();
  if (isNotificationBannerVisible(banner) && bannerMessage) {
    items.unshift({
      id: "active-banner",
      title: "Latest alert",
      message: bannerMessage,
      createdAt: new Date().toISOString()
    });
  }
  return items;
}

function formatActivityTime(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {return "";}
  return date.toLocaleTimeString([], {
    hour: "numeric",
    minute: "2-digit"
  });
}

function buildNotificationCenterEmptyState(title, subtitle) {
  const wrap = document.createElement("div");
  wrap.className = "notification-center__empty";
  wrap.setAttribute("data-test-skedpal", "notification-center-empty");

  const art = document.createElement("div");
  art.className = "notification-center__empty-art";
  art.setAttribute("data-test-skedpal", "notification-center-empty-art");
  art.innerHTML = `
    <svg viewBox="0 0 120 120" width="120" height="120" fill="none" xmlns="http://www.w3.org/2000/svg" data-test-skedpal="notification-center-empty-icon">
      <path d="M28 42c12-18 52-20 64-6 9 10 4 24-5 31-9 7-10 17-26 21-16 4-37-6-41-20-4-14-2-15 8-26Z" fill="rgba(var(--color-slate-700-rgb),0.38)"></path>
      <path d="M59 38c4-2 11-2 15 0l11 6c3 2 5 5 5 9v7c0 5-2 8-5 10l-11 6c-4 2-11 2-15 0l-11-6c-3-2-5-5-5-10v-7c0-4 2-7 5-9l11-6Z" fill="rgba(var(--color-slate-800-rgb),0.9)" stroke="rgba(var(--color-slate-600-rgb),0.85)"></path>
      <path d="M51 51c0-8 6-13 13-13h1l13 27h-14c-7 0-13-6-13-14Z" fill="var(--color-blue-400)"></path>
      <path d="M60 34v-6M50 37l-4-5M71 36l4-5" stroke="var(--color-blue-400)" stroke-width="3" stroke-linecap="round"></path>
      <path d="M59 69c0 6 4 11 10 12" stroke="var(--color-slate-200)" stroke-width="4" stroke-linecap="round"></path>
    </svg>
  `;

  const heading = document.createElement("div");
  heading.className = "notification-center__empty-title";
  heading.textContent = title;
  heading.setAttribute("data-test-skedpal", "notification-center-empty-title");

  const text = document.createElement("div");
  text.className = "notification-center__empty-subtitle";
  text.textContent = subtitle;
  text.setAttribute("data-test-skedpal", "notification-center-empty-subtitle");

  wrap.appendChild(art);
  wrap.appendChild(heading);
  wrap.appendChild(text);
  return wrap;
}

function buildNotificationCenterItem(item, index) {
  const wrap = document.createElement("div");
  wrap.className = `notification-center__item${
    item.variant ? ` notification-center__item--${item.variant}` : ""
  }`;
  wrap.setAttribute("data-test-skedpal", "notification-center-item");

  const header = document.createElement("div");
  header.className = "notification-center__item-header";
  header.setAttribute("data-test-skedpal", `notification-center-item-header-${index}`);

  const titleWrap = document.createElement("div");
  titleWrap.className = "notification-center__item-title-wrap";
  titleWrap.setAttribute("data-test-skedpal", `notification-center-item-title-wrap-${index}`);

  const title = document.createElement("div");
  title.className = "notification-center__item-title";
  title.textContent = item.title || "Notification";
  title.setAttribute("data-test-skedpal", `notification-center-item-title-${index}`);
  titleWrap.appendChild(title);

  if (Number(item.count) > 0) {
    const badge = document.createElement("span");
    badge.className = "notification-center__item-badge";
    badge.textContent = String(item.count);
    badge.setAttribute("data-test-skedpal", `notification-center-item-badge-${index}`);
    titleWrap.appendChild(badge);
  }

  header.appendChild(titleWrap);

  if (item.dismissible) {
    const dismissButton = document.createElement("button");
    dismissButton.type = "button";
    dismissButton.className = "notification-center__item-dismiss";
    dismissButton.textContent = "Dismiss";
    dismissButton.dataset.dismissRescheduleFallback = "true";
    dismissButton.setAttribute("data-dismiss-reschedule-fallback", "true");
    dismissButton.setAttribute("data-test-skedpal", `notification-center-item-dismiss-${index}`);
    header.appendChild(dismissButton);
  }

  const message = document.createElement("div");
  message.className = "notification-center__item-message";
  message.textContent = item.message || "";
  message.setAttribute("data-test-skedpal", `notification-center-item-message-${index}`);

  wrap.appendChild(header);
  wrap.appendChild(message);
  if (Array.isArray(item.affectedTasks) && item.affectedTasks.length) {
    const tasks = document.createElement("div");
    tasks.className = "notification-center__item-actions";
    tasks.setAttribute("data-test-skedpal", `notification-center-item-actions-${index}`);
    item.affectedTasks.forEach((task, taskIndex) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "notification-center__item-link";
      button.textContent = task.title || "Untitled task";
      button.dataset.focusNotificationTask = task.id || "";
      button.dataset.taskId = task.id || "";
      button.dataset.sectionId = task.sectionId || "";
      button.dataset.subsectionId = task.subsectionId || "";
      button.setAttribute("data-focus-notification-task", task.id || "");
      button.setAttribute("data-test-skedpal", `notification-center-item-focus-${index}-${taskIndex}`);
      tasks.appendChild(button);
    });
    wrap.appendChild(tasks);
  }
  return wrap;
}

function buildNotificationCenterActivityItem(item, index) {
  const wrap = document.createElement("div");
  wrap.className = "notification-center__item";
  wrap.setAttribute("data-test-skedpal", "notification-center-activity-item");

  const meta = document.createElement("div");
  meta.className = "notification-center__item-meta";
  meta.textContent = formatActivityTime(item.createdAt) || "Just now";
  meta.setAttribute("data-test-skedpal", `notification-center-activity-meta-${index}`);

  const message = document.createElement("div");
  message.className = "notification-center__item-message";
  message.textContent = item.message || "";
  message.setAttribute("data-test-skedpal", `notification-center-activity-message-${index}`);

  wrap.appendChild(meta);
  wrap.appendChild(message);
  return wrap;
}

function renderNotificationCenterContent() {
  const { content } = getNotificationCenterNodes();
  if (!content || typeof document?.createElement !== "function") {return;}
  clearNodeChildren(content);
  if (state.notificationCenterTab === NOTIFICATION_CENTER_TAB_ACTIVITIES) {
    const activities = state.notificationActivityItems || [];
    if (!activities.length) {
      content.appendChild(
        buildNotificationCenterEmptyState(
          "No activity yet",
          "Recent alerts and undo messages will appear here"
        )
      );
      return;
    }
    activities.forEach((item, index) => {
      content.appendChild(buildNotificationCenterActivityItem(item, index));
    });
    return;
  }
  const taskRows = getNotificationTaskRows();
  const items = getNotificationCenterItems();
  if (!taskRows.length && !items.length) {
    content.appendChild(
      buildNotificationCenterEmptyState(
        "No notifications",
        "Shared list messages will appear here"
      )
    );
    return;
  }
  items.forEach((item, index) => {
    content.appendChild(buildNotificationCenterItem(item, index));
  });
  if (taskRows.length) {
    const context = buildNotificationTaskRowContext(taskRows);
    taskRows.forEach((row) => {
      content.appendChild(buildNotificationCenterTaskRow(row, context));
    });
  }
}

function syncNotificationCenterTabs() {
  const { panel, notificationsTab, activitiesTab } = getNotificationCenterNodes();
  if (panel) {
    toggleNodeClass(panel, "hidden", !state.notificationCenterOpen);
    setNodeAttribute(panel, "aria-hidden", state.notificationCenterOpen ? "false" : "true");
  }
  const showNotifications = state.notificationCenterTab !== NOTIFICATION_CENTER_TAB_ACTIVITIES;
  if (notificationsTab) {
    toggleNodeClass(notificationsTab, "notification-center__tab--active", showNotifications);
    setNodeAttribute(notificationsTab, "aria-pressed", showNotifications ? "true" : "false");
  }
  if (activitiesTab) {
    toggleNodeClass(activitiesTab, "notification-center__tab--active", !showNotifications);
    setNodeAttribute(activitiesTab, "aria-pressed", showNotifications ? "false" : "true");
  }
}

export function isNotificationCenterOpen() {
  return Boolean(state.notificationCenterOpen);
}

export function setNotificationCenterTab(tab) {
  if (
    tab !== NOTIFICATION_CENTER_TAB_NOTIFICATIONS &&
    tab !== NOTIFICATION_CENTER_TAB_ACTIVITIES
  ) {
    return;
  }
  state.notificationCenterTab = tab;
  syncNotificationCenterTabs();
  renderNotificationCenterContent();
}

export function openNotificationCenter(options = {}) {
  state.notificationCenterOpen = true;
  if (options.tab) {
    setNotificationCenterTab(options.tab);
  } else {
    syncNotificationCenterTabs();
    renderNotificationCenterContent();
  }
  syncNotificationToggleState();
}

export function closeNotificationCenter() {
  if (!state.notificationCenterOpen) {return;}
  state.notificationCenterOpen = false;
  syncNotificationCenterTabs();
  syncNotificationToggleState();
}

export function isNotificationBannerVisible(banner = getNotificationNodes().banner) {
  return Boolean(banner?.classList && !banner.classList.contains("hidden"));
}

export function syncNotificationToggleState() {
  const { button, badge } = getNotificationToggleNodes();
  const issueCount = getNotificationIssueCount();
  const active = (
    state.notificationCenterOpen ||
    isNotificationBannerVisible() ||
    issueCount > 0
  );
  if (button) {
    setNodeAttribute(button, "aria-pressed", active ? "true" : "false");
    const buttonLabel = buildNotificationToggleLabel(issueCount);
    setNodeAttribute(button, "aria-label", buttonLabel);
    setNodeAttribute(button, "title", buttonLabel);
    toggleNodeClass(button, "border-lime-400", active);
    toggleNodeClass(button, "bg-lime-400/10", state.notificationCenterOpen);
    toggleNodeClass(button, "text-lime-300", active);
  }
  if (badge) {
    const showCount = issueCount > 0;
    let badgeText = "";
    if (showCount) {
      badgeText = issueCount > NOTIFICATION_BADGE_CAP
        ? `${NOTIFICATION_BADGE_CAP}+`
        : String(issueCount);
    }
    badge.textContent = badgeText;
    toggleNodeClass(badge, "hidden", !showCount);
    toggleNodeClass(badge, "inline-flex", showCount);
    toggleNodeClass(badge, "bg-[color:var(--color-red-600)]", showCount);
  }
  syncNotificationCenterTabs();
  if (state.notificationCenterOpen) {
    renderNotificationCenterContent();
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
  messageNode.textContent = String(message || "");
  if (options.trackActivity !== false) {
    appendActivity(message, "undo");
  }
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
  messageNode.textContent = String(message || "");
  appendActivity(message, "notification");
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
