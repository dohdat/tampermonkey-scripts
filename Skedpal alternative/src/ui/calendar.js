import { CALENDAR_DEFAULT_VIEW_MODE, CALENDAR_SPLIT_VIEW_MODE } from "../core/constants.js";
import {
  MINUTES_PER_HOUR,
  MS_PER_MINUTE,
  SPLIT_VIEW_FOCUS_OFFSET_PX,
  SPLIT_VIEW_FOCUS_PADDING_PX,
  END_OF_DAY_HOUR,
  END_OF_DAY_MINUTE,
  END_OF_DAY_MS,
  END_OF_DAY_SECOND,
  THREE_THOUSAND_FIVE_HUNDRED,
  TASK_REPEAT_NONE,
  TASK_STATUS_COMPLETED,
  TASK_STATUS_UNSCHEDULED,
  TWO_THOUSAND_FIVE_HUNDRED,
  domRefs
} from "./constants.js";
import { state } from "./state/page-state.js";
import { persistGoogleCalendarTaskCompletionSettings } from "./google-calendar-task-completion-settings.js";
import { addCalendarDays, getCalendarRange, getDayKey } from "./calendar-utils.js";
import {
  animateCalendarGridTransition,
  applyCalendarViewModeAnimation,
  clearCalendarViewModeAnimation,
  getActiveCalendarViewMode,
  getCalendarViewStep
} from "./calendar-view-ui.js";
import { buildEventMetaFromDataset, buildUpdatedTaskForPin } from "./calendar-helpers.js";
export { buildUpdatedTaskForDrag, formatRescheduledMessage } from "./calendar-helpers.js";
export { buildExternalUpdatePayload } from "./calendar-drag.js";
export { focusCalendarEvent } from "./calendar-task-focus.js";
import {
  cleanupCalendarEventModal,
  initCalendarEventModal,
  openCalendarEventModal,
  openExternalEventModal
} from "./calendar-event-modal.js";
import {
  ensureExternalEvents,
  hydrateExternalEvents,
  cancelExternalEventsPrefetch,
  markExternalEventsCacheDirty,
  syncExternalEventsCache
} from "./calendar-external.js";
import { ensureCalendarDragHandlers, cleanupCalendarDragHandlers } from "./calendar-drag.js";
import {
  initCalendarCreateModal,
  openCalendarCreateFromClick,
  cleanupCalendarCreateModal
} from "./calendar-create-event.js";
import {
  buildExternalEventMeta,
  sendExternalDeleteRequest
} from "./calendar-external-events.js";
import { saveTask, saveTasks } from "../data/db.js";
import { getTaskAndDescendants } from "./utils.js";
import { showNotificationBanner, showUndoBanner } from "./notifications.js";
import { HOUR_HEIGHT } from "./calendar-render.js";
import { buildCalendarFrameDataSignature, buildCalendarRenderSignature, renderCalendarFrame } from "./calendar-frame.js";
import { playTaskCompletionSound } from "./task-completion-sound.js";
import { triggerCalendarCompletionFeedback } from "./tasks/task-completion-feedback.js";
let nowIndicatorTimer = null;
let calendarViewInitialized = false;
let calendarRenderVersion = 0;
let lastCalendarFrameSignature = "";
const pendingExternalDeleteKeys = new Set();
const externalDeleteQueue = [];
let externalDeleteQueueRunning = false;
const CALENDAR_UI_EXTERNAL_FETCH_OPTIONS = Object.freeze({ calendarUi: true });

function getEventMetaFromBlock(block) {
  if (!block?.dataset) {return null;}
  if (block.dataset.eventSource === "external") {
    return buildExternalEventMeta(block.dataset);
  }
  return buildEventMetaFromDataset(block.dataset || null);
}

function getRuntime() {
  return globalThis.chrome?.runtime || null;
}

function getExternalDeletePayload(deleteBtn) {
  if (!deleteBtn) {return null;}
  const eventId = deleteBtn.dataset.eventId || "";
  const calendarId = deleteBtn.dataset.calendarId || "";
  const title = deleteBtn.dataset.eventTitle || "this event";
  if (!eventId || !calendarId) {return null;}
  return { eventId, calendarId, title };
}

function getExternalDeleteKey(payload) {
  if (!payload?.calendarId || !payload?.eventId) {return "";}
  return `${payload.calendarId}:${payload.eventId}`;
}

