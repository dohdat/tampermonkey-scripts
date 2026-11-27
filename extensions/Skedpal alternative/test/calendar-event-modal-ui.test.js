import assert from "assert";
import { beforeEach, describe, it } from "mocha";

class FakeElement {
  constructor() {
    this.textContent = "";
    this.value = "";
    this.checked = false;
    this.hidden = false;
    this.children = [];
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

  appendChild(child) {
    this.children.push(child);
    child.remove = () => {this.children = this.children.filter((entry) => entry !== child);};
  }
}

describe("calendar event modal ui", () => {
  let ui;
  beforeEach(async () => {
    global.document = { getElementById: () => null, querySelectorAll: () => [] };
    ui = await import("../src/ui/calendar-event-modal-ui.js");
  });
  it("prefers the provided ref when present", () => {
    const element = new FakeElement();

    assert.strictEqual(ui.resolveCalendarModalRef(element, "missing"), element);
  });

  it("falls back to document lookups when refs are missing", () => {
    const element = new FakeElement();
    global.document = {
      getElementById: (id) => (id === "calendar-modal" ? element : null)
    };

    assert.strictEqual(ui.resolveCalendarModalRef(null, "calendar-modal"), element);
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

    ui.setCalendarModalText(null, "text", "Pinned");
    ui.setCalendarModalValue(null, "input", "2026-04-20");
    ui.setCalendarModalChecked(null, "checkbox", true);

    assert.strictEqual(text.textContent, "Pinned");
    assert.strictEqual(input.value, "2026-04-20");
    assert.strictEqual(checkbox.checked, true);
  });

  it("hides the toolbar and action input", () => {
    const toolbar = new FakeElement();
    const input = new FakeElement();

    ui.setCalendarModalToolbarVisibility(toolbar, false);
    ui.setCalendarActionInputVisibility(input, "unused", false);

    assert.strictEqual(toolbar.hidden, true);
    assert.ok(toolbar.className.includes("hidden"));
    assert.strictEqual(input.hidden, true);
    assert.ok(input.className.includes("hidden"));
  });

  it("shows the toolbar and action input", () => {
    const toolbar = new FakeElement();
    const input = new FakeElement();

    ui.setCalendarModalToolbarVisibility(toolbar, true);
    ui.setCalendarActionInputVisibility(input, "unused", true);

    assert.strictEqual(toolbar.hidden, false);
    assert.strictEqual(toolbar.className.includes("hidden"), false);
    assert.strictEqual(input.hidden, false);
    assert.strictEqual(input.className.includes("hidden"), false);
  });

  it("mounts the More button and closes or removes its popover controls", () => {
    const slot = new FakeElement();
    let open = true;
    const menu = { matches: () => open, hidePopover: () => {open = false;} };
    global.document = { createElement: () => new FakeElement(), getElementById: () => menu };
    const cleanup = ui.mountCalendarEventMoreButton({ querySelector: () => slot });

    assert.strictEqual(slot.children[0].attributes.popovertarget, "calendar-event-modal-menu");
    assert.strictEqual(ui.closeCalendarEventActionMenu(), true);
    assert.strictEqual(ui.closeCalendarEventActionMenu(), false);
    cleanup();
    assert.strictEqual(slot.children.length, 0);
  });

  it("renders the time range, duration and date separately", () => {
    const row = new FakeElement();
    global.document = { createElement: () => new FakeElement() };
    ui.renderCalendarEventTiming(row, { range: "9:00–10:30 AM", duration: "1h 30m", date: "Fri, Nov 20" });
    assert.deepStrictEqual(row.children[1].children.map((part) => part.textContent), ["9:00–10:30 AM", "1h 30m"]);
    assert.strictEqual(row.children[2].textContent, "Fri, Nov 20");
    ui.renderCalendarEventTiming(row, null);
    assert.strictEqual(row.hidden, true);
  });
});
