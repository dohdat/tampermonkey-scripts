import { SIX_THOUSAND_FIVE_HUNDRED, NOTIFICATION_TYPE_ACTIVE, NOTIFICATION_TYPE_NEEDS_SCHEDULING, TASK_DEADLINE_NOTIFICATION_SOURCE, checkboxCheckedIconSvg, domRefs } from "./constants.js";
import { buildRescheduleFallbackNotificationItem } from "./reschedule-fallback-notification.js";
import { persistSelectedStaleOneOffSnoozes } from "./notification-stale-snooze.js";
import { appendNotificationActivity, buildNotificationActivityOptions, buildUndoNotificationActivityOptions, clearStoredNotificationActivityUndo, runNotificationActivityUndo } from "./notification-activity.js";
import { state } from "./state/page-state.js";
import { buildNotificationCenterTaskRow, buildNotificationTaskRowContext, getNotificationTaskRows } from "./notification-center-task-rows.js";
import { getScheduleSummaryCounts } from "./tasks/schedule-summary.js";
import { clearNotificationSelectedReadIds, getNotificationItemReadId, getNotificationReadIdsForRows, getNotificationSelectedReadIds, getNotificationTaskRowReadId, isNotificationRead, markNotificationReadIds, pruneNotificationSelectedReadIds, selectNotificationReadIds, toggleNotificationSelected } from "./notification-read-state.js";
import { filterActionableNeedsSchedulingTasks } from "./tasks/needs-scheduling-notification-utils.js";
import { appendTaskRowSelection, buildNotificationCenterEmptyState, buildNotificationCenterItem } from "./notification-center-dom.js";
import { clearNodeChildren, getNotificationCenterNodes, getNotificationNodes, getNotificationToggleNodes, setNodeAttribute, setNodeDisabled, toggleNodeClass } from "./notification-center-nodes.js";
import { cancelScheduledNotificationCenterContentRender, scheduleNotificationCenterContentRender } from "./notification-center-deferred-render.js";
import { renderNotificationCenterActivities, resetNotificationActivityPage, setNotificationActivityPage as setActivityPage } from "./notification-center-activity-render.js";
const NOTIFICATION_CENTER_TAB_NOTIFICATIONS = "notifications", NOTIFICATION_CENTER_TAB_ACTIVITIES = "activities";
const NOTIFICATION_BADGE_CAP = 99;

function setNotificationBannerPosition(banner, position = "bottom") {
  if (!banner?.classList) {return;}
  banner.classList.remove("notification-banner--top");
  if (position === "top") {
    banner.classList.add("notification-banner--top");
  }
}
function formatNotificationCount(issueCount) {
  if (issueCount <= 0) {return "";}
  return issueCount > NOTIFICATION_BADGE_CAP ? `${NOTIFICATION_BADGE_CAP}+` : String(issueCount);
}
function buildNotificationToggleLabel(labelCount) {
  if (!labelCount) {return "Notifications";}
  const noun = labelCount === "1" ? "alert" : "alerts";
  return `Notifications (${labelCount} ${noun})`;
}
function syncNotificationTabTitle(count) {
  const currentTitle = document.title;
  if (!currentTitle) {return;}
  const baseTitle = currentTitle.replace(/^\(\d+\+?\) /, "");
  const title = count ? `(${count}) ${baseTitle}` : baseTitle;
  if (title !== currentTitle) {document.title = title;}
}
function getNotificationBadgeCountNode(badge) {
  if (!badge) {return null;}
  const existing = badge.querySelector?.(".notification-toggle-badge__count");
  if (existing) {return existing;}
  if (typeof document?.createElement !== "function" || typeof badge.appendChild !== "function") {
    return badge;
  }
  const count = document.createElement("span");
  count.className = "notification-toggle-badge__count";
  count.setAttribute?.("data-test-skedpal", "notification-toggle-badge-count");
  badge.textContent = "";
  badge.appendChild(count);
  return count;
}

function getVisibleNotificationSelectReadIds(content) {
  if (typeof content?.querySelectorAll !== "function") {return [];}
  return [...content.querySelectorAll("[data-notification-select]")]
    .map((button) => button?.dataset?.notificationSelect || "")
    .filter(Boolean);
}

