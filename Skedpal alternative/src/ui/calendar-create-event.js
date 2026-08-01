import { CALENDAR_CREATE_CLICK_STEP_MINUTES, DEFAULT_TASK_MIN_BLOCK_MIN, FIFTY, GOOGLE_CALENDAR_TRANSPARENCY_BUSY, GOOGLE_CALENDAR_TRANSPARENCY_FREE, HOURS_PER_DAY, MINUTES_PER_HOUR, MS_PER_MINUTE, SIXTY, TWO, TWENTY, TWO_THOUSAND_FIVE_HUNDRED, THREE_THOUSAND_FIVE_HUNDRED, domRefs } from "./constants.js";
import { state } from "./state/page-state.js";
import { getDateFromDayKey, clampMinutes } from "./calendar-utils.js";
import { showNotificationBanner } from "./notifications.js";
import { formatMinutesInputValue, parseMinutesInputValue, setMinutesInputValue } from "./duration-utils.js";
import { setupMinutesFieldControls } from "./duration-stepper.js";
import {
  clearCalendarGuestsInput,
  fillCalendarEventGuestsInput,
  setCalendarGuestsFieldVisible,
  setupCalendarGuestPicker
} from "./calendar-create-guests.js";
import { applyOptimisticUpdatePayload } from "./calendar-create-optimistic-update.js";
import { buildCalendarCreatePayload } from "./calendar-create-payload.js";
import { submitCreatePayload, submitUpdatePayload } from "./calendar-create-submit.js";
import { clearCalendarDescriptionInput, fillCalendarDescriptionInput, setupCalendarDescriptionLinks } from "./calendar-create-description-links.js";
import {
  appendCreatedCalendarEvent,
  buildOptimisticCreatedCalendarEvent,
  removeOptimisticCreatedCalendarEvent,
  replaceOptimisticCreatedCalendarEvent
} from "./calendar-create-state.js";
import {
  clearCalendarVideoLinkInput,
  fillCalendarVideoLinkInput
} from "./calendar-video-link.js";
import { setCalendarCreateMode } from "./calendar-create-mode.js";
import { markExternalEventsCacheDirty, syncExternalEventsCache } from "./calendar-external.js";
import { HOUR_HEIGHT } from "./calendar-render.js";
import { formatEventTimeRange } from "./calendar-event-formatting.js";
import { closeCalendarEventModal, isCalendarEventModalOpen } from "./calendar-event-modal.js";
import { resetCalendarModalPosition, scheduleCalendarEventModalPosition } from "./calendar-event-modal-layout.js";
import { initModalKeyboardShortcuts, triggerModalFormSubmit } from "./modal-keyboard.js";

const DEFAULT_DURATION_MIN = SIXTY;
const MIN_DURATION_MIN = DEFAULT_TASK_MIN_BLOCK_MIN;
const URL_PATTERN = /https?:\/\/\S+/g;
const UID_PATTERN = /#?UID:[^\s]+/g;
let calendarCreateCleanup = null;
let calendarRenderHandler = null;
let draftBlock = null;
let draftDayKey = "";
let editExternalEventMeta = null;
let activeCalendarCreateAnchor = null;
let ignoreCalendarCreateOutsideClick = false;
let calendarCreateOutsideClickTimer = 0;
const CALENDAR_CREATE_PANEL_SELECTOR = '[data-test-skedpal="calendar-create-panel"]';

function getRuntime() { return globalThis.chrome?.runtime || null; }

function toInputDate(date) {
  const year = date.getFullYear();
  const month = `${date.getMonth() + 1}`.padStart(TWO, "0");
  const day = `${date.getDate()}`.padStart(TWO, "0");
  return `${year}-${month}-${day}`;
}

function getDayKeyFromDate(date) {
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) {return "";}
  return toInputDate(date);
}

function toInputTime(minutes) {
  const hours = Math.floor(minutes / MINUTES_PER_HOUR);
  const mins = Math.floor(minutes % MINUTES_PER_HOUR);
  return `${`${hours}`.padStart(TWO, "0")}:${`${mins}`.padStart(TWO, "0")}`;
}

