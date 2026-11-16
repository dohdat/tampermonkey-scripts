import {
  getNotificationItemReadId,
  getNotificationTaskRowReadId,
  isNotificationRead,
  isNotificationSelected
} from "./notification-read-state.js";
import {
  NOTIFICATION_TYPE_ACTIVE,
  NOTIFICATION_TYPE_FALLBACK,
  NOTIFICATION_TYPE_NEEDS_SCHEDULING,
  caretLeftIconSvg,
  caretRightIconSvg,
  calendarIconSvg,
  deferIconSvg,
  reminderIconSvg,
  undoIconSvg,
  unscheduledIconSvg
} from "./constants.js";
import { parseExternalEventTitle } from "./calendar-external-title.js";
import { buildIconButton } from "./icon-button.js";
import { buildOpenInNewTabIcon } from "./utils.js";

function getNotificationTypeIconSvg(type) {
  if (type === NOTIFICATION_TYPE_NEEDS_SCHEDULING) {return unscheduledIconSvg;}
  if (type === NOTIFICATION_TYPE_FALLBACK) {return deferIconSvg;}
  if (type === NOTIFICATION_TYPE_ACTIVE) {return calendarIconSvg;}
  return reminderIconSvg;
}

function getNotificationTypeLabel(type) {
  if (type === NOTIFICATION_TYPE_NEEDS_SCHEDULING) {return "Needs scheduling";}
  if (type === NOTIFICATION_TYPE_FALLBACK) {return "Fallback TimeMaps";}
  if (type === NOTIFICATION_TYPE_ACTIVE) {return "Active alert";}
  return "Notification";
}

function buildNotificationTypeIcon(type) {
  const resolvedType = type || "generic";
  const icon = document.createElement("span");
  icon.className = `notification-center__type-icon notification-center__type-icon--${resolvedType}`;
  icon.innerHTML = getNotificationTypeIconSvg(type);
  icon.setAttribute("aria-label", getNotificationTypeLabel(type));
  icon.setAttribute("data-test-skedpal", "notification-center-item-type-icon");
  icon.dataset.notificationType = resolvedType;
  return icon;
}

function buildNotificationSelectDot(readId, testId = "notification-center-unread-dot") {
  const dot = document.createElement("button");
  dot.type = "button";
  dot.className = "notification-center__unread-dot";
  if (isNotificationSelected(readId)) {
    dot.classList?.add?.("notification-center__unread-dot--selected");
  }
  dot.dataset.notificationReadId = readId;
  dot.dataset.notificationSelect = readId;
  dot.setAttribute("data-notification-select", readId);
  dot.setAttribute("aria-label", "Select notification");
  dot.setAttribute("aria-pressed", isNotificationSelected(readId) ? "true" : "false");
  dot.setAttribute("data-test-skedpal", testId);
  return dot;
}

function appendUnreadDot(parent, readId, testId) {
  if (!parent || !readId || isNotificationRead(readId)) {return;}
  parent.appendChild(buildNotificationSelectDot(readId, testId));
}

export function appendTaskRowUnreadDot(rowNode, row) {
  const readId = getNotificationTaskRowReadId(row);
  if (!rowNode || !readId) {return;}
  rowNode.appendChild(buildNotificationSelectDot(readId, "notification-center-task-unread-dot"));
}

