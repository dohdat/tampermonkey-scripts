import { CALENDAR_DEFAULT_VIEW_MODE, CALENDAR_SPLIT_VIEW_MODE } from "../core/constants.js";
import {
  MINUTES_PER_HOUR, MS_PER_MINUTE, SPLIT_VIEW_FOCUS_OFFSET_PX,
  SPLIT_VIEW_FOCUS_PADDING_PX, TASK_REPEAT_NONE,
  TASK_STATUS_COMPLETED, TASK_STATUS_UNSCHEDULED, domRefs
} from "./constants.js";
import { state } from "./state/page-state.js";
import { handleCalendarAllDayToggle } from "./calendar-all-day-events.js";
import { handleCalendarOverflowToggle } from "./calendar-overflow-content.js";
import { persistGoogleCalendarTaskCompletionSettings } from "./google-calendar-task-completion-settings.js";
import { addCalendarDays, addCalendarMonths, getCalendarRange, getDayKey } from "./calendar-utils.js";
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
  getEventMetaFromBlock, resolveCalendarGridInteraction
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
import { renderNowIndicator } from "./calendar-now-indicator.js";
import { formatEventStartTime } from "./calendar-event-formatting.js";
import { trackCalendarPatternRemSize } from "./calendar-event-pattern.js";
import { getSplitViewFocusOffsetPx, scrollCalendarGridToIndicator } from "./calendar-focus-helpers.js";
import {
  cleanupCalendarEventModal, closeExternalEventModalForEvent, initCalendarEventModal, openCalendarEventModal, openExternalEventModal
} from "./calendar-event-modal.js";
import { buildRepeatOccurrenceCompletionIso } from "./calendar-event-modal-models.js";
import { buildPartialCompletionUpdate, getScheduledDurationMin } from "../core/partial-completion.js";
import {
  ensureExternalEvents, hydrateExternalEvents, cancelExternalEventsPrefetch
} from "./calendar-external.js";
import { ensureCalendarDragHandlers, cleanupCalendarDragHandlers, restoreCalendarDragAfterRender } from "./calendar-drag.js";
import {
  initCalendarCreateModal, openCalendarCreateFromClick, cleanupCalendarCreateModal
} from "./calendar-create-event.js";
import { buildExternalEventMeta } from "./calendar-external-events.js";
import { updateCalendarPastEventStates } from "./calendar-event-state.js";
import { deleteExternalEventFromButton } from "./calendar-external-delete.js";
import { applyExternalEventOverrides } from "./calendar-external-overrides.js";
import { saveSettings, saveTask, saveTasks } from "../data/db.js";
import { getTaskAndDescendants } from "./utils.js";
import { showNotificationBanner, showUndoBanner } from "./notifications.js";
import { HOUR_HEIGHT } from "./calendar-render.js";
import {
  handleHolidayRangeInputChange,
  handleHolidayRangePickerKeydown,
  handleHolidayToggleClick
} from "./calendar-holidays.js";
import { buildCalendarFrameDataSignature, buildCalendarRenderSignature, clearRetainedSplitCalendarFrame, renderCalendarFrame } from "./calendar-frame.js";
import { playTaskCompletionSound } from "./task-completion-sound.js";
import { triggerCalendarCompletionFeedback, waitForTaskCompletionFeedback } from "./tasks/task-completion-feedback.js";
import { buildTaskActivityMessage } from "./tasks/task-activity-message.js";
import { createTaskCompletionUndo } from "./tasks/task-completion-undo.js";
import { isTaskChecklistCompletionBlocked } from "./tasks/task-checklist-title.js";
import { getTaskNotesForRepeatOccurrence } from "./tasks/task-repeat-checklist.js";
import {
  cleanupCalendarScrollPerformanceHandlers, ensureCalendarScrollPerformanceHandlers
} from "./calendar-scroll-performance.js";
import { setupCalendarToolbarHeight } from "./calendar-toolbar-height.js";
import { focusCalendarNowAfterRender } from "./navigation-calendar-scroll.js";
import { setupCalendarRangeMenu } from "./calendar-view-menu.js";
let nowIndicatorTimer = null, calendarViewInitialized = false;
let calendarRenderVersion = 0, lastCalendarFrameSignature = "";
let cleanupRangeMenu = null;
let cleanupToolbarHeight = null;
let cleanupPatternRemSize = null;
const CALENDAR_UI_EXTERNAL_FETCH_OPTIONS = Object.freeze({ calendarUi: true });