function parseTimeInput(value) {
  const [hours, minutes] = String(value || "").split(":").map((part) => Number(part));
  if (!Number.isFinite(hours) || !Number.isFinite(minutes)) {return null;}
  return hours * MINUTES_PER_HOUR + minutes;
}

function normalizeDuration(value) {
  const duration = parseMinutesInputValue(value);
  if (!Number.isFinite(duration)) {return DEFAULT_DURATION_MIN;}
  return Math.max(MIN_DURATION_MIN, Math.round(duration));
}

function syncCalendarCreateDurationHelper() { formatMinutesInputValue(domRefs.calendarCreateDuration); }

function toValidDate(value) {
  const date = value instanceof Date ? value : new Date(value || "");
  if (Number.isNaN(date.getTime())) {return null;}
  return date;
}

function resolveExternalEventRange(event) {
  const start = toValidDate(event?.start);
  const end = toValidDate(event?.end);
  if (!start || !end || end <= start) {return null;}
  return { start, end };
}

function resolveExternalEventIdentity(event) {
  const eventId = event?.id || "";
  const calendarId = event?.calendarId || "";
  if (!eventId || !calendarId) {return null;}
  return { eventId, calendarId };
}

function sanitizeExternalEditTitle(value) {
  const title = String(value || "");
  return title.replace(UID_PATTERN, "").replace(URL_PATTERN, "").trim();
}

function resolveEditModalDefaults(event) {
  if (!event) {return null;}
  const range = resolveExternalEventRange(event);
  if (!range) {return null;}
  const identity = resolveExternalEventIdentity(event);
  if (!identity) {return null;}
  const { start, end } = range;
  const dayKey = getDayKeyFromDate(start);
  if (!dayKey) {return null;}
  const startMinutes = start.getHours() * MINUTES_PER_HOUR + start.getMinutes();
  const durationMinutes = normalizeDuration((end.getTime() - start.getTime()) / MS_PER_MINUTE);
  return {
    ...identity,
    title: sanitizeExternalEditTitle(event.title),
    dayKey,
    startMinutes,
    durationMinutes,
    transparency: event.isBlocking === false
      ? GOOGLE_CALENDAR_TRANSPARENCY_FREE
      : GOOGLE_CALENDAR_TRANSPARENCY_BUSY
  };
}

function setCalendarCreateAvailability(value = GOOGLE_CALENDAR_TRANSPARENCY_BUSY) {
  if (!domRefs.calendarCreateAvailabilitySelect) {return;}
  domRefs.calendarCreateAvailabilitySelect.value =
    value === GOOGLE_CALENDAR_TRANSPARENCY_FREE
      ? GOOGLE_CALENDAR_TRANSPARENCY_FREE
      : GOOGLE_CALENDAR_TRANSPARENCY_BUSY;
}

function setCalendarSelectDisabled(disabled) {
  if (!domRefs.calendarCreateCalendarSelect) {return;}
  domRefs.calendarCreateCalendarSelect.disabled = Boolean(disabled);
}

function getActiveCalendarId() {
  if (editExternalEventMeta?.calendarId) {
    return editExternalEventMeta.calendarId;
  }
  return domRefs.calendarCreateCalendarSelect?.value || "";
}

function getCalendarGrid() { return domRefs.calendarGrid || document.getElementById("calendar-grid"); }

function resolveDefaultCalendarId(calendars) {
  const selection = Array.isArray(state.settingsCache.googleCalendarIds)
    ? state.settingsCache.googleCalendarIds
    : [];
  const preferred = state.settingsCache.defaultGoogleCalendarId || "";
  if (preferred && selection.includes(preferred)) {
    return preferred;
  }
  if (selection.length) {
    return selection[0];
  }
  const primary = (calendars || []).find((entry) => entry.primary);
  return primary?.id || calendars?.[0]?.id || "";
}

