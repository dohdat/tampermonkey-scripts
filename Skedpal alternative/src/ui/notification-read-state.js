import { state } from "./state/page-state.js";

export function getNotificationReadIds() {
  if (!(state.notificationReadIds instanceof Set)) {
    state.notificationReadIds = new Set();
  }
  return state.notificationReadIds;
}

export function getNotificationSelectedReadIds() {
  if (!(state.notificationSelectedReadIds instanceof Set)) {
    state.notificationSelectedReadIds = new Set();
  }
  return state.notificationSelectedReadIds;
}

export function getNotificationItemReadId(item) {
  return [
    "item",
    item?.id || "notification",
    item?.message || "",
    Number(item?.count) || 0
  ].join(":");
}

export function getNotificationTaskRowReadId(row) {
  return [
    "task",
    row?.id || row?.title || "notification-task",
    row?.firstOccurrenceUnscheduled ? "first-unscheduled" : "",
    (row?.notificationSummaryTexts || []).filter(Boolean).join("|"),
    Number(row?.notificationReminderCount) || 0,
    Number(row?.notificationDeadlineNotificationCount) || 0
  ].join(":");
}

export function isNotificationRead(readId) {
  return Boolean(readId && getNotificationReadIds().has(readId));
}

export function isNotificationSelected(readId) {
  return Boolean(readId && getNotificationSelectedReadIds().has(readId));
}

export function toggleNotificationSelected(readId) {
  if (!readId) {return false;}
  const selectedIds = getNotificationSelectedReadIds();
  if (selectedIds.has(readId)) {
    selectedIds.delete(readId);
    return false;
  }
  selectedIds.add(readId);
  return true;
}

export function clearNotificationSelectedReadIds() {
  getNotificationSelectedReadIds().clear();
}

export function pruneNotificationSelectedReadIds(validReadIds = []) {
  const validIdSet = new Set(validReadIds.filter(Boolean));
  const selectedIds = getNotificationSelectedReadIds();
  [...selectedIds].forEach((readId) => {
    if (!validIdSet.has(readId)) {
      selectedIds.delete(readId);
    }
  });
}

export function getNotificationReadIdsForRows(taskRows = [], items = [], tab = "notifications") {
  if (tab === "activities") {return [];}
  return [
    ...items.map(getNotificationItemReadId),
    ...taskRows.map(getNotificationTaskRowReadId)
  ].filter(Boolean);
}

export function getUnreadNotificationReadIds(taskRows = [], items = [], tab = "notifications") {
  return getNotificationReadIdsForRows(taskRows, items, tab)
    .filter((readId) => !isNotificationRead(readId));
}

export function markNotificationReadIds(readIds = []) {
  const storedIds = getNotificationReadIds();
  readIds.forEach((readId) => storedIds.add(readId));
}
