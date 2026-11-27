import {
  sendExternalAddGuestsRequest,
  sendExternalSetGuestsRequest
} from "./calendar-external-events.js";
import { state } from "./state/page-state.js";
import { saveSettings } from "../data/db.js";
import { setDropdownOpen, setupAnchoredDropdown } from "./dropdown-menu.js";

const EMAIL_SPLIT_PATTERN = /[\s,;]+/;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const GUEST_PICKER_CLOSE_DELAY_MS = 120;
const LAST_GUEST_OFFSET = 1;
const GUEST_PICKER_SELECTOR = ".calendar-guest-picker";
const GUEST_REMOVE_SELECTOR = ".calendar-guest-picker__remove";
const CALENDAR_GUEST_PICKER_CONFIG = Object.freeze({
  inputKey: "calendarCreateGuests",
  entryKey: "calendarCreateGuestsEntry",
  menuKey: "calendarCreateGuestsMenu",
  chipsKey: "calendarCreateGuestsChips",
  chipTestId: "calendar-create-guest-chip",
  labelTestId: "calendar-create-guest-chip-label",
  removeTestId: "calendar-create-guest-remove",
  optionTestId: "calendar-create-guests-option",
  optionClassName: "calendar-guest-picker__option"
});
const TASK_GUEST_PICKER_CONFIG = Object.freeze({
  inputKey: "taskGuestsInput",
  entryKey: "taskGuestsEntry",
  menuKey: "taskGuestsMenu",
  chipsKey: "taskGuestsChips",
  chipTestId: "task-guest-chip",
  labelTestId: "task-guest-chip-label",
  removeTestId: "task-guest-remove",
  optionTestId: "task-guests-option",
  optionClassName: "calendar-guest-picker__option priority-dropdown__option task-custom-select__option"
});
const SUBSECTION_GUEST_PICKER_CONFIG = Object.freeze({
  inputKey: "subsectionTaskGuestsInput",
  entryKey: "subsectionTaskGuestsEntry",
  menuKey: "subsectionTaskGuestsMenu",
  chipsKey: "subsectionTaskGuestsChips",
  chipTestId: "subsection-task-guest-chip",
  labelTestId: "subsection-task-guest-chip-label",
  removeTestId: "subsection-task-guest-remove",
  optionTestId: "subsection-task-guests-option",
  optionClassName: TASK_GUEST_PICKER_CONFIG.optionClassName
});

export function setCalendarGuestsFieldVisible(field, visible) {
  if (!field) {return;}
  field.classList.toggle("hidden", !visible);
  field.hidden = !visible;
  if (field.style) {
    field.style.display = visible ? "" : "none";
  }
}

export function clearCalendarGuestsInput(input) {
  if (input) {
    input.value = "";
    input._guestPickerSync?.();
  }
}

export function getSavedGuestEmailValue(settings = state.settingsCache) {
  return normalizeGuestEmails(settings?.lastCalendarGuestEmails || []).join(", ");
}

export function fillCalendarGuestsInput(input, settings = state.settingsCache) {
  if (input) {
    input.value = getSavedGuestEmailValue(settings);
    input._guestPickerSync?.();
  }
}

export function fillCalendarEventGuestsInput(input, event) {
  if (!input) {return;}
  const attendees = Array.isArray(event?.attendees) ? event.attendees : [];
  input.value = normalizeGuestEmails(attendees.map((attendee) => attendee?.email || "")).join(", ");
  input._guestPickerSync?.();
}

export function fillTaskGuestsInput(input, task) {
  if (!input) {return;}
  input.value = normalizeGuestEmails(task?.guestEmails || []).join(", ");
  input._guestPickerSync?.();
}

export function fillSubsectionGuestsInput(input, template) {
  fillTaskGuestsInput(input, template);
}

