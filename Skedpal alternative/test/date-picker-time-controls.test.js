import assert from "assert";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { describe, it } from "mocha";

import {
  getTimeControlDateValue,
  renderTimeControls,
  setDatePickerTimePart,
  stepDatePickerTime
} from "../src/ui/date-picker-time-controls.js";
import { toDateTimeInputValue } from "../src/ui/date-picker-utils.js";

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function readProjectFile(...segments) {
  return fs.readFileSync(path.join(projectRoot, ...segments), "utf8");
}

class FakeElement {
  constructor(tagName = "div") {
    this.tagName = tagName.toUpperCase();
    this.children = [];
    this.textContent = "";
    this.attributes = {};
    this.hidden = false;
    this._classSet = new Set();
    this.classList = {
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
  }

  appendChild(child) {
    this.children.push(child);
    return child;
  }

  replaceChildren() {
    this.children = [];
  }

  setAttribute(name, value) {
    this.attributes[name] = value;
  }
}

describe("date picker time controls", () => {
  it("keeps optional time controls visually hidden when time is off", () => {
    const css = readProjectFile("styles", "tailwind.input.css");
    assert.ok(
      css.includes(".date-picker-time-caption[hidden],.date-picker-time-list[hidden],.date-picker-time-spinner[hidden]{display:none!important}")
    );
  });

  it("handles missing and disabled time-control nodes defensively", () => {
    assert.doesNotThrow(() => renderTimeControls({}, {}));

    const nodes = {
      timeSection: new FakeElement(),
      timeCaption: new FakeElement(),
      timeQuick: new FakeElement()
    };
    renderTimeControls(
      {
        selectedDate: new Date(2026, 0, 10, 0, 0, 0, 0),
        supportsTime: false,
        timeEnabled: false
      },
      nodes
    );
    assert.strictEqual(nodes.timeSection.hidden, true);
    assert.strictEqual(nodes.timeQuick.hidden, true);
  });

  it("renders quick options without document fragments and steps custom time values", () => {
    const originalDocument = global.document;
    global.document = {
      createElement: (tagName) => new FakeElement(tagName)
    };

    const selectedDate = new Date(2026, 0, 10, 11, 0, 0, 0);
    const state = {
      selectedDate,
      selectedValue: selectedDate.toISOString(),
      supportsTime: true,
      timeEnabled: true,
      timeQuickBaseDate: selectedDate
    };
    const nodes = {
      timeSection: new FakeElement(),
      timeToggle: new FakeElement("button"),
      timeCaption: new FakeElement(),
      timeQuick: new FakeElement(),
      timeSpinner: new FakeElement(),
      timeHour: new FakeElement("span"),
      timeMinute: new FakeElement("span"),
      timeMeridiem: new FakeElement("button")
    };

    renderTimeControls(state, nodes);
    assert.strictEqual(nodes.timeHour.textContent, "11");
    assert.strictEqual(nodes.timeMinute.textContent, "00");
    assert.strictEqual(nodes.timeMeridiem.textContent, "AM");
    assert.strictEqual(nodes.timeQuick.children.length, 4);

    const nextHour = stepDatePickerTime(state, "hour", 1);
    assert.strictEqual(nextHour.getHours(), 12);
    const nextMinute = stepDatePickerTime(state, "minute", 1);
    assert.strictEqual(nextMinute.getMinutes(), 1);
    const previousMinute = stepDatePickerTime(state, "minute", -1);
    assert.strictEqual(previousMinute.getMinutes(), 59);
    assert.strictEqual(previousMinute.getHours(), 10);
    const nextMeridiem = stepDatePickerTime(state, "meridiem", 1);
    assert.strictEqual(nextMeridiem.getHours(), 23);
    assert.strictEqual(stepDatePickerTime(state, "unknown", 1), null);
    assert.strictEqual(stepDatePickerTime({ supportsTime: false }, "hour", 1), null);

    const typedHour = setDatePickerTimePart(state, "hour", "12");
    assert.strictEqual(typedHour.getHours(), 0);
    const typedMinute = setDatePickerTimePart(state, "minute", "59");
    assert.strictEqual(typedMinute.getMinutes(), 59);
    assert.strictEqual(setDatePickerTimePart(state, "hour", "13"), null);
    assert.strictEqual(setDatePickerTimePart(state, "minute", "60"), null);
    assert.strictEqual(setDatePickerTimePart(state, "unknown", "1"), null);

    assert.strictEqual(getTimeControlDateValue(state), toDateTimeInputValue(selectedDate));
    state.timeEnabled = false;
    assert.strictEqual(getTimeControlDateValue(state), "2026-01-10");

    global.document = originalDocument;
  });

  it("shows from-now shortcuts only when the selected date is today", () => {
    const originalDocument = global.document;
    global.document = {
      createElement: (tagName) => new FakeElement(tagName)
    };

    const now = new Date(2026, 9, 27, 16, 1, 0, 0);
    const state = {
      selectedDate: new Date(2026, 9, 30, 17, 1, 0, 0),
      selectedValue: "2026-10-30T17:01:00.000Z",
      supportsTime: true,
      timeEnabled: true,
      timeQuickBaseDate: now
    };
    const nodes = {
      timeSection: new FakeElement(),
      timeCaption: new FakeElement(),
      timeQuick: new FakeElement(),
      timeSpinner: new FakeElement(),
      timeHour: new FakeElement("span"),
      timeMinute: new FakeElement("span"),
      timeMeridiem: new FakeElement("button")
    };

    renderTimeControls(state, nodes);
    assert.strictEqual(nodes.timeCaption.hidden, true);
    assert.strictEqual(nodes.timeQuick.hidden, true);
    assert.strictEqual(nodes.timeQuick.children.length, 0);
    assert.strictEqual(nodes.timeSpinner.hidden, false);

    state.selectedDate = new Date(2026, 9, 27, 17, 1, 0, 0);
    renderTimeControls(state, nodes);
    assert.strictEqual(nodes.timeCaption.hidden, false);
    assert.strictEqual(nodes.timeQuick.hidden, false);
    assert.strictEqual(nodes.timeQuick.children.length, 4);

    global.document = originalDocument;
  });
});