function getExternalDeletedKeySet() {
  if (state.calendarExternalDeletedKeys instanceof Set) {
    return state.calendarExternalDeletedKeys;
  }
  const normalized = Array.isArray(state.calendarExternalDeletedKeys)
    ? new Set(state.calendarExternalDeletedKeys.filter(Boolean))
    : new Set();
  state.calendarExternalDeletedKeys = normalized;
  return normalized;
}

function enqueueExternalDelete(task) {
  return new Promise((resolve, reject) => {
    externalDeleteQueue.push({ task, resolve, reject });
    runNextExternalDelete();
  });
}

function runNextExternalDelete() {
  if (externalDeleteQueueRunning) {return;}
  const next = externalDeleteQueue.shift();
  if (!next) {return;}
  externalDeleteQueueRunning = true;
  let taskResult;
  try {
    taskResult = next.task();
  } catch (error) {
    externalDeleteQueueRunning = false;
    next.reject(error);
    runNextExternalDelete();
    return;
  }
  Promise.resolve(taskResult)
    .then(next.resolve, next.reject)
    .finally(() => {
      externalDeleteQueueRunning = false;
      runNextExternalDelete();
    });
}

function emitTasksUpdated() { window.dispatchEvent(new Event("skedpal:tasks-updated")); }
function getOccurrenceIsoFromMeta(eventMeta) {
  if (!eventMeta?.start) {return null;}
  const occurrenceDate = new Date(eventMeta.start);
  if (Number.isNaN(occurrenceDate.getTime())) {return null;}
  occurrenceDate.setHours(END_OF_DAY_HOUR, END_OF_DAY_MINUTE, END_OF_DAY_SECOND, END_OF_DAY_MS);
  return occurrenceDate.toISOString();
}

function formatTaskCountLabel(count, action) {
  const taskCount = Math.max(1, Number(count) || 1);
  return `${taskCount} task${taskCount === 1 ? "" : "s"} ${action}`;
}

export async function completeScheduledTask(eventMeta, options = {}) {
  const { completeBtn = null } = options;
  const task = state.tasksCache.find((candidate) => candidate.id === eventMeta.taskId);
  if (!task) {return;}
  triggerCalendarCompletionFeedback(completeBtn);
  if (task.repeat?.type && task.repeat.type !== TASK_REPEAT_NONE) {
    const occurrenceIso = getOccurrenceIsoFromMeta(eventMeta);
    if (!occurrenceIso) {return;}
    window.dispatchEvent(
      new CustomEvent("skedpal:repeat-occurrence-complete", {
        detail: { taskId: task.id, occurrenceIso }
      })
    );
    return;
  }
  const affected = getTaskAndDescendants(task.id, state.tasksCache);
  if (!affected.length) {return;}
  const snapshots = affected.map((t) => JSON.parse(JSON.stringify(t)));
  const timestamp = new Date().toISOString();
  const updates = affected.map((entry) => {
    const currentStatus = entry.scheduleStatus || TASK_STATUS_UNSCHEDULED;
    const scheduleStatus =
      currentStatus === TASK_STATUS_COMPLETED ? currentStatus : TASK_STATUS_COMPLETED;
    return {
      ...entry,
      completed: true,
      completedAt: timestamp,
      scheduleStatus
    };
  });
  void playTaskCompletionSound();
  await saveTasks(updates);
  await persistGoogleCalendarTaskCompletionSettings(updates);
  emitTasksUpdated();
  showUndoBanner(formatTaskCountLabel(1, "completed"), async () => {
    await saveTasks(snapshots);
    await persistGoogleCalendarTaskCompletionSettings(snapshots);
    emitTasksUpdated();
  });
}
function handleCalendarActionButtons(event) {
  const target = event?.target;
  if (!target) {return false;}
  const deleteBtn = target.closest?.("[data-calendar-event-delete]");
  if (deleteBtn) {
    event.preventDefault();
    event.stopPropagation();
    deleteExternalEvent(deleteBtn);
    return true;
  }
  const pinBtn = target.closest?.("[data-calendar-event-pin]");
  if (pinBtn) {
    event.preventDefault();
    event.stopPropagation();
    const block = pinBtn.closest?.(".calendar-event");
    if (!block) {return true;}
    const eventMeta = getEventMetaFromBlock(block);
    if (!eventMeta || eventMeta.source === "external") {return true;}
    togglePinnedTaskEvent(eventMeta);
    return true;
  }
  const completeBtn = target.closest?.("[data-calendar-event-complete]");
  if (completeBtn) {
    event.preventDefault();
    event.stopPropagation();
    const block = completeBtn.closest?.(".calendar-event");
    if (!block) {return true;}
    const eventMeta = getEventMetaFromBlock(block);
    if (!eventMeta) {return true;}
    completeScheduledTask(eventMeta, { completeBtn });
    return true;
  }
  return false;
}