export function normalizeGuestEmails(value) {
  return [...new Set(
    String(value || "")
      .split(EMAIL_SPLIT_PATTERN)
      .map((email) => email.trim().toLowerCase())
      .filter(Boolean)
  )];
}

export function buildGuestEmailResult(value) {
  const guestEmails = normalizeGuestEmails(value);
  const invalid = guestEmails.find((email) => !EMAIL_PATTERN.test(email)) || "";
  return invalid
    ? { error: "Enter a valid guest email.", guestEmails: [] }
    : { error: "", guestEmails };
}

function setGuestEmails(input, emails) {
  if (!input) {return;}
  input.value = normalizeGuestEmails(emails).join(", ");
  input._guestPickerSync?.();
}

function getGuestEmailSuggestions(query, selectedEmails, settings = state.settingsCache) {
  const selected = new Set(selectedEmails);
  const normalizedQuery = String(query || "").trim().toLowerCase();
  return normalizeGuestEmails(settings?.lastCalendarGuestEmails || [])
    .filter((email) => !selected.has(email))
    .filter((email) => !normalizedQuery || email.includes(normalizedQuery));
}

function buildGuestMenuItems(query, selectedEmails, settings = state.settingsCache) {
  const normalizedQuery = normalizeGuestEmails(query)[0] || "";
  const selected = new Set(selectedEmails);
  const suggestions = getGuestEmailSuggestions(normalizedQuery, selected, settings);
  if (normalizedQuery && !selected.has(normalizedQuery) && EMAIL_PATTERN.test(normalizedQuery)) {
    return [normalizedQuery, ...suggestions.filter((email) => email !== normalizedQuery)];
  }
  return suggestions;
}

function createGuestChip(email, config = CALENDAR_GUEST_PICKER_CONFIG) {
  const chip = document.createElement("span");
  chip.className = "calendar-guest-picker__chip";
  chip.setAttribute("data-test-skedpal", config.chipTestId);
  const label = document.createElement("span");
  label.className = "calendar-guest-picker__chip-label";
  label.setAttribute("data-test-skedpal", config.labelTestId);
  label.textContent = email;
  label.title = email;
  const remove = document.createElement("button");
  remove.type = "button";
  remove.className = "calendar-guest-picker__remove";
  remove.dataset.guestEmail = email;
  remove.setAttribute("aria-label", `Remove ${email}`);
  remove.setAttribute("data-test-skedpal", config.removeTestId);
  remove.textContent = "x";
  chip.appendChild(label);
  chip.appendChild(remove);
  return chip;
}

function createGuestMenuOption(email, query, config = CALENDAR_GUEST_PICKER_CONFIG) {
  const option = document.createElement("button");
  option.type = "button";
  option.className = config.optionClassName || CALENDAR_GUEST_PICKER_CONFIG.optionClassName;
  option.dataset.guestEmail = email;
  option.setAttribute("role", "option");
  option.setAttribute("data-test-skedpal", config.optionTestId);
  option.textContent = query && email === query ? `Add ${email}` : email;
  return option;
}

function removeLastGuestEmail(input) {
  const emails = normalizeGuestEmails(input.value);
  setGuestEmails(input, emails.slice(0, Math.max(0, emails.length - LAST_GUEST_OFFSET)));
}

function focusGuestEntryFromShellClick(event, entry) {
  const target = event.target;
  if (target === entry || target?.closest?.(GUEST_REMOVE_SELECTOR) || target?.closest?.(".calendar-guest-picker__menu")) {
    return false;
  }
  event.preventDefault?.();
  entry.focus?.();
  return true;
}

function getGuestPickerRefs(domRefs, config) {
  const entry = domRefs?.[config.entryKey];
  const chips = domRefs?.[config.chipsKey];
  return {
    input: domRefs?.[config.inputKey],
    entry,
    menu: domRefs?.[config.menuKey],
    chips,
    picker: entry?.closest?.(GUEST_PICKER_SELECTOR) || chips?.parentElement || null
  };
}

