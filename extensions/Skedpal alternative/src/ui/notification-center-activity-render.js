import { NOTIFICATION_ACTIVITY_PAGE_SIZE } from "../core/constants.js";
import { clockIconSvg } from "./constants.js";
import {
  buildNotificationActivityPagination,
  buildNotificationCenterActivityItem,
  buildNotificationCenterEmptyState
} from "./notification-center-dom.js";
import { formatActivityTime } from "./notification-center-format.js";
import { state } from "./state/page-state.js";

const renderedPages = new WeakMap();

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
  const source = state.notificationActivityItems || [];
  const activities = source.filter((item) => item?.message !== "Deleting event...");
  if (!activities.length) {
    content.appendChild(buildNotificationCenterEmptyState("No activity yet", clockIconSvg));
    return;
  }
  const activityPage = getActivityPage(activities);
  const cached = renderedPages.get(source);
  if (cached?.page === activityPage.page && cached.owner === document) {
    cached.nodes.forEach((node) => content.appendChild(node));
    return;
  }

  const nodes = activityPage.items.map((item, index) => {
    const activityIndex = activityPage.start + index;
    return buildNotificationCenterActivityItem(
      item,
      activityIndex,
      formatActivityTime,
      activities[activityIndex + 1]
    );
  });
  if (activityPage.totalPages > 1) {
    nodes.push(buildNotificationActivityPagination({
      page: activityPage.page,
      totalPages: activityPage.totalPages,
      totalItems: activities.length
    }));
  }
  renderedPages.set(source, { page: activityPage.page, owner: document, nodes });
  nodes.forEach((node) => content.appendChild(node));
}