function setDeleteButtonState(button, disabled) {
  if (!button) {return;} button.disabled = Boolean(disabled); button.classList.toggle("opacity-60", Boolean(disabled));
}

function removeExternalEvent(payload) {
  const events = Array.isArray(state.calendarExternalEvents) ? state.calendarExternalEvents : [];
  let removed = null;
  const remaining = [];
  events.forEach((event, index) => {
    if (!removed && event.id === payload.eventId && event.calendarId === payload.calendarId) {
      removed = { event, index };
      return;
    }
    remaining.push(event);
  });
  state.calendarExternalEvents = remaining;
  return removed;
}

function restoreExternalEvent(removed) {
  if (!removed?.event) {return;}
  const events = Array.isArray(state.calendarExternalEvents)
    ? [...state.calendarExternalEvents]
    : [];
  const desiredIndex = Number.isInteger(removed.index) ? removed.index : events.length;
  const safeIndex = Math.min(Math.max(desiredIndex, 0), events.length);
  events.splice(safeIndex, 0, removed.event);
  state.calendarExternalEvents = events;
}

function syncExternalEventsCacheInBackground(events) {
  void syncExternalEventsCache(events).catch((error) => {
    console.warn("Failed to persist external calendar cache after delete.", error);
  });
}

async function togglePinnedTaskEvent(eventMeta) {
  const task = state.tasksCache.find((candidate) => candidate.id === eventMeta.taskId);
  if (!task) {return;}
  const nextPinned = !eventMeta.pinned;
  const updated = buildUpdatedTaskForPin(task, eventMeta, nextPinned);
  if (!updated) {return;}
  await saveTask(updated);
  state.tasksCache = state.tasksCache.map((item) => (item.id === updated.id ? updated : item));
  renderCalendar();
}

export async function deleteExternalEvent(deleteBtn) {
  const payload = getExternalDeletePayload(deleteBtn);
  if (!payload) {return;}
  const deleteKey = getExternalDeleteKey(payload);
  if (!deleteKey || pendingExternalDeleteKeys.has(deleteKey)) {return;}
  pendingExternalDeleteKeys.add(deleteKey);
  getExternalDeletedKeySet().add(deleteKey);
  setDeleteButtonState(deleteBtn, true);
  showNotificationBanner("Deleting event...");
  const removed = removeExternalEvent(payload);
  if (removed) {
    renderCalendar();
  }
  await enqueueExternalDelete(async () => {
    try {
      const response = await sendExternalDeleteRequest(getRuntime(), payload);
      if (!response?.ok) {
        throw new Error(response?.error || "Failed to delete calendar event");
      }
      const reRemoved = removeExternalEvent(payload);
      if (reRemoved) {
        renderCalendar();
      }
      markExternalEventsCacheDirty();
      const shouldRefreshAfterDelete =
        pendingExternalDeleteKeys.size === 1 && externalDeleteQueue.length === 0;
      if (shouldRefreshAfterDelete) {
        state.calendarExternalAllowFetch = true;
      }
      syncExternalEventsCacheInBackground(state.calendarExternalEvents);
      showNotificationBanner("Event deleted.", { autoHideMs: TWO_THOUSAND_FIVE_HUNDRED });
    } catch (error) {
      getExternalDeletedKeySet().delete(deleteKey);
      restoreExternalEvent(removed);
      renderCalendar();
      console.warn("Failed to delete Google Calendar event.", error);
      showNotificationBanner("Delete failed.", {
        autoHideMs: THREE_THOUSAND_FIVE_HUNDRED
      });
    } finally {
      pendingExternalDeleteKeys.delete(deleteKey);
      setDeleteButtonState(deleteBtn, false);
    }
  });
}

