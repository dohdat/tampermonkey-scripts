import assert from "assert";
import { describe, it } from "mocha";

class FakeElement {
  constructor() {
    this.dataset = {};
    this.attributes = {};
    this.textContent = "";
    this._handlers = {};
    this._classSet = new Set();
    this.classList = {
      add: (...names) => names.forEach((name) => this._classSet.add(name)),
      remove: (...names) => names.forEach((name) => this._classSet.delete(name)),
      toggle: (name, force) => {
        if (force === undefined) {
          if (this._classSet.has(name)) {this._classSet.delete(name);}
          else {this._classSet.add(name);}
          return;
        }
        if (force) {this._classSet.add(name);}
        else {this._classSet.delete(name);}
      },
      contains: (name) => this._classSet.has(name)
    };
  }

  setAttribute(name, value) {
    this.attributes[name] = String(value);
  }

  addEventListener(type, handler) {
    this._handlers[type] = handler;
  }

  removeEventListener(type, handler) {
    if (this._handlers[type] === handler) {
      delete this._handlers[type];
    }
  }

  get listeners() {
    return this._handlers;
  }
}

const elements = new Map();

function installDomStubs() {
  global.document = {
    querySelectorAll: () => [],
    getElementById: (id) => elements.get(id) || null
  };
}

describe("settings google calendar collapse", () => {
  it("keeps the Google Calendar settings content collapsed by default", async () => {
    elements.clear();
    elements.set("google-calendar-section-toggle", new FakeElement());
    elements.set("google-calendar-section-content", new FakeElement());
    installDomStubs();

    const { domRefs } = await import("../src/ui/constants.js");
    domRefs.googleCalendarSectionToggleBtn = elements.get("google-calendar-section-toggle");
    domRefs.googleCalendarSectionContent = elements.get("google-calendar-section-content");
    domRefs.googleCalendarSectionContent.classList.add("hidden");

    const { initGoogleCalendarSectionToggle } = await import(
      "../src/ui/settings-google-calendar-toggle.js"
    );
    const toggle = elements.get("google-calendar-section-toggle");
    const content = elements.get("google-calendar-section-content");

    const cleanup = initGoogleCalendarSectionToggle();
    assert.strictEqual(content.classList.contains("hidden"), true);
    assert.strictEqual(toggle.title, undefined);
    assert.strictEqual(toggle.attributes["data-skedpal-tooltip"], "Show Google Calendar settings");
    assert.strictEqual(toggle.attributes["aria-expanded"], "false");
    assert.strictEqual(toggle.dataset.collapsed, "true");
    assert.ok(toggle.innerHTML.includes("<svg"));

    toggle.listeners.click();
    assert.strictEqual(content.classList.contains("hidden"), false);
    assert.strictEqual(toggle.title, undefined);
    assert.strictEqual(toggle.attributes["data-skedpal-tooltip"], "Collapse Google Calendar");
    assert.strictEqual(toggle.attributes["aria-expanded"], "true");
    assert.strictEqual(toggle.dataset.collapsed, "false");

    toggle.listeners.click();
    assert.strictEqual(content.classList.contains("hidden"), true);
    assert.strictEqual(toggle.title, undefined);
    assert.strictEqual(toggle.attributes["data-skedpal-tooltip"], "Show Google Calendar settings");
    assert.strictEqual(toggle.attributes["aria-expanded"], "false");
    assert.strictEqual(toggle.dataset.collapsed, "true");

    cleanup();
    assert.strictEqual(toggle.listeners.click, undefined);
  });

  it("updates the sync window on the containing calendar row", async () => {
    installDomStubs();
    const { handleCalendarSyncToggleChange } = await import("../src/ui/settings-google-calendar-sync.js");
    const toggle = new FakeElement();
    const field = new FakeElement();
    const input = new FakeElement();
    const row = {
      querySelector: () => field,
      querySelectorAll: () => [input]
    };
    toggle.dataset.calendarId = "work";
    toggle.closest = (selector) => selector === "[data-test-skedpal='google-calendar-row']" ? row : toggle;

    toggle.checked = false;
    handleCalendarSyncToggleChange(toggle, (id, patch) => {
      assert.strictEqual(id, "work");
      assert.deepStrictEqual(patch, { syncScheduledEvents: false });
    });
    assert.strictEqual(field.classList.contains("hidden"), true);
    assert.strictEqual(input.disabled, true);

    toggle.checked = true;
    handleCalendarSyncToggleChange(toggle, () => {});
    assert.strictEqual(field.classList.contains("hidden"), false);
    assert.strictEqual(input.disabled, false);
  });
});
