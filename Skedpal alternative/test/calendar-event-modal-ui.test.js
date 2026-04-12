import assert from "assert";
import { describe, it } from "mocha";

import {
  resolveCalendarModalRef,
  setCalendarActionInputVisibility,
  setCalendarModalChecked,
  setCalendarModalEyebrow,
  setCalendarModalText,
  setCalendarModalToolbarVisibility,
  setCalendarModalValue
} from "../src/ui/calendar-event-modal-ui.js";

class FakeElement {
  constructor() {
    this.textContent = "";
    this.value = "";
    this.checked = false;
    this.hidden = false;
    this.className = "";
    this.attributes = {};
    this.classList = {
      add: (...names) => {
        const current = new Set(this.className.split(" ").filter(Boolean));
        names.forEach((name) => current.add(name));
        this.className = Array.from(current).join(" ");
      },
      remove: (...names) => {
        const current = new Set(this.className.split(" ").filter(Boolean));
        names.forEach((name) => current.delete(name));
        this.className = Array.from(current).join(" ");
      },
      toggle: (name, force) => {
        const current = new Set(this.className.split(" ").filter(Boolean));
        const shouldAdd = typeof force === "boolean" ? force : !current.has(name);
        if (shouldAdd) {
          current.add(name);
        } else {
          current.delete(name);
        }
        this.className = Array.from(current).join(" ");
      }
    };
    this.style = {};
  }

  setAttribute(name, value) {
    this.attributes[name] = value;
  }
}

describe("calendar event modal ui", () => {
  it("prefers the provided ref when present", () => {
    const element = new FakeElement();

    assert.strictEqual(resolveCalendarModalRef(element, "missing"), element);
  });

  it("falls back to document lookups when refs are missing", () => {
    const element = new FakeElement();
    global.document = {
      getElementById: (id) => (id === "calendar-modal" ? element : null)
    };

    assert.strictEqual(resolveCalendarModalRef(null, "calendar-modal"), element);
  });

  it("updates text, value, and checked state through fallback refs", () => {
    const text = new FakeElement();
    const input = new FakeElement();
    const checkbox = new FakeElement();
    global.document = {
      getElementById: (id) => {
        if (id === "text") {return text;}
        if (id === "input") {return input;}
        if (id === "checkbox") {return checkbox;}
        return null;
      }
    };

    setCalendarModalText(null, "text", "Pinned");
    setCalendarModalValue(null, "input", "2026-04-20");
    setCalendarModalChecked(null, "checkbox", true);

    assert.strictEqual(text.textContent, "Pinned");
    assert.strictEqual(input.value, "2026-04-20");
    assert.strictEqual(checkbox.checked, true);
  });

  it("toggles eyebrow, toolbar, and action input visibility", () => {
    const eyebrow = new FakeElement();
    const toolbar = new FakeElement();
    const input = new FakeElement();

    setCalendarModalEyebrow(eyebrow, "Google Calendar");
    setCalendarModalToolbarVisibility(toolbar, false);
    setCalendarActionInputVisibility(input, "unused", false);

    assert.strictEqual(eyebrow.textContent, "Google Calendar");
    assert.strictEqual(eyebrow.hidden, false);
    assert.strictEqual(toolbar.hidden, true);
    assert.ok(toolbar.className.includes("hidden"));
    assert.strictEqual(input.hidden, true);
    assert.ok(input.className.includes("hidden"));
  });

  it("hides the eyebrow when no text is provided and shows visible controls", () => {
    const eyebrow = new FakeElement();
    const toolbar = new FakeElement();
    const input = new FakeElement();

    setCalendarModalEyebrow(eyebrow, "");
    setCalendarModalToolbarVisibility(toolbar, true);
    setCalendarActionInputVisibility(input, "unused", true);

    assert.strictEqual(eyebrow.hidden, true);
    assert.ok(eyebrow.className.includes("hidden"));
    assert.strictEqual(toolbar.hidden, false);
    assert.strictEqual(toolbar.className.includes("hidden"), false);
    assert.strictEqual(input.hidden, false);
    assert.strictEqual(input.className.includes("hidden"), false);
  });
});
