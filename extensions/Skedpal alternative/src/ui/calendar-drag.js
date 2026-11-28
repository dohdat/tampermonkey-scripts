import { DEFAULT_TASK_MIN_BLOCK_MIN, EIGHT, EIGHTY, HOURS_PER_DAY, MINUTES_PER_HOUR, MS_PER_MINUTE, TWENTY, TWO_FIFTY, TWO_THOUSAND_FIVE_HUNDRED, THREE_THOUSAND_FIVE_HUNDRED, domRefs } from "./constants.js";
import { state } from "./state/page-state.js";
import { getDateFromDayKey, roundMinutesToStep, clampMinutes, getMinutesIntoDay } from "./calendar-utils.js";
import { buildEventMetaFromDataset, buildUpdatedTasksForScheduleGroupDrag, buildUpdatedTaskForDrag, formatRescheduledMessage } from "./calendar-helpers.js";
import { saveTask, saveTasks } from "../data/db.js";
import { showNotificationBanner, showUndoBanner } from "./notifications.js";
import {
  buildExternalEventMeta,
  getUpdatedExternalEvents,
  sendExternalUpdateRequest
} from "./calendar-external-events.js";
import { persistExternalEventOverride } from "./calendar-external-overrides.js";
import { markExternalEventsCacheDirty, syncExternalEventsCache } from "./calendar-external.js";
import { HOUR_HEIGHT } from "./calendar-render.js";
import { expandCalendarEventPatternForResize, getCalendarPatternRemSize } from "./calendar-event-pattern.js";
import { clearCalendarDragReadout, getCalendarDragTimeRange, updateCalendarDragReadout } from "./calendar-drag-readout.js";
import { hideActiveTooltip } from "./tooltip.js";
import {
  addCalendarDragTargetClasses,
  buildCalendarDragGroup,
  moveCalendarDragGroupNodes,
  removeCalendarDragTargetClasses,
  updateCalendarDragGroupTargets
} from "./calendar-drag-groups.js";
import { clearCalendarDragEdgeNavigation, getDraggedCalendarDayColumn, restoreCalendarDragPreview, updateCalendarDragEdgeNavigation } from "./calendar-drag-edge-navigation.js";

const DRAG_STEP_MINUTES = DEFAULT_TASK_MIN_BLOCK_MIN, DRAG_ACTIVATION_DELAY = EIGHTY, DRAG_ACTIVATION_DISTANCE = EIGHT;
let dragState = null, pendingDrag = null, resizeState = null;
let lastDragCompletedAt = 0, lastDragMoved = false, lastResizeCompletedAt = 0, lastResizeMoved = false;
let calendarDragCleanup = null, calendarRenderHandler = null, calendarClickHandler = null, calendarDragEdgeNavigationHandler = null;

function suppressCalendarEventTooltip(block) {
  if (!block || typeof block.getAttribute !== "function") {return () => {};}
  const previousIgnore = block.getAttribute("data-skedpal-tooltip-ignore");
  block.setAttribute("data-skedpal-tooltip-ignore", "true");
  hideActiveTooltip();
  return () => {
    if (previousIgnore === null) {
      block.removeAttribute?.("data-skedpal-tooltip-ignore");
      return;
    }
    block.setAttribute("data-skedpal-tooltip-ignore", previousIgnore);
  };
}

function getEventMetaFromBlock(block) {
  if (!block?.dataset || block.dataset.calendarDeleted === "true") {return null;}
  if (block.dataset.eventSource === "external") {
    return buildExternalEventMeta(block.dataset);
  }
  return buildEventMetaFromDataset(block.dataset || null);
}

function getRuntime() {
  return globalThis.chrome?.runtime || null;
}

function updateExternalEventInState(payload) {
  state.calendarExternalEvents = getUpdatedExternalEvents(
    state.calendarExternalEvents || [],
    payload
  );
}

function applyOptimisticExternalEventUpdate(payload) {
  updateExternalEventInState(payload);
  void persistExternalEventOverride(payload).catch((error) => {
    console.warn("Failed to save local calendar event override.", error);
  });
  markExternalEventsCacheDirty();
  calendarRenderHandler?.();
}

export function buildExternalUpdatePayload(eventMeta, dayKey, minutes, durationMinutes) {
  const startDate = getDateFromDayKey(dayKey);
  if (!startDate) {return null;}
  startDate.setMinutes(minutes, 0, 0);
  const endDate = new Date(startDate.getTime() + durationMinutes * MS_PER_MINUTE);
  return {
    eventId: eventMeta.eventId,
    calendarId: eventMeta.calendarId,
    start: startDate,
    end: endDate
  };
}