async function requestCalendarList() {
  const runtime = getRuntime();
  if (!runtime?.sendMessage) {return [];}
  return new Promise((resolve) => {
    runtime.sendMessage({ type: "calendar-list" }, (resp) => {
      if (runtime.lastError || !resp?.ok) {
        resolve([]);
        return;
      }
      resolve(resp.calendars || []);
    });
  });
}

function setCalendarOptions(select, calendars, selectedId, optionsConfig = {}) {
  if (!select) {return;}
  select.innerHTML = "";
  const options = Array.isArray(calendars) ? [...calendars] : [];
  const shouldAddSelected = optionsConfig.includeMissingSelected && selectedId && !options.some((entry) => entry?.id === selectedId);
  if (shouldAddSelected) {
    options.push({ id: selectedId, summary: selectedId });
  }
  if (!options.length) {
    const option = document.createElement("option");
    option.value = "";
    option.textContent = "No calendars available";
    option.setAttribute("data-test-skedpal", "calendar-create-calendar-option-empty");
    select.appendChild(option);
    select.value = "";
    return;
  }
  options.forEach((entry) => {
    const option = document.createElement("option");
    option.value = entry.id || "";
    option.textContent = entry.summary || entry.id || "Untitled calendar"; option.setAttribute("data-test-skedpal", "calendar-create-calendar-option");
    select.appendChild(option);
  });
  select.value = selectedId || options[0]?.id || "";
}

function seedEditCalendarSelection(select, calendarId) { const existing = Array.from(select?.children || []).find((option) => option.value === calendarId); setCalendarOptions(select, [{ id: calendarId, summary: existing?.textContent || calendarId }], calendarId); }

function clearDraftBlock() {
  if (!draftBlock) {return;}
  draftBlock.remove?.();
  draftBlock = null;
  draftDayKey = "";
}

function resolveDraftAnchor() { return draftBlock?.getBoundingClientRect ? draftBlock : null; }

function scheduleCalendarCreatePosition(anchorEl = null) {
  scheduleCalendarEventModalPosition(
    domRefs.calendarCreateModal,
    anchorEl || activeCalendarCreateAnchor || resolveDraftAnchor(),
    CALENDAR_CREATE_PANEL_SELECTOR
  );
}

function suppressCalendarCreateOutsideClickOnce() {
  ignoreCalendarCreateOutsideClick = true;
  if (calendarCreateOutsideClickTimer) {
    globalThis.clearTimeout?.(calendarCreateOutsideClickTimer);
  }
  const release = globalThis.setTimeout || ((callback) => callback());
  calendarCreateOutsideClickTimer = release(() => {
    ignoreCalendarCreateOutsideClick = false;
    calendarCreateOutsideClickTimer = 0;
  }, 0);
}

function buildCreateAnchor(dayCol, pointerX, pointerY) {
  const rect = dayCol?.getBoundingClientRect?.();
  if (!rect) {return null;}
  const horizontalInset = 12;
  const verticalInset = 12;
  const left = Number.isFinite(pointerX)
    ? Math.min(Math.max(pointerX, rect.left + horizontalInset), rect.right - horizontalInset)
    : rect.right - horizontalInset;
  const top = Number.isFinite(pointerY)
    ? Math.min(Math.max(pointerY, rect.top + verticalInset), rect.bottom - verticalInset)
    : rect.top + verticalInset;
  return {
    getBoundingClientRect: () => ({
      left,
      right: left + 1,
      top,
      bottom: top + 1,
      width: 1, height: 1
    })
  };
}

