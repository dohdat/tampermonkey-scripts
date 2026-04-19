import assert from "assert";
import { describe, it } from "mocha";

global.document = {
  createElement: () => ({ style: {} }),
  head: { appendChild() {} },
  querySelectorAll: () => [],
  querySelector: () => null,
  getElementById: () => null
};

const {
  applyCalendarEventAccessibility,
  buildCalendarEventAriaLabel
} = await import("../src/ui/calendar-event-accessibility.js");

describe("calendar event accessibility", () => {
  it("builds aria labels for timed and all-day events with fallbacks", () => {
    const start = new Date("2026-04-18T09:00:00");
    const end = new Date("2026-04-18T10:00:00");

    assert.strictEqual(
      buildCalendarEventAriaLabel({ title: "Focus block", eventStart: start, eventEnd: end }),
      "Focus block. 9:00 AM - 10:00 AM."
    );
    assert.strictEqual(
      buildCalendarEventAriaLabel({ event: { title: "Imported", start, end } }, true),
      "Imported. All day."
    );
    assert.strictEqual(
      buildCalendarEventAriaLabel({ rawTitle: "  " , start, end }),
      "Calendar event. 9:00 AM - 10:00 AM."
    );
  });

  it("applies button semantics to event blocks and tolerates missing nodes", () => {
    const attrs = {};
    const block = {
      tabIndex: -1,
      setAttribute(name, value) {
        attrs[name] = value;
      }
    };
    const start = new Date("2026-04-18T13:00:00");
    const end = new Date("2026-04-18T14:30:00");

    assert.doesNotThrow(() => applyCalendarEventAccessibility(null, { start, end }));
    applyCalendarEventAccessibility(block, { title: "Review", start, end });

    assert.strictEqual(block.tabIndex, 0);
    assert.strictEqual(attrs.tabindex, "0");
    assert.strictEqual(attrs.role, "button");
    assert.strictEqual(attrs["aria-label"], "Review. 1:00 PM - 2:30 PM.");
  });
});