async function persistDraggedExternalEvent(payload) {
  if (!payload) {return { savedToGoogle: false };}
  let savedToGoogle = false;
  try {
    const response = await sendExternalUpdateRequest(getRuntime(), payload);
    if (!response?.ok) {
      throw new Error(response?.error || "Failed to update calendar event");
    }
    savedToGoogle = updateResponseMatchesPayload(response.event, payload);
  } catch (error) {
    console.warn("Failed to update Google Calendar event; saving local override.", error);
  }
  try {
    await persistExternalEventOverride(payload);
  } catch (error) {
    console.warn("Failed to save local calendar event override.", error);
    if (!savedToGoogle) {
      throw error;
    }
  }
  markExternalEventsCacheDirty();
  await syncExternalEventsCache(state.calendarExternalEvents);
  return { savedToGoogle };
}

function updateResponseMatchesPayload(responseEvent, payload) {
  if (!responseEvent) {return true;}
  const responseStart = new Date(responseEvent.start).getTime();
  const responseEnd = new Date(responseEvent.end).getTime();
  return (
    Number.isFinite(responseStart) &&
    Number.isFinite(responseEnd) &&
    responseStart === payload.start.getTime() &&
    responseEnd === payload.end.getTime()
  );
}

async function persistDraggedEvent(eventMeta, dayKey, minutes, durationMinutes, options = {}) {
  const task = state.tasksCache.find((candidate) => candidate.id === eventMeta.taskId);
  if (!task) {return;}
  const startDate = getDateFromDayKey(dayKey);
  if (!startDate) {return;}
  startDate.setMinutes(minutes, 0, 0);
  const endDate = new Date(startDate.getTime() + durationMinutes * MS_PER_MINUTE);
  if (options.includeScheduleGroup) {
    const updates = buildUpdatedTasksForScheduleGroupDrag(
      state.tasksCache,
      eventMeta,
      startDate,
      endDate
    );
    if (updates.length) {
      if (updates.length === 1) {
        await saveTask(updates[0]);
      } else {
        await saveTasks(updates);
      }
      const updatedById = new Map(updates.map((updatedTask) => [updatedTask.id, updatedTask]));
      state.tasksCache = state.tasksCache.map((item) => updatedById.get(item.id) || item);
      return;
    }
  }
  const updated = buildUpdatedTaskForDrag(task, eventMeta, startDate, endDate);
  if (!updated) {return;}
  await saveTask(updated);
  state.tasksCache = state.tasksCache.map((item) => (item.id === updated.id ? updated : item));
}

function updateDragTarget(dayCol, block, minutes, durationMinutes) {
  const top = (minutes / MINUTES_PER_HOUR) * HOUR_HEIGHT;
  block.style.top = `${top}px`;
  const timeLabel = block.querySelector('[data-test-skedpal="calendar-event-time"]');
  if (timeLabel) {
    const range = getCalendarDragTimeRange(dayCol.dataset.day, minutes, durationMinutes);
    if (range) {timeLabel.textContent = range;}
  }
}

function updateResizeTarget({ dayCol, block, startMinutes, endMinutes, patternRemSize }) {
  const height = Math.max(TWENTY, ((endMinutes - startMinutes) / MINUTES_PER_HOUR) * HOUR_HEIGHT);
  block.style.height = `${height}px`;
  if (patternRemSize) {expandCalendarEventPatternForResize(block, height, patternRemSize);}
  const range = getCalendarDragTimeRange(dayCol.dataset.day, startMinutes, endMinutes - startMinutes);
  if (!range) {return;}
  const timeLabel = block.querySelector('[data-test-skedpal="calendar-event-time"]');
  if (timeLabel) {timeLabel.textContent = range;}
  updateCalendarDragReadout(block, domRefs.calendarGrid, range);
}

function clearDragState() {
  if (!dragState) {return;}
  removeCalendarDragTargetClasses(dragState);
  dragState.dayCol?.classList?.remove("calendar-day-col--drag-target");
  dragState.restoreTooltip?.();
  clearCalendarDragEdgeNavigation();
  dragState = null;
}

function clearResizeState() {
  if (!resizeState) {return;}
  resizeState.block?.classList?.remove("calendar-event--resizing");
  resizeState.restoreTooltip?.();
  clearCalendarDragReadout();
  resizeState = null;
}

