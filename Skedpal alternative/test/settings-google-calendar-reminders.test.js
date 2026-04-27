import assert from "assert";
import { afterEach, describe, it } from "mocha";

import { state } from "../src/ui/state/page-state.js";
import {
  initCalendarEventReminderSetting,
  syncBackgroundCalendarEventReminders
} from "../src/ui/settings-google-calendar-reminders.js";

class FakeInput {
  constructor() {
    this.tagName = "INPUT";
    this.value = "";
    this.min = "";
    this.max = "";
    this.handlers = {};
  }

  addEventListener(type, handler) {
    this.handlers[type] = handler;
  }

  removeEventListener(type, handler) {
    if (this.handlers[type] === handler) {
      delete this.handlers[type];
    }
  }
}

class FakeOption {
  constructor() {
    this.value = "";
    this.textContent = "";
  }
}

class FakeSelect extends FakeInput {
  constructor() {
    super();
    this.tagName = "SELECT";
    this.options = [];
  }

  set innerHTML(value) {
    this.html = value;
    this.options = [];
  }

  get innerHTML() {
    return this.html || "";
  }

  appendChild(option) {
    this.options.push(option);
    return option;
  }
}

describe("settings google calendar event reminders", () => {
  const originalChrome = globalThis.chrome;
  const originalDocument = globalThis.document;
  const originalSettings = state.settingsCache;

  afterEach(() => {
    globalThis.chrome = originalChrome;
    globalThis.document = originalDocument;
    state.settingsCache = originalSettings;
  });

  it("persists reminder minutes and syncs the background alarm", () => {
    const input = new FakeInput();
    input.value = "9";
    const sentMessages = [];
    const saved = [];
    state.settingsCache = { googleCalendarEventReminderMinutes: 4, googleCalendarIds: ["cal-1"] };
    globalThis.document = {
      getElementById: () => input
    };
    globalThis.chrome = {
      runtime: {
        lastError: null,
        sendMessage(message, callback) {
          sentMessages.push(message);
          callback();
        }
      }
    };

    const cleanup = initCalendarEventReminderSetting((partial) => saved.push(partial));
    assert.strictEqual(input.value, "4");
    assert.strictEqual(sentMessages[0].type, "calendar-event-reminder-settings-updated");
    assert.strictEqual(sentMessages[0].settings.googleCalendarEventReminderMinutes, 4);
    input.value = "9";
    input.handlers.change();

    assert.deepStrictEqual(saved, [{ googleCalendarEventReminderMinutes: 9 }]);
    assert.strictEqual(sentMessages[1].type, "calendar-event-reminder-settings-updated");
    assert.strictEqual(sentMessages[1].settings.googleCalendarEventReminderMinutes, 9);

    cleanup();
    assert.strictEqual(input.handlers.change, undefined);
  });

  it("renders the reminder choices in the default reminder dropdown", () => {
    const select = new FakeSelect();
    state.settingsCache = { googleCalendarEventReminderMinutes: 9 };
    globalThis.document = {
      getElementById: () => select,
      createElement: () => new FakeOption()
    };

    const cleanup = initCalendarEventReminderSetting(() => {});

    assert.strictEqual(select.value, "9");
    assert.ok(select.options.some((option) => option.value === "0" && option.textContent === "At time of event"));
    assert.ok(select.options.some((option) => option.value === "1" && option.textContent === "1 minute before"));
    assert.ok(select.options.some((option) => option.value === "9" && option.textContent === "9 minutes before"));

    cleanup();
  });

  it("handles missing input and runtime APIs", () => {
    globalThis.document = {
      getElementById: () => null
    };
    globalThis.chrome = {};

    const cleanup = initCalendarEventReminderSetting(() => {});
    syncBackgroundCalendarEventReminders({});

    assert.doesNotThrow(cleanup);
  });
});
