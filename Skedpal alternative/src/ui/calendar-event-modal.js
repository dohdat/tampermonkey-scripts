import { CALENDAR_EVENT_DETAIL_ACTION_CLEAR_DATE, CALENDAR_EVENT_DETAIL_ACTION_TASK_BATCH, CALENDAR_EVENT_DETAIL_ACTION_TIMEMAP, CALENDAR_EVENT_MODAL_NAVIGATION_EVENT, domRefs } from "./constants.js";
import { state } from "./state/page-state.js";
import {
  applyCalendarEventActionIcons,
  EXTERNAL_CALENDAR_EVENT_ACTION_VISIBILITY,
  resolveCalendarEventAction,
  setExternalCalendarEventCollapseButtonState,
  setActionButtonVisibility,
  TASK_CALENDAR_EVENT_ACTION_VISIBILITY
} from "./calendar-event-actions.js";
import { resetCalendarModalPosition, scheduleCalendarEventModalPosition } from "./calendar-event-modal-layout.js";
import {
  cleanupCalendarEventModalDetails,
  renderExternalDetailRows,
  renderTaskDetailRows
} from "./calendar-event-modal-details.js";
import {
  buildExternalCalendarEventModalModel,
  buildTaskCalendarEventModalModel,
  resolveCalendarEventZoomTargetTask,
  resolveExternalCalendarEventLink
} from "./calendar-event-modal-models.js";
import {
  clearActiveCalendarEventModalState,
  getActiveCalendarEventModalState,
  getDeferredCalendarEventChecklistTitle,
  releaseCalendarEventChecklistTitle,
  setActiveExternalCalendarEventModalState,
  setActiveTaskCalendarEventModalState
} from "./calendar-event-modal-state.js";
import {
  closeCalendarEventActionMenu,
  mountCalendarEventMoreButton,
  renderCalendarEventTiming,
  resolveCalendarModalRef,
  setCalendarActionInputVisibility,
  setCalendarModalChecked,
  setCalendarModalText,
  setCalendarModalToolbarVisibility,
  setCalendarModalValue
} from "./calendar-event-modal-ui.js";
import { showNotificationBanner } from "./notifications.js";
import { getPriorityShortLabel } from "./tasks/task-priority-dropdown.js";
import { deferScheduledTaskToDate } from "./calendar-event-modal-task-actions.js";
import { clearTaskDateFromCalendarModal } from "./calendar-event-modal-date-actions.js";
import {
  openTaskBatchesReportFromCalendarEventModal,
  openCalendarEventTimeMapFromCalendarEventModal,
  zoomFromCalendarEventModal,
  zoomTaskFromCalendarEventModal
} from "./calendar-event-modal-navigation.js";
import { deleteCalendarModalTaskWithUndo } from "./calendar-event-modal-delete.js";
import { bindCalendarEventModalDeferInput, clearCalendarEventModalDatePickerSuspension, setCalendarEventModalDeferPickerContext } from "./calendar-event-modal-date-picker-suspension.js";
import { initModalKeyboardShortcuts } from "./modal-keyboard.js";
import { setActionButtonTooltip, triggerTaskButton } from "./calendar-event-modal-helpers.js";
import { setExternalEventCollapsedOverride } from "./calendar-external-overrides.js";
import { syncCalendarEventModalChecklistCompletion } from "./calendar-event-modal-checklist-completion.js"; import { completeCalendarEventModalTask } from "./calendar-event-modal-complete.js";
import { renderTaskChecklistTitle } from "./tasks/task-checklist-title.js";
import { getTaskNotesForRepeatOccurrence } from "./tasks/task-repeat-checklist.js";
import { refreshCalendarEventChecklistTitles } from "./calendar-event-modal-checklist-title.js";

let calendarEventModalInitializedFor = null; let calendarEventModalCleanupFns = [];
let selectedCalendarEventAnchor = null;
const CALENDAR_EVENT_MODAL_SHORTCUT_ACTIONS = Object.freeze({
  c: "complete",
  z: "zoom",
  h: "history",
  f: "defer",
  e: "edit",
  x: "delete"
});

