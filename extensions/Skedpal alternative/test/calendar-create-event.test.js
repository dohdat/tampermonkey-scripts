import assert from "assert";
import { beforeEach, describe, it } from "mocha";
import { afterEach } from "mocha";

import { state } from "../src/ui/state/page-state.js";
import { DEFAULT_SETTINGS } from "../src/data/db.js";

class FakeElement {
  constructor(tagName = "div") {
    this.tagName = tagName.toUpperCase();
    this.children = [];
    this.dataset = {};
    this.attributes = {};
    this.className = "";
    this.textContent = "";
    this.value = "";
    this.style = {};
    this._classSet = new Set();
    this.classList = {
      add: (...names) => names.forEach((name) => this._classSet.add(name)),
      remove: (...names) => names.forEach((name) => this._classSet.delete(name)),
      toggle: (name, force) => {
        const shouldAdd = typeof force === "boolean" ? force : !this._classSet.has(name);
        if (shouldAdd) {
          this._classSet.add(name);
        } else {
          this._classSet.delete(name);
        }
      },
      contains: (name) => this._classSet.has(name)
    };
    this._listeners = {};
  }

  appendChild(child) {
    child.parentElement = this;
    this.children.push(child);
    return child;
  }

  insertBefore(child, reference) {
    child.parentElement = this;
    this.children.splice(this.children.indexOf(reference), 0, child);
  }

  replaceChildren(fragment) {
    this.children = [];
    fragment?.children.forEach((child) => this.appendChild(child));
  }

  contains(node) {
    return node === this || this.children.some((child) => child.contains(node));
  }

  remove() {
    if (!this.parentElement) {return;}
    const index = this.parentElement.children.indexOf(this);
    if (index >= 0) {
      this.parentElement.children.splice(index, 1);
    }
    this.parentElement = null;
  }

  setAttribute(name, value) {
    this.attributes[name] = value;
    if (name.startsWith("data-")) {
      const key = name
        .slice(5)
        .replace(/-([a-z])/g, (_, letter) => letter.toUpperCase());
      this.dataset[key] = value;
    }
  }

  getAttribute(name) {
    return this.attributes[name] ?? null;
  }

  focus() {
    this._focused = true;
  }

  addEventListener(type, handler) {
    this._listeners[type] = handler;
  }

  removeEventListener(type) {
    delete this._listeners[type];
  }

  querySelector(selector) {
    const match = selector.match(/\[data-day="([^"]+)"\]/);
    if (match) {
      const dayKey = match[1];
      return this.children.find((child) => child.dataset?.day === dayKey) || null;
    }
    const dataTestMatch = selector.match(/\[data-test-skedpal="([^"]+)"\]/);
    if (dataTestMatch) {
      const value = dataTestMatch[1];
      return this.children.find((child) => child.attributes?.["data-test-skedpal"] === value) || null;
    }
    return null;
  }
}

const elementMap = new Map([
  ["calendar-create-modal", new FakeElement("div")],
  ["calendar-create-panel", new FakeElement("div")],
  ["calendar-create-form", new FakeElement("form")],
  ["calendar-create-title-heading", new FakeElement("h3")],
  ["calendar-create-submit", new FakeElement("button")],
  ["calendar-create-title", new FakeElement("input")],
  ["calendar-create-date", new FakeElement("input")],
  ["calendar-create-time", new FakeElement("input")],
  ["calendar-create-duration", new FakeElement("input")],
  ["calendar-create-calendar", new FakeElement("select")],
  ["calendar-create-availability", new FakeElement("select")],
  ["calendar-create-video-link", new FakeElement("input")],
  ["calendar-create-description", new FakeElement("div")],
  ["calendar-create-guests-field", new FakeElement("label")],
  ["calendar-create-guests", new FakeElement("input")],
  ["calendar-create-guests-entry", new FakeElement("input")],
  ["calendar-create-guests-menu", new FakeElement("div")],
  ["calendar-create-guests-chip-list", new FakeElement("div")],
  ["calendar-event-modal", new FakeElement("div")],
  ["notification-banner", new FakeElement("div")],
  ["notification-message", new FakeElement("div")],
  ["notification-close", new FakeElement("button")],
  ["notification-undo", new FakeElement("button")]
]);

function installDomStubs() {
  global.document = {
    body: new FakeElement("body"),
    createElement: (tagName) => new FakeElement(tagName),
    getElementById: (id) => elementMap.get(id) || null,
    querySelectorAll: () => [],
    addEventListener: () => {},
    removeEventListener: () => {},
    documentElement: { clientWidth: 1280, clientHeight: 800 }
  };
  global.window = {
    innerWidth: 1280,
    innerHeight: 800,
    setTimeout,
    clearTimeout
  };
  global.chrome = {
    runtime: {
      sendMessage: (_message, callback) => {
        callback({
          ok: true,
          calendars: [{ id: "cal-1", summary: "Work", primary: true }]
        });
      }
    }
  };
}

function resetElements() {
  elementMap.forEach((el) => {
    el.children = [];
    el.dataset = {};
    el.attributes = {};
    el.className = "";
    el.textContent = "";
    el.innerHTML = "";
    delete el.innerText;
    delete el.getAnimations;
    el.value = "";
    el.hidden = false;
    el.disabled = false;
    el._listeners = {};
    el._classSet = new Set();
  });
  const createModal = elementMap.get("calendar-create-modal");
  const createPanel = elementMap.get("calendar-create-panel");
  createPanel.setAttribute("data-test-skedpal", "calendar-create-panel");
  createPanel.getBoundingClientRect = () => ({ width: 280, height: 220 });
  createModal.appendChild(createPanel);
  elementMap.get("notification-banner").classList.add("hidden");
}