function buildNowIndicator() {
  const indicator = document.createElement("div");
  indicator.className = "calendar-now-indicator";
  indicator.setAttribute("data-test-skedpal", "calendar-now-indicator");
  const dot = document.createElement("div");
  dot.className = "calendar-now-dot";
  dot.setAttribute("data-test-skedpal", "calendar-now-dot");
  const line = document.createElement("div");
  line.className = "calendar-now-line";
  line.setAttribute("data-test-skedpal", "calendar-now-line");
  indicator.appendChild(dot);
  indicator.appendChild(line);
  return indicator;
}

function positionNowIndicator(indicator, now) {
  const minutes =
    now.getHours() * MINUTES_PER_HOUR +
    now.getMinutes() +
    now.getSeconds() / MINUTES_PER_HOUR;
  const top = (minutes / MINUTES_PER_HOUR) * HOUR_HEIGHT;
  indicator.style.top = `${top}px`;
}

function updateNowIndicator() {
  const { calendarGrid } = domRefs;
  if (!calendarGrid || typeof calendarGrid.querySelectorAll !== "function") {return;}
  const viewMode = state.calendarViewMode || "week";
  const range = getCalendarRange(state.calendarAnchorDate, viewMode);
  calendarGrid
    .querySelectorAll('[data-test-skedpal="calendar-now-indicator"]')
    .forEach((node) => node.remove());
  const now = new Date();
  if (now < range.start || now >= range.end) {return;}
  const todayKey = getDayKey(now);
  const todayCol =
    [...calendarGrid.querySelectorAll('[data-test-skedpal="calendar-day-col"]')].find(
      (col) => col?.dataset?.day === todayKey
    ) || null;
  if (!todayCol) {return;}
  const indicator = buildNowIndicator();
  positionNowIndicator(indicator, now);
  todayCol.appendChild(indicator);
}

function stopNowIndicatorTimer() {
  if (!nowIndicatorTimer) {return;}
  clearInterval(nowIndicatorTimer);
  nowIndicatorTimer = null;
}

function ensureNowIndicatorTimer() {
  if (nowIndicatorTimer || typeof window === "undefined") {return;}
  let scheduleInterval = null;
  if (typeof window.setInterval === "function") {
    scheduleInterval = window.setInterval.bind(window);
  } else if (typeof globalThis.setInterval === "function") {
    scheduleInterval = globalThis.setInterval.bind(globalThis);
  }
  if (!scheduleInterval) {return;}
  nowIndicatorTimer = scheduleInterval(() => {
    if (!isCalendarVisible()) {
      stopNowIndicatorTimer();
      return;
    }
    updateNowIndicator();
  }, MS_PER_MINUTE);
}

function getCurrentCalendarRenderSignature() {
  const splitVisible = isCalendarSplitVisible();
  const viewMode = getActiveCalendarViewMode(splitVisible);
  const range = getCalendarRange(state.calendarAnchorDate, viewMode);
  return buildCalendarRenderSignature(viewMode, range, splitVisible);
}

export function syncCalendarViewRuntime() {
  if (!calendarViewInitialized) {return;}
  if (isCalendarVisible()) {
    ensureNowIndicatorTimer();
    ensureCalendarDragHandlers({
      onRender: renderCalendar,
      onEventClick: handleCalendarGridClick
    });
    updateNowIndicator();
    return;
  }
  stopNowIndicatorTimer();
  cancelExternalEventsPrefetch();
  cleanupCalendarDragHandlers();
}
function handleCalendarEventClick(event) {
  if (event.target?.closest?.("a")) {return;}
  if (handleCalendarActionButtons(event)) {return;}
  const block = event.target.closest?.(".calendar-event");
  if (!block) {return;}
  const eventMeta = getEventMetaFromBlock(block);
  if (!eventMeta) {return;}
  if (eventMeta.source === "external") {
    handleExternalEventClick(eventMeta, block);
    return;
  }
  openCalendarEventModal(eventMeta, block);
}

function handleExternalEventClick(eventMeta, block) {
  const external = (state.calendarExternalEvents || []).find(
    (item) => item.id === eventMeta.eventId && item.calendarId === eventMeta.calendarId
  );
  const fallback = {
    id: eventMeta.eventId,
    calendarId: eventMeta.calendarId,
    title: block.dataset.eventTitle || "Calendar event",
    link: block.dataset.eventLink || "",
    start: eventMeta.start,
    end: eventMeta.end
  };
  openExternalEventModal(external || fallback, block);
}

