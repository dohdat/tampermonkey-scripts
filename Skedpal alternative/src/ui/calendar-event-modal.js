import { CALENDAR_EVENT_DETAIL_ACTION_TASK_BATCH, CALENDAR_EVENT_DETAIL_ACTION_TIMEMAP, REPORT_SECTION_TASK_BATCHES, domRefs } from "./constants.js";
import { state } from "./state/page-state.js";
import {
  applyCalendarEventActionIcons,
  EXTERNAL_CALENDAR_EVENT_ACTION_VISIBILITY,
  resolveCalendarEventAction,
  setCalendarEventCompleteButtonState,
  setActionButtonVisibility,
  TASK_CALENDAR_EVENT_ACTION_VISIBILITY
} from "./calendar-event-actions.js";
import {
  getCalendarEventModalPanel,
  resetCalendarModalPosition,
  scheduleCalendarEventModalPosition
} from "./calendar-event-modal-layout.js";
import {
  cleanupCalendarEventModalDetails,
  renderExternalDetailRows,
  renderTaskDetailRows
} from "./calendar-event-modal-details.js";
import {
  buildExternalCalendarEventModalModel,
  buildRepeatOccurrenceCompletionIso,
  buildTaskCalendarEventModalModel,
  resolveCalendarEventZoomTargetTask,
  resolveExternalCalendarEventLink
} from "./calendar-event-modal-models.js";
import {
  clearActiveCalendarEventModalState,
  getActiveCalendarEventModalState,
  setActiveExternalCalendarEventModalState,
  setActiveTaskCalendarEventModalState
} from "./calendar-event-modal-state.js";
import {
  resolveCalendarModalRef,
  setCalendarActionInputVisibility,
  setCalendarModalChecked,
  setCalendarModalEyebrow,
  setCalendarModalText,
  setCalendarModalToolbarVisibility,
  setCalendarModalValue
} from "./calendar-event-modal-ui.js";
import { showNotificationBanner } from "./notifications.js";
import { getPriorityShortLabel } from "./tasks/task-priority-dropdown.js";
import {
  deferScheduledTaskToDate,
  toggleTaskCompletionFallback
} from "./calendar-event-modal-task-actions.js";
import { initModalKeyboardShortcuts } from "./modal-keyboard.js";

let calendarEventModalInitializedFor = null;
let calendarEventModalCleanupFns = [];
let selectedCalendarEventAnchor = null;
const CALENDAR_EVENT_MODAL_SHORTCUT_ACTIONS = Object.freeze({
  c: "complete",
  z: "zoom",
  h: "history",
  f: "defer",
  e: "edit",
  x: "delete"
});

function setActionButtonTooltip(button, text) {
  if (!button) {return;}
  button.removeAttribute?.("title");
  button.setAttribute("aria-label", text);
  button.setAttribute("data-skedpal-tooltip", text);
}

export { formatCalendarEventWindow } from "./calendar-event-formatting.js";

function setSelectedCalendarEventAnchor(anchorEl = null) {
  if (selectedCalendarEventAnchor) {
    selectedCalendarEventAnchor.classList?.remove("calendar-event--selected");
    selectedCalendarEventAnchor.removeAttribute?.("aria-selected");
  }
  selectedCalendarEventAnchor = anchorEl || null;
  if (!selectedCalendarEventAnchor) {return;}
  selectedCalendarEventAnchor.classList?.add("calendar-event--selected");
  selectedCalendarEventAnchor.setAttribute?.("aria-selected", "true");
}

async function zoomFromModal(sectionId, subsectionId, type) {
  if (!sectionId) {return;}
  if (typeof window !== "undefined" && typeof window.__skedpalZoomFromModal === "function") {
    window.__skedpalZoomFromModal({
      type,
      sectionId,
      subsectionId: subsectionId || ""
    });
    closeCalendarEventModal();
    return;
  }
  const { navigateToZoomFilter } = await import("./navigation.js");
  if (type === "subsection") {
    navigateToZoomFilter({
      type: "subsection",
      sectionId,
      subsectionId: subsectionId || ""
    });
  } else {
    navigateToZoomFilter({ type: "section", sectionId });
  }
  closeCalendarEventModal();
}