function buildDraftBlock(dayCol, startMinutes, durationMinutes) {
  const block = document.createElement("div");
  block.className = "calendar-event calendar-event--draft";
  block.setAttribute("data-test-skedpal", "calendar-event-draft");
  block.dataset.eventSource = "external";
  block.dataset.eventExternalId = "";
  block.dataset.eventCalendarId = "";
  block.style.top = `${(startMinutes / MINUTES_PER_HOUR) * HOUR_HEIGHT}px`;
  block.style.height = `${Math.max(TWENTY, (durationMinutes / MINUTES_PER_HOUR) * HOUR_HEIGHT)}px`;
  block.style.left = "8px";
  block.style.right = "8px";
  const title = document.createElement("div");
  title.className = "calendar-event-title";
  title.textContent = "(No title)";
  title.setAttribute("data-test-skedpal", "calendar-event-draft-title");
  const time = document.createElement("div");
  time.className = "calendar-event-time";
  time.setAttribute("data-test-skedpal", "calendar-event-draft-time");
  const start = getDateFromDayKey(dayCol.dataset.day);
  if (start) {
    start.setMinutes(startMinutes, 0, 0);
    const end = new Date(start.getTime() + durationMinutes * MS_PER_MINUTE);
    time.textContent = formatEventTimeRange(start, end);
  }
  block.appendChild(title);
  block.appendChild(time);
  return block;
}

function renderDraftBlock(options) {
  const grid = getCalendarGrid();
  if (!grid) {return;}
  const dayCol = grid.querySelector?.(`.calendar-day-col[data-day="${options.dayKey}"]`);
  if (!dayCol) {return;}
  clearDraftBlock();
  draftDayKey = options.dayKey;
  draftBlock = buildDraftBlock(
    dayCol,
    options.startMinutes,
    options.durationMinutes
  );
  dayCol.appendChild(draftBlock);
}

function updateDraftFromInputs() {
  if (!draftBlock) {return;}
  const dateValue = domRefs.calendarCreateDate?.value || "";
  const timeValue = domRefs.calendarCreateTime?.value || "";
  const durationValue = domRefs.calendarCreateDuration?.value || "";
  const dayKey = dateValue || draftDayKey;
  const minutes = parseTimeInput(timeValue);
  const durationMinutes = normalizeDuration(durationValue);
  if (!dayKey || !Number.isFinite(minutes)) {return;}
  const startMinutes = clampMinutes(
    minutes,
    0,
    HOURS_PER_DAY * MINUTES_PER_HOUR - MIN_DURATION_MIN
  );
  renderDraftBlock({ dayKey, startMinutes, durationMinutes });
  scheduleCalendarCreatePosition(resolveDraftAnchor());
}

function applyModalDefaults(options) {
  const { calendarCreateDate, calendarCreateTime, calendarCreateDuration } = domRefs;
  const date = getDateFromDayKey(options.dayKey);
  if (date && calendarCreateDate) {
    calendarCreateDate.value = toInputDate(date);
  }
  if (calendarCreateTime) {
    calendarCreateTime.value = toInputTime(options.startMinutes);
  }
  if (calendarCreateDuration) {
    setMinutesInputValue(calendarCreateDuration, DEFAULT_DURATION_MIN);
  }
  setCalendarCreateAvailability(GOOGLE_CALENDAR_TRANSPARENCY_BUSY);
  syncCalendarCreateDurationHelper();
}

export async function openCalendarCreateModal(options) {
  const { calendarCreateModal, calendarCreateTitle, calendarCreateCalendarSelect } = domRefs;
  if (!calendarCreateModal) {return;}
  editExternalEventMeta = null;
  activeCalendarCreateAnchor = options?.anchorEl || null;
  suppressCalendarCreateOutsideClickOnce();
  setCalendarCreateMode(domRefs, "create");
  setCalendarSelectDisabled(false);
  setCalendarGuestsFieldVisible(domRefs.calendarCreateGuestsField, false);
  clearCalendarGuestsInput(domRefs.calendarCreateGuests);
  clearCalendarVideoLinkInput(domRefs.calendarCreateVideoLink);
  clearCalendarDescriptionInput(domRefs);
  applyModalDefaults(options);
  if (calendarCreateTitle) {
    calendarCreateTitle.value = "";
  }
  renderDraftBlock({
    dayKey: options.dayKey,
    startMinutes: options.startMinutes,
    durationMinutes: DEFAULT_DURATION_MIN
  });
  calendarCreateModal.classList.remove("hidden");
  scheduleCalendarCreatePosition();
  const calendars = await requestCalendarList();
  const selectedId = resolveDefaultCalendarId(calendars);
  setCalendarOptions(calendarCreateCalendarSelect, calendars, selectedId);
  setTimeout(() => {
    calendarCreateTitle?.focus?.();
  }, FIFTY);
}

