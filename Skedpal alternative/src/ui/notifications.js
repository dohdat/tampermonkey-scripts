import {
  SIX_THOUSAND_FIVE_HUNDRED,
  NOTIFICATION_TYPE_ACTIVE,
  NOTIFICATION_TYPE_NEEDS_SCHEDULING,
  TASK_DEADLINE_NOTIFICATION_SOURCE,
  domRefs
} from "./constants.js";
import { buildRescheduleFallbackNotificationItem } from "./reschedule-fallback-notification.js";
import { state } from "./state/page-state.js";
import {
  buildNotificationCenterTaskRow,
  buildNotificationTaskRowContext,
  getNotificationTaskRows
} from "./notification-center-task-rows.js";
import {
  clearNotificationSelectedReadIds,
  getNotificationItemReadId,
  getNotificationReadIdsForRows,
  getNotificationSelectedReadIds,
  getNotificationTaskRowReadId,
  isNotificationRead,
  markNotificationReadIds,
  pruneNotificationSelectedReadIds,
  toggleNotificationSelected
} from "./notification-read-state.js";
import {
  appendTaskRowUnreadDot,
  buildNotificationCenterActivityItem,
  buildNotificationCenterEmptyState,
  buildNotificationCenterItem
} from "./notification-center-dom.js";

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
  const queryAll = typeof document?.querySelectorAll === "function"
    ? (selector) => [...document.querySelectorAll(selector)]
    : () => [];
  const uniqueNodes = (nodes) => [...new Set(nodes.filter(Boolean))];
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
      domRefs.notificationCenterActivitiesTab,
    markReadButton: getById("notification-center-mark-read")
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

function setNodeDisabled(node, disabled) {
  if (!node) {return;}
  node.disabled = Boolean(disabled);
  setNodeAttribute(node, "aria-disabled", disabled ? "true" : "false");
}

function syncNotificationCenterReadControls() {
  const { markReadButton } = getNotificationCenterNodes();
  if (!markReadButton) {return;}
  setNodeDisabled(
    markReadButton,
    state.notificationCenterTab === NOTIFICATION_CENTER_TAB_ACTIVITIES ||
      getNotificationSelectedReadIds().size === 0
  );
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
  const deadlineNotificationCount = Number(row.notificationDeadlineNotificationCount) || 0;
  const staleOneOffCount = row.staleOneOffTask &&
    !isNotificationRead(getNotificationTaskRowReadId(row))
    ? 1
    : 0;
  return summaryCount +
    deadlineNotificationCount +
    (row.firstOccurrenceUnscheduled ? 1 : 0) +
    staleOneOffCount;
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
    title: "Needs a schedule",
    message: `${count} ${count === 1 ? "task needs" : "tasks need"} scheduling.`,
    count,
    iconType: NOTIFICATION_TYPE_NEEDS_SCHEDULING,
    variant: "warning",
    createdAt: new Date().toISOString()
  };
}

function isTaskIssueBannerMessage(message) {
  const text = String(message || "").trim();
  return text.startsWith("Due soon:") ||
    text.includes("overdue reminder") ||
    text.includes("due soon notification");
}

function isUndoBannerVisible(banner = getNotificationNodes().banner) {
  return isNotificationBannerVisible(banner) &&
    typeof state.notificationUndoHandler === "function";
}

function isActiveAlertBannerVisible(banner = getNotificationNodes().banner) {
  return isNotificationBannerVisible(banner) && !isUndoBannerVisible(banner);
}

function shouldShowActiveBannerItem(banner, bannerMessage, taskRows = []) {
  if (!isActiveAlertBannerVisible(banner) || !bannerMessage) {return false;}
  if (taskRows.length && isTaskIssueBannerMessage(bannerMessage)) {return false;}
  return true;
}

function hideDuplicateTaskIssueBanner(tab = state.notificationCenterTab) {
  if (tab === NOTIFICATION_CENTER_TAB_ACTIVITIES) {return;}
  const { banner, message } = getNotificationNodes();
  const bannerMessage = String(message?.textContent || "").trim();
  if (
    isNotificationBannerVisible(banner) &&
    isTaskIssueBannerMessage(bannerMessage) &&
    getNotificationTaskRows().length
  ) {
    hideNotificationBanner();
  }
}