function handleCalendarGridClick(event) {
  const block = event.target.closest?.(".calendar-event");
  if (block) {
    handleCalendarEventClick(event);
    return true;
  }
  return openCalendarCreateFromClick(event);
}

function setCalendarViewMode(viewMode) {
  const previousViewMode = state.calendarViewMode || CALENDAR_DEFAULT_VIEW_MODE;
  if (previousViewMode === viewMode) {return;}
  applyCalendarViewModeAnimation(previousViewMode, viewMode, isCalendarSplitVisible());
  state.calendarViewMode = viewMode;
  state.calendarExternalAllowFetch = true;
  renderCalendar();
}
function handleCalendarPrevClick() {
  animateCalendarGridTransition("backward", isCalendarSplitVisible());
  const step = -getCalendarViewStep(getActiveCalendarViewMode(isCalendarSplitVisible()));
  state.calendarAnchorDate = addCalendarDays(state.calendarAnchorDate, step);
  state.calendarExternalAllowFetch = true;
  renderCalendar();
}
function handleCalendarNextClick() {
  animateCalendarGridTransition("forward", isCalendarSplitVisible());
  const step = getCalendarViewStep(getActiveCalendarViewMode(isCalendarSplitVisible()));
  state.calendarAnchorDate = addCalendarDays(state.calendarAnchorDate, step);
  state.calendarExternalAllowFetch = true;
  renderCalendar();
}
function isCalendarSplitVisible() {
  return domRefs.tasksCalendarSplitWrap?.dataset?.split === "true";
}

function isCalendarVisible() {
  return isCalendarSplitVisible() || domRefs.appShell?.dataset?.activeView === "calendar";
}

function getSplitViewFocusOffsetPx() {
  const header = domRefs.appHeader;
  if (header?.getBoundingClientRect) {
    const rect = header.getBoundingClientRect();
    if (Number.isFinite(rect?.height) && rect.height > 0) {
      return rect.height + SPLIT_VIEW_FOCUS_PADDING_PX;
    }
  }
  return SPLIT_VIEW_FOCUS_OFFSET_PX;
}

function scrollCalendarGridToIndicator(calendarGrid, indicator, offsetPx) {
  if (!calendarGrid || !indicator || !indicator.getBoundingClientRect) {return false;}
  const gridRect = calendarGrid.getBoundingClientRect?.();
  const indicatorRect = indicator.getBoundingClientRect?.();
  if (!gridRect || !indicatorRect) {return false;}
  const delta = indicatorRect.top - gridRect.top - offsetPx;
  if (!Number.isFinite(delta)) {return false;}
  const nextTop = Math.max(0, (calendarGrid.scrollTop || 0) + delta);
  calendarGrid.scrollTop = nextTop;
  return true;
}
function handleCalendarTodayClick() {
  state.calendarAnchorDate = new Date();
  state.calendarExternalAllowFetch = true;
  renderCalendar();
  const block = isCalendarSplitVisible() ? "start" : "center";
  focusCalendarNow({ behavior: "auto", block });
}
function handleCalendarDayClick() { setCalendarViewMode("day"); }
function handleCalendarThreeClick() { setCalendarViewMode("three"); }
function handleCalendarWeekClick() { setCalendarViewMode("week"); }