export { formatCalendarEventWindow } from "./calendar-event-formatting.js";

function setSelectedCalendarEventAnchor(anchorEl = null) {
  if (selectedCalendarEventAnchor) {
    selectedCalendarEventAnchor.classList?.remove("calendar-event--selected");
    selectedCalendarEventAnchor.removeAttribute?.("aria-selected");
    selectedCalendarEventAnchor.removeAttribute?.("aria-expanded");
  }
  selectedCalendarEventAnchor = anchorEl || null;
  if (!selectedCalendarEventAnchor) {return;}
  selectedCalendarEventAnchor.classList?.add("calendar-event--selected");
  selectedCalendarEventAnchor.setAttribute?.("aria-selected", "true");
  selectedCalendarEventAnchor.setAttribute?.("aria-expanded", "true");
}

function dispatchTaskEditEvent(taskId, options = {}) {
  if (!taskId) {return;}
  window.dispatchEvent(
    new CustomEvent("skedpal:task-edit", {
      detail: {
        taskId,
        switchView: false,
        skipOpenAnimation: true,
        skipBodyScrollLock: true,
        focusImmediately: true,
        ...(options.focusTarget ? { focusTarget: options.focusTarget } : {})
      }
    })
  );
}

function isNodeInsideCalendarEventModal(calendarEventModal, node) {
  if (!calendarEventModal || !node) {return false;}
  if (typeof calendarEventModal.contains === "function") {
    return calendarEventModal.contains(node);
  }
  let current = node;
  while (current) {
    if (current === calendarEventModal) {return true;}
    current = current.parentElement || current.parentNode || null;
  }
  return false;
}

function blurCalendarEventModalFocus(calendarEventModal) {
  const activeElement = document?.activeElement;
  if (!isNodeInsideCalendarEventModal(calendarEventModal, activeElement)) {return;}
  activeElement.blur?.();
}

export function closeCalendarEventModal() {
  const calendarEventModal = resolveCalendarModalRef(
    domRefs.calendarEventModal,
    "calendar-event-modal"
  );
  if (!calendarEventModal) {return;}
  closeCalendarEventActionMenu();
  blurCalendarEventModalFocus(calendarEventModal);
  clearCalendarEventModalDatePickerSuspension(calendarEventModal);
  if (calendarEventModal.classList) {
    calendarEventModal.classList.add("hidden");
  }
  calendarEventModal.hidden = true;
  resetCalendarModalPosition(calendarEventModal);
  cleanupCalendarEventModalDetails();
  setSelectedCalendarEventAnchor(null);
  const deferredTitle = releaseCalendarEventChecklistTitle();
  clearActiveCalendarEventModalState();
  if (deferredTitle) {refreshCalendarEventChecklistTitles(deferredTitle.id);}
}

function closeCalendarEventModalForNavigation() {
  closeCalendarEventModal();
}

function setDeferInputVisibility(visible) {
  setCalendarActionInputVisibility(domRefs.calendarEventModalDeferInput, "calendar-event-modal-defer-date", visible);
  if (!visible) {setCalendarEventModalDeferPickerContext(resolveCalendarModalRef(domRefs.calendarEventModalDeferInput, "calendar-event-modal-defer-date"), "");}
}

function setCalendarEventPriorityBadge(task) {
  const badge = domRefs.calendarEventModalPriority;
  if (!badge) {return;}
  const value = Number(task?.priority) || 0;
  const label = value ? getPriorityShortLabel(value) : "";
  badge.textContent = label;
  badge.dataset.priority = value ? String(value) : "";
  badge.hidden = !label;
  badge.classList?.toggle("hidden", !label);
}

function showCalendarEventModal(calendarEventModal) {
  if (calendarEventModal?.classList) {
    clearCalendarEventModalDatePickerSuspension(calendarEventModal);
    calendarEventModal.classList.remove("hidden");
    calendarEventModal.hidden = false;
  }
}