export async function openCalendarEditModal(event, anchorEl = null) {
  const { calendarCreateModal, calendarCreateTitle, calendarCreateCalendarSelect } = domRefs;
  if (!calendarCreateModal || !event) {return false;}
  const defaults = resolveEditModalDefaults(event);
  if (!defaults) {return false;}
  clearDraftBlock();
  activeCalendarCreateAnchor = anchorEl;
  suppressCalendarCreateOutsideClickOnce();
  editExternalEventMeta = {
    eventId: defaults.eventId,
    calendarId: defaults.calendarId
  };
  setCalendarCreateMode(domRefs, "edit");
  seedEditCalendarSelection(calendarCreateCalendarSelect, defaults.calendarId);
  setCalendarSelectDisabled(true);
  setCalendarGuestsFieldVisible(domRefs.calendarCreateGuestsField, true);
  fillCalendarEventGuestsInput(domRefs.calendarCreateGuests, event);
  fillCalendarDescriptionInput(domRefs, event);
  fillCalendarVideoLinkInput(domRefs.calendarCreateVideoLink, event);
  if (domRefs.calendarCreateVideoLink) {
    domRefs.calendarCreateVideoLink.dataset.originalDescription =
      domRefs.calendarCreateDescription?.value || event.description || "";
  }
  applyModalDefaults({
    dayKey: defaults.dayKey,
    startMinutes: defaults.startMinutes
  });
  if (domRefs.calendarCreateDuration) {
    setMinutesInputValue(domRefs.calendarCreateDuration, defaults.durationMinutes);
  }
  setCalendarCreateAvailability(defaults.transparency);
  syncCalendarCreateDurationHelper();
  if (calendarCreateTitle) {
    calendarCreateTitle.value = defaults.title;
  }
  calendarCreateModal.classList.remove("hidden");
  scheduleCalendarCreatePosition();
  await loadEditCalendarOptions(calendarCreateCalendarSelect, defaults.calendarId);
  setTimeout(() => {
    calendarCreateTitle?.focus?.();
  }, FIFTY);
  return true;
}

async function loadEditCalendarOptions(select, calendarId) {
  const calendars = await requestCalendarList();
  setCalendarOptions(select, calendars, calendarId, { includeMissingSelected: true });
  if (!select) {return;}
  select.value = calendarId || select.value;
}

function closeCalendarCreateModal() {
  const { calendarCreateModal } = domRefs;
  editExternalEventMeta = null;
  activeCalendarCreateAnchor = null;
  ignoreCalendarCreateOutsideClick = false;
  setCalendarCreateMode(domRefs, "create");
  if (calendarCreateOutsideClickTimer) {
    globalThis.clearTimeout?.(calendarCreateOutsideClickTimer);
    calendarCreateOutsideClickTimer = 0;
  }
  setCalendarSelectDisabled(false);
  setCalendarGuestsFieldVisible(domRefs.calendarCreateGuestsField, false);
  clearCalendarGuestsInput(domRefs.calendarCreateGuests);
  clearCalendarVideoLinkInput(domRefs.calendarCreateVideoLink);
  clearCalendarDescriptionInput(domRefs);
  if (!calendarCreateModal) {return;}
  calendarCreateModal.classList.add("hidden");
  resetCalendarModalPosition(calendarCreateModal, CALENDAR_CREATE_PANEL_SELECTOR);
  clearDraftBlock();
}

function handleCalendarCreateOverlayClick(event) {
  if (event.target === domRefs.calendarCreateModal) {
    closeCalendarCreateModal();
  }
}

