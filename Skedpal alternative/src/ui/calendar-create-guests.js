import {
  sendExternalAddGuestsRequest,
  sendExternalSetGuestsRequest
} from "./calendar-external-events.js";
import { state } from "./state/page-state.js";
import { saveSettings } from "../data/db.js";

const EMAIL_SPLIT_PATTERN = /[\s,;]+/;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const GUEST_PICKER_CLOSE_DELAY_MS = 120;
const LAST_GUEST_OFFSET = 1;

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

function createGuestChip(email) {
  const chip = document.createElement("span");
  chip.className = "calendar-guest-picker__chip";
  chip.setAttribute("data-test-skedpal", "calendar-create-guest-chip");
  chip.textContent = email;
  const remove = document.createElement("button");
  remove.type = "button";
  remove.className = "calendar-guest-picker__remove";
  remove.dataset.guestEmail = email;
  remove.setAttribute("aria-label", `Remove ${email}`);
  remove.setAttribute("data-test-skedpal", "calendar-create-guest-remove");
  remove.textContent = "x";
  chip.appendChild(remove);
  return chip;
}

function createGuestMenuOption(email, query) {
  const option = document.createElement("button");
  option.type = "button";
  option.className = "calendar-guest-picker__option";
  option.dataset.guestEmail = email;
  option.setAttribute("role", "option");
  option.setAttribute("data-test-skedpal", "calendar-create-guests-option");
  option.textContent = query && email === query ? `Add ${email}` : email;
  return option;
}

function removeLastGuestEmail(input) {
  const emails = normalizeGuestEmails(input.value);
  setGuestEmails(input, emails.slice(0, Math.max(0, emails.length - LAST_GUEST_OFFSET)));
}

export function syncCalendarGuestPicker(domRefs) {
  const input = domRefs?.calendarCreateGuests;
  const chips = domRefs?.calendarCreateGuestsChips;
  const menu = domRefs?.calendarCreateGuestsMenu;
  const entry = domRefs?.calendarCreateGuestsEntry;
  if (!input || !chips || !menu || !entry) {return;}
  const selectedEmails = normalizeGuestEmails(input.value);
  const query = entry.value || "";
  const menuItems = buildGuestMenuItems(query, selectedEmails);
  chips.innerHTML = "";
  selectedEmails.forEach((email) => chips.appendChild(createGuestChip(email)));
  menu.innerHTML = "";
  menuItems.forEach((email) => menu.appendChild(createGuestMenuOption(email, normalizeGuestEmails(query)[0] || "")));
  const shouldShowMenu = Boolean(menuItems.length && document.activeElement === entry);
  menu.classList.toggle("hidden", !shouldShowMenu);
  entry.setAttribute("aria-expanded", shouldShowMenu ? "true" : "false");
}

export function setupCalendarGuestPicker(domRefs) {
  const input = domRefs?.calendarCreateGuests;
  const entry = domRefs?.calendarCreateGuestsEntry;
  const menu = domRefs?.calendarCreateGuestsMenu;
  const chips = domRefs?.calendarCreateGuestsChips;
  if (!input || !entry || !menu || !chips) {return () => {};}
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
    syncCalendarGuestPicker(domRefs);
  }

  function closeMenu() { menu.classList.add("hidden"); entry.setAttribute("aria-expanded", "false"); }

  function onEntryInput() { syncCalendarGuestPicker(domRefs); }

  function onEntryFocus() {
    clearCloseTimer();
    syncCalendarGuestPicker(domRefs);
  }

  function onEntryBlur() {
    clearCloseTimer();
    const timeout = globalThis.setTimeout || ((callback) => callback());
    closeTimer = timeout(closeMenu, GUEST_PICKER_CLOSE_DELAY_MS);
  }

  function onEntryKeydown(event) {
    if (event.key === "Enter" || event.key === "," || event.key === ";") {
      event.preventDefault();
      addGuestEmail(entry.value);
    } else if (event.key === "Backspace" && !entry.value) {
      removeLastGuestEmail(input);
    } else if (event.key === "Escape") {
      closeMenu();
    }
  }

  function onMenuMouseDown(event) { event.preventDefault(); }

  function onMenuClick(event) {
    const option = event.target?.closest?.("[data-guest-email]");
    if (!option?.dataset?.guestEmail) {return;}
    addGuestEmail(option.dataset.guestEmail);
    entry.focus?.();
  }

  function onChipsClick(event) {
    const remove = event.target?.closest?.("[data-guest-email]");
    if (!remove?.dataset?.guestEmail) {return;}
    const emailToRemove = remove.dataset.guestEmail;
    setGuestEmails(
      input,
      normalizeGuestEmails(input.value).filter((email) => email !== emailToRemove)
    );
    entry.focus?.();
  }
  input._guestPickerSync = () => syncCalendarGuestPicker(domRefs);
  entry.addEventListener("input", onEntryInput);
  entry.addEventListener("focus", onEntryFocus);
  entry.addEventListener("blur", onEntryBlur);
  entry.addEventListener("keydown", onEntryKeydown);
  menu.addEventListener("mousedown", onMenuMouseDown);
  menu.addEventListener("click", onMenuClick);
  chips.addEventListener("click", onChipsClick);
  syncCalendarGuestPicker(domRefs);

  return function cleanupGuestPicker() {
    clearCloseTimer();
    entry.removeEventListener("input", onEntryInput);
    entry.removeEventListener("focus", onEntryFocus);
    entry.removeEventListener("blur", onEntryBlur);
    entry.removeEventListener("keydown", onEntryKeydown);
    menu.removeEventListener("mousedown", onMenuMouseDown);
    menu.removeEventListener("click", onMenuClick);
    chips.removeEventListener("click", onChipsClick);
    delete input._guestPickerSync;
  };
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