function canUseCalendarEventActionButton(button) {
  if (!button) {return false;}
  return !button.hidden && !button.disabled && !button.classList?.contains("hidden") && button.getAttribute?.("aria-hidden") !== "true";
}

async function triggerCalendarEventShortcutAction(action) {
  if (!action) {return false;}
  const calendarEventModal = resolveCalendarModalRef(
    domRefs.calendarEventModal,
    "calendar-event-modal"
  );
  const buttons = getCalendarEventActionButtons(calendarEventModal);
  const matchingButton = buttons.find((button) =>
    button?.dataset?.calendarEventAction === action && canUseCalendarEventActionButton(button)
  );
  if (!matchingButton) {return false;}
  const { activeTask, activeExternalEvent } = getActiveCalendarEventModalState();
  const handler = resolveCalendarEventAction(action, {
    activeTask,
    activeExternalEvent,
    onComplete: handleCompleteAction,
    onZoom: handleZoomAction,
    onHistory: handleHistoryAction,
    onDefer: handleDeferAction,
    onEdit: handleEditAction,
    onDelete: handleDeleteAction,
    onExternalEdit: handleExternalEditAction,
    onExternalDuplicate: handleExternalDuplicateAction,
    onExternalDelete: handleExternalDeleteAction,
    onExternalCollapse: handleExternalCollapseAction
  });
  if (typeof handler !== "function") {return false;}
  closeCalendarEventActionMenu();
  await handler();
  return true;
}

function applyCalendarEventModalFields(task, eventMeta) {
  const displayTask = { ...task, notes: getTaskNotesForRepeatOccurrence(task, eventMeta) };
  const model = buildTaskCalendarEventModalModel(displayTask, eventMeta);
  setCalendarEventPriorityBadge(displayTask);
  setCalendarModalText(
    domRefs.calendarEventModalTitle,
    "calendar-event-modal-title",
    model.title
  );
  const deferredTitle = getDeferredCalendarEventChecklistTitle(task.id);
  renderTaskChecklistTitle(domRefs.calendarEventModalTitle, deferredTitle
    ? { ...displayTask, notes: getTaskNotesForRepeatOccurrence(deferredTitle, eventMeta) }
    : displayTask);
  renderCalendarEventTiming(resolveCalendarModalRef(domRefs.calendarEventModalTime, "calendar-event-modal-time"), model.timing);
  setCalendarModalChecked(
    domRefs.calendarEventModalComplete,
    "calendar-event-modal-complete-checkbox",
    model.completeChecked
  );
  syncCalendarEventModalChecklistCompletion(displayTask, getCalendarEventActionButtons(domRefs.calendarEventModal));
  setCalendarModalValue(
    domRefs.calendarEventModalDeferInput,
    "calendar-event-modal-defer-date",
    model.deferValue
  );
  setCalendarEventModalDeferPickerContext(resolveCalendarModalRef(domRefs.calendarEventModalDeferInput, "calendar-event-modal-defer-date"), model.deferPickerContextValue);
  const calendarEventModalDetails = resolveCalendarModalRef(
    domRefs.calendarEventModalDetails,
    "calendar-event-modal-details"
  );
  renderTaskDetailRows(displayTask, eventMeta, calendarEventModalDetails, handleTaskDetailAction);
}

function openTaskDetailTaskZoom(taskId, options = {}) {
  const targetTask = state.tasksCache.find((entry) => entry.id === taskId);
  if (!targetTask) {return null;}
  return zoomTaskFromCalendarEventModal(targetTask, {
    onClose: closeCalendarEventModal,
    ...options
  });
}

function openTaskDetailNavigation(payload) {
  closeCalendarEventModal();
  if (payload.type === "task" && payload.taskId) {
    return openTaskDetailTaskZoom(payload.taskId);
  }
  return zoomFromCalendarEventModal(payload.sectionId, payload.subsectionId, payload.type);
}