function clearPendingDrag() {
  if (!pendingDrag) {return;}
  if (pendingDrag.timer) {
    clearTimeout(pendingDrag.timer);
  }
  pendingDrag = null;
}

function beginCalendarDrag(pending) {
  if (!pending || pending !== pendingDrag) {return;}
  const { block, dayCol, eventMeta, pointerId, lastClientY, dragIndividually } = pending;
  if (!block || !dayCol || !eventMeta) {return;}
  const rect = dayCol.getBoundingClientRect();
  const y = clampMinutes(lastClientY - rect.top, 0, rect.height);
  const pointerMinutes = (y / rect.height) * HOURS_PER_DAY * MINUTES_PER_HOUR;
  const startMinutes = getMinutesIntoDay(eventMeta.start);
  const grabOffsetMinutes = pointerMinutes - startMinutes;
  const durationMinutes = Math.max(
    DRAG_STEP_MINUTES,
    Math.round((eventMeta.end.getTime() - eventMeta.start.getTime()) / MS_PER_MINUTE)
  );
  const dragGroup = buildCalendarDragGroup(block, dayCol, eventMeta, durationMinutes, {
    dragStepMinutes: DRAG_STEP_MINUTES,
    getEventMetaFromBlock,
    dragIndividually
  });
  dragState = {
    block,
    dayCol,
    eventMeta,
    pointerId,
    dragIndividually,
    durationMinutes,
    groupTargets: dragGroup.groupTargets,
    groupRail: dragGroup.groupRail,
    minStartMinutes: dragGroup.minStartMinutes,
    maxStartMinutes: dragGroup.maxStartMinutes,
    originDayKey: dayCol.dataset.day,
    originMinutes: roundMinutesToStep(getMinutesIntoDay(eventMeta.start), DRAG_STEP_MINUTES),
    minutes: roundMinutesToStep(getMinutesIntoDay(eventMeta.start), DRAG_STEP_MINUTES),
    moved: false,
    grabOffsetMinutes,
    restoreTooltip: suppressCalendarEventTooltip(block)
  };
  clearPendingDrag();
  addCalendarDragTargetClasses(dragState);
  dayCol.classList.add("calendar-day-col--drag-target");
  block.setPointerCapture?.(pointerId);
}

function beginCalendarResize(event, handle) {
  clearPendingDrag();
  const block = handle?.closest?.(".calendar-event");
  if (!block || event.button !== 0) {return;}
  const dayCol = block.closest?.(".calendar-day-col");
  if (!dayCol || !dayCol.dataset.day) {return;}
  const eventMeta = getEventMetaFromBlock(block);
  if (!eventMeta) {return;}
  const startMinutes = roundMinutesToStep(
    getMinutesIntoDay(eventMeta.start),
    DRAG_STEP_MINUTES
  );
  const endMinutes = roundMinutesToStep(
    getMinutesIntoDay(eventMeta.end),
    DRAG_STEP_MINUTES
  );
  resizeState = {
    block,
    dayCol,
    eventMeta,
    pointerId: event.pointerId,
    startMinutes,
    originEndMinutes: endMinutes,
    endMinutes,
    patternRemSize: block.dataset.calendarPattern ? getCalendarPatternRemSize() : null,
    moved: false,
    restoreTooltip: suppressCalendarEventTooltip(block)
  };
  block.classList.add("calendar-event--resizing");
  if (typeof block.setPointerCapture === "function") {
    block.setPointerCapture(event.pointerId);
  }
}

function shouldIgnoreCalendarDrag(event) {
  if (!event?.target) {return true;}
  if (event.target.closest?.("a")) {return true;}
  if (event.target.closest?.("[data-calendar-event-delete]")) {return true;}
  if (event.target.closest?.("[data-calendar-event-pin]")) {return true;}
  if (event.target.closest?.("[data-calendar-event-complete]")) {return true;}
  if (event.target.closest?.("[data-calendar-event-resize]")) {return true;}
  return false;
}

function scheduleCalendarDrag(event) {
  if (shouldIgnoreCalendarDrag(event)) {return;}
  const target = event.target.closest?.(".calendar-event");
  if (!target || event.button !== 0) {return;}
  const dayCol = target.closest?.(".calendar-day-col");
  if (!dayCol || !dayCol.dataset.day) {return;}
  const eventMeta = getEventMetaFromBlock(target);
  if (!eventMeta) {return;}
  clearPendingDrag();
  pendingDrag = {
    block: target,
    dayCol,
    eventMeta,
    pointerId: event.pointerId,
    startClientX: event.clientX,
    startClientY: event.clientY,
    lastClientX: event.clientX,
    lastClientY: event.clientY,
    dragIndividually: Boolean(event.shiftKey),
    timer: setTimeout(() => beginCalendarDrag(pendingDrag), DRAG_ACTIVATION_DELAY)
  };
}