function isCalendarCreateModalOpen() {
  const { calendarCreateModal } = domRefs;
  return Boolean(calendarCreateModal && !calendarCreateModal.classList.contains("hidden"));
}

function isCalendarCreatePanelNode(node) { return node?.dataset?.testSkedpal === "calendar-create-panel"; }

function isClickInsideCreatePanel(event) {
  const path = typeof event?.composedPath === "function" ? event.composedPath() : [];
  if (path.some(isCalendarCreatePanelNode)) {return true;}
  return Boolean(event?.target?.closest?.('[data-test-skedpal="calendar-create-panel"]'));
}

function handleCalendarCreateOutsideClick(event) {
  if (!isCalendarCreateModalOpen()) {return;}
  if (ignoreCalendarCreateOutsideClick) {return;}
  if (isClickInsideCreatePanel(event)) {return;}
  closeCalendarCreateModal();
}

function buildCreatePayload() {
  return buildCalendarCreatePayload({
    calendarId: getActiveCalendarId(),
    domRefs,
    msPerMinute: MS_PER_MINUTE,
    normalizeDuration,
    parseTimeInput
  });
}

function applyOptimisticCreatedEvent(payload) {
  const optimisticEvent = buildOptimisticCreatedCalendarEvent(payload);
  state.calendarExternalEvents = appendCreatedCalendarEvent(
    state.calendarExternalEvents,
    optimisticEvent
  );
  return optimisticEvent;
}

function replaceOptimisticCreatedEvent(optimisticEvent, created) {
  state.calendarExternalEvents = replaceOptimisticCreatedCalendarEvent(
    state.calendarExternalEvents,
    optimisticEvent.id,
    created
  );
}

function removeOptimisticCreatedEvent(optimisticEvent) {
  state.calendarExternalEvents = removeOptimisticCreatedCalendarEvent(
    state.calendarExternalEvents,
    optimisticEvent.id
  );
}

async function handleCalendarCreateSubmit(event) {
  event.preventDefault();
  const payload = buildCreatePayload();
  if (payload.error) {
    showNotificationBanner(payload.error);
    return;
  }
  const isEditMode = Boolean(editExternalEventMeta?.eventId && editExternalEventMeta?.calendarId);
  if (isEditMode) {
    applyOptimisticUpdatePayload({
      ...payload,
      eventId: editExternalEventMeta.eventId
    }, {
      runtime: getRuntime(),
      submitUpdatePayload: (updatePayload) => submitUpdatePayload(getRuntime(), updatePayload),
      renderCalendar: calendarRenderHandler,
      closeModal: closeCalendarCreateModal
    });
    return;
  }
  const optimisticEvent = applyOptimisticCreatedEvent(payload);
  markExternalEventsCacheDirty();
  calendarRenderHandler?.();
  closeCalendarCreateModal();
  showNotificationBanner("Creating...");
  try {
    const created = await submitCreatePayload(getRuntime(), payload);
    replaceOptimisticCreatedEvent(optimisticEvent, created);
    markExternalEventsCacheDirty();
    await syncExternalEventsCache(state.calendarExternalEvents);
    calendarRenderHandler?.();
    showNotificationBanner("Event created.", {
      autoHideMs: TWO_THOUSAND_FIVE_HUNDRED
    });
  } catch (error) {
    console.warn("Create failed.", error);
    removeOptimisticCreatedEvent(optimisticEvent);
    markExternalEventsCacheDirty();
    await syncExternalEventsCache(state.calendarExternalEvents);
    calendarRenderHandler?.();
    showNotificationBanner(error?.userMessage || "Create failed.", {
      autoHideMs: THREE_THOUSAND_FIVE_HUNDRED
    });
  }
}

