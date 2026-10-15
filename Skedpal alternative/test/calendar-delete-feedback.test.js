import assert from "assert";
import { afterEach, beforeEach, describe, it } from "mocha";

class FakeElement {
  constructor(tagName = "div") {
    this.tagName = tagName.toUpperCase();
    this.textContent = "";
    this.value = "";
    this.disabled = false;
    this.dataset = {};
    this.children = [];
    this.style = {
      setProperty: () => {}
    };
    this._classSet = new Set();
    this.classList = {
      add: (...names) => names.forEach((name) => this._classSet.add(name)),
      remove: (...names) => names.forEach((name) => this._classSet.delete(name)),
      toggle: (name, force) => {
        if (force === undefined) {
          if (this._classSet.has(name)) {
            this._classSet.delete(name);
          } else {
            this._classSet.add(name);
          }
          return;
        }
        if (force) {
          this._classSet.add(name);
        } else {
          this._classSet.delete(name);
        }
      },
      contains: (name) => this._classSet.has(name)
    };
  }
}

function buildDeleteButton(options = {}) {
  const {
    eventId = "evt-1",
    calendarId = "cal-1",
    eventTitle = "Focus block"
  } = options;
  const button = new FakeElement("button");
  button.dataset.eventId = eventId;
  button.dataset.calendarId = calendarId;
  button.dataset.eventTitle = eventTitle;
  return button;
}

const originalDocument = global.document;
const originalWindow = global.window;
const originalChrome = global.chrome;
const originalConsoleError = console.error;
const originalConsoleWarn = console.warn;

