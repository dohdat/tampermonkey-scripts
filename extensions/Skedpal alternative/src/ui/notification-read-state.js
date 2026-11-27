import { state } from "./state/page-state.js";
import {
  MS_PER_DAY,
  STALE_ONE_OFF_SUMMARY_REGEX,
  STALE_ONE_OFF_TASK_DAYS_DEFAULT
} from "./constants.js";

const STALE_ONE_OFF_READ_TOKEN = "stale-one-off";
const STALE_ONE_OFF_SUMMARY_TOKEN = "review-one-off";
const SNOOZE_PREFIX = "snooze-days-";

export function getNotificationReadIds() {
  if (!(state.notificationReadIds instanceof Set)) {
    state.notificationReadIds = new Set();
  }
  return state.notificationReadIds;
}

function getNotificationReadTimestamps() {
  if (!(state.notificationReadTimestamps instanceof Map)) {
    state.notificationReadTimestamps = new Map();
  }
  return state.notificationReadTimestamps;
}

export function getNotificationSelectedReadIds() {
  if (!(state.notificationSelectedReadIds instanceof Set)) {
    state.notificationSelectedReadIds = new Set();
  }
  return state.notificationSelectedReadIds;
}

function normalizeTaskRowSummaryText(row, text) {
  const summary = String(text || "");
  if (
    row?.staleOneOffTask &&
    STALE_ONE_OFF_SUMMARY_REGEX.test(summary)
  ) {
    return STALE_ONE_OFF_SUMMARY_TOKEN;
  }
  return summary;
}

function getStaleOneOffSnoozeDays(row) {
  const days = Number(row?.staleOneOffTaskSnoozeDays);
  return Number.isFinite(days) && days > 0 ? Math.round(days) : STALE_ONE_OFF_TASK_DAYS_DEFAULT;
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
    row?.staleOneOffTask ? STALE_ONE_OFF_READ_TOKEN : "",
    row?.staleOneOffTask ? `${SNOOZE_PREFIX}${getStaleOneOffSnoozeDays(row)}` : "",
    (row?.notificationSummaryTexts || [])
      .filter(Boolean)
      .map((text) => normalizeTaskRowSummaryText(row, text))
      .join("|"),
    Number(row?.notificationReminderCount) || 0,
    Number(row?.notificationDeadlineNotificationCount) || 0
  ].join(":");
}

function getReadIdSnoozeDays(readId) {
  const token = String(readId || "")
    .split(":")
    .find((part) => part.startsWith(SNOOZE_PREFIX));
  const days = Number(token?.slice(SNOOZE_PREFIX.length));
  return Number.isFinite(days) && days > 0 ? days : STALE_ONE_OFF_TASK_DAYS_DEFAULT;
}

function isStaleOneOffReadId(readId) {
  return String(readId || "").split(":").includes(STALE_ONE_OFF_READ_TOKEN);
}

export function isNotificationRead(readId) {
  if (!readId || !getNotificationReadIds().has(readId)) {return false;}
  if (!isStaleOneOffReadId(readId)) {return true;}
  const readAt = Number(getNotificationReadTimestamps().get(readId));
  if (!Number.isFinite(readAt)) {return true;}
  const snoozeMs = getReadIdSnoozeDays(readId) * MS_PER_DAY;
  if (Date.now() - readAt < snoozeMs) {return true;}
  getNotificationReadIds().delete(readId);
  getNotificationReadTimestamps().delete(readId);
  return false;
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

export function selectNotificationReadIds(readIds = []) {
  const selectedIds = getNotificationSelectedReadIds();
  readIds.filter(Boolean).forEach((readId) => selectedIds.add(readId));
  return selectedIds;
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
  const timestamps = getNotificationReadTimestamps();
  const now = Date.now();
  readIds.forEach((readId) => {
    storedIds.add(readId);
    if (isStaleOneOffReadId(readId)) {
      timestamps.set(readId, now);
    }
  });
}