export function openCalendarCreateFromClick(event) {
  if (isCalendarEventModalOpen()) {
    closeCalendarEventModal();
  }
  if (isCalendarCreateModalOpen()) {
    closeCalendarCreateModal();
  }
  const dayCol = event.target?.closest?.(".calendar-day-col");
  if (!dayCol || !dayCol.dataset.day) {return false;}
  const rect = dayCol.getBoundingClientRect?.();
  if (!rect) {return false;}
  const y = clampMinutes(event.clientY - rect.top, 0, rect.height);
  const pointerMinutes = (y / rect.height) * HOURS_PER_DAY * MINUTES_PER_HOUR;
  const rounded =
    Math.floor(pointerMinutes / CALENDAR_CREATE_CLICK_STEP_MINUTES) *
    CALENDAR_CREATE_CLICK_STEP_MINUTES;
  const minutes = clampMinutes(
    rounded,
    0,
    HOURS_PER_DAY * MINUTES_PER_HOUR - CALENDAR_CREATE_CLICK_STEP_MINUTES
  );
  openCalendarCreateModal({
    dayKey: dayCol.dataset.day,
    startMinutes: minutes,
    anchorEl: buildCreateAnchor(dayCol, event.clientX, event.clientY)
  });
  return true;
}

export function initCalendarCreateModal(options = {}) {
  if (options.onRender) {
    calendarRenderHandler = options.onRender;
  }
  const {
    calendarCreateModal,
    calendarCreateForm,
    calendarCreateCloseButtons,
    calendarCreateDate,
    calendarCreateTime
  } = domRefs;
  if (!calendarCreateModal || !calendarCreateForm) {return;}
  if (calendarCreateModal.dataset.modalReady === "true") {return;}
  calendarCreateModal.dataset.modalReady = "true";
  calendarCreateModal.addEventListener("click", handleCalendarCreateOverlayClick);
  calendarCreateForm.addEventListener("submit", handleCalendarCreateSubmit);
  calendarCreateDate?.addEventListener("change", updateDraftFromInputs);
  calendarCreateTime?.addEventListener("change", updateDraftFromInputs);
  const cleanupDurationControls = setupMinutesFieldControls({
    input: domRefs.calendarCreateDuration,
    increaseBtn: domRefs.calendarCreateDurationIncreaseBtn,
    decreaseBtn: domRefs.calendarCreateDurationDecreaseBtn,
    onChange: updateDraftFromInputs
  });
  const cleanupGuestPicker = setupCalendarGuestPicker(domRefs);
  const cleanupDescriptionLinks = setupCalendarDescriptionLinks(domRefs);
  calendarCreateCloseButtons.forEach((btn) => {
    btn.addEventListener("click", closeCalendarCreateModal);
  });
  document.addEventListener("click", handleCalendarCreateOutsideClick);
  calendarCreateCleanup = () => {
    calendarCreateModal.removeEventListener("click", handleCalendarCreateOverlayClick);
    calendarCreateForm.removeEventListener("submit", handleCalendarCreateSubmit);
    calendarCreateDate?.removeEventListener("change", updateDraftFromInputs);
    calendarCreateTime?.removeEventListener("change", updateDraftFromInputs);
    cleanupDurationControls();
    cleanupGuestPicker();
    cleanupDescriptionLinks();
    calendarCreateCloseButtons.forEach((btn) => {
      btn.removeEventListener("click", closeCalendarCreateModal);
    });
    document.removeEventListener("click", handleCalendarCreateOutsideClick);
    calendarCreateModal.dataset.modalReady = "false";
  };
  const cleanupKeyboardShortcuts = initModalKeyboardShortcuts([
    {
      getModal: () => domRefs.calendarCreateModal,
      onClose: closeCalendarCreateModal,
      shortcuts: [
        {
          key: "Enter",
          commandKey: true,
          allowInInput: true,
          run: () => triggerModalFormSubmit(domRefs.calendarCreateForm)
        }
      ]
    }
  ]);
  const cleanupExisting = calendarCreateCleanup;
  calendarCreateCleanup = () => {
    cleanupKeyboardShortcuts();
    cleanupExisting?.();
  };
}

export function cleanupCalendarCreateModal() {
  if (!calendarCreateCleanup) {return;}
  calendarCreateCleanup();
  calendarCreateCleanup = null;
}