function updatePendingDrag(event) {
  if (!pendingDrag || dragState) {return;}
  pendingDrag.lastClientX = event.clientX;
  pendingDrag.lastClientY = event.clientY;
  const dx = pendingDrag.lastClientX - pendingDrag.startClientX;
  const dy = pendingDrag.lastClientY - pendingDrag.startClientY;
  const distance = Math.hypot(dx, dy);
  if (distance >= DRAG_ACTIVATION_DISTANCE) {
    beginCalendarDrag(pendingDrag);
    updateActiveDrag(event);
  }
}

function moveDragToCalendarDayColumn(nextDayCol) {
  if (nextDayCol === dragState.dayCol) {return;}
  dragState.dayCol?.classList?.remove("calendar-day-col--drag-target");
  nextDayCol.classList.add("calendar-day-col--drag-target");
  moveCalendarDragGroupNodes(dragState, nextDayCol);
  dragState.dayCol = nextDayCol;
  dragState.moved = true;
}

function updateActiveDrag(event) {
  if (!dragState) {return;}
  dragState.pointer = { clientX: event.clientX, clientY: event.clientY };
  if (calendarDragEdgeNavigationHandler) {
    updateCalendarDragEdgeNavigation(event, domRefs.calendarGrid, navigateCalendarDragEdge);
  }
  positionActiveDrag(event, getDraggedCalendarDayColumn(event, dragState.dayCol));
}

function positionActiveDrag(event, nextDayCol) {
  if (!nextDayCol) {return;}
  moveDragToCalendarDayColumn(nextDayCol);
  const rect = nextDayCol.getBoundingClientRect();
  const y = clampMinutes(event.clientY - rect.top, 0, rect.height);
  const pointerMinutes = (y / rect.height) * HOURS_PER_DAY * MINUTES_PER_HOUR;
  const adjustedMinutes = pointerMinutes - (dragState.grabOffsetMinutes || 0);
  const roundedMinutes = roundMinutesToStep(adjustedMinutes, DRAG_STEP_MINUTES);
  const maxStart = Math.max(dragState.minStartMinutes || 0, dragState.maxStartMinutes);
  const minutes = clampMinutes(roundedMinutes, dragState.minStartMinutes || 0, maxStart);
  if (minutes !== dragState.minutes) {
    dragState.moved = true;
  }
  dragState.minutes = minutes;
  updateCalendarDragGroupTargets(dragState, nextDayCol, minutes, updateDragTarget);
}

export function restoreCalendarDragAfterRender() {
  restoreCalendarDragPreview(dragState, domRefs.calendarGrid, positionActiveDrag);
}

function updateActiveResize(event) {
  if (!resizeState) {return;}
  const rect = resizeState.dayCol.getBoundingClientRect();
  const y = clampMinutes(event.clientY - rect.top, 0, rect.height);
  const pointerMinutes = (y / rect.height) * HOURS_PER_DAY * MINUTES_PER_HOUR;
  const roundedMinutes = roundMinutesToStep(pointerMinutes, DRAG_STEP_MINUTES);
  const minEnd = resizeState.startMinutes + DRAG_STEP_MINUTES;
  const endMinutes = clampMinutes(
    roundedMinutes,
    minEnd,
    HOURS_PER_DAY * MINUTES_PER_HOUR
  );
  if (endMinutes !== resizeState.endMinutes) {
    resizeState.moved = true;
  }
  resizeState.endMinutes = endMinutes;
  updateResizeTarget(resizeState);
}

function handleCalendarPointerDown(event) {
  const resizeHandle = event.target?.closest?.("[data-calendar-event-resize]");
  if (resizeHandle) {
    beginCalendarResize(event, resizeHandle);
    return;
  }
  scheduleCalendarDrag(event);
}

function handleCalendarPointerMove(event) {
  if (resizeState) {
    updateActiveResize(event);
    return;
  }
  updatePendingDrag(event);
  updateActiveDrag(event);
}

