import { NOTIFICATION_ACTIVITY_PAGE_SIZE } from "../core/constants.js";
import {
  buildNotificationActivityPagination,
  buildNotificationCenterActivityItem,
  buildNotificationCenterEmptyState
} from "./notification-center-dom.js";
import { formatActivityTime } from "./notification-center-format.js";
import { state } from "./state/page-state.js";

function getNotificationActivities() {
  return (state.notificationActivityItems || [])
    .filter((item) => item?.message !== "Deleting event...");
}

function getActivityPage(activities) {
  const totalPages = Math.max(1, Math.ceil(activities.length / NOTIFICATION_ACTIVITY_PAGE_SIZE));
  const requestedPage = Math.floor(Number(state.notificationActivityPage) || 1);
  const page = Math.min(Math.max(requestedPage, 1), totalPages);
  state.notificationActivityPage = page;
  const start = (page - 1) * NOTIFICATION_ACTIVITY_PAGE_SIZE;
  return {
    page,
    totalPages,
    start,
    items: activities.slice(start, start + NOTIFICATION_ACTIVITY_PAGE_SIZE)
  };
}

export function resetNotificationActivityPage() {
  state.notificationActivityPage = 1;
}

export function setNotificationActivityPage(page) {
  state.notificationActivityPage = Math.max(1, Math.floor(Number(page) || 1));
}

export function renderNotificationCenterActivities(content) {
  const activities = getNotificationActivities();
  if (!activities.length) {
    content.appendChild(
      buildNotificationCenterEmptyState(
        "No activity yet",
        "Recent alerts and undo messages will appear here"
      )
    );
    return;
  }
  const activityPage = getActivityPage(activities);
  activityPage.items.forEach((item, index) => {
    const activityIndex = activityPage.start + index;
    content.appendChild(
      buildNotificationCenterActivityItem(
        item,
        activityIndex,
        formatActivityTime,
        activities[activityIndex + 1]
      )
    );
  });
  if (activityPage.totalPages > 1) {
    content.appendChild(buildNotificationActivityPagination({
      page: activityPage.page,
      totalPages: activityPage.totalPages,
      totalItems: activities.length
    }));
  }
}
