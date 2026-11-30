import {
  calendarIconSvg,
  DEFAULT_TASK_REPEAT,
  TASK_REPEAT_NONE,
  openInNewTabIconSvg,
  reminderIconSvg,
  streakIconSvg
} from "../constants.js";
import { formatCalendarEventTiming } from "../calendar-event-formatting.js";
import { openTaskDetailRepeatModal } from "../repeat-task-detail.js";
import { applyPrioritySelectColor, formatDateTime } from "../utils.js";
import { buildReminderDetailItem } from "./task-card-details.js";
import {
  buildDeadlineDetailItem,
  buildDurationDetailItem,
  buildMinBlockDetailItem,
  buildPriorityDetailItem,
  buildRepeatDetailItem,
  buildStartFromDetailItem,
  buildSubtaskScheduleDetailItem,
  buildTimeMapDetailItem
} from "./task-card-detail-edit.js";
import { updateTaskDetailField } from "./task-detail-updates.js";
import { getTaskLinkItems, getTaskLinkLabel } from "./task-links.js";

export const detailClockIconSvg = `<svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6"><circle cx="10" cy="10" r="7"></circle><path d="M10 6v4l2.5 2.5" stroke-linecap="round" stroke-linejoin="round"></path></svg>`;
export const detailFlagIconSvg = `<svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M4 3v14" stroke-linecap="round"></path><path d="M4 4h9l-1.5 3L13 10H4" stroke-linejoin="round"></path></svg>`;
export const detailStackIconSvg = `<svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="4" y="5" width="12" height="4" rx="1.5"></rect><rect x="4" y="11" width="12" height="4" rx="1.5"></rect></svg>`;
export const detailGaugeIconSvg = `<svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M4 13a6 6 0 1 1 12 0" stroke-linecap="round"></path><path d="M10 8l3 3" stroke-linecap="round"></path><circle cx="10" cy="13" r="1"></circle></svg>`;
export const detailMapIconSvg = `<svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M4 5l4-2 4 2 4-2v12l-4 2-4-2-4 2V5Z" stroke-linejoin="round"></path><path d="M8 3v12M12 5v12" stroke-linecap="round"></path></svg>`;
export const detailRepeatIconSvg = `<svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M4 8a6 6 0 0 1 10-2" stroke-linecap="round"></path><path d="M14 3v3h-3" stroke-linecap="round" stroke-linejoin="round"></path><path d="M16 12a6 6 0 0 1-10 2" stroke-linecap="round"></path><path d="M6 17v-3h3" stroke-linecap="round" stroke-linejoin="round"></path></svg>`;

export function buildDetailItemElement({ key, label, iconSvg, extraClass = "", valueTestId }) {
  const item = document.createElement("div");
  item.className = extraClass ? `task-details__item ${extraClass}` : "task-details__item";
  item.setAttribute("data-test-skedpal", `task-detail-${key}`);

  const icon = document.createElement("span");
  icon.className = "task-details__icon";
  icon.setAttribute("data-test-skedpal", `task-detail-${key}-icon`);
  icon.innerHTML = iconSvg;

  const content = document.createElement("div");
  content.className = "task-details__content";
  content.setAttribute("data-test-skedpal", `task-detail-${key}-content`);

  const labelEl = document.createElement("span");
  labelEl.className = "task-details__label";
  labelEl.setAttribute("data-test-skedpal", `task-detail-${key}-label`);
  labelEl.textContent = label;

  const valueEl = document.createElement("span");
  valueEl.className = "task-details__value";
  valueEl.setAttribute(
    "data-test-skedpal",
    valueTestId || `task-detail-${key}-value`
  );

  content.appendChild(labelEl);
  content.appendChild(valueEl);
  item.appendChild(icon);
  item.appendChild(content);

  return { item, valueEl };
}

function appendReminderDetailItem(meta, task) {
  const reminderItem = buildReminderDetailItem({
    task,
    buildDetailItemElement,
    formatDateTime,
    reminderIconSvg
  });
  if (reminderItem) {
    meta.appendChild(reminderItem);
  }
}

function appendDeadlineDetailItem(meta, task, cleanupFns, disableInteractions) {
  if (!task.deadline) {return;}
  const deadlineDetail = buildDeadlineDetailItem({
    task,
    buildDetailItemElement,
    iconSvg: detailFlagIconSvg,
    formatDateTime,
    onClear: () => updateTaskDetailField(task, { deadline: null }),
    disableInteractions
  });
  if (deadlineDetail.item) {
    meta.appendChild(deadlineDetail.item);
    if (!disableInteractions) {
      cleanupFns.push(deadlineDetail.cleanup);
    }
  }
}

function appendStartFromDetailItem(meta, task, cleanupFns, disableInteractions) {
  if (!task.startFrom) {return;}
  const startFromDetail = buildStartFromDetailItem({
    task,
    buildDetailItemElement,
    iconSvg: detailClockIconSvg,
    formatDateTime,
    onClear: () => updateTaskDetailField(task, { startFrom: null }),
    disableInteractions
  });
  if (startFromDetail.item) {
    meta.appendChild(startFromDetail.item);
    if (!disableInteractions) {
      cleanupFns.push(startFromDetail.cleanup);
    }
  }
}

