import { CALENDAR_DEFAULT_VIEW_MODE, CALENDAR_SPLIT_VIEW_MODE } from "../core/constants.js";
import {
  MINUTES_PER_HOUR, MS_PER_MINUTE, SPLIT_VIEW_FOCUS_OFFSET_PX,
  SPLIT_VIEW_FOCUS_PADDING_PX, THREE_THOUSAND_FIVE_HUNDRED, TASK_REPEAT_NONE,
  TASK_STATUS_COMPLETED, TASK_STATUS_UNSCHEDULED, domRefs
} from "./constants.js";
import { state } from "./state/page-state.js";
import { persistGoogleCalendarTaskCompletionSettings } from "./google-calendar-task-completion-settings.js";
import { addCalendarDays, getCalendarRange, getDayKey } from "./calendar-utils.js";
import {
  animateCalendarGridTransition, applyCalendarViewModeAnimation, clearCalendarViewModeAnimation,
  getActiveCalendarViewMode, getCalendarViewStep
} from "./calendar-view-ui.js";
import { buildEventMetaFromDataset, buildUpdatedTasksForScheduleGroupPin } from "./calendar-helpers.js";
export {
  buildUpdatedTaskForDrag,
  buildUpdatedTasksForScheduleGroupDrag,
  buildUpdatedTasksForScheduleGroupPin,
  formatRescheduledMessage
} from "./calendar-helpers.js";
export { buildExternalUpdatePayload } from "./calendar-drag.js";
export { focusCalendarEvent } from "./calendar-task-focus.js";
import {
  getEventMetaFromBlock, getExternalDeleteKey, getExternalDeletePayload,
  resolveCalendarGridInteraction
} from "./calendar-interaction-routing.js";
import {
  buildCalendarRenderRequest, isCalendarRenderRequestCurrent, shouldApplyExternalFetchResult,
  shouldApplyHydratedFrame, shouldFetchExternalEvents
} from "./calendar-external-hydration.js";
import {
  isCalendarSplitVisible as isCalendarSplitVisibleState,
  isCalendarVisible as isCalendarVisibleState, resolveCalendarNavigationUpdate,
  resolveCalendarTodayUpdate, resolveCalendarViewModeUpdate, resolveInitialCalendarViewMode
} from "./calendar-view-state.js";
import { buildNowIndicator, positionNowIndicator } from "./calendar-now-indicator.js";
import { getSplitViewFocusOffsetPx, scrollCalendarGridToIndicator } from "./calendar-focus-helpers.js";
import {
  removeExternalEventEntry, restoreExternalEventEntry, setDeleteButtonState
} from "./calendar-external-delete-state.js";
import {
  cleanupCalendarEventModal, initCalendarEventModal, openCalendarEventModal, openExternalEventModal
} from "./calendar-event-modal.js";
import { buildRepeatOccurrenceCompletionIso } from "./calendar-event-modal-models.js";
import {
  ensureExternalEvents, hydrateExternalEvents, cancelExternalEventsPrefetch,
  markExternalEventsCacheDirty, syncExternalEventsCache
} from "./calendar-external.js";
import { ensureCalendarDragHandlers, cleanupCalendarDragHandlers } from "./calendar-drag.js";
import {
  initCalendarCreateModal, openCalendarCreateFromClick, cleanupCalendarCreateModal
} from "./calendar-create-event.js";
import { buildExternalEventMeta, sendExternalDeleteRequest } from "./calendar-external-events.js";
import { updateCalendarPastEventStates } from "./calendar-event-state.js";
import { undoExternalDelete } from "./calendar-external-delete-undo.js";
import { saveSettings, saveTask, saveTasks } from "../data/db.js";
import { getTaskAndDescendants } from "./utils.js";
import { showNotificationBanner, showUndoBanner } from "./notifications.js";
import { HOUR_HEIGHT } from "./calendar-render.js";
import {
  handleHolidayRangeInputChange,
  handleHolidayRangePickerKeydown,
  handleHolidayToggleClick
} from "./calendar-holidays.js";
import { buildCalendarFrameDataSignature, buildCalendarRenderSignature, renderCalendarFrame } from "./calendar-frame.js";
import { playTaskCompletionSound } from "./task-completion-sound.js";
import { triggerCalendarCompletionFeedback, waitForTaskCompletionFeedback } from "./tasks/task-completion-feedback.js";
import { buildTaskCompletionActivityMessage } from "./tasks/task-completion-activity.js";
import {
  cleanupCalendarScrollPerformanceHandlers, ensureCalendarScrollPerformanceHandlers
} from "./calendar-scroll-performance.js";
let nowIndicatorTimer = null, calendarViewInitialized = false;
let calendarRenderVersion = 0, lastCalendarFrameSignature = "";
const pendingExternalDeleteKeys = new Set(), externalDeleteQueue = [];
let externalDeleteQueueRunning = false;
const CALENDAR_UI_EXTERNAL_FETCH_OPTIONS = Object.freeze({ calendarUi: true });