function flushPromises() {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

describe("calendar create modal", () => {
  let domRefs = null;
  let openCalendarCreateModal = null;
  let originalWarn = null;

  beforeEach(async () => {
    originalWarn = console.warn;
    console.warn = () => {};
    installDomStubs();
    resetElements();
    const constants = await import("../src/ui/constants.js");
    domRefs = constants.domRefs;
    domRefs.calendarCreateModal = elementMap.get("calendar-create-modal");
    domRefs.calendarCreateForm = elementMap.get("calendar-create-form");
    domRefs.calendarCreateHeading = elementMap.get("calendar-create-title-heading");
    domRefs.calendarCreateSubmit = elementMap.get("calendar-create-submit");
    domRefs.calendarCreateTitle = elementMap.get("calendar-create-title");
    domRefs.calendarCreateDate = elementMap.get("calendar-create-date");
    domRefs.calendarCreateTime = elementMap.get("calendar-create-time");
    domRefs.calendarCreateDuration = elementMap.get("calendar-create-duration");
    domRefs.calendarCreateCalendarSelect = elementMap.get("calendar-create-calendar");
    domRefs.calendarCreateAvailabilitySelect = elementMap.get("calendar-create-availability");
    domRefs.calendarCreateVideoLink = elementMap.get("calendar-create-video-link");
    domRefs.calendarCreateDescription = elementMap.get("calendar-create-description");
    domRefs.calendarCreateGuestsField = elementMap.get("calendar-create-guests-field");
    domRefs.calendarCreateGuests = elementMap.get("calendar-create-guests");
    domRefs.calendarCreateGuestsEntry = elementMap.get("calendar-create-guests-entry");
    domRefs.calendarCreateGuestsMenu = elementMap.get("calendar-create-guests-menu");
    domRefs.calendarCreateGuestsChips = elementMap.get("calendar-create-guests-chip-list");
    domRefs.calendarCreateModal.classList.add("hidden");
    domRefs.calendarEventModal = elementMap.get("calendar-event-modal");
    domRefs.calendarEventModal.classList.add("hidden");
    domRefs.notificationBanner = elementMap.get("notification-banner");
    domRefs.notificationMessage = elementMap.get("notification-message");
    domRefs.notificationCloseButton = elementMap.get("notification-close");
    domRefs.notificationUndoButton = elementMap.get("notification-undo");
    domRefs.calendarCreateCloseButtons = [];
    domRefs.calendarGrid = new FakeElement("div");
    const dayCol = new FakeElement("div");
    dayCol.setAttribute("data-day", "2026-01-08");
    domRefs.calendarGrid.appendChild(dayCol);
    if (state.notificationHideTimeout) {
      clearTimeout(state.notificationHideTimeout);
    }
    state.settingsCache = { ...DEFAULT_SETTINGS, googleCalendarIds: ["cal-1"] };
    state.pendingSettingsSave = null;
    state.notificationActivityItems = [];
    state.notificationHideTimeout = null;
    openCalendarCreateModal = (await import("../src/ui/calendar-create-event.js"))
      .openCalendarCreateModal;
  });

  afterEach(() => {
    if (originalWarn) {
      console.warn = originalWarn;
      originalWarn = null;
    }
    if (domRefs) {
      domRefs.calendarGrid = null;
    }
    if (state.notificationHideTimeout) {
      clearTimeout(state.notificationHideTimeout);
      state.notificationHideTimeout = null;
    }
  });

  it("prefills date/time and default calendar", async () => {
    await openCalendarCreateModal({ dayKey: "2026-01-08", startMinutes: 540 });
    assert.strictEqual(domRefs.calendarCreateDate.value, "2026-01-08");
    assert.strictEqual(domRefs.calendarCreateTime.value, "9:00 AM");
    assert.strictEqual(domRefs.calendarCreateDuration.value, "1h");
    assert.strictEqual(domRefs.calendarCreateCalendarSelect.value, "cal-1");
    assert.strictEqual(domRefs.calendarCreateAvailabilitySelect.value, "opaque");
    assert.strictEqual(domRefs.calendarCreateModal.classList.contains("hidden"), false);
    assert.strictEqual(domRefs.calendarCreateHeading.textContent, "Add event");
    assert.strictEqual(domRefs.calendarCreateSubmit.textContent, "Add event");
    assert.strictEqual(domRefs.calendarCreateGuestsField.hidden, false);
    assert.strictEqual(domRefs.calendarGrid.children[0].children.length, 1);
  });

  it("protects a calendar draft during calendar loading and clears the warning on Cancel", async () => {
    const { initCalendarCreateModal, cleanupCalendarCreateModal } =
      await import("../src/ui/calendar-create-event.js");
    const cancelButton = new FakeElement("button");
    domRefs.calendarCreateCloseButtons = [cancelButton];
    const win = new FakeElement();
    global.window.addEventListener = win.addEventListener.bind(win);
    global.window.removeEventListener = win.removeEventListener.bind(win);
    function shouldWarn() {
      let canceled = false;
      win._listeners.beforeunload?.({ preventDefault() {canceled = true;} });
      return canceled;
    }

    let receiveCalendars;
    global.chrome.runtime.sendMessage = (_message, callback) => {receiveCalendars = callback;};
    initCalendarCreateModal();
    try {
      const opening = openCalendarCreateModal({ dayKey: "2026-01-08", startMinutes: 540 });
      assert.strictEqual(shouldWarn(), false);
      domRefs.calendarCreateTitle.value = "Draft event";
      assert.strictEqual(shouldWarn(), true);
      receiveCalendars({ ok: true, calendars: [{ id: "cal-1", summary: "Work" }] });
      await opening;
      assert.strictEqual(shouldWarn(), true);
      domRefs.calendarCreateTitle.value = "";
      assert.strictEqual(shouldWarn(), false);
      domRefs.calendarCreateTitle.value = "Draft event";
      await cancelButton._listeners.click();
      assert.strictEqual(shouldWarn(), false);
      assert.strictEqual(win._listeners.beforeunload, undefined);
    } finally {
      cleanupCalendarCreateModal();
    }
  });

  it("prefills edit mode fields for existing external events", async () => {
    state.settingsCache = {
      ...state.settingsCache,
      lastCalendarGuestEmails: ["saved@example.com"]
    };
    const { openCalendarEditModal } = await import("../src/ui/calendar-create-event.js");
    const opened = await openCalendarEditModal({
      id: "evt-edit-1",
      calendarId: "cal-1",
      title: "Planning sync",
      start: new Date(2026, 0, 8, 13, 17, 0),
      end: new Date(2026, 0, 8, 14, 2, 0),
      attendees: [{ email: "actual@example.com" }, { email: "another.guest@example.com" }],
      isBlocking: false,
      description: "<h3><b>Planning notes</b></h3><br>Video link: https://zoom.us/j/123456"
    });
    assert.strictEqual(opened, true);
    assert.strictEqual(domRefs.calendarCreateHeading.textContent, "Edit event");
    assert.strictEqual(domRefs.calendarCreateSubmit.textContent, "Save changes");
    assert.strictEqual(domRefs.calendarCreateGuestsField.hidden, false);
    assert.strictEqual(domRefs.calendarCreateGuests.value, "actual@example.com, another.guest@example.com");
    assert.strictEqual(domRefs.calendarCreateDate.value, "2026-01-08");
    assert.strictEqual(domRefs.calendarCreateTime.value, "1:17 PM");
    assert.strictEqual(domRefs.calendarCreateDuration.value, "45m");
    assert.strictEqual(domRefs.calendarCreateTitle.value, "Planning sync");
    assert.deepStrictEqual(elementMap.get("calendar-create-panel").style, {});
    assert.strictEqual(domRefs.calendarCreateDescription.value, "Planning notes");
    assert.strictEqual(domRefs.calendarCreateVideoLink.value, "https://zoom.us/j/123456");
    assert.strictEqual(domRefs.calendarCreateAvailabilitySelect.value, "transparent");
    assert.strictEqual(domRefs.calendarCreateCalendarSelect.value, "cal-1");
    assert.strictEqual(domRefs.calendarCreateCalendarSelect.disabled, true);
    assert.strictEqual(domRefs.calendarCreateModal.classList.contains("hidden"), false);
    assert.strictEqual(domRefs.calendarGrid.children[0].children.length, 0);
  });

  it("prefills duplicate mode without retaining the source event identity", async () => {
    const { openCalendarDuplicateModal } = await import("../src/ui/calendar-create-event.js");
    const opened = await openCalendarDuplicateModal({
      id: "evt-duplicate-1",
      calendarId: "cal-1",
      title: "Planning sync",
      start: new Date(2026, 0, 8, 13, 15, 0),
      end: new Date(2026, 0, 8, 14, 0, 0),
      attendees: [{ email: "actual@example.com" }],
      isBlocking: false
    });

    assert.strictEqual(opened, true);
    assert.strictEqual(domRefs.calendarCreateHeading.textContent, "Duplicate event");
    assert.strictEqual(domRefs.calendarCreateSubmit.textContent, "Create duplicate");
    assert.strictEqual(domRefs.calendarCreateTitle.value, "Planning sync");
    assert.strictEqual(domRefs.calendarCreateCalendarSelect.value, "cal-1");
    assert.strictEqual(domRefs.calendarCreateCalendarSelect.disabled, false);
  });

  it("keeps edit labels and fields intact until the Cancel fade finishes", async () => {
    const { initCalendarCreateModal, openCalendarEditModal, cleanupCalendarCreateModal } =
      await import("../src/ui/calendar-create-event.js");
    const cancelButton = new FakeElement("button");
    domRefs.calendarCreateCloseButtons = [cancelButton];
    initCalendarCreateModal();
    let calendarListCallback;
    global.chrome.runtime.sendMessage = (_message, callback) => { calendarListCallback = callback; };
    const pendingOpen = openCalendarEditModal({
      id: "evt-cancel",
      calendarId: "cal-1",
      title: "Planning",
      start: new Date(2026, 0, 8, 13, 0),
      end: new Date(2026, 0, 8, 14, 0),
      description: "Planning notes",
      attendees: [{ email: "guest@example.com" }]
    });
    let finishFade;
    const finished = new Promise((resolve) => { finishFade = resolve; });
    domRefs.calendarCreateModal.getAnimations = () => [{ animationName: "modalFadeOut", finished }];

    const dismissal = cancelButton._listeners.click();
    assert.strictEqual(domRefs.calendarCreateModal.classList.contains("hidden"), true);
    calendarListCallback({ ok: true, calendars: [{ id: "cal-1", summary: "Updated calendar label" }] });
    await pendingOpen;
    assert.strictEqual(domRefs.calendarCreateCalendarSelect.children[0].textContent, "cal-1");
    assert.strictEqual(domRefs.calendarCreateCalendarSelect.disabled, true);
    assert.strictEqual(domRefs.calendarCreateHeading.textContent, "Edit event");
    assert.strictEqual(domRefs.calendarCreateSubmit.textContent, "Save changes");
    assert.strictEqual(domRefs.calendarCreateGuestsField.hidden, false);
    assert.strictEqual(domRefs.calendarCreateGuests.value, "guest@example.com");
    assert.strictEqual(domRefs.calendarCreateDescription.value, "Planning notes");

    finishFade();
    await dismissal;
    assert.strictEqual(domRefs.calendarCreateSubmit.textContent, "Add event");
    assert.strictEqual(domRefs.calendarCreateGuestsField.hidden, true);
    assert.strictEqual(domRefs.calendarCreateDescription.value, "");
    cleanupCalendarCreateModal();
  });

  it("ignores a stale exit when the event editor has reopened", async () => {
    const { initCalendarCreateModal, openCalendarEditModal, openCalendarDuplicateModal, cleanupCalendarCreateModal } =
      await import("../src/ui/calendar-create-event.js");
    const cancelButton = new FakeElement("button");
    domRefs.calendarCreateCloseButtons = [cancelButton];
    initCalendarCreateModal();
    const event = {
      id: "evt-reopen",
      calendarId: "cal-1",
      title: "Planning",
      start: new Date(2026, 0, 8, 13, 0),
      end: new Date(2026, 0, 8, 14, 0),
      description: "Planning notes"
    };
    await openCalendarEditModal(event);
    let cancelFade;
    const finished = new Promise((_resolve, reject) => { cancelFade = reject; });
    domRefs.calendarCreateModal.getAnimations = () => [{ animationName: "modalFadeOut", finished }];
    const dismissal = cancelButton._listeners.click();
    await openCalendarDuplicateModal(event);

    cancelFade(new Error("Reopening cancels the old animation"));
    await dismissal;
    assert.strictEqual(domRefs.calendarCreateModal.classList.contains("hidden"), false);
    assert.strictEqual(domRefs.calendarCreateSubmit.textContent, "Create duplicate");
    assert.strictEqual(domRefs.calendarCreateDescription.value, "Planning notes");
    cleanupCalendarCreateModal();
  });

  it("does not open duplicate mode without a valid external event identity", async () => {
    const { openCalendarDuplicateModal } = await import("../src/ui/calendar-create-event.js");

    assert.strictEqual(await openCalendarDuplicateModal(null), false);
    assert.strictEqual(await openCalendarDuplicateModal({
      calendarId: "cal-1",
      start: new Date(2026, 0, 8, 13, 15, 0),
      end: new Date(2026, 0, 8, 14, 0, 0)
    }), false);
  });

  it("keeps the description separate from the meeting link and clears it for a new event", async () => {
    const { openCalendarEditModal } = await import("../src/ui/calendar-create-event.js");
    const { readCalendarDescriptionField } = await import("../src/ui/calendar-create-description.js");
    await openCalendarEditModal({
      id: "evt-edit-links",
      calendarId: "cal-1",
      start: new Date(2026, 0, 8, 15, 30),
      end: new Date(2026, 0, 8, 16),
      description: "Tickets\nhttps://example.com/tickets\n\nVideo link: https://zoom.us/j/123456"
    });
    assert.strictEqual(domRefs.calendarCreateDescription.value, "Tickets\nhttps://example.com/tickets");
    assert.strictEqual(domRefs.calendarCreateVideoLink.value, "https://zoom.us/j/123456");
    assert.strictEqual(readCalendarDescriptionField(domRefs), undefined);
    await openCalendarCreateModal({ dayKey: "2026-01-08", startMinutes: 600 });
    assert.strictEqual(domRefs.calendarCreateDescription.value, "");
    assert.strictEqual(domRefs.calendarCreateVideoLink.value, "");
  });

  it("preserves rich description markup and saves the video link as a separate HTML paragraph", async () => {
    const { buildCalendarCreatePayload } = await import("../src/ui/calendar-create-payload.js");
    const { extractCalendarVideoLink } = await import("../src/ui/calendar-video-link.js");
    const url = "https://zoom.us/j/123456?pwd=pass&host=1";
    domRefs.calendarCreateDate.value = "2026-01-08";
    domRefs.calendarCreateTime.value = "10:00";
    domRefs.calendarCreateVideoLink.value = url;
    const description = { text: "<p>Bring the <strong>launch notes</strong>.</p>", richText: true };
    const payload = buildCalendarCreatePayload({
      calendarId: "cal-1", domRefs, description, msPerMinute: 60000,
      normalizeDuration: () => 30, parseTimeInput: () => 600
    });
    assert.ok(payload.description.startsWith(description.text));
    assert.match(payload.description, /<p>Video link: <a href="https:\/\/zoom\.us\/j\/123456\?pwd=pass&amp;host=1"/);
    assert.strictEqual(extractCalendarVideoLink(payload), url);
  });

  it("keeps submit and dismiss shortcuts in the description editor and removes the listener", async () => {
    const { setupCalendarDescriptionShortcuts, clearCalendarDescriptionField } =
      await import("../src/ui/calendar-create-description.js");
    clearCalendarDescriptionField({});
    const body = domRefs.calendarCreateDescription;
    const calls = [];
    const cleanup = setupCalendarDescriptionShortcuts(body, {
      onSubmit: () => calls.push("submit"), onClose: () => calls.push("close")
    });
    const keydown = (key, options = {}) => body._listeners.keydown({
      key, preventDefault() {}, stopPropagation() {}, ...options
    });
    keydown("Enter");
    keydown("Enter", { ctrlKey: true, shiftKey: true });
    keydown("Enter", { ctrlKey: true });
    keydown("Escape", { defaultPrevented: true });
    keydown("Escape", { target: { closest: () => true } });
    keydown("Escape");
    assert.deepStrictEqual(calls, ["submit", "close"]);
    cleanup();
    assert.strictEqual(body._listeners.keydown, undefined);
  });

  it("keeps the edit calendar visible when the calendar list omits it", async () => {
    global.chrome.runtime.sendMessage = (_message, callback) => {
      callback({
        ok: true,
        calendars: [{ id: "other-cal", summary: "Other calendar", primary: true }]
      });
    };
    const { openCalendarEditModal } = await import("../src/ui/calendar-create-event.js");
    const opened = await openCalendarEditModal({
      id: "evt-missing-calendar",
      calendarId: "missing-cal",
      title: "Imported event",
      start: new Date(2026, 0, 8, 13, 15, 0),
      end: new Date(2026, 0, 8, 14, 0, 0)
    });

    assert.strictEqual(opened, true);
    assert.strictEqual(domRefs.calendarCreateCalendarSelect.value, "missing-cal");
    assert.strictEqual(
      domRefs.calendarCreateCalendarSelect.children.at(-1).textContent,
      "missing-cal"
    );
  });

  it("seeds the edit calendar select before the calendar list loads", async () => {
    let calendarListCallback = null;
    global.chrome.runtime.sendMessage = (_message, callback) => {
      calendarListCallback = callback;
    };
    const { openCalendarEditModal } = await import("../src/ui/calendar-create-event.js");
    const pendingOpen = openCalendarEditModal({
      id: "evt-pending-calendar",
      calendarId: "pending-cal",
      title: "Pending calendar",
      start: new Date(2026, 0, 8, 13, 15, 0),
      end: new Date(2026, 0, 8, 14, 0, 0)
    });

    assert.strictEqual(domRefs.calendarCreateCalendarSelect.value, "pending-cal");
    assert.strictEqual(domRefs.calendarCreateCalendarSelect.children[0].textContent, "pending-cal");

    calendarListCallback({
      ok: true,
      calendars: [{ id: "pending-cal", summary: "Pending Calendar", primary: true }]
    });
    assert.strictEqual(await pendingOpen, true);
  });

  it("focuses the edit title before the calendar list finishes loading", async () => {
    let calendarListCallback = null;
    global.chrome.runtime.sendMessage = (_message, callback) => {
      calendarListCallback = callback;
    };
    domRefs.calendarCreateTitle._focused = false;
    const { openCalendarEditModal } = await import("../src/ui/calendar-create-event.js");
    const pendingOpen = openCalendarEditModal({
      id: "evt-pending-focus",
      calendarId: "cal-1",
      title: "Focus now",
      start: new Date(2026, 0, 8, 13, 15, 0),
      end: new Date(2026, 0, 8, 14, 0, 0)
    });

    assert.strictEqual(domRefs.calendarCreateTitle._focused, true);
    calendarListCallback({ ok: true, calendars: [{ id: "cal-1", summary: "Work" }] });
    assert.strictEqual(await pendingOpen, true);
  });

  it("keeps the existing calendar label while edit calendar options reload", async () => {
    const option = document.createElement("option");
    option.value = "cal-1";
    option.textContent = "Dat Do (Personal)";
    domRefs.calendarCreateCalendarSelect.appendChild(option);
    let calendarListCallback = null;
    global.chrome.runtime.sendMessage = (_message, callback) => {
      calendarListCallback = callback;
    };
    const { openCalendarEditModal } = await import("../src/ui/calendar-create-event.js");
    const pendingOpen = openCalendarEditModal({
      id: "evt-existing-calendar",
      calendarId: "cal-1",
      title: "Existing calendar",
      start: new Date(2026, 0, 8, 13, 15, 0),
      end: new Date(2026, 0, 8, 14, 0, 0)
    });

    assert.strictEqual(domRefs.calendarCreateCalendarSelect.value, "cal-1");
    assert.strictEqual(domRefs.calendarCreateCalendarSelect.children[0].textContent, "Dat Do (Personal)");

    calendarListCallback({ ok: true, calendars: [{ id: "cal-1", summary: "Dat Do (Personal)" }] });
    assert.strictEqual(await pendingOpen, true);
  });

  it("clears the new-event draft preview when switching to edit mode", async () => {
    await openCalendarCreateModal({ dayKey: "2026-01-08", startMinutes: 450 });
    assert.strictEqual(domRefs.calendarGrid.children[0].children.length, 1);

    const { openCalendarEditModal } = await import("../src/ui/calendar-create-event.js");
    const opened = await openCalendarEditModal({
      id: "evt-edit-1",
      calendarId: "cal-1",
      title: "Planning sync",
      start: new Date(2026, 0, 8, 13, 15, 0),
      end: new Date(2026, 0, 8, 14, 0, 0)
    });

    assert.strictEqual(opened, true);
    assert.strictEqual(domRefs.calendarGrid.children[0].children.length, 0);
  });

  it("strips UID and meeting URLs from edit mode title prefill", async () => {
    const { openCalendarEditModal } = await import("../src/ui/calendar-create-event.js");
    const opened = await openCalendarEditModal({
      id: "evt-edit-2",
      calendarId: "cal-1",
      title:
        "[Cisco] EA Sprint Planning - US #UID:AAkBOQAICN50ANGwQAAuAAAAAB2EAxGqZhHNm8gAqgAvxFoNAC3eQszzo15FrZcFnjy0P7YAAb0eV2oAABA%3D https://cisco.webex.com/cisco/j.php?MTID=mde24f6b273edfb56168f11e586fd4531",
      start: new Date(2026, 0, 8, 13, 15, 0),
      end: new Date(2026, 0, 8, 14, 0, 0)
    });
    assert.strictEqual(opened, true);
    assert.strictEqual(domRefs.calendarCreateTitle.value, "[Cisco] EA Sprint Planning - US");
  });

  it("prefers a primary calendar when no selection exists", async () => {
    global.chrome.runtime.sendMessage = (_message, callback) => {
      callback({
        ok: true,
        calendars: [
          { id: "cal-2", summary: "Team", primary: true },
          { id: "cal-3", summary: "Personal" }
        ]
      });
    };
    state.settingsCache = { ...state.settingsCache, googleCalendarIds: [] };

    await openCalendarCreateModal({ dayKey: "2026-01-08", startMinutes: 540 });
    assert.strictEqual(domRefs.calendarCreateCalendarSelect.value, "cal-2");
  });

  it("prefers the configured default calendar when it is selected", async () => {
    global.chrome.runtime.sendMessage = (_message, callback) => {
      callback({
        ok: true,
        calendars: [
          { id: "cal-2", summary: "Team", primary: true },
          { id: "cal-3", summary: "Personal" }
        ]
      });
    };
    state.settingsCache = {
      ...state.settingsCache,
      googleCalendarIds: ["cal-2", "cal-3"],
      defaultGoogleCalendarId: "cal-3"
    };

    await openCalendarCreateModal({ dayKey: "2026-01-08", startMinutes: 540 });
    assert.strictEqual(domRefs.calendarCreateCalendarSelect.value, "cal-3");
  });

  it("shows an empty calendar option when runtime is unavailable", async () => {
    global.chrome = {};
    state.settingsCache = { ...state.settingsCache, googleCalendarIds: [] };

    await openCalendarCreateModal({ dayKey: "2026-01-08", startMinutes: 540 });
    const select = domRefs.calendarCreateCalendarSelect;
    assert.strictEqual(select.children.length, 1);
    assert.strictEqual(select.children[0].textContent, "No calendars available");
    assert.strictEqual(select.value, "");
  });

  it("shows an empty calendar option when calendar list lookup fails", async () => {
    global.chrome.runtime.lastError = { message: "lookup failed" };
    global.chrome.runtime.sendMessage = (_message, callback) => {
      callback({ ok: true, calendars: [{ id: "cal-1", summary: "Work", primary: true }] });
    };
    state.settingsCache = { ...state.settingsCache, googleCalendarIds: [] };

    await openCalendarCreateModal({ dayKey: "2026-01-08", startMinutes: 540 });
    const select = domRefs.calendarCreateCalendarSelect;
    assert.strictEqual(select.children.length, 1);
    assert.strictEqual(select.children[0].textContent, "No calendars available");
    assert.strictEqual(select.value, "");
    delete global.chrome.runtime.lastError;
  });

  it("shows an empty calendar option when the calendar response omits the list", async () => {
    global.chrome.runtime.sendMessage = (_message, callback) => {
      callback({ ok: true });
    };
    state.settingsCache = { ...state.settingsCache, googleCalendarIds: [] };

    await openCalendarCreateModal({ dayKey: "2026-01-08", startMinutes: 540 });
    const select = domRefs.calendarCreateCalendarSelect;
    assert.strictEqual(select.children.length, 1);
    assert.strictEqual(select.children[0].textContent, "No calendars available");
    assert.strictEqual(select.value, "");
  });

  it("opens from calendar grid click coordinates", async () => {
    const { openCalendarCreateFromClick, initCalendarCreateModal, cleanupCalendarCreateModal } =
      await import("../src/ui/calendar-create-event.js");
    initCalendarCreateModal();
    const dayCol = new FakeElement("div");
    dayCol.setAttribute("data-day", "2026-01-09");
    dayCol.getBoundingClientRect = () => ({ top: 0, height: 1440 });
    domRefs.calendarGrid = new FakeElement("div");
    domRefs.calendarGrid.appendChild(dayCol);
    const target = {
      closest: (selector) => (selector === ".calendar-day-col" ? dayCol : null)
    };
    const handled = openCalendarCreateFromClick({ target, clientY: 360 });
    assert.strictEqual(handled, true);
    assert.strictEqual(domRefs.calendarCreateDate.value, "2026-01-09");
    assert.strictEqual(domRefs.calendarCreateTime.value, "6:00 AM");
    assert.strictEqual(domRefs.calendarGrid.children[0].children.length, 1);
    assert.deepStrictEqual(elementMap.get("calendar-create-panel").style, {});
    cleanupCalendarCreateModal();
  });

  it("snaps empty-slot click time to the active half-hour slot", async () => {
    const { openCalendarCreateFromClick, initCalendarCreateModal, cleanupCalendarCreateModal } =
      await import("../src/ui/calendar-create-event.js");
    initCalendarCreateModal();
    const dayCol = new FakeElement("div");
    dayCol.setAttribute("data-day", "2026-01-09");
    dayCol.getBoundingClientRect = () => ({ top: 0, height: 1440 });
    domRefs.calendarGrid = new FakeElement("div");
    domRefs.calendarGrid.appendChild(dayCol);
    const target = {
      closest: (selector) => (selector === ".calendar-day-col" ? dayCol : null)
    };

    const handled = openCalendarCreateFromClick({ target, clientY: 375 });
    assert.strictEqual(handled, true);
    assert.strictEqual(domRefs.calendarCreateTime.value, "6:00 AM");
    cleanupCalendarCreateModal();
  });

  it("returns false when clicking outside a day column", async () => {
    const { openCalendarCreateFromClick } =
      await import("../src/ui/calendar-create-event.js");
    const handled = openCalendarCreateFromClick({
      target: { closest: () => null },
      clientY: 0
    });
    assert.strictEqual(handled, false);
  });

  it("returns false when the day column has no bounds", async () => {
    const { openCalendarCreateFromClick } =
      await import("../src/ui/calendar-create-event.js");
    const dayCol = new FakeElement("div");
    dayCol.setAttribute("data-day", "2026-01-11");
    const handled = openCalendarCreateFromClick({
      target: { closest: () => dayCol },
      clientY: 0
    });
    assert.strictEqual(handled, false);
  });

  it("closes the event modal and opens create mode for the clicked empty slot", async () => {
    const { openCalendarCreateFromClick } =
      await import("../src/ui/calendar-create-event.js");
    domRefs.calendarEventModal.classList.remove("hidden");
    const dayCol = new FakeElement("div");
    dayCol.setAttribute("data-day", "2026-01-10");
    dayCol.getBoundingClientRect = () => ({ top: 0, height: 1440 });
    domRefs.calendarGrid = new FakeElement("div");
    domRefs.calendarGrid.appendChild(dayCol);
    const target = {
      closest: (selector) => (selector === ".calendar-day-col" ? dayCol : null)
    };
    const handled = openCalendarCreateFromClick({ target, clientY: 360 });
    assert.strictEqual(handled, true);
    assert.strictEqual(domRefs.calendarEventModal.classList.contains("hidden"), true);
    assert.strictEqual(domRefs.calendarCreateDate.value, "2026-01-10");
    assert.strictEqual(domRefs.calendarCreateTime.value, "6:00 AM");
    assert.strictEqual(domRefs.calendarGrid.children[0].children.length, 1);
  });

  it("does not immediately close the create popover on the same opening click", async () => {
    const { openCalendarCreateFromClick, initCalendarCreateModal } =
      await import("../src/ui/calendar-create-event.js");
    let documentClickHandler = null;
    global.document.addEventListener = (type, handler) => {
      if (type === "click") {
        documentClickHandler = handler;
      }
    };
    global.document.removeEventListener = () => {};

    initCalendarCreateModal();
    const dayCol = new FakeElement("div");
    dayCol.setAttribute("data-day", "2026-01-10");
    dayCol.getBoundingClientRect = () => ({ top: 0, left: 0, right: 300, bottom: 1440, height: 1440 });
    domRefs.calendarGrid = new FakeElement("div");
    domRefs.calendarGrid.appendChild(dayCol);
    const target = {
      closest: (selector) => (selector === ".calendar-day-col" ? dayCol : null)
    };

    const handled = openCalendarCreateFromClick({ target, clientX: 120, clientY: 360 });
    assert.strictEqual(handled, true);
    documentClickHandler?.({ target });
    assert.strictEqual(domRefs.calendarCreateModal.classList.contains("hidden"), false);
  });

  it("reopens create mode on the clicked empty slot when create modal is already open", async () => {
    const { openCalendarCreateFromClick } =
      await import("../src/ui/calendar-create-event.js");
    await openCalendarCreateModal({ dayKey: "2026-01-08", startMinutes: 540 });
    assert.strictEqual(domRefs.calendarCreateModal.classList.contains("hidden"), false);

    const dayCol = new FakeElement("div");
    dayCol.setAttribute("data-day", "2026-01-09");
    dayCol.getBoundingClientRect = () => ({ top: 0, height: 1440 });
    domRefs.calendarGrid = new FakeElement("div");
    domRefs.calendarGrid.appendChild(dayCol);
    const target = {
      closest: (selector) => (selector === ".calendar-day-col" ? dayCol : null)
    };

    const handled = openCalendarCreateFromClick({ target, clientY: 360 });
    assert.strictEqual(handled, true);
    assert.strictEqual(domRefs.calendarCreateDate.value, "2026-01-09");
    assert.strictEqual(domRefs.calendarCreateTime.value, "6:00 AM");
    assert.strictEqual(domRefs.calendarGrid.children[0].children.length, 1);
  });

  it("wires and cleans up create modal listeners", async () => {
    const {
      initCalendarCreateModal,
      cleanupCalendarCreateModal
    } = await import("../src/ui/calendar-create-event.js");
    const { calendarIconSvg } = await import("../src/ui/constants.js");

    const closeButton = new FakeElement("button");
    domRefs.calendarCreateCloseButtons = [closeButton];
    const dateWrap = new FakeElement("div");
    const dateIcon = new FakeElement("span");
    dateIcon.setAttribute("data-test-skedpal", "calendar-create-date-icon");
    dateWrap.appendChild(domRefs.calendarCreateDate);
    dateWrap.appendChild(dateIcon);

    initCalendarCreateModal({ onRender: () => {} });
    assert.strictEqual(domRefs.calendarCreateModal.dataset.modalReady, "true");
    assert.ok(closeButton._listeners.click);
    assert.strictEqual(dateIcon.innerHTML, calendarIconSvg);

    cleanupCalendarCreateModal();
    assert.strictEqual(domRefs.calendarCreateModal.dataset.modalReady, "false");
    assert.strictEqual(closeButton._listeners.click, undefined);
    delete domRefs.calendarCreateDate.parentElement;
  });

  it("keeps the draft title unchanged while typing and ignores invalid time input changes", async () => {
    const {
      initCalendarCreateModal,
      openCalendarCreateModal
    } = await import("../src/ui/calendar-create-event.js");
    initCalendarCreateModal();
    await openCalendarCreateModal({ dayKey: "2026-01-08", startMinutes: 60 });

    domRefs.calendarCreateTitle.value = "Updated title";
    const draftBlock = domRefs.calendarGrid.children[0].children[0];
    const title = draftBlock.querySelector('[data-test-skedpal="calendar-event-draft-title"]');
    assert.strictEqual(title.textContent, "(No title)");

    domRefs.calendarCreateTime.value = "not-a-time";
    assert.doesNotThrow(() => domRefs.calendarCreateTime._listeners.change());
  });

  it("does not attach a live draft title input listener", async () => {
    const {
      initCalendarCreateModal,
      openCalendarCreateModal
    } = await import("../src/ui/calendar-create-event.js");
    initCalendarCreateModal();
    await openCalendarCreateModal({ dayKey: "2026-01-08", startMinutes: 60 });

    const dayCol = domRefs.calendarGrid.children[0];
    const draftBlock = dayCol.children[0];
    draftBlock.querySelector = () => null;
    domRefs.calendarCreateTitle.value = "Updated title";
    assert.strictEqual(domRefs.calendarCreateTitle._listeners.input, undefined);
  });

  it("updates the draft block on valid input changes", async () => {
    const {
      initCalendarCreateModal,
      openCalendarCreateModal
    } = await import("../src/ui/calendar-create-event.js");
    initCalendarCreateModal();
    await openCalendarCreateModal({ dayKey: "2026-01-08", startMinutes: 60 });

    const dayCol = domRefs.calendarGrid.children[0];
    const originalBlock = dayCol.children[0];

    domRefs.calendarCreateTitle.value = "Updated title";
    domRefs.calendarCreateDate.value = "2026-01-08";
    domRefs.calendarCreateTime.value = "12:00";
    domRefs.calendarCreateDuration.value = "30";
    domRefs.calendarCreateTime._listeners.change();

    const updatedBlock = dayCol.children[0];
    const title = updatedBlock.querySelector('[data-test-skedpal="calendar-event-draft-title"]');
    assert.notStrictEqual(updatedBlock, originalBlock);
    assert.notStrictEqual(updatedBlock.style.top, originalBlock.style.top);
    assert.strictEqual(title.textContent, "(No title)");
  });

  it("uses the draft day key and default title when inputs are empty", async () => {
    const {
      initCalendarCreateModal,
      openCalendarCreateModal
    } = await import("../src/ui/calendar-create-event.js");
    initCalendarCreateModal();
    await openCalendarCreateModal({ dayKey: "2026-01-08", startMinutes: 120 });

    domRefs.calendarCreateDate.value = "";
    domRefs.calendarCreateTime.value = "11:00";
    domRefs.calendarCreateDuration.value = "30";
    domRefs.calendarCreateTime._listeners.change();

    const dayCol = domRefs.calendarGrid.children[0];
    const draftBlock = dayCol.children[0];
    const title = draftBlock.querySelector('[data-test-skedpal="calendar-event-draft-title"]');
    assert.strictEqual(title.textContent, "(No title)");
  });

  it("validates the create payload on submit", async () => {
    const { initCalendarCreateModal } = await import("../src/ui/calendar-create-event.js");
    initCalendarCreateModal();
    const submitEvent = { preventDefault: () => {} };

    domRefs.calendarCreateCalendarSelect.value = "";
    domRefs.calendarCreateDate.value = "2026-01-08";
    domRefs.calendarCreateTime.value = "09:00";
    await domRefs.calendarCreateForm._listeners.submit(submitEvent);

    domRefs.calendarCreateCalendarSelect.value = "cal-1";
    domRefs.calendarCreateDate.value = "";
    domRefs.calendarCreateTime.value = "09:00";
    await domRefs.calendarCreateForm._listeners.submit(submitEvent);

    domRefs.calendarCreateDate.value = "2026-01-08";
    domRefs.calendarCreateTime.value = "bad";
    await domRefs.calendarCreateForm._listeners.submit(submitEvent);

    domRefs.calendarCreateDate.value = "invalid-date";
    domRefs.calendarCreateTime.value = "09:00";
    await domRefs.calendarCreateForm._listeners.submit(submitEvent);
  });

  it("accepts exact 12-hour and 24-hour times and rejects out-of-range times", async () => {
    const { parseTimePickerValue } = await import("../src/ui/time-picker.js");
    assert.strictEqual(parseTimePickerValue("12:00 AM"), 0);
    assert.strictEqual(parseTimePickerValue("12:00 PM"), 720);
    assert.strictEqual(parseTimePickerValue("1:17 pm"), 797);
    assert.strictEqual(parseTimePickerValue("13:17"), 797);
    ["", "0:15 PM", "13:15 AM", "24:00", "11:60 PM"].forEach((value) => {
      assert.strictEqual(parseTimePickerValue(value), null);
    });
  });

  it("opens and navigates the time dropdown, chooses a time, and cleans up", async () => {
    const { setupTimePicker } = await import("../src/ui/time-picker.js");
    const wrap = new FakeElement("div");
    const input = wrap.appendChild(new FakeElement("input"));
    const menu = wrap.appendChild(new FakeElement("div"));
    menu.id = "calendar-create-time-menu";
    menu.setAttribute("data-test-skedpal", "calendar-create-time-menu");
    menu.classList.add("hidden");
    document.createDocumentFragment = () => new FakeElement("fragment");
    const changed = [];
    input.dispatchEvent = (event) => {
      input._listeners[event.type]?.(event);
      changed.push(input.value);
    };
    input.value = "10:07 AM";
    const picker = setupTimePicker(input, menu, { label: 'Choose start time', testId: 'calendar-create-time' });
    const trigger = wrap.children[1];

    const keydown = (key, target) => wrap._listeners.keydown({ key, target, preventDefault() {} });
    keydown("ArrowDown", input);
    assert.strictEqual(trigger.getAttribute("aria-expanded"), "true");
    const [ten, tenFifteen] = menu.children.slice(40, 42);
    assert.strictEqual(ten.textContent, "10:00 AM");
    assert.strictEqual(ten._focused, true);
    assert.strictEqual(input.value, "10:07 AM");
    keydown("ArrowDown", ten);
    assert.strictEqual(tenFifteen._focused, true);
    menu._listeners.click({ target: { closest: () => tenFifteen } });
    assert.deepStrictEqual(changed, ["10:15 AM"]);
    assert.strictEqual(menu.classList.contains("hidden"), true);

    trigger._listeners.click();
    const selected = menu.children.find((option) => option.getAttribute("aria-selected") === "true");
    assert.strictEqual(selected.textContent, "10:15 AM");
    keydown("Escape", selected);
    assert.strictEqual(trigger.getAttribute("aria-expanded"), "false");
    assert.strictEqual(trigger._focused, true);

    trigger._listeners.click();
    wrap._listeners.focusout({ relatedTarget: null });
    assert.strictEqual(trigger.getAttribute("aria-expanded"), "false");
    picker.cleanup();
    assert.deepStrictEqual(wrap.children, [input, menu]);
    assert.deepStrictEqual(wrap._listeners, {});
    assert.deepStrictEqual(menu._listeners, {});
  });

  it("adds created events and handles failures", async () => {
    const { initCalendarCreateModal } = await import("../src/ui/calendar-create-event.js");
    initCalendarCreateModal();
    const submitEvent = { preventDefault: () => {} };
    state.calendarExternalEvents = null;

    domRefs.calendarCreateCalendarSelect.value = "cal-1";
    domRefs.calendarCreateDate.value = "2026-01-08";
    domRefs.calendarCreateTime.value = "10:00";
    domRefs.calendarCreateDuration.value = "45";
    domRefs.calendarCreateDescription.value = "Bring the launch notes.";
    domRefs.calendarCreateVideoLink.value = "https://cisco.webex.com/cisco/j.php?MTID=abc123";
    domRefs.calendarCreateGuests.value = "Guest@example.com";

    let createMessage = null;
    global.chrome.runtime.sendMessage = (_message, callback) => {
      createMessage = _message;
      callback({
        ok: true,
        event: {
          id: "evt-1",
          calendarId: "cal-1",
          title: "Meeting",
          start: new Date(2026, 0, 8, 10, 0, 0).toISOString(),
          end: new Date(2026, 0, 8, 10, 45, 0).toISOString()
        }
      });
    };

    await domRefs.calendarCreateForm._listeners.submit(submitEvent);
    assert.strictEqual(
      createMessage.description,
      "Bring the launch notes.\n\nVideo link: https://cisco.webex.com/cisco/j.php?MTID=abc123"
    );
    assert.deepStrictEqual(createMessage.guestEmails, ["guest@example.com"]);
    assert.strictEqual(state.calendarExternalEvents.length, 1);

    global.chrome.runtime.sendMessage = (_message, callback) => {
      callback({ ok: false, error: "nope" });
    };
    await domRefs.calendarCreateForm._listeners.submit(submitEvent);
    assert.strictEqual(state.calendarExternalEvents.length, 1);
  });

  it("shows created events before the calendar create request finishes", async () => {
    const { initCalendarCreateModal } = await import("../src/ui/calendar-create-event.js");
    let renderCount = 0;
    initCalendarCreateModal({ onRender: () => { renderCount += 1; } });
    const submitEvent = { preventDefault: () => {} };
    state.calendarExternalEvents = [];

    domRefs.calendarCreateModal.classList.remove("hidden");
    domRefs.calendarCreateCalendarSelect.value = "cal-1";
    domRefs.calendarCreateTitle.value = "Focus block";
    domRefs.calendarCreateDate.value = "2026-01-08";
    domRefs.calendarCreateTime.value = "11:00";
    domRefs.calendarCreateDuration.value = "30";

    let createCallback = null;
    global.chrome.runtime.sendMessage = (_message, callback) => {
      createCallback = callback;
    };

    const pendingSubmit = domRefs.calendarCreateForm._listeners.submit(submitEvent);

    assert.strictEqual(state.calendarExternalEvents.length, 1);
    assert.strictEqual(state.calendarExternalEvents[0].pendingCreate, true);
    assert.strictEqual(state.calendarExternalEvents[0].source, "external");
    assert.strictEqual(domRefs.calendarCreateModal.classList.contains("hidden"), true);
    assert.strictEqual(renderCount, 1);
    assert.strictEqual(domRefs.notificationMessage.textContent, "Creating...");

    createCallback({
      ok: true,
      event: {
        id: "evt-created",
        calendarId: "cal-1",
        title: "Focus block",
        start: new Date(2026, 0, 8, 11, 0, 0).toISOString(),
        end: new Date(2026, 0, 8, 11, 30, 0).toISOString()
      }
    });
    await pendingSubmit;

    assert.strictEqual(state.calendarExternalEvents.length, 1);
    assert.strictEqual(state.calendarExternalEvents[0].id, "evt-created");
    assert.strictEqual(state.calendarExternalEvents[0].pendingCreate, undefined);
    assert.strictEqual(renderCount, 2);
    assert.strictEqual(domRefs.notificationMessage.textContent, "Event created.");
  });

  it("removes optimistic created events when the calendar create request fails", async () => {
    const { initCalendarCreateModal } = await import("../src/ui/calendar-create-event.js");
    let renderCount = 0;
    initCalendarCreateModal({ onRender: () => { renderCount += 1; } });
    const submitEvent = { preventDefault: () => {} };
    state.calendarExternalEvents = [];

    domRefs.calendarCreateCalendarSelect.value = "cal-1";
    domRefs.calendarCreateTitle.value = "Bad create";
    domRefs.calendarCreateDate.value = "2026-01-08";
    domRefs.calendarCreateTime.value = "12:00";
    domRefs.calendarCreateDuration.value = "30";

    let createCallback = null;
    global.chrome.runtime.sendMessage = (_message, callback) => {
      createCallback = callback;
    };

    const pendingSubmit = domRefs.calendarCreateForm._listeners.submit(submitEvent);
    assert.strictEqual(state.calendarExternalEvents.length, 1);

    createCallback({ ok: false, error: "Google rejected create." });
    await pendingSubmit;

    assert.deepStrictEqual(state.calendarExternalEvents, []);
    assert.strictEqual(renderCount, 2);
    assert.strictEqual(domRefs.notificationMessage.textContent, "Create failed.");
  });

  it("updates existing external events in edit mode", async () => {
    const { initCalendarCreateModal, openCalendarEditModal } =
      await import("../src/ui/calendar-create-event.js");
    initCalendarCreateModal();
    const submitEvent = { preventDefault: () => {} };
    state.calendarExternalEvents = [
      {
        id: "evt-edit-1",
        calendarId: "cal-1",
        title: "Planning sync",
        description: "Existing notes\n\nVideo link: https://zoom.us/j/old",
        attendees: [{ email: "old@example.com", responseStatus: "accepted" }],
        start: new Date(2026, 0, 8, 13, 15, 0),
        end: new Date(2026, 0, 8, 14, 0, 0)
      }
    ];

    let updateMessage = null;
    let addGuestsMessage = null;
    global.chrome.runtime.sendMessage = (message, callback) => {
      if (message.type === "calendar-list") {
        callback({
          ok: true,
          calendars: [{ id: "cal-1", summary: "Work", primary: true }]
        });
        return;
      }
      if (message.type === "calendar-update-event") {
        updateMessage = message;
        callback({ ok: true });
        return;
      }
      if (message.type === "calendar-set-guests") {
        addGuestsMessage = message;
        callback({
          ok: true,
          attendees: message.emails.map((email) => ({
            email,
            responseStatus: "needsAction"
          }))
        });
        return;
      }
      callback({ ok: false, error: "Unexpected message" });
    };

    const opened = await openCalendarEditModal({
      id: "evt-edit-1",
      calendarId: "cal-1",
      title: "Planning sync",
      description: "Existing notes\n\nVideo link: https://zoom.us/j/old",
      attendees: [{ email: "old@example.com", responseStatus: "accepted" }],
      start: new Date(2026, 0, 8, 13, 15, 0),
      end: new Date(2026, 0, 8, 14, 0, 0)
    });
    assert.strictEqual(opened, true);

    domRefs.calendarCreateTitle.value = "Planning sync updated";
    domRefs.calendarCreateDate.value = "2026-01-08";
    domRefs.calendarCreateTime.value = "2:31 PM";
    domRefs.calendarCreateDuration.value = "30";
    domRefs.calendarCreateAvailabilitySelect.value = "transparent";
    domRefs.calendarCreateGuests.value = "guest@example.com";
    domRefs.calendarCreateDescription.value = "Updated notes";
    domRefs.calendarCreateVideoLink.value = "https://teams.microsoft.com/l/meetup-join/abc";
    await domRefs.calendarCreateForm._listeners.submit(submitEvent);
    await flushPromises();

    assert.ok(updateMessage);
    assert.strictEqual(updateMessage.calendarId, "cal-1");
    assert.strictEqual(updateMessage.eventId, "evt-edit-1");
    assert.strictEqual(updateMessage.title, "Planning sync updated");
    assert.strictEqual(updateMessage.transparency, "transparent");
    assert.strictEqual(
      updateMessage.description,
      "Updated notes\n\nVideo link: https://teams.microsoft.com/l/meetup-join/abc"
    );
    assert.strictEqual(addGuestsMessage.type, "calendar-set-guests");
    assert.strictEqual(addGuestsMessage.calendarId, "cal-1");
    assert.strictEqual(addGuestsMessage.eventId, "evt-edit-1");
    assert.deepStrictEqual(addGuestsMessage.emails, ["guest@example.com"]);
    assert.deepStrictEqual(state.settingsCache.lastCalendarGuestEmails, ["guest@example.com"]);
    assert.strictEqual(state.calendarExternalEvents[0].title, "Planning sync updated");
    assert.strictEqual(
      state.calendarExternalEvents[0].description,
      "Updated notes\n\nVideo link: https://teams.microsoft.com/l/meetup-join/abc"
    );
    assert.strictEqual(state.calendarExternalEvents[0].attendees[0].email, "guest@example.com");
    assert.strictEqual(state.calendarExternalEvents[0].isBlocking, false);
    assert.strictEqual(
      state.calendarExternalEvents[0].start.toISOString(),
      new Date("2026-01-08T14:31:00").toISOString()
    );
    assert.strictEqual(
      state.calendarExternalEvents[0].end.toISOString(),
      new Date("2026-01-08T15:01:00").toISOString()
    );
    assert.strictEqual(domRefs.calendarCreateModal.classList.contains("hidden"), true);
    assert.strictEqual(domRefs.calendarCreateCalendarSelect.disabled, false);
    assert.strictEqual(domRefs.notificationMessage.textContent, "Event updated.");
    assert.strictEqual(domRefs.notificationUndoButton.classList.contains("hidden"), false);

    updateMessage = null;
    addGuestsMessage = null;
    await domRefs.notificationUndoButton.onclick();
    await flushPromises();

    assert.ok(updateMessage);
    assert.strictEqual(updateMessage.calendarId, "cal-1");
    assert.strictEqual(updateMessage.eventId, "evt-edit-1");
    assert.strictEqual(updateMessage.title, "Planning sync");
    assert.strictEqual(updateMessage.transparency, "opaque");
    assert.strictEqual(
      updateMessage.description,
      "Existing notes\n\nVideo link: https://zoom.us/j/old"
    );
    assert.strictEqual(addGuestsMessage.type, "calendar-set-guests");
    assert.deepStrictEqual(addGuestsMessage.emails, ["old@example.com"]);
    assert.strictEqual(state.calendarExternalEvents[0].title, "Planning sync");
    assert.strictEqual(
      state.calendarExternalEvents[0].description,
      "Existing notes\n\nVideo link: https://zoom.us/j/old"
    );
    assert.strictEqual(state.calendarExternalEvents[0].attendees[0].email, "old@example.com");
    assert.strictEqual(state.calendarExternalEvents[0].isBlocking, true);
    assert.strictEqual(
      state.calendarExternalEvents[0].start.toISOString(),
      new Date("2026-01-08T13:15:00").toISOString()
    );
    assert.strictEqual(
      state.calendarExternalEvents[0].end.toISOString(),
      new Date("2026-01-08T14:00:00").toISOString()
    );
  });

  it("optimistically closes Google event edits and reports failed saves later", async () => {
    const { initCalendarCreateModal, openCalendarEditModal } =
      await import("../src/ui/calendar-create-event.js");
    initCalendarCreateModal();
    const submitEvent = { preventDefault: () => {} };
    state.calendarExternalEvents = [
      {
        id: "evt-edit-2",
        calendarId: "cal-1",
        title: "Slow save",
        description: "",
        start: new Date(2026, 0, 8, 15, 0, 0),
        end: new Date(2026, 0, 8, 15, 30, 0)
      }
    ];

    let updateMessage = null;
    let updateCallback = null;
    let addGuestsMessage = null;
    global.chrome.runtime.sendMessage = (message, callback) => {
      if (message.type === "calendar-list") {
        callback({
          ok: true,
          calendars: [{ id: "cal-1", summary: "Work", primary: true }]
        });
        return;
      }
      if (message.type === "calendar-update-event") {
        updateMessage = message;
        updateCallback = callback;
        return;
      }
      if (message.type === "calendar-set-guests") {
        addGuestsMessage = message;
        callback({ ok: true, attendees: [] });
        return;
      }
      callback({ ok: false, error: "Unexpected message" });
    };

    await openCalendarEditModal({
      id: "evt-edit-2",
      calendarId: "cal-1",
      title: "Slow save",
      description: "",
      start: new Date(2026, 0, 8, 15, 0, 0),
      end: new Date(2026, 0, 8, 15, 30, 0)
    });

    domRefs.calendarCreateTitle.value = "Slow save updated";
    domRefs.calendarCreateDate.value = "2026-01-08";
    domRefs.calendarCreateTime.value = "16:00";
    domRefs.calendarCreateDuration.value = "45";
    await domRefs.calendarCreateForm._listeners.submit(submitEvent);

    assert.strictEqual(updateMessage.type, "calendar-update-event");
    assert.strictEqual(addGuestsMessage, null);
    assert.strictEqual(domRefs.calendarCreateModal.classList.contains("hidden"), true);
    assert.strictEqual(state.calendarExternalEvents[0].title, "Slow save updated");
    assert.strictEqual(domRefs.notificationMessage.textContent, "");

    updateCallback({ ok: false, error: "Google save failed." });
    await flushPromises();

    assert.strictEqual(domRefs.notificationMessage.textContent, "Update failed.");
    assert.strictEqual(domRefs.notificationBanner.classList.contains("hidden"), false);
  });

  it("reports when undoing a successful Google event edit fails", async () => {
    const { initCalendarCreateModal, openCalendarEditModal } =
      await import("../src/ui/calendar-create-event.js");
    initCalendarCreateModal();
    const submitEvent = { preventDefault: () => {} };
    state.calendarExternalEvents = [
      {
        id: "evt-edit-3",
        calendarId: "cal-1",
        title: "Undo failure",
        description: "",
        attendees: [],
        start: new Date(2026, 0, 8, 17, 0, 0),
        end: new Date(2026, 0, 8, 17, 30, 0)
      }
    ];

    let updateCount = 0;
    global.chrome.runtime.sendMessage = (message, callback) => {
      if (message.type === "calendar-list") {
        callback({
          ok: true,
          calendars: [{ id: "cal-1", summary: "Work", primary: true }]
        });
        return;
      }
      if (message.type === "calendar-update-event") {
        updateCount += 1;
        callback(updateCount === 1 ? { ok: true } : { ok: false, error: "Undo rejected" });
        return;
      }
      if (message.type === "calendar-set-guests") {
        callback({ ok: true, attendees: [] });
        return;
      }
      callback({ ok: false, error: "Unexpected message" });
    };

    await openCalendarEditModal({
      id: "evt-edit-3",
      calendarId: "cal-1",
      title: "Undo failure",
      description: "",
      start: new Date(2026, 0, 8, 17, 0, 0),
      end: new Date(2026, 0, 8, 17, 30, 0)
    });

    domRefs.calendarCreateTitle.value = "Undo failure updated";
    domRefs.calendarCreateDate.value = "2026-01-08";
    domRefs.calendarCreateTime.value = "17:30";
    domRefs.calendarCreateDuration.value = "30";
    await domRefs.calendarCreateForm._listeners.submit(submitEvent);
    await flushPromises();

    assert.strictEqual(domRefs.notificationMessage.textContent, "Event updated.");
    await domRefs.notificationUndoButton.onclick();
    await flushPromises();

    assert.strictEqual(updateCount, 2);
    assert.strictEqual(domRefs.notificationMessage.textContent, "Undo failed.");
  });

  it("handles missing time inputs and response payloads without events", async () => {
    const { initCalendarCreateModal } = await import("../src/ui/calendar-create-event.js");
    initCalendarCreateModal();
    const submitEvent = { preventDefault: () => {} };

    const originalTimeInput = domRefs.calendarCreateTime;
    domRefs.calendarCreateTime = null;
    domRefs.calendarCreateCalendarSelect.value = "cal-1";
    domRefs.calendarCreateDate.value = "2026-01-08";
    await domRefs.calendarCreateForm._listeners.submit(submitEvent);
    domRefs.calendarCreateTime = originalTimeInput;

    domRefs.calendarCreateCalendarSelect.value = "cal-1";
    domRefs.calendarCreateDate.value = "2026-01-08";
    domRefs.calendarCreateTime.value = "10:00";
    domRefs.calendarCreateDuration.value = "30";
    global.chrome.runtime.sendMessage = (_message, callback) => {
      callback({ ok: true, event: null });
    };
    await domRefs.calendarCreateForm._listeners.submit(submitEvent);
  });

  it("returns early when opening without a modal element", async () => {
    const { openCalendarCreateModal } = await import("../src/ui/calendar-create-event.js");
    const originalModal = domRefs.calendarCreateModal;
    domRefs.calendarCreateModal = null;

    await openCalendarCreateModal({ dayKey: "2026-01-08", startMinutes: 60 });
    domRefs.calendarCreateModal = originalModal;
  });

  it("skips closing when the modal is missing", async () => {
    const { initCalendarCreateModal } = await import("../src/ui/calendar-create-event.js");
    initCalendarCreateModal();
    const submitEvent = { preventDefault: () => {} };
    const originalModal = domRefs.calendarCreateModal;
    domRefs.calendarCreateModal = null;

    domRefs.calendarCreateCalendarSelect.value = "cal-1";
    domRefs.calendarCreateDate.value = "2026-01-08";
    domRefs.calendarCreateTime.value = "10:00";
    domRefs.calendarCreateDuration.value = "30";
    global.chrome.runtime.sendMessage = (_message, callback) => {
      callback({
        ok: true,
        event: {
          id: "evt-2",
          calendarId: "cal-1",
          title: "Meeting",
          start: new Date(2026, 0, 8, 10, 0, 0).toISOString(),
          end: new Date(2026, 0, 8, 10, 30, 0).toISOString()
        }
      });
    };

    await domRefs.calendarCreateForm._listeners.submit(submitEvent);
    domRefs.calendarCreateModal = originalModal;
  });

  it("falls back to empty calendars when the runtime errors", async () => {
    const { openCalendarCreateModal } = await import("../src/ui/calendar-create-event.js");
    global.chrome.runtime.lastError = { message: "boom" };
    global.chrome.runtime.sendMessage = (_message, callback) => {
      callback({ ok: true, calendars: [{ id: "cal-1", summary: "Work" }] });
    };

    await openCalendarCreateModal({ dayKey: "2026-01-08", startMinutes: 60 });
    const select = domRefs.calendarCreateCalendarSelect;
    assert.strictEqual(select.value, "");
    assert.strictEqual(select.children[0].textContent, "No calendars available");
    global.chrome.runtime.lastError = null;
  });

  it("keeps the modal open on backdrop clicks and dismisses the date picker first with Escape", async () => {
    const {
      initCalendarCreateModal,
      openCalendarCreateModal
    } = await import("../src/ui/calendar-create-event.js");
    let keydownHandler = null;
    global.document.addEventListener = (type, handler) => {
      if (type === "keydown") {
        keydownHandler = handler;
      }
    };
    global.document.removeEventListener = () => {};

    const datePicker = new FakeElement();
    datePicker.querySelector = (selector) => selector === "[data-date-picker-cancel]"
      ? { click: () => datePicker.classList.add("hidden") }
      : null;
    elementMap.set("date-picker-modal", datePicker);
    try {
      initCalendarCreateModal();
      await openCalendarCreateModal({ dayKey: "2026-01-08", startMinutes: 60 });

      assert.strictEqual(domRefs.calendarCreateModal._listeners.click, undefined);
      keydownHandler({ key: "Escape" });
      assert.strictEqual(datePicker.classList.contains("hidden"), true);
      assert.strictEqual(domRefs.calendarCreateModal.classList.contains("hidden"), false);

      keydownHandler({ key: "Escape" });
      assert.strictEqual(domRefs.calendarCreateModal.classList.contains("hidden"), true);
    } finally {
      elementMap.delete("date-picker-modal");
    }
  });

  it("does not register a document click listener for modal dismissal", async () => {
    const { initCalendarCreateModal } = await import("../src/ui/calendar-create-event.js");
    let documentClickHandler = null;
    global.document.addEventListener = (type, handler) => {
      if (type === "click") {
        documentClickHandler = handler;
      }
    };
    global.document.removeEventListener = () => {};
    initCalendarCreateModal();
    assert.strictEqual(documentClickHandler, null);
  });

  it("guards init and cleanup when missing modal refs", async () => {
    const {
      initCalendarCreateModal,
      cleanupCalendarCreateModal
    } = await import("../src/ui/calendar-create-event.js");

    const originalModal = domRefs.calendarCreateModal;
    const originalForm = domRefs.calendarCreateForm;
    domRefs.calendarCreateModal = null;
    domRefs.calendarCreateForm = null;

    assert.doesNotThrow(() => initCalendarCreateModal());
    assert.doesNotThrow(() => cleanupCalendarCreateModal());

    domRefs.calendarCreateModal = originalModal;
    domRefs.calendarCreateForm = originalForm;
  });

  it("skips re-initializing the modal when already ready", async () => {
    const { initCalendarCreateModal } = await import("../src/ui/calendar-create-event.js");
    initCalendarCreateModal();
    assert.strictEqual(domRefs.calendarCreateModal.dataset.modalReady, "true");
    assert.doesNotThrow(() => initCalendarCreateModal());
  });

  it("ignores draft input updates before a draft is created", async () => {
    const { initCalendarCreateModal, cleanupCalendarCreateModal } =
      await import("../src/ui/calendar-create-event.js");
    initCalendarCreateModal();

    assert.strictEqual(domRefs.calendarCreateTitle._listeners.input, undefined);
    assert.doesNotThrow(() => domRefs.calendarCreateTime._listeners.change());

    cleanupCalendarCreateModal();
    assert.doesNotThrow(() => cleanupCalendarCreateModal());
  });

  it("handles submit errors without a message", async () => {
    const { initCalendarCreateModal } = await import("../src/ui/calendar-create-event.js");
    initCalendarCreateModal();
    const submitEvent = { preventDefault: () => {} };

    domRefs.calendarCreateCalendarSelect.value = "cal-1";
    domRefs.calendarCreateDate.value = "2026-01-08";
    domRefs.calendarCreateTime.value = "10:00";
    domRefs.calendarCreateDuration.value = "30";
    global.chrome.runtime.sendMessage = () => {
      throw {};
    };

    await domRefs.calendarCreateForm._listeners.submit(submitEvent);
  });
});
