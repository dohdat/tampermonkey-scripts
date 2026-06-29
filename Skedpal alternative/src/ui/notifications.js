import {
  SIX_THOUSAND_FIVE_HUNDRED,
  NOTIFICATION_TYPE_ACTIVE,
  NOTIFICATION_TYPE_NEEDS_SCHEDULING,
  TASK_DEADLINE_NOTIFICATION_SOURCE
} from "./constants.js";
import { buildRescheduleFallbackNotificationItem } from "./reschedule-fallback-notification.js";
import { persistSelectedStaleOneOffSnoozes } from "./notification-stale-snooze.js";
import {
  appendNotificationActivity,
  clearStoredNotificationActivityUndo
} from "./notification-activity.js";
import { state } from "./state/page-state.js";
import {
  buildNotificationCenterTaskRow,
  buildNotificationTaskRowContext,
  getNotificationTaskRows
} from "./notification-center-task-rows.js";
import { getScheduleSummaryCounts } from "./tasks/schedule-summary.js";
import {
  clearNotificationSelectedReadIds,
  getNotificationItemReadId,
  getNotificationReadIdsForRows,
  getNotificationSelectedReadIds,
  getNotificationTaskRowReadId,
  isNotificationRead,
  markNotificationReadIds,
  pruneNotificationSelectedReadIds,
  selectNotificationReadIds,
  toggleNotificationSelected
} from "./notification-read-state.js";
import { filterActionableNeedsSchedulingTasks } from "./tasks/needs-scheduling-notification-utils.js";
import {
  appendTaskRowUnreadDot,
  buildNotificationCenterActivityItem,
  buildNotificationCenterEmptyState,
  buildNotificationCenterItem
} from "./notification-center-dom.js";
import {
  clearNodeChildren,
  getNotificationCenterNodes,
  getNotificationNodes,
  getNotificationToggleNodes,
  setNodeAttribute,
  setNodeDisabled,
  toggleNodeClass
} from "./notification-center-nodes.js";

const NOTIFICATION_CENTER_TAB_NOTIFICATIONS = "notifications";
const NOTIFICATION_CENTER_TAB_ACTIVITIES = "activities";
const NOTIFICATION_BADGE_CAP = 99;

function setNotificationBannerPosition(banner, position = "bottom") {
  if (!banner?.classList) {return;}
  banner.classList.remove("notification-banner--top");
  if (position === "top") {
    banner.classList.add("notification-banner--top");
  }
}

function buildNotificationToggleLabel(issueCount) {
  if (issueCount <= 0) {return "Notifications";}
  const labelCount = issueCount > NOTIFICATION_BADGE_CAP
    ? `${NOTIFICATION_BADGE_CAP}+`
    : String(issueCount);
  const noun = issueCount === 1 ? "alert" : "alerts";
  return `Notifications (${labelCount} ${noun})`;
}

function getVisibleNotificationSelectReadIds(content) {
  if (typeof content?.querySelectorAll !== "function") {return [];}
  return [...content.querySelectorAll("[data-notification-select]")]
    .map((button) => button?.dataset?.notificationSelect || "")
    .filter(Boolean);
}