export function focusCalendarNow(options = {}) {
  const { behavior = "auto", block = "center" } = options;
  const calendarGrid = domRefs.calendarGrid || document.getElementById("calendar-grid");
  if (!calendarGrid) {return false;}
  const indicator = calendarGrid.querySelector(
    '[data-test-skedpal="calendar-now-indicator"]'
  );
  if (!indicator) {return false;}
  if (isCalendarSplitVisible()) {
    const offsetPx =
      Number.isFinite(options.offsetPx) && options.offsetPx >= 0
        ? options.offsetPx
        : getSplitViewFocusOffsetPx();
    return scrollCalendarGridToIndicator(calendarGrid, indicator, offsetPx);
  }
  if (typeof indicator.scrollIntoView !== "function") {return false;}
  indicator.scrollIntoView({ block, inline: "nearest", behavior });
  return true;
}
export async function renderCalendar(tasks = state.tasksCache) {
  const viewMode = getActiveCalendarViewMode(isCalendarSplitVisible());
  const range = getCalendarRange(state.calendarAnchorDate, viewMode);
  const splitVisible = isCalendarSplitVisible();
  const renderVersion = ++calendarRenderVersion;
  const requestedSignature = buildCalendarRenderSignature(viewMode, range, splitVisible);
  lastCalendarFrameSignature = renderCalendarFrame(tasks, viewMode, range, splitVisible, updateNowIndicator);
  syncCalendarViewRuntime();
  const hydrated = await hydrateExternalEvents(range, viewMode, CALENDAR_UI_EXTERNAL_FETCH_OPTIONS);
  if (hydrated && renderVersion === calendarRenderVersion && requestedSignature === getCurrentCalendarRenderSignature()) {
    const hydratedFrameSignature = buildCalendarFrameDataSignature(tasks, viewMode, range);
    if (hydratedFrameSignature !== lastCalendarFrameSignature) {
      lastCalendarFrameSignature = renderCalendarFrame(tasks, viewMode, range, splitVisible, updateNowIndicator);
    }
  }
  if (renderVersion !== calendarRenderVersion || requestedSignature !== getCurrentCalendarRenderSignature()) {
    return;
  }
  if (isCalendarVisible() && state.calendarExternalAllowFetch) {
    state.calendarExternalAllowFetch = false;
    ensureExternalEvents(range, viewMode, CALENDAR_UI_EXTERNAL_FETCH_OPTIONS)
      .then((updated) => {
        if (updated && calendarViewInitialized && renderVersion === calendarRenderVersion && requestedSignature === getCurrentCalendarRenderSignature()) {
          const refreshedFrameSignature = buildCalendarFrameDataSignature(tasks, viewMode, range);
          if (refreshedFrameSignature !== lastCalendarFrameSignature) {
            lastCalendarFrameSignature = renderCalendarFrame(tasks, viewMode, range, splitVisible, updateNowIndicator);
          }
        }
      })
      .catch((error) => {
        console.warn("Failed to refresh external calendar events.", error);
      });
  }
}

export function cleanupCalendarView() {
  if (!calendarViewInitialized) {return;}
  const {
    calendarPrevBtn,
    calendarNextBtn,
    calendarTodayBtn,
    calendarDayBtn,
    calendarThreeBtn,
    calendarWeekBtn
  } = domRefs;
  calendarPrevBtn?.removeEventListener?.("click", handleCalendarPrevClick);
  calendarNextBtn?.removeEventListener?.("click", handleCalendarNextClick);
  calendarTodayBtn?.removeEventListener?.("click", handleCalendarTodayClick);
  calendarDayBtn?.removeEventListener?.("click", handleCalendarDayClick);
  calendarThreeBtn?.removeEventListener?.("click", handleCalendarThreeClick);
  calendarWeekBtn?.removeEventListener?.("click", handleCalendarWeekClick);
  calendarRenderVersion += 1;
  stopNowIndicatorTimer();
  cancelExternalEventsPrefetch();
  clearCalendarViewModeAnimation();
  cleanupCalendarDragHandlers();
  cleanupCalendarCreateModal();
  cleanupCalendarEventModal();
  lastCalendarFrameSignature = "";
  calendarViewInitialized = false;
}

export function initCalendarView() {
  if (calendarViewInitialized) {
    return renderCalendar();
  }
  calendarViewInitialized = true;
  state.calendarViewMode = isCalendarSplitVisible()
    ? CALENDAR_SPLIT_VIEW_MODE
    : CALENDAR_DEFAULT_VIEW_MODE;
  const {
    calendarPrevBtn,
    calendarNextBtn,
    calendarTodayBtn,
    calendarDayBtn,
    calendarThreeBtn,
    calendarWeekBtn
  } = domRefs;

  calendarPrevBtn?.addEventListener?.("click", handleCalendarPrevClick);
  calendarNextBtn?.addEventListener?.("click", handleCalendarNextClick);
  calendarTodayBtn?.addEventListener?.("click", handleCalendarTodayClick);
  calendarDayBtn?.addEventListener?.("click", handleCalendarDayClick);
  calendarThreeBtn?.addEventListener?.("click", handleCalendarThreeClick);
  calendarWeekBtn?.addEventListener?.("click", handleCalendarWeekClick);
  const renderPromise = renderCalendar();
  initCalendarCreateModal({ onRender: renderCalendar });
  initCalendarEventModal();
  syncCalendarViewRuntime();
  return renderPromise;
}