export function buildNotificationCenterEmptyState(title, subtitle) {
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

export function buildNotificationCenterItem(item, index) {
  const wrap = document.createElement("div");
  wrap.className = `notification-center__item${
    item.variant ? ` notification-center__item--${item.variant}` : ""
  }`;
  wrap.setAttribute("data-test-skedpal", "notification-center-item");
  const header = document.createElement("div");
  header.className = "notification-center__item-header";
  header.setAttribute("data-test-skedpal", `notification-center-item-header-${index}`);
  header.appendChild(buildNotificationTypeIcon(item.iconType));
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
  appendUnreadDot(header, getNotificationItemReadId(item));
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

function isRestoredActivity(item) {
  return item?.message === "Event restored." || item?.message === "Event restored locally.";
}

function getNotificationActivityTitleMeta(item, relatedItem) {
  const title = String(item?.title || "").trim();
  const link = String(item?.link || "").trim();
  if (title) {return { title, link, legacy: false };}
  const relatedUndoAction = isRestoredActivity(item) ? relatedItem?.undoAction : null;
  const event = (item?.undoAction || relatedUndoAction)?.removed?.event;
  if (!event?.title) {return { title: "", link: "", legacy: false };}
  const parsed = parseExternalEventTitle(event.title);
  return {
    title: parsed.displayTitle,
    link: parsed.embeddedUrl || String(event.link || "").trim(),
    legacy: true
  };
}

function getNotificationActivityMessageText(item, legacy) {
  const message = String(item?.message || "");
  if (!legacy) {return message;}
  const prefix = message.match(/^(Event deleted:|Delete failed; event hidden locally:)/);
  return prefix ? prefix[1] : message;
}

function buildNotificationActivityMessage(item, index, relatedItem) {
  const message = document.createElement("div");
  message.className = "notification-center__item-message";
  message.setAttribute("data-test-skedpal", `notification-center-activity-message-${index}`);
  const { title: activityTitle, link: activityLink, legacy } = getNotificationActivityTitleMeta(item, relatedItem);
  const messageText = getNotificationActivityMessageText(item, legacy);
  message.textContent = activityTitle ? `${messageText} ` : messageText;
  if (activityTitle && activityLink) {
    const titleLink = document.createElement("a");
    titleLink.className = "inline-flex items-center gap-1 text-lime-300 hover:text-lime-200 underline decoration-lime-400";
    titleLink.href = activityLink;
    titleLink.target = "_blank";
    titleLink.rel = "noopener noreferrer";
    titleLink.title = activityLink;
    titleLink.textContent = activityTitle;
    titleLink.setAttribute("data-test-skedpal", `notification-center-activity-link-${index}`);
    titleLink.appendChild(buildOpenInNewTabIcon(`notification-center-activity-link-icon-${index}`));
    message.appendChild(titleLink);
  } else if (activityTitle) {
    const titleText = document.createElement("span");
    titleText.textContent = activityTitle;
    titleText.setAttribute("data-test-skedpal", `notification-center-activity-title-${index}`);
    message.appendChild(titleText);
  }
  return message;
}

export function buildNotificationCenterActivityItem(item, index, formatTime, relatedItem = null) {
  const wrap = document.createElement("div");
  wrap.className = "notification-center__item";
  wrap.classList.add("notification-center__item--activity");
  wrap.setAttribute("data-test-skedpal", "notification-center-activity-item");
  const meta = document.createElement("div");
  meta.className = "notification-center__item-meta";
  meta.textContent = formatTime(item.createdAt) || "Just now";
  meta.setAttribute("data-test-skedpal", `notification-center-activity-meta-${index}`);
  const message = buildNotificationActivityMessage(item, index, relatedItem);
  wrap.appendChild(meta);
  wrap.appendChild(message);
  if (typeof item.undoHandler === "function") {
    wrap.classList.add("notification-center__item--undoable");
    const actions = document.createElement("div");
    actions.className = "notification-center__activity-actions";
    actions.setAttribute("data-test-skedpal", `notification-center-activity-actions-${index}`);
    const undo = buildIconButton({
      label: item.undoLabel || "Undo",
      iconSvg: undoIconSvg,
      className: "notification-center__activity-undo",
      dataset: { undoActivityId: item.id || "" },
      testId: `notification-center-activity-undo-${index}`,
      iconTestId: `notification-center-activity-undo-icon-${index}`,
      labelTestId: `notification-center-activity-undo-label-${index}`
    });
    undo.setAttribute("data-undo-activity-id", item.id || "");
    actions.appendChild(undo);
    wrap.appendChild(actions);
  }
  return wrap;
}

export function buildNotificationActivityPagination({ page, totalPages, totalItems }) {
  const pagination = document.createElement("div");
  pagination.className = "notification-center__activity-pagination";
  pagination.setAttribute("data-test-skedpal", "notification-center-activity-pagination");
  const previous = buildIconButton({
    label: "Previous activity page",
    iconSvg: caretLeftIconSvg,
    className: "notification-center__activity-pagination-button",
    dataset: { notificationActivityPage: page - 1 },
    testId: "notification-center-activity-page-previous",
    iconTestId: "notification-center-activity-page-previous-icon",
    labelTestId: "notification-center-activity-page-previous-label"
  });
  previous.disabled = page <= 1;
  previous.setAttribute("aria-disabled", previous.disabled ? "true" : "false");
  const pageLabel = document.createElement("div");
  pageLabel.className = "notification-center__activity-pagination-label";
  pageLabel.textContent = `Page ${page} of ${totalPages} · ${totalItems} activities`;
  pageLabel.setAttribute("aria-live", "polite");
  pageLabel.setAttribute("data-test-skedpal", "notification-center-activity-page-label");
  const next = buildIconButton({
    label: "Next activity page",
    iconSvg: caretRightIconSvg,
    className: "notification-center__activity-pagination-button",
    dataset: { notificationActivityPage: page + 1 },
    testId: "notification-center-activity-page-next",
    iconTestId: "notification-center-activity-page-next-icon",
    labelTestId: "notification-center-activity-page-next-label"
  });
  next.disabled = page >= totalPages;
  next.setAttribute("aria-disabled", next.disabled ? "true" : "false");
  pagination.appendChild(previous);
  pagination.appendChild(pageLabel);
  pagination.appendChild(next);
  return pagination;
}