function getBlockEventMeta(block) {
  return getEventMetaFromBlock(block, {
    buildExternalEventMetaFn: buildExternalEventMeta,
    buildEventMetaFromDatasetFn: buildEventMetaFromDataset
  });
}

function getRuntime() { return globalThis.chrome?.runtime || null; }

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
function getOccurrenceIsoFromMeta(task, eventMeta, now = new Date()) {
  return buildRepeatOccurrenceCompletionIso(task, eventMeta, now) || null;
}

function formatTaskCountLabel(count, action) {
  const taskCount = Math.max(1, Number(count) || 1);
  return `${taskCount} task${taskCount === 1 ? "" : "s"} ${action}`;
}

export async function completeScheduledTask(eventMeta, options = {}) {
  const { completeBtn = null } = options;
  const task = state.tasksCache.find((candidate) => candidate.id === eventMeta.taskId);
  if (!task) {return;}
  const shouldHoldForFeedback = triggerCalendarCompletionFeedback(completeBtn);
  if (task.repeat?.type && task.repeat.type !== TASK_REPEAT_NONE) {
    const occurrenceIso = getOccurrenceIsoFromMeta(task, eventMeta, options.now);
    if (!occurrenceIso) {return;}
    await waitForTaskCompletionFeedback(shouldHoldForFeedback);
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
  await waitForTaskCompletionFeedback(shouldHoldForFeedback);
  await saveTasks(updates);
  await persistGoogleCalendarTaskCompletionSettings(updates);
  emitTasksUpdated();
  showUndoBanner(formatTaskCountLabel(1, "completed"), async () => {
    await saveTasks(snapshots);
    await persistGoogleCalendarTaskCompletionSettings(snapshots);
    emitTasksUpdated();
  }, {
    activityMessage: buildTaskCompletionActivityMessage(task, "Completed")
  });
}

function removeExternalEvent(payload) {
  const result = removeExternalEventEntry(state.calendarExternalEvents, payload);
  state.calendarExternalEvents = result.remainingEvents;
  return result.removed;
}

function restoreExternalEvent(removed) {
  state.calendarExternalEvents = restoreExternalEventEntry(state.calendarExternalEvents, removed);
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
  const updates = buildUpdatedTasksForScheduleGroupPin(state.tasksCache, eventMeta, nextPinned);
  if (!updates.length) {return;}
  if (updates.length === 1) {
    await saveTask(updates[0]);
  } else {
    await saveTasks(updates);
  }
  const updatedById = new Map(updates.map((updated) => [updated.id, updated]));
  state.tasksCache = state.tasksCache.map((item) => updatedById.get(item.id) || item);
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
      showUndoBanner("Event deleted.", async () => undoExternalDelete({
        deleteKey,
        deletedKeys: getExternalDeletedKeySet(),
        onRender: renderCalendar,
        removed,
        runtime: getRuntime()
      }));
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

function findExternalEventByMeta(eventMeta) {
  return (state.calendarExternalEvents || []).find(
    (item) => item.id === eventMeta.eventId && item.calendarId === eventMeta.calendarId
  ) || null;
}

function runCalendarInteractionDecision(decision, event) {
  if (!decision?.handled) {return;}
  switch (decision.type) {
  case "delete-external":
    event.preventDefault();
    event.stopPropagation();
    deleteExternalEvent(decision.deleteBtn);
    return;
  case "toggle-pin":
    event.preventDefault();
    event.stopPropagation();
    togglePinnedTaskEvent(decision.eventMeta);
    return;
  case "complete-task":
    event.preventDefault();
    event.stopPropagation();
    completeScheduledTask(decision.eventMeta, { completeBtn: decision.completeBtn });
    return;
  case "open-external":
    openExternalEventModal(decision.externalEvent || decision.fallbackEvent, decision.block);
    return;
  case "open-task":
    openCalendarEventModal(decision.eventMeta, decision.block);
    return;
  default:
    return;
  }
}

function updateNowIndicator() {
  const { calendarGrid } = domRefs;
  if (!calendarGrid || typeof calendarGrid.querySelectorAll !== "function") {return;}
  const now = new Date();
  updateCalendarPastEventStates(now, calendarGrid);
  const viewMode = state.calendarViewMode || "week";
  const range = getCalendarRange(state.calendarAnchorDate, viewMode);
  calendarGrid
    .querySelectorAll('[data-test-skedpal="calendar-now-indicator"]')
    .forEach((node) => node.remove());
  if (now < range.start || now >= range.end) {return;}
  const todayKey = getDayKey(now);
  const todayCol =
    [...calendarGrid.querySelectorAll('[data-test-skedpal="calendar-day-col"]')].find(
      (col) => col?.dataset?.day === todayKey
    ) || null;
  if (!todayCol) {return;}
  const indicator = buildNowIndicator();
  positionNowIndicator(indicator, now, {
    minutesPerHour: MINUTES_PER_HOUR,
    hourHeight: HOUR_HEIGHT
  });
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
    ensureCalendarScrollPerformanceHandlers(domRefs.calendarGrid);
    updateNowIndicator();
    return;
  }
  stopNowIndicatorTimer();
  cancelExternalEventsPrefetch();
  cleanupCalendarDragHandlers();
  cleanupCalendarScrollPerformanceHandlers();
}

function handleCalendarGridClick(event) {
  if (handleHolidayToggleClick(event, {
    settings: state.settingsCache,
    saveSettingsFn: saveSettings,
    applySettingsFn: applyCalendarHolidaySettings,
    renderCalendarFn: renderCalendar,
    calendarGrid: domRefs.calendarGrid,
    onError: handleCalendarHolidayToggleError
  })) {
    return true;
  }
  const interaction = resolveCalendarGridInteraction(event, {
    getEventMetaFromBlockFn: getBlockEventMeta,
    findExternalEventFn: findExternalEventByMeta
  });
  if (interaction.type === "event") {
    runCalendarInteractionDecision(interaction.decision, event);
    return true;
  }
  return openCalendarCreateFromClick(event);
}

function handleCalendarGridChange(event) {
  return handleHolidayRangeInputChange(event);
}

function handleCalendarGridKeydown(event) {
  return handleHolidayRangePickerKeydown(event);
}

function handleCalendarHolidayToggleError(error) {
  console.warn("Failed to update holiday date.", error); showNotificationBanner("Couldn't update holiday date.");
}

function applyCalendarHolidaySettings(nextSettings) { state.settingsCache = nextSettings; }

function setCalendarViewMode(viewMode) {
  const update = resolveCalendarViewModeUpdate(
    state.calendarViewMode,
    viewMode,
    CALENDAR_DEFAULT_VIEW_MODE
  );
  if (!update) {return;}
  applyCalendarViewModeAnimation(
    update.previousViewMode,
    update.nextViewMode,
    isCalendarSplitVisible()
  );
  state.calendarViewMode = update.nextViewMode;
  state.calendarExternalAllowFetch = update.allowExternalFetch;
  renderCalendar();
}
function handleCalendarPrevClick() {
  const splitVisible = isCalendarSplitVisible();
  animateCalendarGridTransition("backward", splitVisible);
  const update = resolveCalendarNavigationUpdate(
    "backward",
    state.calendarAnchorDate,
    splitVisible,
    {
      getActiveCalendarViewModeFn: getActiveCalendarViewMode,
      getCalendarViewStepFn: getCalendarViewStep,
      addCalendarDaysFn: addCalendarDays
    }
  );
  state.calendarAnchorDate = update.nextAnchorDate;
  state.calendarExternalAllowFetch = update.allowExternalFetch;
  renderCalendar();
}
function handleCalendarNextClick() {
  const splitVisible = isCalendarSplitVisible();
  animateCalendarGridTransition("forward", splitVisible);
  const update = resolveCalendarNavigationUpdate(
    "forward",
    state.calendarAnchorDate,
    splitVisible,
    {
      getActiveCalendarViewModeFn: getActiveCalendarViewMode,
      getCalendarViewStepFn: getCalendarViewStep,
      addCalendarDaysFn: addCalendarDays
    }
  );
  state.calendarAnchorDate = update.nextAnchorDate;
  state.calendarExternalAllowFetch = update.allowExternalFetch;
  renderCalendar();
}
function isCalendarSplitVisible() {
  return isCalendarSplitVisibleState(domRefs.tasksCalendarSplitWrap);
}

function isCalendarVisible() {
  return isCalendarVisibleState(
    isCalendarSplitVisible(),
    domRefs.appShell?.dataset?.activeView
  );
}

function handleCalendarTodayClick() {
  const update = resolveCalendarTodayUpdate(isCalendarSplitVisible());
  state.calendarAnchorDate = update.nextAnchorDate;
  state.calendarExternalAllowFetch = update.allowExternalFetch;
  renderCalendar();
  focusCalendarNow({ behavior: "auto", block: update.focusBlock });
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
        : getSplitViewFocusOffsetPx(
          domRefs.appHeader,
          SPLIT_VIEW_FOCUS_OFFSET_PX,
          SPLIT_VIEW_FOCUS_PADDING_PX
        );
    return scrollCalendarGridToIndicator(calendarGrid, indicator, offsetPx);
  }
  if (typeof indicator.scrollIntoView !== "function") {return false;}
  indicator.scrollIntoView({ block, inline: "nearest", behavior });
  return true;
}
export async function renderCalendar(tasks = state.tasksCache) {
  const splitVisible = isCalendarSplitVisible();
  const request = buildCalendarRenderRequest({
    anchorDate: state.calendarAnchorDate,
    splitVisible,
    getActiveCalendarViewModeFn: getActiveCalendarViewMode,
    getCalendarRangeFn: getCalendarRange,
    buildCalendarRenderSignatureFn: buildCalendarRenderSignature
  });
  const { viewMode, range, requestedSignature } = request;
  const renderVersion = ++calendarRenderVersion;
  lastCalendarFrameSignature = renderCalendarFrame(tasks, viewMode, range, splitVisible, updateNowIndicator);
  syncCalendarViewRuntime();
  const hydrated = await hydrateExternalEvents(range, viewMode, CALENDAR_UI_EXTERNAL_FETCH_OPTIONS);
  const hydratedFrameSignature = buildCalendarFrameDataSignature(tasks, viewMode, range);
  if (shouldApplyHydratedFrame({
    hydrated,
    calendarVisible: isCalendarVisible(),
    isCurrentRequest: isCalendarRenderRequestCurrent({
      renderVersion,
      currentRenderVersion: calendarRenderVersion,
      requestedSignature,
      currentSignature: getCurrentCalendarRenderSignature()
    }),
    lastFrameSignature: lastCalendarFrameSignature,
    nextFrameSignature: hydratedFrameSignature
  })) {
    lastCalendarFrameSignature = renderCalendarFrame(tasks, viewMode, range, splitVisible, updateNowIndicator);
  }
  if (!isCalendarRenderRequestCurrent({
    renderVersion,
    currentRenderVersion: calendarRenderVersion,
    requestedSignature,
    currentSignature: getCurrentCalendarRenderSignature()
  })) {
    return;
  }
  if (shouldFetchExternalEvents(isCalendarVisible(), state.calendarExternalAllowFetch)) {
    state.calendarExternalAllowFetch = false;
    ensureExternalEvents(range, viewMode, CALENDAR_UI_EXTERNAL_FETCH_OPTIONS)
      .then((updated) => {
        const refreshedFrameSignature = buildCalendarFrameDataSignature(tasks, viewMode, range);
        if (shouldApplyExternalFetchResult({
          updated,
          calendarViewInitialized,
          calendarVisible: isCalendarVisible(),
          isCurrentRequest: isCalendarRenderRequestCurrent({
            renderVersion,
            currentRenderVersion: calendarRenderVersion,
            requestedSignature,
            currentSignature: getCurrentCalendarRenderSignature()
          }),
          lastFrameSignature: lastCalendarFrameSignature,
          nextFrameSignature: refreshedFrameSignature
        })) {
          lastCalendarFrameSignature = renderCalendarFrame(tasks, viewMode, range, splitVisible, updateNowIndicator);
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
  domRefs.calendarGrid?.removeEventListener?.("change", handleCalendarGridChange);
  domRefs.calendarGrid?.removeEventListener?.("keydown", handleCalendarGridKeydown);
  calendarRenderVersion += 1;
  stopNowIndicatorTimer();
  cancelExternalEventsPrefetch();
  clearCalendarViewModeAnimation();
  cleanupCalendarDragHandlers();
  cleanupCalendarScrollPerformanceHandlers();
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
  state.calendarViewMode = resolveInitialCalendarViewMode(
    isCalendarSplitVisible(),
    CALENDAR_SPLIT_VIEW_MODE,
    CALENDAR_DEFAULT_VIEW_MODE
  );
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
  domRefs.calendarGrid?.addEventListener?.("change", handleCalendarGridChange);
  domRefs.calendarGrid?.addEventListener?.("keydown", handleCalendarGridKeydown);
  const renderPromise = renderCalendar();
  initCalendarCreateModal({ onRender: renderCalendar });
  initCalendarEventModal();
  syncCalendarViewRuntime();
  return renderPromise;
}