function syncGuestPicker(domRefs, config = CALENDAR_GUEST_PICKER_CONFIG) {
  const { input, chips, menu, entry } = getGuestPickerRefs(domRefs, config);
  if (!input || !chips || !menu || !entry) {return;}
  const selectedEmails = normalizeGuestEmails(input.value);
  const query = entry.value || "";
  const menuItems = buildGuestMenuItems(query, selectedEmails);
  chips.innerHTML = "";
  selectedEmails.forEach((email) => chips.appendChild(createGuestChip(email, config)));
  menu.innerHTML = "";
  menuItems.forEach((email) => menu.appendChild(
    createGuestMenuOption(email, normalizeGuestEmails(query)[0] || "", config)
  ));
  const shouldShowMenu = Boolean(menuItems.length && document.activeElement === entry);
  setDropdownOpen(menu, entry, shouldShowMenu);
}

export function syncCalendarGuestPicker(domRefs) {
  syncGuestPicker(domRefs, CALENDAR_GUEST_PICKER_CONFIG);
}

export function syncTaskGuestPicker(domRefs) {
  syncGuestPicker(domRefs, TASK_GUEST_PICKER_CONFIG);
}

export function syncSubsectionGuestPicker(domRefs) {
  syncGuestPicker(domRefs, SUBSECTION_GUEST_PICKER_CONFIG);
}

function handleGuestEntryKeydown(event, { input, entry, addGuestEmail, closeMenu }) {
  if (["Enter", ",", ";"].includes(event.key)) {
    event.preventDefault();
    addGuestEmail(entry.value);
  } else if (event.key === "Backspace" && !entry.value) {
    removeLastGuestEmail(input);
  } else if (event.key === "Escape") {
    if (entry.getAttribute?.("aria-expanded") === "true") {
      event.preventDefault?.();
      event.stopPropagation?.();
    }
    closeMenu();
  }
}

function setupGuestPicker(domRefs, config = CALENDAR_GUEST_PICKER_CONFIG) {
  const { input, entry, menu, chips, picker } = getGuestPickerRefs(domRefs, config);
  if (!input || !entry || !menu || !chips) {return () => {};}
  const cleanupPopover = setupAnchoredDropdown(menu);
  let closeTimer = 0;

  function clearCloseTimer() {
    if (!closeTimer) {return;}
    globalThis.clearTimeout?.(closeTimer);
    closeTimer = 0;
  }

  function addGuestEmail(email) {
    const next = normalizeGuestEmails([...normalizeGuestEmails(input.value), email]);
    setGuestEmails(input, next);
    entry.value = "";
    syncGuestPicker(domRefs, config);
  }

  function closeMenu() { setDropdownOpen(menu, entry, false); }

  function onEntryInput() { syncGuestPicker(domRefs, config); }

  function onEntryFocus() {
    clearCloseTimer();
    syncGuestPicker(domRefs, config);
  }

  function onEntryBlur() {
    clearCloseTimer();
    const timeout = globalThis.setTimeout || ((callback) => callback());
    closeTimer = timeout(closeMenu, GUEST_PICKER_CLOSE_DELAY_MS);
  }

  function onEntryKeydown(event) {
    handleGuestEntryKeydown(event, { input, entry, addGuestEmail, closeMenu });
  }

  function onMenuMouseDown(event) { event.preventDefault(); }

  function onPickerMouseDown(event) { focusGuestEntryFromShellClick(event, entry); }

  function onPickerClick(event) { if (focusGuestEntryFromShellClick(event, entry)) { event.stopPropagation?.(); } }

  function onMenuClick(event) {
    const option = event.target?.closest?.("[data-guest-email]");
    if (!option?.dataset?.guestEmail) {return;}
    addGuestEmail(option.dataset.guestEmail);
    entry.focus?.();
  }

  function onChipsClick(event) {
    const remove = event.target?.closest?.(GUEST_REMOVE_SELECTOR);
    if (!remove?.dataset?.guestEmail) {return;}
    const emailToRemove = remove.dataset.guestEmail;
    setGuestEmails(
      input,
      normalizeGuestEmails(input.value).filter((email) => email !== emailToRemove)
    );
    entry.focus?.();
  }
  input._guestPickerSync = () => syncGuestPicker(domRefs, config);
  entry.addEventListener("input", onEntryInput);
  entry.addEventListener("focus", onEntryFocus);
  entry.addEventListener("blur", onEntryBlur);
  entry.addEventListener("keydown", onEntryKeydown);
  menu.addEventListener("mousedown", onMenuMouseDown);
  menu.addEventListener("click", onMenuClick);
  chips.addEventListener("click", onChipsClick);
  picker?.addEventListener?.("mousedown", onPickerMouseDown);
  picker?.addEventListener?.("click", onPickerClick);
  syncGuestPicker(domRefs, config);

  return function cleanupGuestPicker() {
    clearCloseTimer();
    closeMenu();
    cleanupPopover();
    entry.removeEventListener("input", onEntryInput);
    entry.removeEventListener("focus", onEntryFocus);
    entry.removeEventListener("blur", onEntryBlur);
    entry.removeEventListener("keydown", onEntryKeydown);
    menu.removeEventListener("mousedown", onMenuMouseDown);
    menu.removeEventListener("click", onMenuClick);
    chips.removeEventListener("click", onChipsClick);
    picker?.removeEventListener?.("mousedown", onPickerMouseDown);
    picker?.removeEventListener?.("click", onPickerClick);
    delete input._guestPickerSync;
  };
}