function getBlockEventMeta(block) {
  return getEventMetaFromBlock(block, {
    buildExternalEventMetaFn: buildExternalEventMeta,
    buildEventMetaFromDatasetFn: buildEventMetaFromDataset
  });
}

function getRuntime() { return globalThis.chrome?.runtime || null; }

function emitTasksUpdated() { window.dispatchEvent(new Event("skedpal:tasks-updated")); }
function getOccurrenceIsoFromMeta(task, eventMeta, now = new Date()) {
  return buildRepeatOccurrenceCompletionIso(task, eventMeta, now) || null;
}

function formatTaskCountLabel(count, action) {
  const taskCount = Math.max(1, Number(count) || 1);
  return `${taskCount} task${taskCount === 1 ? "" : "s"} ${action}`;
}

function getCompletableScheduledTask(eventMeta) {
  const task = state.tasksCache.find((candidate) => candidate.id === eventMeta.taskId);
  if (!task) {return null;}
  const notes = getTaskNotesForRepeatOccurrence(task, eventMeta);
  return isTaskChecklistCompletionBlocked({ ...task, notes }) ? null : task;
}

export async function completeScheduledTask(eventMeta, options = {}) {
  const { completeBtn = null } = options;
  const task = getCompletableScheduledTask(eventMeta);
  if (!task) {return;}
  const shouldHoldForFeedback = triggerCalendarCompletionFeedback(completeBtn);
  if (task.repeat?.type && task.repeat.type !== TASK_REPEAT_NONE) {
    const occurrenceIso = getOccurrenceIsoFromMeta(task, eventMeta, options.now);
    if (!occurrenceIso) {return;}
    await waitForTaskCompletionFeedback(shouldHoldForFeedback);
    window.dispatchEvent(
      new CustomEvent("skedpal:repeat-occurrence-complete", {
        detail: {
          taskId: task.id,
          occurrenceIso,
          occurrenceId: eventMeta.occurrenceId || "",
          completedDurationMin: getScheduledDurationMin(eventMeta),
          scheduledOccurrence: eventMeta
        }
      })
    );
    return;
  }
  const affected = getTaskAndDescendants(task.id, state.tasksCache);
  if (!affected.length) {return;}
  const snapshots = affected.map((t) => JSON.parse(JSON.stringify(t)));
  const partialUpdate = buildPartialCompletionUpdate(task, {
    occurrenceId: eventMeta.occurrenceId || "",
    occurrenceIso: eventMeta.start,
    completedDurationMin: getScheduledDurationMin(eventMeta)
  });
  if (partialUpdate) {
    await waitForTaskCompletionFeedback(shouldHoldForFeedback);
    await saveTask(partialUpdate);
    emitTasksUpdated();
    const remaining = Math.round(Number(partialUpdate.remainingDurationMin) || 0);
    const { undo, activityUndoAction } = createTaskCompletionUndo([task], [partialUpdate]);
    showUndoBanner(`${Math.round(getScheduledDurationMin(eventMeta))}m completed; ${remaining}m remaining`, undo, {
      activityUndoAction
    });
    return;
  }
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
  const { undo, activityUndoAction } = createTaskCompletionUndo(snapshots, updates, { syncCalendarState: true });
  showUndoBanner(formatTaskCountLabel(1, "completed"), undo, {
    activityMessage: buildTaskActivityMessage(task, "Completed"),
    activityUndoAction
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
  return deleteExternalEventFromButton(deleteBtn, {
    getRuntime,
    renderCalendar,
    onDeleteStarted: closeExternalEventModalForEvent
  });
}

function findExternalEventByMeta(eventMeta) {
  const event = (state.calendarExternalEvents || []).find(
    (item) => item.id === eventMeta.eventId && item.calendarId === eventMeta.calendarId
  );
  return event ? applyExternalEventOverrides([event], state.settingsCache)[0] || null : null;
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
  const inRange = now >= range.start && now < range.end;
  renderNowIndicator(calendarGrid, now, {
    dayKey: inRange ? getDayKey(now) : "",
    timeLabel: inRange ? formatEventStartTime(now) : "",
    minutesPerHour: MINUTES_PER_HOUR,
    hourHeight: HOUR_HEIGHT
  });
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

function stopCalendarToolbarHeightTracking() {
  cleanupToolbarHeight?.();
  cleanupToolbarHeight = null;
}

export function syncCalendarViewRuntime({ closeTransientControls = false } = {}) {
  if (!calendarViewInitialized) {return;}
  const visible = isCalendarVisible();
  if (visible && !isCalendarSplitVisible()) {
    cleanupToolbarHeight ??= setupCalendarToolbarHeight(domRefs.calendarToolbar, domRefs.calendarGrid);
  } else {
    stopCalendarToolbarHeightTracking();
  }
  if (visible) {
    ensureNowIndicatorTimer();
    ensureCalendarDragHandlers({
      onRender: renderCalendar,
      onEventClick: handleCalendarGridClick,
      onEdgeNavigate: (direction) => navigateCalendarRange(direction, { animate: false })
    });
    ensureCalendarScrollPerformanceHandlers(
      domRefs.calendarGrid,
      getCalendarScrollPerformanceTarget()
    );
    updateNowIndicator();
    return;
  }
  stopNowIndicatorTimer();
  cancelExternalEventsPrefetch();
  if (closeTransientControls) {
    clearCalendarViewModeAnimation();
    domRefs.calendarRangeMenu?.hidePopover?.();
  }
  cleanupCalendarDragHandlers();
  cleanupCalendarScrollPerformanceHandlers();
}

function handleCalendarGridClick(event) {
  if (handleCalendarAllDayToggle(event, domRefs.calendarGrid)) {return true;}
  if (handleHolidayToggleClick(event, getCalendarHolidayOptions())) {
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

function getCalendarHolidayOptions() {
  return {
    settings: state.settingsCache,
    saveSettingsFn: saveSettings,
    applySettingsFn: applyCalendarHolidaySettings,
    renderCalendarFn: renderCalendar,
    calendarGrid: domRefs.calendarGrid,
    holidayRangeRoot: domRefs.calendarView,
    onError: handleCalendarHolidayToggleError
  };
}

function handleCalendarToolbarTitleClick(event) {
  handleHolidayToggleClick(event, getCalendarHolidayOptions());
}

function handleCalendarToolbarTitleChange(event) {
  handleHolidayRangeInputChange(event, state.settingsCache);
}

function handleCalendarToolbarTitleKeydown(event) {
  handleHolidayRangePickerKeydown(event);
}

function handleCalendarGridChange(event) {
  return handleHolidayRangeInputChange(event, state.settingsCache);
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
  const shouldFocusNow = update.previousViewMode === "month" && update.nextViewMode !== "month";
  applyCalendarViewModeAnimation(
    update.previousViewMode,
    update.nextViewMode,
    isCalendarSplitVisible()
  );
  state.calendarViewMode = update.nextViewMode;
  state.calendarExternalAllowFetch = update.allowExternalFetch;
  const renderPromise = renderCalendar();
  if (shouldFocusNow) {
    focusCalendarNowAfterRender(renderPromise, { focusFn: focusCalendarNow });
  }
}
function handleCalendarPrevClick() {
  navigateCalendarRange("backward");
}
function handleCalendarNextClick() {
  navigateCalendarRange("forward");
}
function navigateCalendarRange(direction, { animate = true } = {}) {
  const splitVisible = isCalendarSplitVisible();
  if (animate) {animateCalendarGridTransition(direction, splitVisible);}
  const update = resolveCalendarNavigationUpdate(
    direction,
    state.calendarAnchorDate,
    splitVisible,
    {
      getActiveCalendarViewModeFn: getActiveCalendarViewMode,
      getCalendarViewStepFn: getCalendarViewStep,
      addCalendarDaysFn: addCalendarDays,
      addCalendarMonthsFn: addCalendarMonths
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

function getCalendarScrollPerformanceTarget() {
  if (isCalendarSplitVisible()) {return domRefs.calendarGrid;}
  return typeof window !== "undefined" ? window : domRefs.calendarGrid;
}

function handleCalendarTodayClick() {
  const update = resolveCalendarTodayUpdate();
  state.calendarAnchorDate = update.nextAnchorDate;
  state.calendarExternalAllowFetch = update.allowExternalFetch;
  const renderPromise = renderCalendar();
  focusCalendarNowAfterRender(renderPromise, { focusFn: focusCalendarNow });
}
export function focusCalendarNow(options = {}) {
  const { behavior = "auto", block = "start" } = options;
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
function renderCalendarFrameWithDrag(tasks, viewMode, range, splitVisible, reuseSplitFrame = false) {
  const signature = renderCalendarFrame(tasks, viewMode, range, splitVisible, updateNowIndicator, reuseSplitFrame);
  restoreCalendarDragAfterRender();
  return signature;
}

let calendarFrameReleased = false;

export function releaseCalendarFrame() {
  cleanupCalendarView();
  clearRetainedSplitCalendarFrame();
  calendarFrameReleased = true;
  if (domRefs.calendarGrid) {domRefs.calendarGrid.innerHTML = "";}
  if (domRefs.tasksCalendarSplitWrap) {delete domRefs.tasksCalendarSplitWrap.dataset.splitLayout;}
}

export async function renderCalendar(tasks = state.tasksCache, { reuseSplitFrame = false } = {}) {
  if (calendarFrameReleased) {return;}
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
  lastCalendarFrameSignature = renderCalendarFrameWithDrag(tasks, viewMode, range, splitVisible, reuseSplitFrame);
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
    lastCalendarFrameSignature = renderCalendarFrameWithDrag(tasks, viewMode, range, splitVisible);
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
          lastCalendarFrameSignature = renderCalendarFrameWithDrag(tasks, viewMode, range, splitVisible);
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
    calendarToolbarTitleWrap
  } = domRefs;
  calendarPrevBtn?.removeEventListener?.("click", handleCalendarPrevClick);
  calendarNextBtn?.removeEventListener?.("click", handleCalendarNextClick);
  calendarTodayBtn?.removeEventListener?.("click", handleCalendarTodayClick);
  cleanupRangeMenu?.();
  cleanupRangeMenu = null;
  calendarToolbarTitleWrap?.removeEventListener?.("click", handleCalendarToolbarTitleClick);
  calendarToolbarTitleWrap?.removeEventListener?.("change", handleCalendarToolbarTitleChange);
  calendarToolbarTitleWrap?.removeEventListener?.("keydown", handleCalendarToolbarTitleKeydown);
  domRefs.calendarGrid?.removeEventListener?.("change", handleCalendarGridChange);
  domRefs.calendarGrid?.removeEventListener?.("keydown", handleCalendarGridKeydown);
  domRefs.calendarGrid?.removeEventListener?.("toggle", handleCalendarOverflowToggle, true);
  calendarRenderVersion += 1;
  stopNowIndicatorTimer();
  cancelExternalEventsPrefetch();
  clearCalendarViewModeAnimation();
  cleanupCalendarDragHandlers();
  cleanupCalendarScrollPerformanceHandlers();
  stopCalendarToolbarHeightTracking();
  cleanupPatternRemSize?.();
  cleanupPatternRemSize = null;
  cleanupCalendarCreateModal();
  cleanupCalendarEventModal();
  lastCalendarFrameSignature = "";
  calendarViewInitialized = false;
}

export function initCalendarView(defaultViewMode = CALENDAR_DEFAULT_VIEW_MODE, { reuseSplitFrame = false } = {}) {
  calendarFrameReleased = false;
  if (calendarViewInitialized) {
    return renderCalendar(state.tasksCache, { reuseSplitFrame });
  }
  calendarViewInitialized = true;
  cleanupPatternRemSize = trackCalendarPatternRemSize();
  state.calendarViewMode = resolveInitialCalendarViewMode(
    isCalendarSplitVisible(),
    CALENDAR_SPLIT_VIEW_MODE,
    defaultViewMode
  );
  const {
    calendarPrevBtn,
    calendarNextBtn,
    calendarTodayBtn,
    calendarToolbarTitleWrap
  } = domRefs;

  calendarPrevBtn?.addEventListener?.("click", handleCalendarPrevClick);
  calendarNextBtn?.addEventListener?.("click", handleCalendarNextClick);
  calendarTodayBtn?.addEventListener?.("click", handleCalendarTodayClick);
  cleanupRangeMenu = setupCalendarRangeMenu(setCalendarViewMode, renderCalendar);
  calendarToolbarTitleWrap?.addEventListener?.("click", handleCalendarToolbarTitleClick);
  calendarToolbarTitleWrap?.addEventListener?.("change", handleCalendarToolbarTitleChange);
  calendarToolbarTitleWrap?.addEventListener?.("keydown", handleCalendarToolbarTitleKeydown);
  domRefs.calendarGrid?.addEventListener?.("change", handleCalendarGridChange);
  domRefs.calendarGrid?.addEventListener?.("keydown", handleCalendarGridKeydown);
  domRefs.calendarGrid?.addEventListener?.("toggle", handleCalendarOverflowToggle, true);
  const renderPromise = renderCalendar(state.tasksCache, { reuseSplitFrame });
  initCalendarCreateModal({ onRender: renderCalendar });
  initCalendarEventModal();
  syncCalendarViewRuntime();
  return renderPromise;
}
