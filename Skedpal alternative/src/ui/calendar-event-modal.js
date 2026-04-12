import {
  TASK_REPEAT_NONE,
  CALENDAR_EVENT_MODAL_EXTERNAL_EYEBROW,
  END_OF_DAY_HOUR,
  END_OF_DAY_MINUTE,
  END_OF_DAY_MS,
  END_OF_DAY_SECOND,
  TEN,
  domRefs,
  editIconSvg,
  removeIconSvg,
  zoomInIconSvg,
  deferIconSvg,
  checkboxIconSvg,
  pinIconSvg
} from "./constants.js";
import { state } from "./state/page-state.js";
import { getLocalDateKey } from "./utils.js";
import {
  resolveCalendarEventAction,
  setActionButtonVisibility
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
  resolveCalendarModalRef,
  setCalendarActionInputVisibility,
  setCalendarModalChecked,
  setCalendarModalEyebrow,
  setCalendarModalText,
  setCalendarModalToolbarVisibility,
  setCalendarModalValue
} from "./calendar-event-modal-ui.js";
import { showNotificationBanner } from "./notifications.js";
import {
  deferScheduledTaskToDate,
  pinTaskOccurrenceToDate,
  toggleTaskCompletionFallback
} from "./calendar-event-modal-task-actions.js";

let activeTask = null;
let activeEventMeta = null;
let activeExternalEvent = null;
let activeExternalAnchor = null;
let calendarEventModalInitializedFor = null;
let calendarEventModalCleanupFns = [];

function formatTimeRange(start, end) {
  const startLabel = start.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  const endLabel = end.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  return `${startLabel} - ${endLabel}`;
}

