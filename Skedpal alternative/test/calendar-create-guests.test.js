import assert from "assert";
import { beforeEach, describe, it } from "mocha";

import {
  applyUpdatedEventAttendees,
  buildGuestEmailResult,
  clearCalendarGuestsInput,
  fillCalendarEventGuestsInput,
  fillCalendarGuestsInput,
  fillSubsectionGuestsInput,
  fillTaskGuestsInput,
  getSavedGuestEmailValue,
  rememberGuestEmails,
  setCalendarGuestsFieldVisible,
  setupCalendarGuestPicker,
  setupSubsectionGuestPicker,
  setupTaskGuestPicker,
  syncCalendarGuestPicker,
  syncSubsectionGuestPicker,
  syncTaskGuestPicker,
  submitAddGuestsPayload
} from "../src/ui/calendar-create-guests.js";
import { state } from "../src/ui/state/page-state.js";
import { DEFAULT_SETTINGS } from "../src/data/db.js";

class FakeNode {
  constructor(tagName = "div") {
    this.tagName = tagName.toUpperCase();
    this.hidden = false;
    this.value = "";
    this.textContent = "";
    this.style = {};
    this.dataset = {};
    this.attributes = {};
    this.children = [];
    this.parentElement = null;
    this._listeners = {};
    this.classes = new Set();
    this.classList = {
      add: (name) => {
        this.classes.add(name);
      },
      remove: (name) => {
        this.classes.delete(name);
      },
      toggle: (name, force) => {
        if (force) {
          this.classes.add(name);
        } else {
          this.classes.delete(name);
        }
      }
    };
  }

  set innerHTML(_value) {
    this.children = [];
  }

  get innerHTML() {
    return "";
  }

  appendChild(child) {
    child.parentElement = this;
    this.children.push(child);
    return child;
  }

  setAttribute(name, value) {
    this.attributes[name] = String(value);
    if (name === "role") {
      this.role = String(value);
    }
  }

  addEventListener(type, handler) {
    this._listeners[type] = handler;
  }

  removeEventListener(type, handler) {
    if (this._listeners[type] === handler) {
      delete this._listeners[type];
    }
  }

  focus() {
    global.document.activeElement = this;
    this._listeners.focus?.({ target: this });
  }

  closest(selector) {
    if (selector === "[data-guest-email]" && this.dataset?.guestEmail) {
      return this;
    }
    if (
      selector.startsWith(".") &&
      String(this.className || "").split(/\s+/).includes(selector.slice(1))
    ) {
      return this;
    }
    return this.parentElement?.closest?.(selector) || null;
  }
}