describe("calendar external delete feedback", () => {
  let domRefs = null;
  let state = null;
  let nodes = null;
  let originalRefs = null;
  let cleanupFns = null;

  async function importCalendarModule(query) {
    const calendarModule = await import(`../src/ui/calendar.js?test=${query}`);
    cleanupFns.push(calendarModule.cleanupCalendarView);
    return calendarModule;
  }

  async function importUndoModule(query) {
    return import(`../src/ui/calendar-external-delete-undo.js?test=${query}`);
  }

  beforeEach(async () => {
    console.error = () => {};
    console.warn = () => {};
    cleanupFns = [];
    nodes = {
      banner: new FakeElement("div"),
      message: new FakeElement("span"),
      undo: new FakeElement("button"),
      close: new FakeElement("button"),
      title: new FakeElement("div")
    };
    nodes.banner.classList.add("hidden");
    global.document = {
      createElement: (tagName) => new FakeElement(tagName),
      getElementById: (id) => {
        if (id === "notification-banner") {return nodes.banner;}
        if (id === "notification-message") {return nodes.message;}
        if (id === "notification-undo") {return nodes.undo;}
        if (id === "notification-close") {return nodes.close;}
        if (id === "calendar-title") {return nodes.title;}
        return null;
      },
      querySelectorAll: () => [],
      querySelector: () => null
    };
    global.window = globalThis;
    global.window.confirm = () => true;
    global.chrome = {
      runtime: {
        lastError: null,
        sendMessage: (_payload, callback) => callback({ ok: true })
      }
    };

    ({ domRefs } = await import("../src/ui/constants.js"));
    ({ state } = await import("../src/ui/state/page-state.js"));

    originalRefs = {
      notificationBanner: domRefs.notificationBanner,
      notificationMessage: domRefs.notificationMessage,
      notificationUndoButton: domRefs.notificationUndoButton,
      notificationCloseButton: domRefs.notificationCloseButton,
      calendarTitle: domRefs.calendarTitle,
      calendarGrid: domRefs.calendarGrid
    };

    domRefs.notificationBanner = nodes.banner;
    domRefs.notificationMessage = nodes.message;
    domRefs.notificationUndoButton = nodes.undo;
    domRefs.notificationCloseButton = nodes.close;
    domRefs.calendarTitle = nodes.title;
    domRefs.calendarGrid = null;
    domRefs.tasksCalendarSplitWrap = null;
    domRefs.appShell = null;

    state.calendarAnchorDate = new Date(2026, 0, 8);
    state.calendarViewMode = "week";
    state.calendarExternalEvents = [
      {
        id: "evt-1",
        calendarId: "cal-1",
        title: "Focus block",
        start: new Date("2026-01-08T09:00:00.000Z"),
        end: new Date("2026-01-08T09:30:00.000Z")
      }
    ];
    state.calendarExternalRangeKey = "";
    state.calendarExternalRange = null;
    state.calendarExternalDeletedKeys = new Set();
    state.calendarExternalAllowFetch = false;
  });

  afterEach(() => {
    cleanupFns.forEach((cleanup) => cleanup?.());
    console.error = originalConsoleError;
    console.warn = originalConsoleWarn;
    if (domRefs && originalRefs) {
      domRefs.notificationBanner = originalRefs.notificationBanner;
      domRefs.notificationMessage = originalRefs.notificationMessage;
      domRefs.notificationUndoButton = originalRefs.notificationUndoButton;
      domRefs.notificationCloseButton = originalRefs.notificationCloseButton;
      domRefs.calendarTitle = originalRefs.calendarTitle;
      domRefs.calendarGrid = originalRefs.calendarGrid;
    }
    global.document = originalDocument;
    global.window = originalWindow || globalThis;
    global.window.setTimeout = global.setTimeout;
    global.window.clearTimeout = global.clearTimeout;
    global.chrome = originalChrome;
  });

  it("shows deleting feedback immediately and success after completion", async () => {
    let deleteCallback = null;
    global.chrome.runtime.sendMessage = (_payload, callback) => {
      deleteCallback = callback;
    };

    const { deleteExternalEvent } = await importCalendarModule("calendar-delete-feedback-success");
    const button = buildDeleteButton();
    const pendingDelete = deleteExternalEvent(button);

    assert.strictEqual(nodes.message.textContent, "Deleting event...");
    assert.strictEqual(button.disabled, true);
    assert.strictEqual(state.calendarExternalEvents.length, 0);

    deleteCallback({ ok: true });
    await pendingDelete;

    assert.strictEqual(state.calendarExternalEvents.length, 0);
    assert.strictEqual(state.calendarExternalAllowFetch, true);
    assert.strictEqual(nodes.message.textContent, "Event deleted.");
    assert.strictEqual(nodes.undo.classList.contains("hidden"), false);
    assert.strictEqual(typeof nodes.undo.onclick, "function");
    assert.strictEqual(button.disabled, false);
  });

  it("treats missing delete responses as successful stale cleanup", async () => {
    let deleteCallback = null;
    global.chrome.runtime.sendMessage = (_payload, callback) => {
      deleteCallback = callback;
    };

    const { deleteExternalEvent } = await importCalendarModule("calendar-delete-feedback-stale-response");
    const button = buildDeleteButton();
    const pendingDelete = deleteExternalEvent(button);

    assert.strictEqual(state.calendarExternalEvents.length, 0);
    deleteCallback({
      ok: false,
      status: 404,
      error: "Google Calendar delete error (404): Not Found"
    });
    await pendingDelete;

    assert.strictEqual(state.calendarExternalEvents.length, 0);
    assert.strictEqual(state.calendarExternalDeletedKeys.has("cal-1:evt-1"), true);
    assert.strictEqual(state.calendarExternalAllowFetch, true);
    assert.strictEqual(nodes.message.textContent, "Event deleted.");
    assert.strictEqual(button.disabled, false);
  });

  it("treats gone delete errors as successful stale cleanup", async () => {
    global.chrome.runtime.sendMessage = (_payload, callback) => {
      global.chrome.runtime.lastError = {
        message: "Google Calendar delete error (410): Gone"
      };
      callback({ ok: false });
      global.chrome.runtime.lastError = null;
    };

    const { deleteExternalEvent } = await importCalendarModule("calendar-delete-feedback-stale-error");
    const button = buildDeleteButton();
    const pendingDelete = deleteExternalEvent(button);

    assert.strictEqual(state.calendarExternalEvents.length, 0);
    await pendingDelete;

    assert.strictEqual(state.calendarExternalEvents.length, 0);
    assert.strictEqual(state.calendarExternalDeletedKeys.has("cal-1:evt-1"), true);
    assert.strictEqual(state.calendarExternalAllowFetch, true);
    assert.strictEqual(nodes.message.textContent, "Event deleted.");
    assert.strictEqual(button.disabled, false);
  });

  it("restores a deleted external event from undo", async () => {
    const messages = [];
    const callbacks = [];
    global.chrome.runtime.sendMessage = (payload, callback) => {
      messages.push(payload);
      callbacks.push(callback);
    };

    const { deleteExternalEvent } = await importCalendarModule("calendar-delete-feedback-undo");
    const button = buildDeleteButton();
    const pendingDelete = deleteExternalEvent(button);

    assert.strictEqual(messages[0].type, "calendar-delete-event");
    callbacks[0]({ ok: true });
    await pendingDelete;

    assert.strictEqual(state.calendarExternalEvents.length, 0);
    assert.strictEqual(state.calendarExternalDeletedKeys.has("cal-1:evt-1"), true);
    assert.strictEqual(typeof nodes.undo.onclick, "function");

    const pendingUndo = nodes.undo.onclick();
    assert.strictEqual(messages[1].type, "calendar-create-event");
    assert.strictEqual(messages[1].calendarId, "cal-1");
    assert.strictEqual(messages[1].title, "Focus block");
    callbacks[1]({
      ok: true,
      event: {
        id: "evt-restored",
        calendarId: "cal-1",
        title: "Focus block",
        start: "2026-01-08T09:00:00.000Z",
        end: "2026-01-08T09:30:00.000Z"
      }
    });
    await pendingUndo;

    assert.strictEqual(state.calendarExternalEvents.length, 1);
    assert.strictEqual(state.calendarExternalEvents[0].id, "evt-restored");
    assert.strictEqual(state.calendarExternalEvents[0].calendarId, "cal-1");
    assert.ok(state.calendarExternalEvents[0].start instanceof Date);
    assert.strictEqual(state.calendarExternalDeletedKeys.has("cal-1:evt-1"), false);
    assert.strictEqual(state.calendarExternalAllowFetch, true);
  });

  it("keeps the event deleted when undo restore returns invalid data", async () => {
    const messages = [];
    const callbacks = [];
    global.chrome.runtime.sendMessage = (payload, callback) => {
      messages.push(payload);
      callbacks.push(callback);
    };

    const { deleteExternalEvent } = await importCalendarModule("calendar-delete-feedback-undo-invalid");
    const button = buildDeleteButton();
    const pendingDelete = deleteExternalEvent(button);

    callbacks[0]({ ok: true });
    await pendingDelete;

    const pendingUndo = nodes.undo.onclick();
    callbacks[1]({
      ok: true,
      event: {
        calendarId: "cal-1",
        title: "Focus block",
        start: "2026-01-08T09:00:00.000Z",
        end: "2026-01-08T09:30:00.000Z"
      }
    });
    await pendingUndo;

    assert.strictEqual(messages[1].type, "calendar-create-event");
    assert.strictEqual(state.calendarExternalEvents.length, 0);
    assert.strictEqual(state.calendarExternalDeletedKeys.has("cal-1:evt-1"), true);
    assert.strictEqual(nodes.message.textContent, "Restore failed.");
  });

  it("keeps the event deleted when undo restore is rejected", async () => {
    const messages = [];
    const callbacks = [];
    global.chrome.runtime.sendMessage = (payload, callback) => {
      messages.push(payload);
      callbacks.push(callback);
    };

    const { deleteExternalEvent } = await importCalendarModule("calendar-delete-feedback-undo-rejected");
    const button = buildDeleteButton();
    const pendingDelete = deleteExternalEvent(button);

    callbacks[0]({ ok: true });
    await pendingDelete;

    const pendingUndo = nodes.undo.onclick();
    callbacks[1]({ ok: false, error: "Create failed" });
    await pendingUndo;

    assert.strictEqual(messages[1].type, "calendar-create-event");
    assert.strictEqual(state.calendarExternalEvents.length, 0);
    assert.strictEqual(state.calendarExternalDeletedKeys.has("cal-1:evt-1"), true);
    assert.strictEqual(nodes.message.textContent, "Restore failed.");
  });

  it("does not restore a deleted external event without valid dates", async () => {
    let messageSent = false;
    global.chrome.runtime.sendMessage = () => {
      messageSent = true;
    };

    const { undoExternalDelete } = await importUndoModule("calendar-delete-feedback-undo-invalid-dates");
    await undoExternalDelete({
      removed: {
        event: {
          id: "evt-1",
          calendarId: "cal-1",
          title: "Focus block",
          start: "",
          end: ""
        }
      },
      runtime: global.chrome.runtime
    });

    assert.strictEqual(messageSent, false);
    assert.strictEqual(nodes.message.textContent, "Restore failed.");
  });

  it("keeps an event hidden locally when delete fails", async () => {
    let deleteCallback = null;
    global.chrome.runtime.sendMessage = (_payload, callback) => {
      deleteCallback = callback;
    };

    const { deleteExternalEvent } = await importCalendarModule("calendar-delete-feedback-failure");
    const button = buildDeleteButton();
    const pendingDelete = deleteExternalEvent(button);

    assert.strictEqual(state.calendarExternalEvents.length, 0);
    assert.strictEqual(nodes.message.textContent, "Deleting event...");

    deleteCallback({ ok: false, error: "Delete failed" });
    await pendingDelete;

    assert.strictEqual(state.calendarExternalEvents.length, 0);
    assert.strictEqual(state.calendarExternalDeletedKeys.has("cal-1:evt-1"), true);
    assert.strictEqual(state.calendarExternalAllowFetch, true);
    assert.strictEqual(
      state.settingsCache.googleCalendarEventOverrides["cal-1::evt-1"].hidden,
      true
    );
    assert.strictEqual(nodes.message.textContent, "Delete failed; event hidden locally.");
    assert.strictEqual(nodes.undo.classList.contains("hidden"), false);
    assert.strictEqual(typeof nodes.undo.onclick, "function");
    assert.strictEqual(button.disabled, false);

    await nodes.undo.onclick();

    assert.strictEqual(state.calendarExternalEvents.length, 1);
    assert.strictEqual(state.calendarExternalDeletedKeys.has("cal-1:evt-1"), false);
    assert.strictEqual(
      state.settingsCache.googleCalendarEventOverrides["cal-1::evt-1"].hidden,
      undefined
    );
    assert.strictEqual(nodes.message.textContent, "Event restored locally.");
  });

  it("queues rapid deletes and processes both requests", async () => {
    const deleteCallbacks = [];
    global.chrome.runtime.sendMessage = (_payload, callback) => {
      deleteCallbacks.push(callback);
    };

    state.calendarExternalEvents = [
      {
        id: "evt-1",
        calendarId: "cal-1",
        title: "Focus block 1",
        start: new Date("2026-01-08T09:00:00.000Z"),
        end: new Date("2026-01-08T09:30:00.000Z")
      },
      {
        id: "evt-2",
        calendarId: "cal-1",
        title: "Focus block 2",
        start: new Date("2026-01-08T10:00:00.000Z"),
        end: new Date("2026-01-08T10:30:00.000Z")
      }
    ];

    const { deleteExternalEvent } = await importCalendarModule("calendar-delete-feedback-queue");
    const firstButton = buildDeleteButton({ eventId: "evt-1", eventTitle: "Focus block 1" });
    const secondButton = buildDeleteButton({ eventId: "evt-2", eventTitle: "Focus block 2" });

    const firstDelete = deleteExternalEvent(firstButton);
    const secondDelete = deleteExternalEvent(secondButton);

    assert.strictEqual(state.calendarExternalEvents.length, 0);
    assert.strictEqual(deleteCallbacks.length, 1);

    state.calendarExternalEvents = [
      {
        id: "evt-2",
        calendarId: "cal-1",
        title: "Focus block 2",
        start: new Date("2026-01-08T10:00:00.000Z"),
        end: new Date("2026-01-08T10:30:00.000Z")
      }
    ];

    deleteCallbacks[0]({ ok: true });
    await firstDelete;

    assert.strictEqual(deleteCallbacks.length, 2);

    deleteCallbacks[1]({ ok: true });
    await secondDelete;

    assert.strictEqual(state.calendarExternalEvents.length, 0);
    assert.strictEqual(state.calendarExternalDeletedKeys.has("cal-1:evt-2"), true);
    assert.strictEqual(state.calendarExternalAllowFetch, true);
    assert.strictEqual(firstButton.disabled, false);
    assert.strictEqual(secondButton.disabled, false);
  });

  it("keeps the third event deleted when removing three events quickly", async () => {
    const deleteCallbacks = [];
    global.chrome.runtime.sendMessage = (_payload, callback) => {
      deleteCallbacks.push(callback);
    };

    state.calendarExternalEvents = [
      {
        id: "evt-1",
        calendarId: "cal-1",
        title: "Focus block 1",
        start: new Date("2026-01-08T09:00:00.000Z"),
        end: new Date("2026-01-08T09:30:00.000Z")
      },
      {
        id: "evt-2",
        calendarId: "cal-1",
        title: "Focus block 2",
        start: new Date("2026-01-08T10:00:00.000Z"),
        end: new Date("2026-01-08T10:30:00.000Z")
      },
      {
        id: "evt-3",
        calendarId: "cal-1",
        title: "Focus block 3",
        start: new Date("2026-01-08T11:00:00.000Z"),
        end: new Date("2026-01-08T11:30:00.000Z")
      }
    ];

    const { deleteExternalEvent } = await importCalendarModule("calendar-delete-feedback-queue-three");
    const firstButton = buildDeleteButton({ eventId: "evt-1", eventTitle: "Focus block 1" });
    const secondButton = buildDeleteButton({ eventId: "evt-2", eventTitle: "Focus block 2" });
    const thirdButton = buildDeleteButton({ eventId: "evt-3", eventTitle: "Focus block 3" });

    const firstDelete = deleteExternalEvent(firstButton);
    const secondDelete = deleteExternalEvent(secondButton);
    const thirdDelete = deleteExternalEvent(thirdButton);

    assert.strictEqual(state.calendarExternalEvents.length, 0);
    assert.strictEqual(deleteCallbacks.length, 1);
    assert.strictEqual(state.calendarExternalDeletedKeys.has("cal-1:evt-3"), true);

    state.calendarExternalEvents = [
      {
        id: "evt-3",
        calendarId: "cal-1",
        title: "Focus block 3",
        start: new Date("2026-01-08T11:00:00.000Z"),
        end: new Date("2026-01-08T11:30:00.000Z")
      }
    ];

    deleteCallbacks[0]({ ok: true });
    await firstDelete;
    assert.strictEqual(deleteCallbacks.length, 2);

    state.calendarExternalEvents = [
      {
        id: "evt-3",
        calendarId: "cal-1",
        title: "Focus block 3",
        start: new Date("2026-01-08T11:00:00.000Z"),
        end: new Date("2026-01-08T11:30:00.000Z")
      }
    ];

    deleteCallbacks[1]({ ok: true });
    await secondDelete;
    assert.strictEqual(deleteCallbacks.length, 3);

    deleteCallbacks[2]({ ok: true });
    await thirdDelete;

    assert.strictEqual(state.calendarExternalEvents.length, 0);
    assert.strictEqual(state.calendarExternalDeletedKeys.has("cal-1:evt-3"), true);
    assert.strictEqual(state.calendarExternalAllowFetch, true);
    assert.strictEqual(firstButton.disabled, false);
    assert.strictEqual(secondButton.disabled, false);
    assert.strictEqual(thirdButton.disabled, false);
  });
});
