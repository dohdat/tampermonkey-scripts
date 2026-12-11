import {
  favoriteIconSvg,
  noteIconSvg,
  outOfRangeIconSvg,
  titleOverridePencilIconSvg,
  videoMeetingIconSvg
} from "./constants.js";
import { buildCustomTimeMapIndicator } from "./time-map-override-indicator.js";
import { getCalendarChecklistProgressLabel } from "./tasks/task-checklist-title.js";

export function buildExternalEventIcon() {
  const icon = document.createElement("span");
  icon.className = "calendar-event-icon";
  icon.setAttribute("data-test-skedpal", "calendar-event-external-icon");
  icon.innerHTML = `<svg viewBox="0 0 64 64" aria-hidden="true" focusable="false">
    <path fill="#4285F4" d="M6 2h40a6 6 0 0 1 6 6v40H6a6 6 0 0 1-6-6V8a6 6 0 0 1 6-6z"></path>
    <path fill="#1967D2" d="M46 2h12a6 6 0 0 1 6 6v16H52V8a6 6 0 0 0-6-6z"></path>
    <path fill="#FFFFFF" d="M14 18h36v30H14z"></path>
    <path fill="#FBBC04" d="M50 24h14v24a6 6 0 0 1-6 6H50z"></path>
    <path fill="#34A853" d="M14 48h36v10a6 6 0 0 1-6 6H14z"></path>
    <path fill="#188038" d="M0 48h14v10a6 6 0 0 1-6 6H6a6 6 0 0 1-6-6z"></path>
    <path fill="#EA4335" d="M64 48v10a6 6 0 0 1-6 6H50z"></path>
    <path fill="#1A73E8" d="M28 42V24h6v18z"></path>
    <path fill="#1A73E8" d="M28 42v-6h12v6z"></path>
  </svg>`;
  return icon;
}

function buildVideoMeetingIcon() {
  const icon = document.createElement("span");
  icon.className = "calendar-event-icon calendar-event-icon--video";
  icon.setAttribute("data-test-skedpal", "calendar-event-video-icon");
  icon.innerHTML = videoMeetingIconSvg;
  return icon;
}

export function buildVideoMeetingLink(url) {
  const link = document.createElement("a");
  link.className = "calendar-event-title-link calendar-event-action-link inline-flex items-center shrink-0";
  link.href = url;
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  link.setAttribute("aria-label", "Open video call");
  link.setAttribute("data-skedpal-tooltip", "Open video call");
  link.setAttribute("data-test-skedpal", "calendar-event-video-link");
  link.appendChild(buildVideoMeetingIcon());
  return link;
}

export function buildTaskFutureStartIndicator() {
  const icon = document.createElement("span");
  icon.className = "calendar-event-icon calendar-event-icon--future-start";
  icon.setAttribute("aria-hidden", "true");
  icon.setAttribute("data-skedpal-tooltip", "Starts in the future");
  icon.setAttribute("data-test-skedpal", "calendar-event-future-start-icon");
  icon.innerHTML = outOfRangeIconSvg;
  return icon;
}

export function buildTaskNotesIndicator() {
  const icon = document.createElement("span");
  icon.className = "calendar-event-icon calendar-event-icon--notes";
  icon.setAttribute("aria-hidden", "true");
  icon.setAttribute("data-skedpal-tooltip", "Task has notes");
  icon.setAttribute("data-test-skedpal", "calendar-event-notes-icon");
  icon.innerHTML = noteIconSvg;
  return icon;
}

export function buildCalendarChecklistIndicator(progress) {
  if (!progress) {return null;}
  const { checkedCount, remainingCount, totalCount, failedItems } = progress;
  const hasFailures = failedItems.length > 0;
  const status = remainingCount ? "open" : "done";
  const indicator = document.createElement("span");
  indicator.className = "calendar-event-checklist";
  indicator.setAttribute("data-test-skedpal", "calendar-event-checklist");
  indicator.setAttribute("data-checklist-status", hasFailures ? "failed" : status);
  indicator.setAttribute("role", "img");
  indicator.setAttribute("aria-label", getCalendarChecklistProgressLabel(progress));

  const firstMark = hasFailures ? "M2 1.5l3 3m0-3-3 3" : "M1.5 3l1.5 1.5 2.5-3";
  const otherMarks = remainingCount
    ? "M2.5 7h2v2h-2zM2.5 12h2v2h-2z"
    : "M1.5 8l1.5 1.5 2.5-3M1.5 13l1.5 1.5 2.5-3";
  indicator.innerHTML = `<svg data-test-skedpal="calendar-event-checklist-icon" aria-hidden="true" focusable="false"
    viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round">
    <path data-test-skedpal="calendar-event-checklist-icon-path" d="M8.5 3h5.5M8.5 8h5.5M8.5 13h5.5 ${firstMark} ${otherMarks}"></path>
  </svg>`;
  const count = document.createElement("span");
  count.setAttribute("data-test-skedpal", "calendar-event-checklist-count");
  count.textContent = String(checkedCount);
  const total = document.createElement("span");
  total.setAttribute("data-test-skedpal", "calendar-event-checklist-total");
  total.textContent = `/${totalCount}`;
  count.appendChild(total);
  indicator.appendChild(count);
  return indicator;
}

export function buildTaskModifiedTimeMapIndicator() {
  return buildCustomTimeMapIndicator("calendar-event-modified-timemap-icon");
}

export function buildTaskTitleOverrideIndicator() {
  const icon = document.createElement("span");
  const label = "This task uses a custom calendar title.";
  icon.className = "calendar-event-icon calendar-event-icon--title-override";
  icon.setAttribute("aria-hidden", "true");
  icon.setAttribute("data-skedpal-tooltip", label);
  icon.setAttribute("data-test-skedpal", "calendar-event-title-override-icon");

  const pencil = document.createElement("span");
  pencil.className = "calendar-event-title-override-icon__pencil";
  pencil.innerHTML = titleOverridePencilIconSvg;
  pencil.setAttribute("data-test-skedpal", "calendar-event-title-override-icon-pencil");

  const badge = document.createElement("span");
  badge.className = "calendar-event-title-override-icon__badge";
  badge.innerHTML = favoriteIconSvg;
  badge.setAttribute("data-test-skedpal", "calendar-event-title-override-icon-badge");

  icon.appendChild(pencil);
  icon.appendChild(badge);
  return icon;
}