function navigateCalendarDragEdge(direction) {
  // The grid survives the render that replaces the captured event's day column.
  domRefs.calendarGrid?.setPointerCapture?.(dragState.pointerId);
  dragState.navigationDirection = direction;
  calendarDragEdgeNavigationHandler(direction);
}

async function handleExternalCalendarDragEnd(eventMeta, targetDayKey, minutes, durationMinutes) {
  const payload = buildExternalUpdatePayload(eventMeta, targetDayKey, minutes, durationMinutes);
  if (!payload) {
    calendarRenderHandler?.();
    return;
  }
  const previous = {
    eventId: eventMeta.eventId,
    calendarId: eventMeta.calendarId,
    start: eventMeta.start,
    end: eventMeta.end
  };
  showNotificationBanner("Saving...", { trackActivity: false });
  applyOptimisticExternalEventUpdate(payload);
  try {
    const result = await persistDraggedExternalEvent(payload);
    state.calendarExternalAllowFetch = true;
    calendarRenderHandler?.();
    showUndoBanner(
      result?.savedToGoogle
        ? formatRescheduledMessage(payload.start)
        : "Saved in Skedpal only.",
      async () => {
        showNotificationBanner("Undoing...", { trackActivity: false });
        applyOptimisticExternalEventUpdate(previous);
        try {
          await persistDraggedExternalEvent(previous);
          state.calendarExternalAllowFetch = true;
          calendarRenderHandler?.();
          showNotificationBanner("Changes reverted.", {
            autoHideMs: TWO_THOUSAND_FIVE_HUNDRED,
            trackActivity: false
          });
        } catch (error) {
          console.warn("Failed to undo external calendar update.", error);
          showNotificationBanner("Undo failed.", {
            autoHideMs: THREE_THOUSAND_FIVE_HUNDRED,
            trackActivity: false
          });
        }
      },
      { trackActivity: false }
    );
  } catch (error) {
    console.warn("Failed to update external calendar event.", error);
    showNotificationBanner("Update failed.", {
      autoHideMs: THREE_THOUSAND_FIVE_HUNDRED,
      trackActivity: false
    });
    calendarRenderHandler?.();
  }
}

async function handleCalendarDragEnd() {
  clearPendingDrag();
  if (!dragState) {return;}
  const { eventMeta, dayCol, minutes, durationMinutes, originDayKey, originMinutes } = dragState;
  const includeScheduleGroup = !dragState.dragIndividually;
  lastDragCompletedAt = Date.now();
  lastDragMoved = Boolean(dragState.moved);
  clearDragState();
  if (!dayCol || !dayCol.dataset.day) {
    calendarRenderHandler?.();
    return;
  }
  const targetDayKey = dayCol.dataset.day;
  if (targetDayKey === originDayKey && minutes === originMinutes) {
    calendarRenderHandler?.();
    return;
  }
  if (eventMeta.source === "external") {
    await handleExternalCalendarDragEnd(eventMeta, targetDayKey, minutes, durationMinutes);
    return;
  }
  await persistDraggedEvent(eventMeta, targetDayKey, minutes, durationMinutes, {
    includeScheduleGroup
  });
  calendarRenderHandler?.();
}

async function handleCalendarResizeEnd() {
  if (!resizeState) {return;}
  const { eventMeta, dayCol, startMinutes, endMinutes, originEndMinutes } = resizeState;
  lastResizeCompletedAt = Date.now();
  lastResizeMoved = Boolean(resizeState.moved);
  clearResizeState();
  if (!dayCol || !dayCol.dataset.day) {
    calendarRenderHandler?.();
    return;
  }
  if (!lastResizeMoved || endMinutes === originEndMinutes) {
    calendarRenderHandler?.();
    return;
  }
  const durationMinutes = Math.max(DRAG_STEP_MINUTES, endMinutes - startMinutes);
  if (eventMeta.source === "external") {
    const payload = buildExternalUpdatePayload(
      eventMeta,
      dayCol.dataset.day,
      startMinutes,
      durationMinutes
    );
    if (!payload) {
      calendarRenderHandler?.();
      return;
    }
    const previous = {
      eventId: eventMeta.eventId,
      calendarId: eventMeta.calendarId,
      start: eventMeta.start,
      end: eventMeta.end
    };
    showNotificationBanner("Saving...", { trackActivity: false });
    applyOptimisticExternalEventUpdate(payload);
    try {
      const result = await persistDraggedExternalEvent(payload);
      state.calendarExternalAllowFetch = true;
      calendarRenderHandler?.();
      showUndoBanner(
        result?.savedToGoogle
          ? formatRescheduledMessage(payload.start)
          : "Saved in Skedpal only.",
        async () => {
          showNotificationBanner("Undoing...", { trackActivity: false });
          applyOptimisticExternalEventUpdate(previous);
          try {
            await persistDraggedExternalEvent(previous);
            state.calendarExternalAllowFetch = true;
            calendarRenderHandler?.();
            showNotificationBanner("Changes reverted.", {
              autoHideMs: TWO_THOUSAND_FIVE_HUNDRED,
              trackActivity: false
            });
          } catch (error) {
            console.warn("Failed to undo external calendar update.", error);
            showNotificationBanner("Undo failed.", {
              autoHideMs: THREE_THOUSAND_FIVE_HUNDRED,
              trackActivity: false
            });
          }
        },
        { trackActivity: false }
      );
      return;
    } catch (error) {
      console.warn("Failed to update external calendar event.", error);
      showNotificationBanner("Update failed.", {
        autoHideMs: THREE_THOUSAND_FIVE_HUNDRED,
        trackActivity: false
      });
    }
  } else {
    await persistDraggedEvent(eventMeta, dayCol.dataset.day, startMinutes, durationMinutes);
  }
  calendarRenderHandler?.();
}