export function setupCalendarGuestPicker(domRefs) {
  return setupGuestPicker(domRefs, CALENDAR_GUEST_PICKER_CONFIG);
}

export function setupTaskGuestPicker(domRefs) {
  return setupGuestPicker(domRefs, TASK_GUEST_PICKER_CONFIG);
}

export function setupSubsectionGuestPicker(domRefs) {
  return setupGuestPicker(domRefs, SUBSECTION_GUEST_PICKER_CONFIG);
}

export function applyUpdatedEventAttendees(payload, attendees = []) {
  const eventId = payload?.eventId || "";
  const calendarId = payload?.calendarId || "";
  if (!eventId || !calendarId) {return;}
  state.calendarExternalEvents = (state.calendarExternalEvents || []).map((event) => {
    if (event.id !== eventId || event.calendarId !== calendarId) {return event;}
    return { ...event, attendees };
  });
}

export async function rememberGuestEmails(guestEmails = [], saveSettingsFn = saveSettings) {
  const normalized = normalizeGuestEmails(guestEmails);
  if (!normalized.length) {return state.settingsCache;}
  const nextSettings = {
    ...state.settingsCache,
    lastCalendarGuestEmails: normalized
  };
  state.settingsCache = nextSettings;
  state.pendingSettingsSave = saveSettingsFn(nextSettings).catch((error) => {
    console.warn("Failed to save calendar guest emails.", error);
    return nextSettings;
  });
  return state.pendingSettingsSave;
}

export async function submitAddGuestsPayload(runtime, payload) {
  const syncGuestList = Boolean(payload.syncGuestList);
  if (!payload.guestEmails?.length && !syncGuestList) {return [];}
  try {
    const sendGuestsRequest = syncGuestList ? sendExternalSetGuestsRequest : sendExternalAddGuestsRequest;
    const response = await sendGuestsRequest(runtime, {
      calendarId: payload.calendarId,
      eventId: payload.eventId,
      emails: payload.guestEmails
    });
    if (response?.ok) {return response.attendees || [];}
    const error = new Error(response?.error || "Guest update failed.");
    error.userMessage = "Guest update failed.";
    throw error;
  } catch (error) {
    error.userMessage = error.userMessage || "Guest update failed.";
    throw error;
  }
}