export function formatCalendarEventWindow(start, end) {
  const startDate = start.toLocaleDateString(undefined, {
    weekday: "long",
    month: "short",
    day: "numeric"
  });
  const sameDay = start.toDateString() === end.toDateString();
  const timeLabel = formatTimeRange(start, end);
  if (sameDay) {
    return `${startDate} | ${timeLabel}`;
  }
  const endDate = end.toLocaleDateString(undefined, {
    weekday: "long",
    month: "short",
    day: "numeric"
  });
  return `${startDate} ${start.toLocaleTimeString([], {
    hour: "numeric",
    minute: "2-digit"
  })} - ${endDate} ${end.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}`;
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
  const { setZoomFilter, switchView } = await import("./navigation.js");
  switchView("tasks");
  if (type === "subsection") {
    setZoomFilter({
      type: "subsection",
      sectionId,
      subsectionId: subsectionId || ""
    });
  } else {
    setZoomFilter({ type: "section", sectionId });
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
  const { setZoomFilter } = await import("./navigation.js");
  setZoomFilter(payload);
  closeCalendarEventModal();
}

function setActionButtonIcons() {
  const calendarEventModalActionButtons = domRefs.calendarEventModalActionButtons || [];
  if (!calendarEventModalActionButtons.length) {return;}
  calendarEventModalActionButtons.forEach((button) => {
    if (!button?.dataset?.calendarEventAction) {return;}
    if (button.dataset.calendarEventAction === "complete") {
      button.innerHTML = checkboxIconSvg;
      button.title = "Complete";
    } else if (button.dataset.calendarEventAction === "zoom") {
      button.innerHTML = zoomInIconSvg;
      button.title = "Zoom in";
    } else if (button.dataset.calendarEventAction === "defer") {
      button.innerHTML = deferIconSvg;
      button.title = "Defer";
    } else if (button.dataset.calendarEventAction === "pin") {
      button.innerHTML = pinIconSvg;
      button.title = "Pin to date";
    } else if (button.dataset.calendarEventAction === "edit") {
      button.innerHTML = editIconSvg;
      button.title = "Edit";
    } else if (button.dataset.calendarEventAction === "delete") {
      button.innerHTML = removeIconSvg;
      button.title = "Delete";
    }
  });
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
  activeTask = null;
  activeEventMeta = null;
  activeExternalEvent = null;
  activeExternalAnchor = null;
}

function setDeferInputVisibility(visible) {
  setCalendarActionInputVisibility(
    domRefs.calendarEventModalDeferInput,
    "calendar-event-modal-defer-date",
    visible
  );
}

function setPinInputVisibility(visible) {
  setCalendarActionInputVisibility(
    domRefs.calendarEventModalPinInput,
    "calendar-event-modal-pin-date",
    visible
  );
}

function showCalendarEventModal(calendarEventModal) {
  if (calendarEventModal?.classList) {
    calendarEventModal.classList.remove("hidden");
  }
}

function applyCalendarEventModalFields(task, eventMeta) {
  setCalendarModalText(
    domRefs.calendarEventModalTitle,
    "calendar-event-modal-title",
    task.title || "Untitled task"
  );
  if (eventMeta.start && eventMeta.end) {
    setCalendarModalText(
      domRefs.calendarEventModalTime,
      "calendar-event-modal-time",
      formatCalendarEventWindow(eventMeta.start, eventMeta.end)
    );
  }
  setCalendarModalChecked(
    domRefs.calendarEventModalComplete,
    "calendar-event-modal-complete-checkbox",
    Boolean(task.completed)
  );
  setCalendarModalValue(
    domRefs.calendarEventModalDeferInput,
    "calendar-event-modal-defer-date",
    task.startFrom ? task.startFrom.slice(0, TEN) : ""
  );
  setCalendarModalValue(
    domRefs.calendarEventModalPinInput,
    "calendar-event-modal-pin-date",
    eventMeta.start ? getLocalDateKey(eventMeta.start) : ""
  );
  const calendarEventModalDetails = resolveCalendarModalRef(
    domRefs.calendarEventModalDetails,
    "calendar-event-modal-details"
  );
  renderTaskDetailRows(task, eventMeta, calendarEventModalDetails, (payload) => {
    if (!payload) {return;}
    zoomFromModal(payload.sectionId, payload.subsectionId, payload.type);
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

function handleCalendarModalOutsideClick(event) {
  if (!isCalendarModalOpen()) {return;}
  const calendarEventModal = domRefs.calendarEventModal;
  const panel = getCalendarEventModalPanel(calendarEventModal);
  if (!panel) {return;}
  if (isClickInsideModal(event?.target, panel)) {return;}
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
  activeTask = task;
  activeEventMeta = eventMeta;
  activeExternalEvent = null;
  activeExternalAnchor = null;
  setCalendarModalEyebrow(domRefs.calendarEventModalEyebrow, "");
  setCalendarModalToolbarVisibility(domRefs.calendarEventModalToolbar, true);
  const actionButtons = getCalendarEventActionButtons(calendarEventModal);
  setActionButtonVisibility(actionButtons, {
    complete: true,
    zoom: true,
    defer: true,
    pin: true,
    edit: true,
    delete: true
  });
  setDeferInputVisibility(true);
  setPinInputVisibility(true);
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
  activeTask = null;
  activeEventMeta = null;
  activeExternalEvent = event;
  activeExternalAnchor = anchorEl;
  setCalendarModalEyebrow(
    domRefs.calendarEventModalEyebrow,
    CALENDAR_EVENT_MODAL_EXTERNAL_EYEBROW
  );
  setCalendarModalToolbarVisibility(domRefs.calendarEventModalToolbar, true);
  const actionButtons = getCalendarEventActionButtons(calendarEventModal);
  setActionButtonVisibility(actionButtons, {
    complete: false,
    zoom: false,
    defer: false,
    pin: false,
    edit: true,
    delete: true
  });
  setDeferInputVisibility(false);
  setPinInputVisibility(false);
  setCalendarModalText(
    domRefs.calendarEventModalTitle,
    "calendar-event-modal-title",
    event.title || "Calendar event"
  );
  if (event.start && event.end) {
    setCalendarModalText(
      domRefs.calendarEventModalTime,
      "calendar-event-modal-time",
      formatCalendarEventWindow(event.start, event.end)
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
  if (!activeTask) {return;}
  if (
    activeTask.repeat?.type &&
    activeTask.repeat.type !== TASK_REPEAT_NONE &&
    activeEventMeta?.start
  ) {
    const occurrenceDate = new Date(activeEventMeta.start);
    occurrenceDate.setHours(END_OF_DAY_HOUR, END_OF_DAY_MINUTE, END_OF_DAY_SECOND, END_OF_DAY_MS);
    window.dispatchEvent(
      new CustomEvent("skedpal:repeat-occurrence-complete", {
        detail: {
          taskId: activeTask.id,
          occurrenceIso: occurrenceDate.toISOString()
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
  if (!activeTask) {return;}
  const parentId = activeTask.subtaskParentId || "";
  const targetTask = parentId
    ? state.tasksCache.find((task) => task.id === parentId) || activeTask
    : activeTask;
  const handled = triggerTaskButton(`[data-zoom-task="${targetTask.id}"]`);
  if (!handled) {
    zoomTaskFromModal(targetTask);
    return;
  }
  closeCalendarEventModal();
}

function handleEditAction() {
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

function handlePinAction() {
  const calendarEventModalPinInput = resolveCalendarModalRef(
    domRefs.calendarEventModalPinInput,
    "calendar-event-modal-pin-date"
  );
  if (!calendarEventModalPinInput) {return;}
  calendarEventModalPinInput.dispatchEvent(new Event("click", { bubbles: true }));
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
      showNotificationBanner("No available slot on that day within this task's TimeMaps.", {
        autoHideMs: 3500
      });
    }
    return;
  }
  await applyTaskDateActionResult(result);
}

async function handlePinChange(event) {
  if (!event?.target?.value || !activeTask || !activeEventMeta) {return;}
  const result = await pinTaskOccurrenceToDate({
    task: activeTask,
    eventMeta: activeEventMeta,
    dateValue: event.target.value,
    timeMaps: state.tasksTimeMapsCache,
    tasks: state.tasksCache,
    externalEvents: state.calendarExternalEvents,
    now: new Date()
  });
  if (!result.ok || !result.updated) {
    showNotificationBanner("No available slot on that day within this task's TimeMaps.", {
      autoHideMs: 3500
    });
    return;
  }
  await applyTaskDateActionResult(result);
}

function handleCalendarEventActionClick(event) {
  const btn = event?.currentTarget || this;
  const action = btn?.dataset?.calendarEventAction;
  const handler = resolveCalendarEventAction(action, {
    activeTask,
    activeExternalEvent,
    onComplete: handleCompleteAction,
    onZoom: handleZoomAction,
    onDefer: handleDeferAction,
    onPin: handlePinAction,
    onEdit: handleEditAction,
    onDelete: handleDeleteAction,
    onExternalEdit: handleExternalEditAction,
    onExternalDelete: handleExternalDeleteAction
  });
  handler?.();
}

async function handleExternalEditAction() {
  if (activeExternalEvent) {
    try {
      const { openCalendarEditModal } = await import("./calendar-create-event.js");
      const opened = await openCalendarEditModal(activeExternalEvent);
      if (opened) {
        closeCalendarEventModal();
        return;
      }
    } catch (error) {
      console.warn("Failed to open calendar event edit modal.", error);
    }
  }
  const link = resolveExternalEventLink();
  if (link && typeof window !== "undefined") {
    window.open(link, "_blank", "noopener,noreferrer");
  }
  closeCalendarEventModal();
}

function handleExternalDeleteAction() {
  const deleteBtn = activeExternalAnchor?.querySelector?.("[data-calendar-event-delete]");
  if (deleteBtn && typeof deleteBtn.click === "function") {
    deleteBtn.click();
  }
  closeCalendarEventModal();
}

function resolveExternalEventLink() {
  const directLink = activeExternalEvent?.link || activeExternalAnchor?.dataset?.eventLink || "";
  if (directLink) {return directLink;}
  const eventId =
    activeExternalEvent?.id ||
    activeExternalAnchor?.dataset?.eventExternalId ||
    activeExternalAnchor?.dataset?.eventId ||
    "";
  if (!eventId) {return "";}
  return `https://calendar.google.com/calendar/u/0/r/eventedit/${encodeURIComponent(eventId)}`;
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
  const calendarEventModalPinInput = resolveCalendarModalRef(
    domRefs.calendarEventModalPinInput,
    "calendar-event-modal-pin-date"
  );
  if (!calendarEventModal) {return;}
  setActionButtonIcons();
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
  if (calendarEventModalPinInput) {
    calendarEventModalPinInput.addEventListener("change", handlePinChange);
    calendarEventModalCleanupFns.push(() => {
      calendarEventModalPinInput.removeEventListener("change", handlePinChange);
    });
  }
  document.addEventListener("click", handleCalendarModalOutsideClick);
  calendarEventModalCleanupFns.push(() => {
    document.removeEventListener("click", handleCalendarModalOutsideClick);
  });
}