async function zoomTaskFromModal(task) {
  if (!task) {return;}
  const payload = {
    type: "task",
    taskId: task.id,
    sectionId: task.section || "",
    subsectionId: task.subsection || ""
  };
  if (typeof window !== "undefined" && typeof window.__skedpalZoomFromModal === "function") {
    window.__skedpalZoomFromModal(payload);
    closeCalendarEventModal();
    return;
  }
  const { navigateToZoomFilter } = await import("./navigation.js");
  navigateToZoomFilter(payload);
  closeCalendarEventModal();
}

async function openTimeMapEditFromModal(timeMapId) {
  if (!timeMapId) {return;}
  const { openTimeMapEditById } = await import("./time-maps.js");
  closeCalendarEventModal();
  await openTimeMapEditById(timeMapId, state.tasksTimeMapsCache || [], { openInPlace: true });
}

async function openTaskBatchesReportFromModal() {
  const { setActiveReportSection } = await import("./report.js");
  const { switchView } = await import("./navigation.js");
  setActiveReportSection(REPORT_SECTION_TASK_BATCHES);
  switchView("report", { focusCalendar: false });
  closeCalendarEventModal();
}

function triggerTaskButton(selector) {
  const btn = typeof document?.querySelector === "function"
    ? document.querySelector(selector)
    : null;
  if (!btn || typeof btn.click !== "function") {return false;}
  btn.click();
  return true;
}

export function closeCalendarEventModal() {
  const calendarEventModal = domRefs.calendarEventModal;
  if (!calendarEventModal) {return;}
  if (calendarEventModal.classList) {
    calendarEventModal.classList.add("hidden");
  }
  resetCalendarModalPosition(calendarEventModal);
  cleanupCalendarEventModalDetails();
  setSelectedCalendarEventAnchor(null);
  clearActiveCalendarEventModalState();
}

function setDeferInputVisibility(visible) {
  setCalendarActionInputVisibility(
    domRefs.calendarEventModalDeferInput,
    "calendar-event-modal-defer-date",
    visible
  );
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
    calendarEventModal.classList.remove("hidden");
  }
}

function canUseCalendarEventActionButton(button) {
  if (!button) {return false;}
  if (button.hidden || button.disabled) {return false;}
  if (button.classList?.contains("hidden")) {return false;}
  return button.getAttribute?.("aria-hidden") !== "true";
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
    onExternalDelete: handleExternalDeleteAction
  });
  if (typeof handler !== "function") {return false;}
  await handler();
  return true;
}

function applyCalendarEventModalFields(task, eventMeta) {
  const model = buildTaskCalendarEventModalModel(task, eventMeta);
  setCalendarEventPriorityBadge(task);
  setCalendarModalText(
    domRefs.calendarEventModalTitle,
    "calendar-event-modal-title",
    model.title
  );
  if (model.timeText) {
    setCalendarModalText(
      domRefs.calendarEventModalTime,
      "calendar-event-modal-time",
      model.timeText
    );
  }
  setCalendarModalChecked(
    domRefs.calendarEventModalComplete,
    "calendar-event-modal-complete-checkbox",
    model.completeChecked
  );
  setCalendarEventCompleteButtonState(
    getCalendarEventActionButtons(domRefs.calendarEventModal),
    model.completeChecked,
    setActionButtonTooltip
  );
  setCalendarModalValue(
    domRefs.calendarEventModalDeferInput,
    "calendar-event-modal-defer-date",
    model.deferValue
  );
  const calendarEventModalDetails = resolveCalendarModalRef(
    domRefs.calendarEventModalDetails,
    "calendar-event-modal-details"
  );
  renderTaskDetailRows(task, eventMeta, calendarEventModalDetails, (payload) => {
    if (!payload) {return null;}
    if (payload.type === CALENDAR_EVENT_DETAIL_ACTION_TIMEMAP && payload.timeMapId) {
      return openTimeMapEditFromModal(payload.timeMapId);
    }
    if (payload.type === CALENDAR_EVENT_DETAIL_ACTION_TASK_BATCH) {
      return openTaskBatchesReportFromModal();
    }
    if (payload.type === "task" && payload.taskId) {
      const targetTask = state.tasksCache.find((entry) => entry.id === payload.taskId);
      if (targetTask) {
        return zoomTaskFromModal(targetTask);
      }
      return null;
    }
    return zoomFromModal(payload.sectionId, payload.subsectionId, payload.type);
  });
}