function syncNotificationCenterReadControls() {
  const { content, selectAllButton, markReadButton } = getNotificationCenterNodes();
  const visibleReadIds = getVisibleNotificationSelectReadIds(content);
  const selectedIds = getNotificationSelectedReadIds();
  const activitiesActive = state.notificationCenterTab === NOTIFICATION_CENTER_TAB_ACTIVITIES;
  if (selectAllButton) {
    setNodeDisabled(
      selectAllButton,
      activitiesActive ||
        visibleReadIds.length === 0 ||
        visibleReadIds.every((readId) => selectedIds.has(readId))
    );
  }
  if (!markReadButton) {return;}
  setNodeDisabled(
    markReadButton,
    activitiesActive || selectedIds.size === 0
  );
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
      count,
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

function getNotificationItemIssueCount(item) {
  return Math.max(0, Number(item?.count) || 0);
}

function getNotificationIssueCount() {
  const taskRows = getNotificationTaskRows();
  const taskIssueCount = taskRows
    .filter((row) => !isNotificationRead(getNotificationTaskRowReadId(row)))
    .reduce((sum, row) => sum + getNotificationTaskRowIssueCount(row), 0);
  const itemIssueCount = getNotificationCenterItems(taskRows)
    .filter((item) => !isNotificationRead(getNotificationItemReadId(item)))
    .reduce((sum, item) => sum + getNotificationItemIssueCount(item), 0);
  return taskIssueCount + itemIssueCount;
}

function getNeedsSchedulingAffectedTasks() {
  const noticeCount = Number(state.needsSchedulingNoticeCount) || 0;
  if (noticeCount <= 0) {return [];}
  const counts = getScheduleSummaryCounts(state.tasksCache, {
    collapsedTasks: state.collapsedTasks,
    schedulingHorizonDays: state.settingsCache.schedulingHorizonDays
  });
  return filterActionableNeedsSchedulingTasks(counts.unscheduledTasks, {
    allTasks: state.tasksCache,
    settings: state.settingsCache
  }).map((task) => ({
    id: task.id,
    title: task.title,
    sectionId: task.section,
    subsectionId: task.subsection
  }));
}

function buildNeedsSchedulingNotificationItem() {
  const affectedTasks = getNeedsSchedulingAffectedTasks();
  const noticeCount = Number(state.needsSchedulingNoticeCount) || 0;
  const hasLoadedTasks = Array.isArray(state.tasksCache) && state.tasksCache.length > 0;
  const count = affectedTasks.length || (hasLoadedTasks ? 0 : noticeCount);
  if (count <= 0) {return null;}
  return {
    id: `needs-scheduling:${state.needsSchedulingNoticeSignature || count}`,
    title: "Needs a schedule",
    message: `${count} ${count === 1 ? "task needs" : "tasks need"} scheduling.`,
    count,
    affectedTasks,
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
    if (!activities.length) {
      content.appendChild(
        buildNotificationCenterEmptyState(
          "No activity yet",
          "Recent alerts and undo messages will appear here"
        )
      );
      syncNotificationCenterReadControls();
      return;
    }
    activities.forEach((item, index) => {
      content.appendChild(buildNotificationCenterActivityItem(item, index, formatActivityTime));
    });
    syncNotificationCenterReadControls();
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
  if (!taskRows.length && !items.length) {
    content.appendChild(
      buildNotificationCenterEmptyState(
        "No notifications",
        "Shared list messages will appear here"
      )
    );
    syncNotificationCenterReadControls();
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
  syncNotificationCenterReadControls();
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

async function dismissSelectedTaskReminderNotifications(taskRows = [], selectedIds = [], options = {}) {
  const selectedIdSet = new Set(selectedIds);
  const selectedRows = taskRows.filter((row) =>
    row?.id && selectedIdSet.has(getNotificationTaskRowReadId(row))
  );
  const overdueTaskIds = selectedRows
    .filter((row) => Number(row.notificationReminderCount) > 0)
    .map((row) => row.id);
  const dueSoonTaskIds = selectedRows
    .filter((row) =>
      Number(row.notificationReminderCount) <= 0 &&
      Number(row.notificationDeadlineNotificationCount) > 0
    )
    .map((row) => row.id);
  if (!overdueTaskIds.length && !dueSoonTaskIds.length) {return;}
  const dismissOverdueFn = options.dismissOverdueReminderNotificationFn ||
    (await import("./tasks/task-reminders.js")).dismissOverdueTaskReminders;
  const dismissDueSoonFn = options.dismissDueSoonNotificationFn || dismissOverdueFn;
  await Promise.all([
    ...[...new Set(overdueTaskIds)].map((taskId) => dismissOverdueFn(taskId)),
    ...[...new Set(dueSoonTaskIds)].map((taskId) =>
      dismissDueSoonFn(taskId, { source: TASK_DEADLINE_NOTIFICATION_SOURCE })
    )
  ]);
}

export async function markAllNotificationCenterRead(options = {}) {
  const selectedIds = [...getNotificationSelectedReadIds()];
  if (!selectedIds.length || state.notificationCenterTab === NOTIFICATION_CENTER_TAB_ACTIVITIES) {
    syncNotificationCenterReadControls();
    return;
  }
  const taskRows = getNotificationTaskRows();
  await dismissSelectedTaskReminderNotifications(taskRows, selectedIds, options);
  await persistSelectedStaleOneOffSnoozes(taskRows, selectedIds, options);
  markNotificationReadIds(selectedIds);
  clearNotificationSelectedReadIds();
  renderNotificationCenterContent();
  syncNotificationToggleState();
}

export function toggleNotificationCenterSelection(readId) {
  toggleNotificationSelected(readId);
  renderNotificationCenterContent();
}

export function selectAllNotificationCenterRead() {
  if (state.notificationCenterTab === NOTIFICATION_CENTER_TAB_ACTIVITIES) {
    syncNotificationCenterReadControls();
    return;
  }
  const { content } = getNotificationCenterNodes();
  const readIds = getVisibleNotificationSelectReadIds(content);
  if (!readIds.length) {
    syncNotificationCenterReadControls();
    return;
  }
  selectNotificationReadIds(readIds);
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

export function clearNotificationActivityUndo(activityId) {
  const changed = clearStoredNotificationActivityUndo(activityId);
  if (changed && state.notificationCenterOpen) {
    renderNotificationCenterContent();
  }
  return changed;
}

export async function undoNotificationActivity(activityId) {
  const item = (state.notificationActivityItems || []).find((entry) => entry?.id === activityId);
  if (typeof item?.undoHandler !== "function") {return false;}
  try {
    await item.undoHandler();
    clearNotificationActivityUndo(activityId);
  } catch (error) {
    console.error("Undo failed", error);
  }
  hideNotificationBanner();
  return true;
}

export function showUndoBanner(message, undoHandler, options = {}) {
  const { banner, message: messageNode, undoButton, closeButton } = getNotificationNodes();
  if (!banner || !messageNode || !undoButton) {return "";}
  hideNotificationBanner();
  setNotificationBannerPosition(banner, options.position);
  messageNode.textContent = String(message || "");
  let activityId = "";
  async function handleUndo() {
    await undoHandler?.();
    if (activityId) {
      clearNotificationActivityUndo(activityId);
    }
  }
  if (options.trackActivity !== false) {
    activityId = appendNotificationActivity(options.activityMessage || message, "undo", {
      undoHandler: handleUndo,
      undoLabel: options.activityUndoLabel || "Undo"
    });
  }
  state.notificationUndoHandler = handleUndo;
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
  return activityId;
}

export function showNotificationBanner(message, options = {}) {
  const { autoHideMs = 0 } = options;
  const { banner, message: messageNode, undoButton, closeButton } = getNotificationNodes();
  if (!banner || !messageNode) {return;}
  hideNotificationBanner();
  setNotificationBannerPosition(banner, options.position);
  messageNode.textContent = String(message || "");
  appendNotificationActivity(message, "notification");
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