function handleTaskDetailAction(payload) {
  if (!payload) {return null;}
  if (payload.type === CALENDAR_EVENT_DETAIL_ACTION_CLEAR_DATE) {
    return clearTaskDateFromCalendarModal(payload, {
      renderFields: applyCalendarEventModalFields
    });
  }
  if (payload.type === CALENDAR_EVENT_DETAIL_ACTION_TIMEMAP && payload.timeMapId) {
    const { activeTask } = getActiveCalendarEventModalState();
    return openCalendarEventTimeMapFromCalendarEventModal(activeTask, payload.timeMapId, {
      onClose: closeCalendarEventModal
    });
  }
  if (payload.type === CALENDAR_EVENT_DETAIL_ACTION_TASK_BATCH) {
    return openTaskBatchesReportFromCalendarEventModal({
      onClose: closeCalendarEventModal
    });
  }
  return openTaskDetailNavigation(payload);
}

function scheduleModalPosition(anchorEl) {
  const calendarEventModal = domRefs.calendarEventModal;
  scheduleCalendarEventModalPosition(calendarEventModal, anchorEl);
}

function isCalendarModalOpen() {
  const calendarEventModal = resolveCalendarModalRef(
    domRefs.calendarEventModal,
    "calendar-event-modal"
  );
  if (!calendarEventModal?.classList) {return false;}
  return !calendarEventModal.hidden && !calendarEventModal.classList.contains("hidden");
}

export function isCalendarEventModalOpen() {
  return isCalendarModalOpen();
}

export function openCalendarEventModal(eventMeta, anchorEl = null) {
  const calendarEventModal = resolveCalendarModalRef(
    domRefs.calendarEventModal,
    "calendar-event-modal"
  );
  if (!calendarEventModal || !eventMeta) {return;}
  const task = state.tasksCache.find((entry) => entry.id === eventMeta.taskId);
  if (!task) {return;}
  if (isCalendarModalOpen()) {closeCalendarEventModal();}
  setSelectedCalendarEventAnchor(anchorEl);
  setActiveTaskCalendarEventModalState(task, eventMeta);
  setCalendarModalToolbarVisibility(domRefs.calendarEventModalToolbar, true);
  setCalendarEventPriorityBadge(null);
  const actionButtons = getCalendarEventActionButtons(calendarEventModal);
  setActionButtonVisibility(actionButtons, TASK_CALENDAR_EVENT_ACTION_VISIBILITY);
  setDeferInputVisibility(true);
  applyCalendarEventModalFields(task, eventMeta);
  showCalendarEventModal(calendarEventModal);
  scheduleModalPosition(anchorEl);
}

export function openExternalEventModal(event, anchorEl = null) {
  const calendarEventModal = resolveCalendarModalRef(
    domRefs.calendarEventModal,
    "calendar-event-modal"
  );
  if (!calendarEventModal || !event) {return;}
  if (isCalendarModalOpen()) {closeCalendarEventModal();}
  setSelectedCalendarEventAnchor(anchorEl);
  setActiveExternalCalendarEventModalState(event, anchorEl);
  setCalendarModalToolbarVisibility(domRefs.calendarEventModalToolbar, true);
  const actionButtons = getCalendarEventActionButtons(calendarEventModal);
  setActionButtonVisibility(actionButtons, {
    ...EXTERNAL_CALENDAR_EVENT_ACTION_VISIBILITY,
    edit: anchorEl?.dataset?.eventPendingCreate !== "true"
  });
  setExternalCalendarEventCollapseButtonState(actionButtons, event.collapsed, setActionButtonTooltip);
  setDeferInputVisibility(false);
  setCalendarEventPriorityBadge(null);
  const model = buildExternalCalendarEventModalModel(event);
  setCalendarModalText(
    domRefs.calendarEventModalTitle,
    "calendar-event-modal-title",
    model.title
  );
  renderCalendarEventTiming(resolveCalendarModalRef(domRefs.calendarEventModalTime, "calendar-event-modal-time"), model.timing);
  const calendarEventModalDetails = resolveCalendarModalRef(
    domRefs.calendarEventModalDetails,
    "calendar-event-modal-details"
  );
  renderExternalDetailRows(event, calendarEventModalDetails);
  showCalendarEventModal(calendarEventModal);
  scheduleModalPosition(anchorEl);
}