function syncNotificationCenterReadControls() {
  const { content, selectAllButton, markReadButton } = getNotificationCenterNodes();
  const visibleReadIds = getVisibleNotificationSelectReadIds(content); const selectedIds = getNotificationSelectedReadIds();
  const hideReadControls = state.notificationCenterTab === NOTIFICATION_CENTER_TAB_ACTIVITIES ||
    visibleReadIds.length === 0;
  if (selectAllButton) {
    selectAllButton.hidden = hideReadControls;
    setNodeDisabled(
      selectAllButton,
      hideReadControls || visibleReadIds.every((readId) => selectedIds.has(readId))
    );
  }
  if (!markReadButton) {return;}
  markReadButton.hidden = hideReadControls;
  const markReadLabel = markReadButton.querySelector?.('[data-test-skedpal="notification-center-mark-read-label"]');
  if (markReadLabel) {
    markReadLabel.textContent = selectedIds.size ? `Mark as read (${selectedIds.size})` : "Mark as read";
  }
  setNodeDisabled(
    markReadButton,
    hideReadControls || selectedIds.size === 0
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

function getUnreadNotificationCount() {
  const taskRows = getNotificationTaskRows();
  const taskRowCount = taskRows
    .filter((row) => !isNotificationRead(getNotificationTaskRowReadId(row))).length;
  const itemCount = getNotificationCenterItems(taskRows)
    .filter((item) => item?.id !== "active-banner")
    .filter((item) => !isNotificationRead(getNotificationItemReadId(item))).length;
  return taskRowCount + itemCount;
}

const isNotificationsViewActive = () => domRefs.appShell?.dataset?.activeView === "notifications";

function getNeedsSchedulingAffectedTasks(taskRows) {
  const noticeCount = Number(state.needsSchedulingNoticeCount) || 0;
  if (noticeCount <= 0) {return [];}
  const counts = getScheduleSummaryCounts(state.tasksCache, {
    collapsedTasks: state.collapsedTasks,
    schedulingHorizonDays: state.settingsCache.schedulingHorizonDays,
    settings: state.settingsCache,
    timeMaps: state.tasksTimeMapsCache
  });
  const occurrenceAlertTaskIds = new Set(taskRows
    .filter((row) => row.firstOccurrenceUnscheduled)
    .map((row) => row.id));
  return filterActionableNeedsSchedulingTasks(counts.unscheduledTasks, {
    allTasks: state.tasksCache,
    settings: state.settingsCache
  }).filter((task) => !occurrenceAlertTaskIds.has(task.id)).map((task) => ({
    id: task.id,
    title: task.title,
    sectionId: task.section,
    subsectionId: task.subsection
  }));
}

function buildNeedsSchedulingNotificationItem(taskRows) {
  const affectedTasks = getNeedsSchedulingAffectedTasks(taskRows);
  const noticeCount = Number(state.needsSchedulingNoticeCount) || 0;
  const hasLoadedTasks = Array.isArray(state.tasksCache) && state.tasksCache.length > 0;
  const count = affectedTasks.length || (hasLoadedTasks ? 0 : noticeCount);
  if (count <= 0) {return null;}
  const runToken = state.needsSchedulingNoticeRunAt
    ? `:run:${state.needsSchedulingNoticeRunAt}`
    : "";
  return {
    id: `needs-scheduling:${state.needsSchedulingNoticeSignature || count}${runToken}`,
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
  const needsSchedulingItem = buildNeedsSchedulingNotificationItem(taskRows);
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

function getNotificationCenterRenderTarget(content) {
  if (typeof document?.createDocumentFragment !== "function" || typeof content?.replaceChildren !== "function") {return content;}
  return document.createDocumentFragment();
}

function commitNotificationCenterContent(content, target) {
  if (target !== content) {content.replaceChildren(target);}
}

function renderNotificationCenterContent() {
  const { content } = getNotificationCenterNodes();
  if (!content || typeof document?.createElement !== "function") {return null;}
  const target = getNotificationCenterRenderTarget(content);
  if (target === content) {clearNodeChildren(content);}
  if (state.notificationCenterTab === NOTIFICATION_CENTER_TAB_ACTIVITIES) {
    renderNotificationCenterActivities(target);
    commitNotificationCenterContent(content, target);
    syncNotificationCenterReadControls();
    return null;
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
    target.appendChild(buildNotificationCenterEmptyState("No unread alerts", checkboxCheckedIconSvg));
    commitNotificationCenterContent(content, target);
    syncNotificationCenterReadControls();
    return 0;
  }
  items.forEach((item, index) => {
    target.appendChild(buildNotificationCenterItem(item, index));
  });
  if (taskRows.length) {
    const context = buildNotificationTaskRowContext(taskRows);
    taskRows.forEach((row) => {
      const rowNode = buildNotificationCenterTaskRow(row, context);
      appendTaskRowSelection(rowNode, row);
      target.appendChild(rowNode);
    });
  }
  commitNotificationCenterContent(content, target);
  syncNotificationCenterReadControls();
  return taskRows.length + items.filter((item) => item?.id !== "active-banner").length;
}

function syncNotificationCenterTabs() {
  const { panel, notificationsTab, activitiesTab } = getNotificationCenterNodes();
  const shouldShowPanel = state.notificationCenterOpen || isNotificationsViewActive();
  if (panel) {
    toggleNodeClass(panel, "hidden", !shouldShowPanel);
    setNodeAttribute(panel, "aria-hidden", shouldShowPanel ? "false" : "true");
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
  if (state.notificationCenterTab === tab) {return;}
  cancelScheduledNotificationCenterContentRender();
  if (tab === NOTIFICATION_CENTER_TAB_ACTIVITIES && state.notificationCenterTab !== tab) {
    resetNotificationActivityPage();
  }
  state.notificationCenterTab = tab;
  syncNotificationCenterTabs();
  renderNotificationCenterContent();
}

export function setNotificationActivityPage(page) {
  if (state.notificationCenterTab !== NOTIFICATION_CENTER_TAB_ACTIVITIES) {return;}
  setActivityPage(page);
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
    if (
      options.tab === NOTIFICATION_CENTER_TAB_NOTIFICATIONS ||
      options.tab === NOTIFICATION_CENTER_TAB_ACTIVITIES
    ) {
      state.notificationCenterTab = options.tab;
    }
  }
  syncNotificationCenterTabs();
  const renderContentAndToggle = () => {
    const issueCount = renderNotificationCenterContent();
    syncNotificationToggleState({ issueCount, renderContent: false });
  };
  if (options.deferContent) {
    scheduleNotificationCenterContentRender(renderContentAndToggle);
    return;
  }
  cancelScheduledNotificationCenterContentRender();
  renderContentAndToggle();
}

export function closeNotificationCenter() {
  if (!state.notificationCenterOpen) {return;}
  state.notificationCenterOpen = false;
  cancelScheduledNotificationCenterContentRender();
  syncNotificationCenterTabs();
  syncNotificationToggleState();
}

export function isNotificationBannerVisible(banner = getNotificationNodes().banner) {
  return Boolean(banner?.classList && !banner.classList.contains("hidden"));
}

export function syncNotificationToggleState(options = {}) {
  const { buttons, badges } = getNotificationToggleNodes();
  const hasProvidedIssueCount =
    typeof options.issueCount === "number" && Number.isFinite(options.issueCount);
  const issueCount = hasProvidedIssueCount
    ? Math.max(0, Math.round(options.issueCount))
    : getUnreadNotificationCount();
  const badgeText = formatNotificationCount(issueCount);
  const buttonLabel = buildNotificationToggleLabel(badgeText);
  syncNotificationTabTitle(badgeText);
  const hasActiveAlert = isActiveAlertBannerVisible() || issueCount > 0;
  buttons.forEach((button) => {
    setNodeAttribute(button, "aria-pressed", state.notificationCenterOpen ? "true" : "false");
    setNodeAttribute(button, "aria-label", buttonLabel);
    setNodeAttribute(button, "data-skedpal-tooltip", buttonLabel);
    toggleNodeClass(button, "notification-toggle--alert", hasActiveAlert);
  });
  badges.forEach((badge) => {
    const countNode = getNotificationBadgeCountNode(badge);
    if (countNode) {
      countNode.textContent = badgeText;
    }
    toggleNodeClass(badge, "hidden", !badgeText);
  });
  syncNotificationCenterTabs();
  if ((state.notificationCenterOpen || isNotificationsViewActive()) && options.renderContent !== false) {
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
  if (changed && state.notificationCenterOpen) {renderNotificationCenterContent();}
  return changed;
}

export async function undoNotificationActivity(activityId) {
  try {
    if (!await runNotificationActivityUndo(activityId)) {return false;}
  } catch (error) {
    console.error("Undo failed", error);
  }
  hideNotificationBanner();
  return true;
}

export function showUndoBanner(message, undoHandler, options = {}, existingActivityId = "") {
  const { banner, message: messageNode, undoButton, closeButton } = getNotificationNodes();
  if (!banner || !messageNode || !undoButton) {return "";}
  hideNotificationBanner();
  setNotificationBannerPosition(banner, options.position);
  messageNode.textContent = String(message || "");
  const activityId = existingActivityId || (options.trackActivity === false ? "" : appendNotificationActivity(
    options.activityMessage || message, "undo", buildUndoNotificationActivityOptions(options, undoHandler)
  ));
  state.notificationUndoHandler = activityId ? () => runNotificationActivityUndo(activityId) : undoHandler;
  state.notificationRestoreHandler = () => {
    if (activityId && !state.notificationActivityItems?.some((entry) => entry.id === activityId && entry.undoHandler)) {
      showNotificationBanner(message, { trackActivity: false, position: options.position });
      return;
    }
    showUndoBanner(message, undoHandler, options, activityId);
  };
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
    const handleUndo = state.notificationUndoHandler;
    try {
      await handleUndo?.();
    } catch (error) {
      console.error("Undo failed", error);
    }
    if (state.notificationUndoHandler === handleUndo) {hideNotificationBanner();}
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
  if (options.trackActivity !== false) {
    appendNotificationActivity(message, "notification", buildNotificationActivityOptions(options));
  }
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