function scheduleModalPosition(anchorEl) {
  const calendarEventModal = domRefs.calendarEventModal;
  scheduleCalendarEventModalPosition(calendarEventModal, anchorEl);
}

function isCalendarModalOpen() {
  const calendarEventModal = domRefs.calendarEventModal;
  if (!calendarEventModal?.classList) {return false;}
  return !calendarEventModal.classList.contains("hidden");
}

export function isCalendarEventModalOpen() {
  return isCalendarModalOpen();
}

function isClickInsideModal(target, panel) {
  if (!target || !panel) {return false;}
  if (typeof target.closest === "function") {
    return Boolean(target.closest(".calendar-event-modal__panel"));
  }
  return target === panel;
}

function isClickOnCalendarEvent(target) {
  if (!target) {return false;}
  if (typeof target.closest === "function") {
    return Boolean(target.closest(".calendar-event"));
  }
  return false;
}

function isClickInsideDatePicker(event) {
  const path = typeof event?.composedPath === "function" ? event.composedPath() : [];
  if (path.some((node) => node?.classList?.contains?.("date-picker-modal"))) {
    return true;
  }
  const target = event?.target;
  if (!target || typeof target.closest !== "function") {return false;}
  return Boolean(target.closest(".date-picker-modal"));
}

function handleCalendarModalOutsideClick(event) {
  if (!isCalendarModalOpen()) {return;}
  const calendarEventModal = domRefs.calendarEventModal;
  const panel = getCalendarEventModalPanel(calendarEventModal);
  if (!panel) {return;}
  if (isClickInsideModal(event?.target, panel)) {return;}
  if (isClickInsideDatePicker(event)) {return;}
  if (isClickOnCalendarEvent(event?.target)) {return;}
  closeCalendarEventModal();
}

export function openCalendarEventModal(eventMeta, anchorEl = null) {
  const calendarEventModal = resolveCalendarModalRef(
    domRefs.calendarEventModal,
    "calendar-event-modal"
  );
  if (!calendarEventModal || !eventMeta) {return;}
  const task = state.tasksCache.find((entry) => entry.id === eventMeta.taskId);
  if (!task) {return;}
  setSelectedCalendarEventAnchor(anchorEl);
  setActiveTaskCalendarEventModalState(task, eventMeta);
  setCalendarModalEyebrow(domRefs.calendarEventModalEyebrow, "");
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
  setSelectedCalendarEventAnchor(anchorEl);
  setActiveExternalCalendarEventModalState(event, anchorEl);
  setCalendarModalEyebrow(domRefs.calendarEventModalEyebrow, "");
  setCalendarModalToolbarVisibility(domRefs.calendarEventModalToolbar, true);
  const actionButtons = getCalendarEventActionButtons(calendarEventModal);
  setActionButtonVisibility(actionButtons, EXTERNAL_CALENDAR_EVENT_ACTION_VISIBILITY);
  setDeferInputVisibility(false);
  setCalendarEventPriorityBadge(null);
  const model = buildExternalCalendarEventModalModel(event);
  setCalendarModalText(
    domRefs.calendarEventModalTitle,
    "calendar-event-modal-title",
    model.title
  );
  if (model.timeText) {
    setCalendarModalText(
      domRefs.calendarEventModalTime,
      "calendar-event-modal-time",
      model.timeText
    );
  }
  const calendarEventModalDetails = resolveCalendarModalRef(
    domRefs.calendarEventModalDetails,
    "calendar-event-modal-details"
  );
  renderExternalDetailRows(event, calendarEventModalDetails);
  showCalendarEventModal(calendarEventModal);
  scheduleModalPosition(anchorEl);
}

function handleCompleteAction() {
  const { activeTask, activeEventMeta } = getActiveCalendarEventModalState();
  if (!activeTask) {return;}
  const occurrenceIso = buildRepeatOccurrenceCompletionIso(activeTask, activeEventMeta);
  if (occurrenceIso) {
    window.dispatchEvent(
      new CustomEvent("skedpal:repeat-occurrence-complete", {
        detail: {
          taskId: activeTask.id,
          occurrenceIso
        }
      })
    );
    closeCalendarEventModal();
    return;
  }
  const handled = triggerTaskButton(`[data-complete-task="${activeTask.id}"]`);
  if (!handled) {
    toggleTaskCompletionFallback(activeTask);
  }
  closeCalendarEventModal();
}