describe("calendar create guests", () => {
  beforeEach(() => {
    state.settingsCache = { ...DEFAULT_SETTINGS };
    state.pendingSettingsSave = null;
    state.calendarExternalEvents = [];
  });

  it("normalizes guest email input and rejects invalid entries", () => {
    assert.deepStrictEqual(
      buildGuestEmailResult("A@example.com, a@example.com; b@example.com").guestEmails,
      ["a@example.com", "b@example.com"]
    );
    assert.strictEqual(buildGuestEmailResult("bad-email").error, "Enter a valid guest email.");
  });

  it("toggles and clears the edit guest field", () => {
    const field = new FakeNode();
    const input = new FakeNode();

    setCalendarGuestsFieldVisible(field, false);
    assert.strictEqual(field.hidden, true);
    assert.strictEqual(field.style.display, "none");

    setCalendarGuestsFieldVisible(field, true);
    assert.strictEqual(field.hidden, false);
    assert.strictEqual(field.style.display, "");

    input.value = "guest@example.com";
    clearCalendarGuestsInput(input);
    assert.strictEqual(input.value, "");
    assert.doesNotThrow(() => {
      setCalendarGuestsFieldVisible(null, true);
      clearCalendarGuestsInput(null);
    });
  });

  it("prefills and remembers guest emails from settings", async () => {
    const input = new FakeNode();
    state.settingsCache = {
      ...state.settingsCache,
      lastCalendarGuestEmails: ["A@example.com", "b@example.com"]
    };

    fillCalendarGuestsInput(input);
    assert.strictEqual(input.value, "a@example.com, b@example.com");
    assert.strictEqual(getSavedGuestEmailValue(), "a@example.com, b@example.com");
    fillCalendarEventGuestsInput(input, {
      attendees: [{ email: "Actual@example.com" }, { email: "actual@example.com" }]
    });
    assert.strictEqual(input.value, "actual@example.com");

    let savedSettings = null;
    await rememberGuestEmails(["C@example.com", "c@example.com"], async (settings) => {
      savedSettings = settings;
      return settings;
    });
    assert.deepStrictEqual(state.settingsCache.lastCalendarGuestEmails, ["c@example.com"]);
    assert.deepStrictEqual(savedSettings.lastCalendarGuestEmails, ["c@example.com"]);
  });

  it("adds guests through the picker dropdown and chip controls", () => {
    const originalDocument = global.document;
    const picker = new FakeNode("div");
    picker.className = "calendar-guest-picker";
    const refs = {
      calendarCreateGuests: new FakeNode("input"),
      calendarCreateGuestsEntry: new FakeNode("input"),
      calendarCreateGuestsMenu: new FakeNode("div"),
      calendarCreateGuestsChips: new FakeNode("div")
    };
    global.document = {
      activeElement: null,
      createElement: (tagName) => new FakeNode(tagName)
    };
    try {
      picker.appendChild(refs.calendarCreateGuestsChips);
      picker.appendChild(refs.calendarCreateGuestsEntry);
      picker.appendChild(refs.calendarCreateGuestsMenu);
      const cleanup = setupCalendarGuestPicker(refs);
      refs.calendarCreateGuestsEntry.focus();
      refs.calendarCreateGuestsEntry.value = "Guest@example.com";
      syncCalendarGuestPicker(refs);
      assert.strictEqual(refs.calendarCreateGuestsEntry.attributes["aria-expanded"], "true");
      refs.calendarCreateGuestsEntry._listeners.input({ target: refs.calendarCreateGuestsEntry });
      assert.strictEqual(refs.calendarCreateGuestsMenu.children.length, 1);
      assert.strictEqual(refs.calendarCreateGuestsMenu.children[0].textContent, "Add guest@example.com");

      refs.calendarCreateGuestsEntry._listeners.keydown({
        key: "Enter",
        preventDefault: () => {}
      });
      assert.strictEqual(refs.calendarCreateGuests.value, "guest@example.com");
      assert.strictEqual(refs.calendarCreateGuestsChips.children.length, 1);
      assert.strictEqual(refs.calendarCreateGuestsChips.children[0].children[0].title, "guest@example.com");

      assert.strictEqual(
        refs.calendarCreateGuestsChips.children[0].children[0].attributes["data-test-skedpal"],
        "calendar-create-guest-chip-label"
      );
      refs.calendarCreateGuestsChips._listeners.click({ target: refs.calendarCreateGuestsChips });
      assert.strictEqual(refs.calendarCreateGuests.value, "guest@example.com");
      refs.calendarCreateGuestsChips._listeners.click({ target: refs.calendarCreateGuestsChips.children[0].children[0] });
      assert.strictEqual(refs.calendarCreateGuests.value, "guest@example.com");
      let shellPrevented = false;
      picker._listeners.mousedown({
        target: picker,
        preventDefault: () => { shellPrevented = true; }
      });
      assert.strictEqual(shellPrevented, true);
      assert.strictEqual(global.document.activeElement, refs.calendarCreateGuestsEntry);
      assert.strictEqual(refs.calendarCreateGuests.value, "guest@example.com");
      let shellClickPrevented = false;
      let shellClickStopped = false;
      picker._listeners.click({
        target: picker,
        preventDefault: () => { shellClickPrevented = true; },
        stopPropagation: () => { shellClickStopped = true; }
      });
      assert.strictEqual(shellClickPrevented, true);
      assert.strictEqual(shellClickStopped, true);
      assert.strictEqual(refs.calendarCreateGuests.value, "guest@example.com");
      const remove = refs.calendarCreateGuestsChips.children[0].children[1];
      refs.calendarCreateGuestsChips._listeners.click({ target: remove });
      assert.strictEqual(refs.calendarCreateGuests.value, "");
      cleanup();
      assert.strictEqual(refs.calendarCreateGuestsEntry._listeners.input, undefined);
      assert.strictEqual(picker._listeners.click, undefined);
    } finally {
      global.document = originalDocument;
    }
  });

  it("reuses the guest picker for task guest fields", () => {
    const originalDocument = global.document;
    const refs = {
      taskGuestsInput: new FakeNode("input"),
      taskGuestsEntry: new FakeNode("input"),
      taskGuestsMenu: new FakeNode("div"),
      taskGuestsChips: new FakeNode("div")
    };
    global.document = {
      activeElement: null,
      createElement: (tagName) => new FakeNode(tagName)
    };
    try {
      fillTaskGuestsInput(refs.taskGuestsInput, {
        guestEmails: ["Owner@example.com", "owner@example.com"]
      });
      assert.strictEqual(refs.taskGuestsInput.value, "owner@example.com");
      syncTaskGuestPicker(refs);
      assert.strictEqual(refs.taskGuestsChips.children.length, 1);

      const cleanup = setupTaskGuestPicker(refs);
      refs.taskGuestsEntry.focus();
      refs.taskGuestsEntry.value = "Guest@example.com";
      refs.taskGuestsEntry._listeners.input({ target: refs.taskGuestsEntry });
      assert.strictEqual(
        refs.taskGuestsMenu.children[0].attributes["data-test-skedpal"],
        "task-guests-option"
      );
      refs.taskGuestsEntry._listeners.keydown({
        key: "Enter",
        preventDefault: () => {}
      });

      assert.strictEqual(refs.taskGuestsInput.value, "owner@example.com, guest@example.com");
      assert.strictEqual(
        refs.taskGuestsChips.children[0].attributes["data-test-skedpal"],
        "task-guest-chip"
      );
      assert.strictEqual(
        refs.taskGuestsChips.children[0].children[0].attributes["data-test-skedpal"],
        "task-guest-chip-label"
      );
      assert.strictEqual(
        refs.taskGuestsChips.children[0].children[1].attributes["data-test-skedpal"],
        "task-guest-remove"
      );
      syncTaskGuestPicker({});
      setupTaskGuestPicker({})();
      cleanup();
    } finally {
      global.document = originalDocument;
    }
  });

  it("reuses the task-style guest picker for subsection defaults", () => {
    const originalDocument = global.document;
    const refs = {
      subsectionTaskGuestsInput: new FakeNode("input"),
      subsectionTaskGuestsEntry: new FakeNode("input"),
      subsectionTaskGuestsMenu: new FakeNode("div"),
      subsectionTaskGuestsChips: new FakeNode("div")
    };
    global.document = {
      activeElement: null,
      createElement: (tagName) => new FakeNode(tagName)
    };
    try {
      fillSubsectionGuestsInput(refs.subsectionTaskGuestsInput, {
        guestEmails: ["Owner@example.com", "owner@example.com"]
      });
      assert.strictEqual(refs.subsectionTaskGuestsInput.value, "owner@example.com");
      syncSubsectionGuestPicker(refs);
      assert.strictEqual(refs.subsectionTaskGuestsChips.children.length, 1);

      const cleanup = setupSubsectionGuestPicker(refs);
      refs.subsectionTaskGuestsEntry.focus();
      refs.subsectionTaskGuestsEntry.value = "Guest@example.com";
      refs.subsectionTaskGuestsEntry._listeners.input({ target: refs.subsectionTaskGuestsEntry });

      assert.strictEqual(
        refs.subsectionTaskGuestsMenu.children[0].attributes["data-test-skedpal"],
        "subsection-task-guests-option"
      );
      assert.ok(refs.subsectionTaskGuestsMenu.children[0].className.includes("task-custom-select__option"));

      refs.subsectionTaskGuestsEntry._listeners.keydown({
        key: "Enter",
        preventDefault: () => {}
      });

      assert.strictEqual(refs.subsectionTaskGuestsInput.value, "owner@example.com, guest@example.com");
      assert.strictEqual(
        refs.subsectionTaskGuestsChips.children[0].attributes["data-test-skedpal"],
        "subsection-task-guest-chip"
      );
      assert.strictEqual(
        refs.subsectionTaskGuestsChips.children[0].children[0].attributes["data-test-skedpal"],
        "subsection-task-guest-chip-label"
      );
      assert.strictEqual(
        refs.subsectionTaskGuestsChips.children[0].children[1].attributes["data-test-skedpal"],
        "subsection-task-guest-remove"
      );
      syncSubsectionGuestPicker({});
      setupSubsectionGuestPicker({})();
      cleanup();
    } finally {
      global.document = originalDocument;
    }
  });

  it("shows saved guest suggestions and supports keyboard dropdown controls", () => {
    const originalDocument = global.document;
    const originalSetTimeout = global.setTimeout;
    const originalClearTimeout = global.clearTimeout;
    const refs = {
      calendarCreateGuests: new FakeNode("input"),
      calendarCreateGuestsEntry: new FakeNode("input"),
      calendarCreateGuestsMenu: new FakeNode("div"),
      calendarCreateGuestsChips: new FakeNode("div")
    };
    state.settingsCache = {
      ...state.settingsCache,
      lastCalendarGuestEmails: ["saved@example.com", "other@example.com"]
    };
    global.document = {
      activeElement: null,
      createElement: (tagName) => new FakeNode(tagName)
    };
    global.setTimeout = (callback) => {
      callback();
      return 1;
    };
    global.clearTimeout = () => {};
    try {
      const cleanup = setupCalendarGuestPicker(refs);
      refs.calendarCreateGuestsEntry.focus();
      assert.strictEqual(refs.calendarCreateGuestsMenu.children.length, 2);
      assert.strictEqual(refs.calendarCreateGuestsMenu.children[0].textContent, "saved@example.com");

      let prevented = false;
      refs.calendarCreateGuestsMenu._listeners.mousedown({ preventDefault: () => { prevented = true; } });
      assert.strictEqual(prevented, true);

      refs.calendarCreateGuestsMenu._listeners.click({ target: refs.calendarCreateGuestsMenu.children[0] });
      assert.strictEqual(refs.calendarCreateGuests.value, "saved@example.com");
      refs.calendarCreateGuestsEntry._listeners.keydown({ key: "Backspace" });
      assert.strictEqual(refs.calendarCreateGuests.value, "");

      refs.calendarCreateGuestsEntry.focus();
      refs.calendarCreateGuestsEntry.value = "saved";
      refs.calendarCreateGuestsEntry._listeners.input({ target: refs.calendarCreateGuestsEntry });
      assert.strictEqual(refs.calendarCreateGuestsMenu.children.length, 1);
      refs.calendarCreateGuestsEntry._listeners.keydown({ key: "Escape" });
      assert.strictEqual(refs.calendarCreateGuestsEntry.attributes["aria-expanded"], "false");
      assert.strictEqual(refs.calendarCreateGuestsMenu.classes.has("hidden"), true);
      refs.calendarCreateGuestsEntry._listeners.blur();
      assert.strictEqual(refs.calendarCreateGuestsMenu.classes.has("hidden"), true);
      refs.calendarCreateGuestsMenu._listeners.click({ target: new FakeNode("span") });
      cleanup();
    } finally {
      global.document = originalDocument;
      global.setTimeout = originalSetTimeout;
      global.clearTimeout = originalClearTimeout;
    }
  });

  it("returns a noop cleanup when guest picker elements are unavailable", () => {
    assert.doesNotThrow(() => setupCalendarGuestPicker({})());
  });

  it("keeps remembered guest emails locally when saving settings fails", async () => {
    const originalWarn = console.warn;
    let warned = false;
    console.warn = () => { warned = true; };
    try {
      const result = await rememberGuestEmails(["Warn@example.com"], async () => {
        throw new Error("save failed");
      });
      assert.strictEqual(warned, true);
      assert.deepStrictEqual(result.lastCalendarGuestEmails, ["warn@example.com"]);
      assert.deepStrictEqual(state.settingsCache.lastCalendarGuestEmails, ["warn@example.com"]);
    } finally {
      console.warn = originalWarn;
    }
  });

  it("updates local attendees and handles empty or failed guest payloads", async () => {
    state.calendarExternalEvents = [
      { id: "evt-1", calendarId: "cal-1", attendees: [] }
    ];
    applyUpdatedEventAttendees(
      { eventId: "evt-1", calendarId: "cal-1" },
      [{ email: "guest@example.com" }]
    );
    assert.strictEqual(state.calendarExternalEvents[0].attendees[0].email, "guest@example.com");
    applyUpdatedEventAttendees(
      { eventId: "evt-2", calendarId: "cal-1" },
      [{ email: "other@example.com" }]
    );
    assert.strictEqual(state.calendarExternalEvents[0].attendees[0].email, "guest@example.com");
    assert.doesNotThrow(() => applyUpdatedEventAttendees({}, []));

    assert.deepStrictEqual(await submitAddGuestsPayload(null, { guestEmails: [] }), []);
    let setGuestsMessage = null;
    assert.deepStrictEqual(await submitAddGuestsPayload({
      sendMessage: (message, callback) => {
        setGuestsMessage = message;
        callback({ ok: true, attendees: [] });
      }
    }, {
      calendarId: "cal-1",
      eventId: "evt-1",
      guestEmails: [],
      syncGuestList: true
    }), []);
    assert.strictEqual(setGuestsMessage.type, "calendar-set-guests");
    assert.deepStrictEqual(setGuestsMessage.emails, []);
    assert.deepStrictEqual(await submitAddGuestsPayload({
      sendMessage: (_message, callback) => callback({ ok: true })
    }, {
      calendarId: "cal-1",
      eventId: "evt-1",
      guestEmails: ["guest@example.com"]
    }), []);
    await assert.rejects(
      () => submitAddGuestsPayload({
        sendMessage: (_message, callback) => callback({ ok: false, error: "No access" })
      }, {
        calendarId: "cal-1",
        eventId: "evt-1",
        guestEmails: ["guest@example.com"]
      }),
      (error) => error.message === "No access" && error.userMessage === "Guest update failed."
    );
    await assert.rejects(
      () => submitAddGuestsPayload({
        lastError: { message: "Runtime failed" },
        sendMessage: (_message, callback) => callback({ ok: false })
      }, {
        calendarId: "cal-1",
        eventId: "evt-1",
        guestEmails: ["guest@example.com"]
      }),
      (error) => error.message === "Runtime failed" && error.userMessage === "Guest update failed."
    );
  });
});