async function handleCalendarPointerEnd(event) {
  if (event?.type === "pointercancel" && (dragState || resizeState)) {
    clearDragState();
    clearResizeState();
    calendarRenderHandler?.();
    return;
  }
  if (resizeState) {
    await handleCalendarResizeEnd();
    return;
  }
  await handleCalendarDragEnd();
}

function handleCalendarEventClick(event) {
  if (!calendarClickHandler) {return;}
  if (lastDragMoved && Date.now() - lastDragCompletedAt < TWO_FIFTY) {return;}
  if (lastResizeMoved && Date.now() - lastResizeCompletedAt < TWO_FIFTY) {return;}
  const handled = calendarClickHandler(event);
  if (event?.type === "contextmenu" && handled) {
    event.preventDefault?.();
  }
}

function handleCalendarEventKeydown(event) {
  const key = String(event?.key || "");
  if (key !== "Enter" && key !== " ") {return;}
  const block = event?.target?.closest?.(".calendar-event");
  if (!block || event.target.closest?.("a")) {return;}
  event.preventDefault?.();
  handleCalendarEventClick({ target: block, preventDefault: () => {}, type: "keydown" });
}

export function ensureCalendarDragHandlers(options = {}) {
  const { onRender, onEventClick, onEdgeNavigate } = options;
  if (onRender) {calendarRenderHandler = onRender;}
  if (onEventClick) {calendarClickHandler = onEventClick;}
  if (onEdgeNavigate) {calendarDragEdgeNavigationHandler = onEdgeNavigate;}
  const { calendarGrid } = domRefs;
  if (!calendarGrid || calendarGrid.dataset.dragReady === "true") {return;}
  calendarGrid.dataset.dragReady = "true";
  calendarGrid.setAttribute("data-test-skedpal", "calendar-grid");
  calendarGrid.addEventListener("pointerdown", handleCalendarPointerDown);
  calendarGrid.addEventListener("click", handleCalendarEventClick);
  calendarGrid.addEventListener("contextmenu", handleCalendarEventClick);
  calendarGrid.addEventListener("keydown", handleCalendarEventKeydown);
  window.addEventListener("pointermove", handleCalendarPointerMove);
  window.addEventListener("pointerup", handleCalendarPointerEnd);
  window.addEventListener("pointercancel", handleCalendarPointerEnd);
  calendarDragCleanup = () => {
    clearPendingDrag();
    clearDragState();
    clearResizeState();
    calendarDragEdgeNavigationHandler = null;
    calendarGrid.removeEventListener("pointerdown", handleCalendarPointerDown);
    calendarGrid.removeEventListener("click", handleCalendarEventClick);
    calendarGrid.removeEventListener("contextmenu", handleCalendarEventClick);
    calendarGrid.removeEventListener("keydown", handleCalendarEventKeydown);
    window.removeEventListener("pointermove", handleCalendarPointerMove);
    window.removeEventListener("pointerup", handleCalendarPointerEnd);
    window.removeEventListener("pointercancel", handleCalendarPointerEnd);
    calendarGrid.dataset.dragReady = "false";
  };
}

export function cleanupCalendarDragHandlers() {
  if (!calendarDragCleanup) {return;}
  calendarDragCleanup();
  calendarDragCleanup = null;
}