async function handleCompleteAction() {
  const { activeTask, activeEventMeta } = getActiveCalendarEventModalState();
  await completeCalendarEventModalTask({
    activeTask,
    activeEventMeta,
    closeModal: closeCalendarEventModal,
    notify: showNotificationBanner
  });
}

function handleZoomAction(event) {
  const { activeTask } = getActiveCalendarEventModalState();
  if (!activeTask) {return;}
  event?.preventDefault();
  const targetTask = resolveCalendarEventZoomTargetTask(activeTask, state.tasksCache);
  const handled = triggerTaskButton(`[data-zoom-task="${targetTask.id}"]`);
  if (!handled) {
    zoomTaskFromCalendarEventModal(targetTask, {
      onClose: closeCalendarEventModal
    });
    return;
  }
  closeCalendarEventModal();
}

async function handleHistoryAction() {
  const { activeTask } = getActiveCalendarEventModalState();
  if (!activeTask) {return;}
  const { openRepeatCompleteModal } = await import("./tasks/repeat-complete.js");
  closeCalendarEventModal();
  openRepeatCompleteModal(activeTask, {
    expandCompleted: true,
    skipOpenAnimation: true,
    skipBodyScrollLock: true
  });
}

function handleEditAction() {
  const { activeTask } = getActiveCalendarEventModalState();
  if (!activeTask) {return;}
  closeCalendarEventModal();
  dispatchTaskEditEvent(activeTask.id);
}

async function handleDeleteAction() {
  const { activeTask } = getActiveCalendarEventModalState();
  if (!activeTask) {return;}
  const handled = triggerTaskButton(`[data-delete="${activeTask.id}"]`);
  if (!handled) {
    await deleteCalendarModalTaskWithUndo(activeTask.id);
  }
  closeCalendarEventModal();
}

function handleDeferAction() {
  const calendarEventModalDeferInput = resolveCalendarModalRef(
    domRefs.calendarEventModalDeferInput,
    "calendar-event-modal-defer-date"
  );
  if (!calendarEventModalDeferInput) {return;}
  calendarEventModalDeferInput.dispatchEvent(new Event("click", { bubbles: true }));
}

async function applyTaskDateActionResult(result) {
  if (!result?.ok || !result.updated) {return false;}
  state.tasksCache = Array.isArray(result.tasks)
    ? result.tasks
    : state.tasksCache.map((task) => (task.id === result.updated.id ? result.updated : task));
  if (typeof window !== "undefined" && typeof window.__skedpalRenderCalendar === "function") {
    await window.__skedpalRenderCalendar(state.tasksCache);
  } else {
    const { renderCalendar } = await import("./calendar.js");
    await renderCalendar(state.tasksCache);
  }
  closeCalendarEventModal();
  return true;
}

async function handleDeferChange(event) {
  const { activeTask, activeEventMeta } = getActiveCalendarEventModalState();
  if (!event?.target?.value || !activeTask) {return;}
  closeCalendarEventModal();
  const result = await deferScheduledTaskToDate({
    task: activeTask,
    eventMeta: activeEventMeta,
    dateValue: event.target.value,
    timeMaps: state.tasksTimeMapsCache,
    tasks: state.tasksCache,
    externalEvents: state.calendarExternalEvents,
    now: new Date()
  });
  if (!result.ok || !result.updated) {
    if (result.mode === "pin") {
      showNotificationBanner("No slot available.", {
        autoHideMs: 3500
      });
    }
    return;
  }
  await applyTaskDateActionResult(result);
}