function appendDerivedStartFromDetailItem(meta, derivedStartFrom) {
  if (!derivedStartFrom?.date) {return;}
  const startDate = new Date(derivedStartFrom.date);
  if (Number.isNaN(startDate.getTime())) {return;}
  const { item, valueEl } = buildDetailItemElement({
    key: "start-from",
    label: "Start",
    iconSvg: detailClockIconSvg,
    valueTestId: "task-start-from"
  });
  const valueWrap = document.createElement("span");
  valueWrap.className = "task-detail-value-wrap";
  valueWrap.setAttribute("data-test-skedpal", "task-start-from-value");
  valueWrap.textContent = formatDateTime(startDate);
  if (derivedStartFrom.tooltip) {
    item.setAttribute("data-skedpal-tooltip", derivedStartFrom.tooltip);
    valueWrap.setAttribute("data-skedpal-tooltip", derivedStartFrom.tooltip);
  }
  valueEl.textContent = "";
  valueEl.appendChild(valueWrap);
  meta.appendChild(item);
}

function appendMinBlockDetailItem(meta, task, cleanupFns, disableInteractions) {
  const minBlockDetail = buildMinBlockDetailItem({
    task,
    buildDetailItemElement,
    iconSvg: detailStackIconSvg,
    onUpdate: (updates) => updateTaskDetailField(task, updates),
    onCustom: () => openTaskDetailEditor(task.id, "minBlock"),
    disableInteractions
  });
  meta.appendChild(minBlockDetail.item);
  if (!disableInteractions) {
    cleanupFns.push(minBlockDetail.cleanup);
  }
}

function appendDurationDetailItem(meta, task, cleanupFns, disableInteractions) {
  const durationDetail = buildDurationDetailItem({
    task,
    buildDetailItemElement,
    iconSvg: detailClockIconSvg,
    onUpdate: (updates) => updateTaskDetailField(task, updates),
    onCustom: () => openTaskDetailEditor(task.id, "duration"),
    disableInteractions
  });
  meta.appendChild(durationDetail.item);
  if (!disableInteractions) {
    cleanupFns.push(durationDetail.cleanup);
  }
}

async function openTaskDetailEditor(taskId, focusTarget) {
  const { openTaskEditById } = await import("./task-form-ui.js");
  openTaskEditById(taskId, { switchView: false, focusTarget });
}

function openTaskDetailRepeatEditor(task) {
  openTaskDetailRepeatModal(task);
}

function appendPriorityDetailItem(meta, task, cleanupFns, disableInteractions) {
  const priorityDetail = buildPriorityDetailItem({
    task,
    buildDetailItemElement,
    iconSvg: detailGaugeIconSvg,
    applyPrioritySelectColor,
    onUpdate: (updates) => updateTaskDetailField(task, updates),
    disableInteractions
  });
  meta.appendChild(priorityDetail.item);
  if (!disableInteractions) {
    cleanupFns.push(priorityDetail.cleanup);
  }
}

function appendTimeMapsDetailItem(meta, task, timeMapOptions, cleanupFns, disableInteractions) {
  const timeMapsDetail = buildTimeMapDetailItem({
    task,
    buildDetailItemElement,
    iconSvg: detailMapIconSvg,
    timeMapOptions,
    onUpdate: (updates) => updateTaskDetailField(task, updates),
    onCustom: () => openTaskDetailEditor(task.id, "timemaps"),
    disableInteractions
  });
  meta.appendChild(timeMapsDetail.item);
  if (!disableInteractions) {
    cleanupFns.push(timeMapsDetail.cleanup);
  }
}

function buildTaskScheduleDetailItem(task) {
  const timing = formatCalendarEventTiming(task.scheduledStart, task.scheduledEnd);
  const availableDate = [task.scheduledStart, task.scheduledEnd]
    .filter(Boolean).map((value) => new Date(value))
    .find((date) => !Number.isNaN(date.getTime()));
  if (!availableDate) {return null;}
  const { item, valueEl } = buildDetailItemElement({
    key: "schedule",
    label: "Schedule",
    iconSvg: calendarIconSvg
  });
  valueEl.textContent = timing
    ? [timing.date, timing.range].filter(Boolean).join(" · ")
    : availableDate.toLocaleString([], {
      weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit"
    });
  return item;
}