function handleZoomAction() {
  const { activeTask } = getActiveCalendarEventModalState();
  if (!activeTask) {return;}
  const targetTask = resolveCalendarEventZoomTargetTask(activeTask, state.tasksCache);
  const handled = triggerTaskButton(`[data-zoom-task="${targetTask.id}"]`);
  if (!handled) {
    zoomTaskFromModal(targetTask);
    return;
  }
  closeCalendarEventModal();
}

async function handleHistoryAction() {
  const { activeTask } = getActiveCalendarEventModalState();
  if (!activeTask) {return;}
  const { openRepeatCompleteModal } = await import("./tasks/repeat-complete.js");
  closeCalendarEventModal();
  openRepeatCompleteModal(activeTask, { expandCompleted: true });
}

function handleEditAction() {
  const { activeTask } = getActiveCalendarEventModalState();
  if (!activeTask) {return;}
  window.dispatchEvent(
    new CustomEvent("skedpal:task-edit", {
      detail: {
        taskId: activeTask.id,
        switchView: false
      }
    })
  );
  closeCalendarEventModal();
}

function handleDeleteAction() {
  const { activeTask } = getActiveCalendarEventModalState();
  if (!activeTask) {return;}
  triggerTaskButton(`[data-delete="${activeTask.id}"]`);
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
    onExternalDelete: handleExternalDeleteAction
  });
  await handler?.();
}

async function handleExternalEditAction() {
  const { activeExternalEvent, activeExternalAnchor } = getActiveCalendarEventModalState();
  if (activeExternalEvent) {
    let openEditPromise = null;
    try {
      const { openCalendarEditModal } = await import("./calendar-create-event.js");
      openEditPromise = openCalendarEditModal(activeExternalEvent, activeExternalAnchor);
      closeCalendarEventModal();
      const opened = await openEditPromise;
      if (opened) {
        return;
      }
    } catch (error) {
      console.warn("Failed to open calendar event edit modal.", error);
    }
  }
  const link = resolveExternalCalendarEventLink(activeExternalEvent, activeExternalAnchor);
  if (link && typeof window !== "undefined") {
    window.open(link, "_blank", "noopener,noreferrer");
  }
  closeCalendarEventModal();
}

function handleExternalDeleteAction() {
  const { activeExternalAnchor } = getActiveCalendarEventModalState();
  const deleteBtn = activeExternalAnchor?.querySelector?.("[data-calendar-event-delete]");
  if (deleteBtn && typeof deleteBtn.click === "function") {
    deleteBtn.click();
  }
  closeCalendarEventModal();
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
  const calendarEventModalCloseButtons = getCalendarEventCloseButtons(calendarEventModal);
  const calendarEventModalActionButtons = getCalendarEventActionButtons(calendarEventModal);
  const calendarEventModalComplete = resolveCalendarModalRef(
    domRefs.calendarEventModalComplete,
    "calendar-event-modal-complete-checkbox"
  );
  const calendarEventModalDeferInput = resolveCalendarModalRef(
    domRefs.calendarEventModalDeferInput,
    "calendar-event-modal-defer-date"
  );
  if (!calendarEventModal) {return;}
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
    calendarEventModalDeferInput.addEventListener("change", handleDeferChange);
    calendarEventModalCleanupFns.push(() => {
      calendarEventModalDeferInput.removeEventListener("change", handleDeferChange);
    });
  }
  document.addEventListener("click", handleCalendarModalOutsideClick);
  calendarEventModalCleanupFns.push(() => {
    document.removeEventListener("click", handleCalendarModalOutsideClick);
  });
  calendarEventModalCleanupFns.push(
    initModalKeyboardShortcuts([
      {
        getModal: () => domRefs.calendarEventModal,
        onClose: closeCalendarEventModal,
        shortcuts: Object.entries(CALENDAR_EVENT_MODAL_SHORTCUT_ACTIONS).map(([key, action]) => ({
          key,
          run: () => triggerCalendarEventShortcutAction(action)
        }))
      }
    ])
  );
}