async function handleCalendarEventActionClick(event) {
  const btn = event?.currentTarget || this;
  const action = btn?.dataset?.calendarEventAction;
  const { activeTask, activeExternalEvent } = getActiveCalendarEventModalState();
  const handler = resolveCalendarEventAction(action, {
    activeTask,
    activeExternalEvent,
    onComplete: handleCompleteAction,
    onZoom: handleZoomAction,
    onHistory: handleHistoryAction,
    onDefer: handleDeferAction,
    onEdit: handleEditAction,
    onDelete: handleDeleteAction,
    onExternalEdit: handleExternalEditAction,
    onExternalDuplicate: handleExternalDuplicateAction,
    onExternalDelete: handleExternalDeleteAction,
    onExternalCollapse: handleExternalCollapseAction
  });
  closeCalendarEventActionMenu();
  await handler?.();
}

async function handleExternalEditAction() {
  const { activeExternalEvent: event, activeExternalAnchor: anchor } = getActiveCalendarEventModalState();
  closeCalendarEventModal();
  if (event) {
    try {
      const { openCalendarEditModal } = await import("./calendar-create-event.js");
      if (await openCalendarEditModal(event)) {return;}
    } catch (error) {
      console.warn("Failed to open calendar event edit modal.", error);
    }
  }
  const link = resolveExternalCalendarEventLink(event, anchor);
  if (link && typeof window !== "undefined") {
    window.open(link, "_blank", "noopener,noreferrer");
  }
}

async function handleExternalDuplicateAction() {
  const { activeExternalEvent } = getActiveCalendarEventModalState();
  if (!activeExternalEvent) {return;}
  try {
    const { openCalendarDuplicateModal } = await import("./calendar-create-event.js");
    const openDuplicatePromise = openCalendarDuplicateModal(activeExternalEvent);
    closeCalendarEventModal();
    const opened = await openDuplicatePromise;
    if (!opened) {showNotificationBanner("Couldn't duplicate the calendar event.");}
  } catch (error) {
    console.warn("Failed to open calendar event duplicate modal.", error);
    showNotificationBanner("Couldn't duplicate the calendar event.");
  }
}

function handleExternalDeleteAction() {
  const { activeExternalAnchor } = getActiveCalendarEventModalState();
  const deleteBtn = activeExternalAnchor?.querySelector?.("[data-calendar-event-delete]");
  if (deleteBtn && typeof deleteBtn.click === "function") {
    deleteBtn.click();
  }
  closeCalendarEventModal();
}

async function handleExternalCollapseAction() {
  const { activeExternalEvent } = getActiveCalendarEventModalState();
  if (!activeExternalEvent) {return;}
  const collapsed = !activeExternalEvent.collapsed;
  const saved = await setExternalEventCollapsedOverride(activeExternalEvent, collapsed);
  if (!saved) {
    showNotificationBanner("Couldn't update the calendar display.");
    return;
  }
  closeCalendarEventModal();
  if (typeof window !== "undefined" && typeof window.__skedpalRenderCalendar === "function") {
    await window.__skedpalRenderCalendar(state.tasksCache);
  } else {
    const { renderCalendar } = await import("./calendar.js");
    await renderCalendar(state.tasksCache);
  }
  showNotificationBanner(collapsed ? "Event collapsed on calendar." : "Event expanded on calendar.");
}

function resetCalendarEventModalListeners() {
  calendarEventModalCleanupFns.forEach((cleanup) => cleanup());
  calendarEventModalCleanupFns = [];
}

function getCalendarEventActionButtons(calendarEventModal) {
  const buttons = domRefs.calendarEventModalActionButtons || [];
  if (buttons.length) {return buttons;}
  if (!calendarEventModal?.querySelectorAll) {return [];}
  const refreshed = [...calendarEventModal.querySelectorAll("[data-calendar-event-action]")];
  domRefs.calendarEventModalActionButtons = refreshed;
  return refreshed;
}