function appendRepeatAndScheduleDetailItems(meta, task, repeatSummary, cleanupFns, disableInteractions) {
  const isRepeating = task.repeat && task.repeat.type !== TASK_REPEAT_NONE;
  const repeatDetail = buildRepeatDetailItem({
    buildDetailItemElement,
    iconSvg: detailRepeatIconSvg,
    repeatSummary,
    isRepeating,
    onClear: () =>
      updateTaskDetailField(task, {
        repeat: { ...DEFAULT_TASK_REPEAT },
        streakEnabled: false
      }),
    onCustom: () => openTaskDetailRepeatEditor(task),
    disableInteractions
  });
  const schedule = isRepeating ? null : buildTaskScheduleDetailItem(task);
  if (schedule) {
    const row = document.createElement("div");
    row.className = "task-details__repeat-schedule";
    row.setAttribute("data-test-skedpal", "task-status-details");
    row.appendChild(repeatDetail.item);
    row.appendChild(schedule);
    meta.appendChild(row);
  } else {
    meta.appendChild(repeatDetail.item);
  }
  if (!disableInteractions) {
    cleanupFns.push(repeatDetail.cleanup);
  }
}

function appendSubtaskScheduleDetailItem(meta, task, cleanupFns, disableInteractions, hasChildren) {
  if (!hasChildren) {return;}
  const subtaskScheduleDetail = buildSubtaskScheduleDetailItem({
    task,
    buildDetailItemElement,
    iconSvg: detailStackIconSvg,
    onUpdate: (updates) => updateTaskDetailField(task, updates),
    disableInteractions
  });
  meta.appendChild(subtaskScheduleDetail.item);
  if (!disableInteractions) {
    cleanupFns.push(subtaskScheduleDetail.cleanup);
  }
}

function formatStreakValue(streak) {
  if (!streak) {return "No streak yet";}
  const segments = [`Current ${streak.current}`, `Best ${Math.max(streak.best, streak.current)}`];
  if (streak.isLastChance) {
    segments.push("Last chance");
  } else if (streak.isAtRisk) {
    segments.push("At risk");
  } else if (streak.hasOpenCycle && streak.dueAt) {
    segments.push(`Due ${new Date(streak.dueAt).toLocaleDateString()}`);
  } else if (streak.best > 0 && streak.current === 0) {
    segments.push("Reset");
  }
  return segments.join(" | ");
}

function appendStreakDetailItem(meta, task, streak) {
  if (!streak?.shouldDisplay) {return;}
  const { item, valueEl } = buildDetailItemElement({
    key: "streak",
    label: "Streak",
    iconSvg: streakIconSvg,
    valueTestId: "task-streak"
  });
  valueEl.textContent = formatStreakValue(streak);
  meta.appendChild(item);
}

function getCompactTaskLinkLabel(value, index) {
  const fallback = `Link ${index + 1}`;
  const text = typeof value === "string" ? value.trim() : "";
  if (!text) {return fallback;}
  try {
    const url = new URL(text);
    return (url.hostname || fallback).replace(/^www\./i, "") || fallback;
  } catch {
    return fallback;
  }
}

function appendLinksDetailItem(meta, task) {
  const links = getTaskLinkItems(task);
  if (!links.length) {return;}
  const { item, valueEl } = buildDetailItemElement({
    key: "links",
    label: links.length === 1 ? "Link" : "Links",
    iconSvg: openInNewTabIconSvg,
    valueTestId: "task-links"
  });
  valueEl.classList.add("task-details__links");
  links.forEach((link, index) => {
    const anchor = document.createElement("a");
    anchor.href = link.url;
    anchor.target = "_blank";
    anchor.rel = "noopener noreferrer";
    anchor.className = "task-details__link";
    anchor.textContent = getTaskLinkLabel(link, getCompactTaskLinkLabel(link.url, index));
    anchor.title = link.url;
    anchor.setAttribute("data-test-skedpal", `task-link-${index}`);
    valueEl.appendChild(anchor);
  });
  meta.appendChild(item);
}

export function buildTaskMeta(
  task,
  timeMapOptions,
  repeatSummary,
  streak,
  { disableInteractions = false, derivedStartFrom = null, hasChildren = false } = {}
) {
  const meta = document.createElement("div");
  meta.className = "task-details__grid";
  meta.setAttribute("data-test-skedpal", "task-meta");
  const cleanupFns = [];
  appendReminderDetailItem(meta, task);
  appendDeadlineDetailItem(meta, task, cleanupFns, disableInteractions);
  appendStartFromDetailItem(meta, task, cleanupFns, disableInteractions);
  if (!task.startFrom) {
    appendDerivedStartFromDetailItem(meta, derivedStartFrom);
  }
  appendPriorityDetailItem(meta, task, cleanupFns, disableInteractions);
  appendDurationDetailItem(meta, task, cleanupFns, disableInteractions);
  appendMinBlockDetailItem(meta, task, cleanupFns, disableInteractions);
  appendTimeMapsDetailItem(meta, task, timeMapOptions, cleanupFns, disableInteractions);
  appendRepeatAndScheduleDetailItems(meta, task, repeatSummary, cleanupFns, disableInteractions);
  appendSubtaskScheduleDetailItem(meta, task, cleanupFns, disableInteractions, hasChildren);
  appendStreakDetailItem(meta, task, streak);
  appendLinksDetailItem(meta, task);
  return {
    meta,
    cleanup: () => {
      cleanupFns.forEach((fn) => fn());
    }
  };
}
