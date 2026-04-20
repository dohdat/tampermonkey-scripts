import assert from "assert";
import { describe, it } from "mocha";

import { buildNowIndicator, positionNowIndicator } from "../src/ui/calendar-now-indicator.js";
import {
  getSplitViewFocusOffsetPx,
  scrollCalendarGridToIndicator
} from "../src/ui/calendar-focus-helpers.js";
import {
  removeExternalEventEntry,
  restoreExternalEventEntry,
  setDeleteButtonState
} from "../src/ui/calendar-external-delete-state.js";

class FakeElement {
  constructor(tagName = "div") {
    this.tagName = tagName.toUpperCase();
    this.children = [];
    this.attributes = {};
    this.className = "";
    this.style = {};
    this.disabled = false;
    this._classSet = new Set();
    this.classList = {
      toggle: (name, force) => {
        if (force) {
          this._classSet.add(name);
          return;
        }
        this._classSet.delete(name);
      },
      contains: (name) => this._classSet.has(name)
    };
  }

  appendChild(child) {
    this.children.push(child);
    return child;
  }

  setAttribute(name, value) {
    this.attributes[name] = String(value);
  }

  getBoundingClientRect() {
    return this.rect || { top: 0, height: 0 };
  }
}

describe("calendar shell helpers", () => {
  it("builds and positions the now indicator", () => {
    const documentRef = {
      createElement: (tagName) => new FakeElement(tagName)
    };
    const indicator = buildNowIndicator(documentRef);

    assert.strictEqual(indicator.attributes["data-test-skedpal"], "calendar-now-indicator");
    assert.strictEqual(indicator.children.length, 2);
    assert.strictEqual(indicator.children[0].attributes["data-test-skedpal"], "calendar-now-dot");
    assert.strictEqual(indicator.children[1].attributes["data-test-skedpal"], "calendar-now-line");

    positionNowIndicator(indicator, new Date(2026, 0, 8, 1, 30, 30), {
      minutesPerHour: 60,
      hourHeight: 100
    });
    assert.strictEqual(parseFloat(indicator.style.top), 150.83333333333334);
  });

  it("computes split-view focus offsets and scroll positions", () => {
    assert.strictEqual(
      getSplitViewFocusOffsetPx(
        {
          getBoundingClientRect: () => ({ height: 48 })
        },
        24,
        8
      ),
      56
    );
    assert.strictEqual(
      getSplitViewFocusOffsetPx(
        {
          getBoundingClientRect: () => ({ height: 0 })
        },
        24,
        8
      ),
      24
    );
    assert.strictEqual(getSplitViewFocusOffsetPx(null, 24, 8), 24);

    const calendarGrid = new FakeElement("div");
    const indicator = new FakeElement("div");
    calendarGrid.scrollTop = 10;
    calendarGrid.rect = { top: 100, height: 400 };
    indicator.rect = { top: 320, height: 0 };

    assert.strictEqual(scrollCalendarGridToIndicator(calendarGrid, indicator, 20), true);
    assert.strictEqual(calendarGrid.scrollTop, 210);
    assert.strictEqual(scrollCalendarGridToIndicator(null, indicator, 20), false);
    indicator.rect = { top: Number.NaN, height: 0 };
    assert.strictEqual(scrollCalendarGridToIndicator(calendarGrid, indicator, 20), false);
  });

  it("manages external delete button and event list state", () => {
    const button = new FakeElement("button");
    setDeleteButtonState(button, true);
    assert.strictEqual(button.disabled, true);
    assert.strictEqual(button.classList.contains("opacity-60"), true);
    setDeleteButtonState(button, false);
    assert.strictEqual(button.disabled, false);
    assert.strictEqual(button.classList.contains("opacity-60"), false);
    setDeleteButtonState(null, true);

    const { remainingEvents, removed } = removeExternalEventEntry([
      { id: "evt-1", calendarId: "cal-1" },
      { id: "evt-2", calendarId: "cal-1" }
    ], {
      eventId: "evt-1",
      calendarId: "cal-1"
    });
    assert.deepStrictEqual(remainingEvents, [{ id: "evt-2", calendarId: "cal-1" }]);
    assert.deepStrictEqual(removed, {
      event: { id: "evt-1", calendarId: "cal-1" },
      index: 0
    });
    assert.deepStrictEqual(
      restoreExternalEventEntry(remainingEvents, removed),
      [
        { id: "evt-1", calendarId: "cal-1" },
        { id: "evt-2", calendarId: "cal-1" }
      ]
    );
    assert.deepStrictEqual(
      restoreExternalEventEntry([], null),
      []
    );
    assert.deepStrictEqual(
      removeExternalEventEntry(null, {
        eventId: "evt-9",
        calendarId: "cal-9"
      }),
      { remainingEvents: [], removed: null }
    );
    assert.deepStrictEqual(
      restoreExternalEventEntry(
        [{ id: "evt-2", calendarId: "cal-1" }],
        { event: { id: "evt-3", calendarId: "cal-1" }, index: "bad" }
      ),
      [
        { id: "evt-2", calendarId: "cal-1" },
        { id: "evt-3", calendarId: "cal-1" }
      ]
    );
  });
});