function getNotificationCenterItems(taskRows = []) {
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
  if (shouldShowActiveBannerItem(banner, bannerMessage, taskRows)) {
    items.unshift({
      id: "active-banner",
      title: "Latest alert",
      message: bannerMessage,
      iconType: NOTIFICATION_TYPE_ACTIVE,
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

function renderNotificationCenterContent() {
  const { content } = getNotificationCenterNodes();
  if (!content || typeof document?.createElement !== "function") {return;}
  clearNodeChildren(content);
  if (state.notificationCenterTab === NOTIFICATION_CENTER_TAB_ACTIVITIES) {
    const activities = state.notificationActivityItems || [];
    syncNotificationCenterReadControls();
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
      content.appendChild(buildNotificationCenterActivityItem(item, index, formatActivityTime));
    });
    return;
  }
  const allTaskRows = getNotificationTaskRows();
  const allItems = getNotificationCenterItems(allTaskRows);
  const taskRows = allTaskRows.filter((row) =>
    !isNotificationRead(getNotificationTaskRowReadId(row))
  );
  const items = allItems.filter((item) =>
    !isNotificationRead(getNotificationItemReadId(item))
  );
  pruneNotificationSelectedReadIds(
    getNotificationReadIdsForRows(taskRows, items, state.notificationCenterTab)
  );
  syncNotificationCenterReadControls();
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
      const rowNode = buildNotificationCenterTaskRow(row, context);
      appendTaskRowUnreadDot(rowNode, row);
      content.appendChild(rowNode);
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

async function dismissSelectedDueSoonNotifications(taskRows = [], selectedIds = [], options = {}) {
  const selectedIdSet = new Set(selectedIds);
  const taskIds = taskRows
    .filter((row) => (
      Number(row.notificationDeadlineNotificationCount) > 0 &&
      selectedIdSet.has(getNotificationTaskRowReadId(row))
    ))
    .map((row) => row.id)
    .filter(Boolean);
  const uniqueTaskIds = [...new Set(taskIds)];
  if (!uniqueTaskIds.length) {return;}
  const dismissFn = options.dismissDueSoonNotificationFn ||
    (await import("./tasks/task-reminders.js")).dismissOverdueTaskReminders;
  await Promise.all(uniqueTaskIds.map((taskId) =>
    dismissFn(taskId, { source: TASK_DEADLINE_NOTIFICATION_SOURCE })
  ));
}

export async function markAllNotificationCenterRead(options = {}) {
  const selectedIds = [...getNotificationSelectedReadIds()];
  if (!selectedIds.length || state.notificationCenterTab === NOTIFICATION_CENTER_TAB_ACTIVITIES) {
    syncNotificationCenterReadControls();
    return;
  }
  await dismissSelectedDueSoonNotifications(getNotificationTaskRows(), selectedIds, options);
  markNotificationReadIds(selectedIds);
  clearNotificationSelectedReadIds();
  renderNotificationCenterContent();
  syncNotificationToggleState();
}

export function toggleNotificationCenterSelection(readId) {
  toggleNotificationSelected(readId);
  renderNotificationCenterContent();
}

export function openNotificationCenter(options = {}) {
  state.notificationCenterOpen = true;
  hideDuplicateTaskIssueBanner(options.tab || state.notificationCenterTab);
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
  const { buttons, badges } = getNotificationToggleNodes();
  const issueCount = getNotificationIssueCount();
  const hasActiveAlert = isActiveAlertBannerVisible() || issueCount > 0;
  buttons.forEach((button) => {
    setNodeAttribute(button, "aria-pressed", state.notificationCenterOpen ? "true" : "false");
    const buttonLabel = buildNotificationToggleLabel(issueCount);
    setNodeAttribute(button, "aria-label", buttonLabel);
    setNodeAttribute(button, "title", buttonLabel);
    toggleNodeClass(button, "border-lime-400", hasActiveAlert);
    toggleNodeClass(button, "bg-lime-400/10", state.notificationCenterOpen && hasActiveAlert);
    toggleNodeClass(button, "text-lime-300", hasActiveAlert);
  });
  badges.forEach((badge) => {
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
  });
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