function getCalendarEventCloseButtons(calendarEventModal) {
  const buttons = domRefs.calendarEventModalCloseButtons || [];
  if (buttons.length) {return buttons;}
  if (!calendarEventModal?.querySelectorAll) {return [];}
  const refreshed = [...calendarEventModal.querySelectorAll("[data-calendar-event-close]")];
  domRefs.calendarEventModalCloseButtons = refreshed;
  return refreshed;
}

export function cleanupCalendarEventModal() {
  resetCalendarEventModalListeners();
  calendarEventModalInitializedFor = null;
}

export function initCalendarEventModal() {
  const calendarEventModal = resolveCalendarModalRef(
    domRefs.calendarEventModal,
    "calendar-event-modal"
  );
  if (!calendarEventModal) {return;}
  if (calendarEventModalInitializedFor === calendarEventModal) {return;}
  if (calendarEventModalInitializedFor && calendarEventModalInitializedFor !== calendarEventModal) {
    cleanupCalendarEventModal();
  }
  calendarEventModalInitializedFor = calendarEventModal;
  resetCalendarEventModalListeners();
  window.addEventListener(CALENDAR_EVENT_MODAL_NAVIGATION_EVENT, closeCalendarEventModalForNavigation);
  calendarEventModalCleanupFns.push(() => {
    window.removeEventListener(CALENDAR_EVENT_MODAL_NAVIGATION_EVENT, closeCalendarEventModalForNavigation);
  });
  const calendarEventModalCloseButtons = getCalendarEventCloseButtons(calendarEventModal);
  const calendarEventModalActionButtons = getCalendarEventActionButtons(calendarEventModal);
  const title = resolveCalendarModalRef(domRefs.calendarEventModalTitle, "calendar-event-modal-title");
  if (title) {
    title.addEventListener("dblclick", handleZoomAction);
    calendarEventModalCleanupFns.push(() => title.removeEventListener("dblclick", handleZoomAction));
  }
  const calendarEventModalComplete = resolveCalendarModalRef(
    domRefs.calendarEventModalComplete,
    "calendar-event-modal-complete-checkbox"
  );
  const calendarEventModalDeferInput = resolveCalendarModalRef(
    domRefs.calendarEventModalDeferInput,
    "calendar-event-modal-defer-date"
  );
  if (!calendarEventModal) {return;}
  calendarEventModalCleanupFns.push(mountCalendarEventMoreButton(calendarEventModal));
  applyCalendarEventActionIcons(calendarEventModalActionButtons, setActionButtonTooltip);
  calendarEventModalCloseButtons.forEach((btn) => {
    btn.addEventListener("click", closeCalendarEventModal);
    calendarEventModalCleanupFns.push(() => {
      btn.removeEventListener("click", closeCalendarEventModal);
    });
  });
  calendarEventModalActionButtons.forEach((btn) => {
    btn.addEventListener("click", handleCalendarEventActionClick);
    calendarEventModalCleanupFns.push(() => {
      btn.removeEventListener("click", handleCalendarEventActionClick);
    });
  });
  if (calendarEventModalComplete) {
    calendarEventModalComplete.addEventListener("change", handleCompleteAction);
    calendarEventModalCleanupFns.push(() => {
      calendarEventModalComplete.removeEventListener("change", handleCompleteAction);
    });
  }
  if (calendarEventModalDeferInput) {
    calendarEventModalCleanupFns.push(
      bindCalendarEventModalDeferInput(calendarEventModalDeferInput, handleDeferChange, () => domRefs.calendarEventModal)
    );
  }
  calendarEventModalCleanupFns.push(
    initModalKeyboardShortcuts([
      {
        getModal: () => domRefs.calendarEventModal,
        onClose: () => {
          if (!closeCalendarEventActionMenu() && !domRefs.calendarEventModal?.querySelector?.(".notes-focus-panel:popover-open")) {
            closeCalendarEventModal();
          }
        },
        shortcuts: Object.entries(CALENDAR_EVENT_MODAL_SHORTCUT_ACTIONS).map(([key, action]) => ({
          key,
          run: () => triggerCalendarEventShortcutAction(action)
        }))
      }
    ])
  );
}
