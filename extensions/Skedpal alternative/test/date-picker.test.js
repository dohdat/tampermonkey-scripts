import assert from "assert";
import { describe, it } from "mocha";
import {
  applyJumpToToday,
  cleanupDatePicker,
  initDatePicker,
  openDatePickerForInput
} from "../src/ui/date-picker.js";
import {
  buildReportDelaySuggestions,
  buildSuggestedQuickOptions
} from "../src/ui/date-picker-suggestions.js";
import { buildQuickPickSections } from "../src/ui/date-picker-utils.js";
import { isQuickOptionSelected } from "../src/ui/date-picker-quick-options.js";
import { SUBSECTION_HOLD_UNTIL_RELEASE } from "../src/constants.js";
import { DATE_PICKER_SUGGESTED_COUNT } from "../src/ui/constants.js";
import { state as pageState } from "../src/ui/state/page-state.js";

describe("date picker suggested quick picks", () => {
  it("returns empty when task is not repeating", () => {
    const task = { id: "t1", repeat: { type: "none" } };
    const options = buildSuggestedQuickOptions(task, new Date("2026-01-17T12:00:00Z"));
    assert.strictEqual(options.length, 0);
  });

  it("keeps Today real while building context-relative quick picks", () => {
    const sections = buildQuickPickSections(new Date(2026, 7, 13), {
      todayBase: new Date(2026, 7, 10),
      nextDayLabel: "Next day"
    });
    const soonOptions = sections.find((section) => section.id === "soon")?.options || [];

    assert.deepStrictEqual(
      soonOptions.map((option) => [option.label, option.date.getDate()]),
      [
        ["Today", 10],
        ["Next day", 14],
        ["In 3 days", 16],
        ["In 5 days", 18]
      ]
    );
  });

  it("selects only the indefinite option for an until-release hold", () => {
    const state = {
      activeInput: {
        dataset: {
          datePickerIndefinite: "true",
          datePickerIndefiniteValue: SUBSECTION_HOLD_UNTIL_RELEASE
        }
      },
      selectedDate: new Date(2026, 10, 5),
      selectedValue: SUBSECTION_HOLD_UNTIL_RELEASE
    };

    assert.strictEqual(isQuickOptionSelected({ date: state.selectedDate }, state), false);
    assert.strictEqual(
      isQuickOptionSelected({ value: SUBSECTION_HOLD_UNTIL_RELEASE }, state),
      true
    );
  });

  it("returns weekend occurrences for a weekend-only repeat", () => {
    const originalTasksCache = pageState.tasksCache;
    const task = {
      id: "t2",
      repeat: {
        type: "custom",
        unit: "week",
        interval: 4,
        weeklyDays: [0, 6],
        weeklyMode: "all"
      },
      repeatAnchor: "2026-01-03T00:00:00.000Z"
    };
    const now = new Date("2026-01-17T12:00:00Z");
    pageState.tasksCache = null;
    const options = buildSuggestedQuickOptions(task, now, DATE_PICKER_SUGGESTED_COUNT);
    assert.ok(options.length > 0);
    options.forEach((option) => {
      const day = option.date.getDay();
      assert.ok(day === 0 || day === 6);
      assert.ok(option.date.getTime() >= now.getTime());
    });
    pageState.tasksCache = originalTasksCache;
  });

  it("suggests the next available weekend days for report delay", () => {
    const task = {
      id: "t3",
      repeat: {
        type: "custom",
        unit: "week",
        interval: 4,
        weeklyDays: [0, 6],
        weeklyMode: "any"
      },
      repeatAnchor: "2026-01-03T00:00:00.000Z"
    };
    const now = new Date("2026-01-17T12:00:00Z");
    const options = buildReportDelaySuggestions(task, now, DATE_PICKER_SUGGESTED_COUNT);
    const labels = options.map((option) => option.label);
    const hasNextWeekend = options.some((option) =>
      option.date.toISOString().startsWith("2026-01-24")
    );
    assert.ok(labels.length > 0);
    assert.ok(hasNextWeekend);
  });

  it("returns empty report delay suggestions when no repeat is set", () => {
    const task = { id: "t4", repeat: { type: "none" } };
    const options = buildReportDelaySuggestions(task, new Date("2026-01-17T12:00:00Z"));
    assert.strictEqual(options.length, 0);
  });

  it("falls back to suggested options when weekly days are empty or invalid", () => {
    const task = {
      id: "t5",
      repeat: { type: "custom", unit: "week", interval: 1, weeklyDays: [] },
      repeatAnchor: "2026-01-03T00:00:00.000Z"
    };
    const now = new Date("2026-01-17T12:00:00Z");
    const fallback = buildSuggestedQuickOptions(task, now, 3);
    const options = buildReportDelaySuggestions(task, now, 3);
    assert.strictEqual(options.length, fallback.length);

    task.repeat.weeklyDays = ["x"];
    const invalidOptions = buildReportDelaySuggestions(task, now, 3);
    assert.strictEqual(invalidOptions.length, fallback.length);

    task.repeat.weeklyDays = undefined;
    const missingOptions = buildReportDelaySuggestions(task, now, 3);
    assert.strictEqual(missingOptions.length, fallback.length);
  });

  it("jumps to today without applying to the active input value", () => {
    const state = {
      activeInput: { value: "2026-01-10" },
      selectedDate: new Date(2026, 0, 10),
      selectedValue: "2026-01-10",
      viewDate: new Date(2026, 6, 1),
      supportsTime: false,
      timeEnabled: false
    };
    const now = new Date(2026, 2, 15, 10, 30, 0);
    applyJumpToToday(state, {}, now);

    assert.strictEqual(state.viewDate.getFullYear(), 2026);
    assert.strictEqual(state.viewDate.getMonth(), 2);
    assert.strictEqual(state.viewDate.getDate(), 1);
    assert.strictEqual(state.activeInput.value, "2026-01-10");
    assert.strictEqual(state.selectedDate.getFullYear(), 2026);
    assert.strictEqual(state.selectedDate.getMonth(), 2);
    assert.strictEqual(state.selectedDate.getDate(), 15);
    assert.strictEqual(state.selectedValue, "2026-03-15");
  });

  it("returns false when programmatic opening has no input or modal", () => {
    const originalDocument = global.document;
    cleanupDatePicker();

    assert.strictEqual(openDatePickerForInput(null), false);
    global.document = { getElementById: () => null };
    assert.strictEqual(openDatePickerForInput({}), false);

    cleanupDatePicker();
    global.document = originalDocument;
  });

  it("renders calendar placeholders when nodes are available", () => {
      class FakeElement {
        constructor() {
          this.children = [];
          this.textContent = "";
          this.attributes = {};
          this.dataset = {};
          this._classSet = new Set();
          this.classList = {
            add: (name) => this._classSet.add(name)
          };
        }

      appendChild(child) {
        this.children.push(child);
        return child;
      }

      removeChild(child) {
        this.children = this.children.filter((node) => node !== child);
      }

      setAttribute(name, value) {
        this.attributes[name] = value;
        if (name.startsWith("data-")) {
          const key = name
            .slice(5)
            .split("-")
            .map((part, index) =>
              index === 0 ? part : part.charAt(0).toUpperCase() + part.slice(1)
            )
            .join("");
          this.dataset[key] = value;
        }
      }
    }

    const originalDocument = global.document;
    global.document = {
      createElement: () => new FakeElement()
    };

    const state = {
      activeInput: null,
      selectedDate: null,
      viewDate: new Date(2026, 0, 1)
    };
    const nodes = { grid: new FakeElement(), monthLabel: new FakeElement() };
    applyJumpToToday(state, nodes, new Date(2026, 0, 15));
    assert.ok(nodes.grid.children.length > 0);

    global.document = originalDocument;
  });

  it("renders calendar with document fragments when supported", () => {
    class FakeFragment {
      constructor() {
        this.children = [];
      }
      appendChild(child) {
        this.children.push(child);
        return child;
      }
    }

    class FakeElement {
      constructor() {
        this.children = [];
        this.textContent = "";
        this.attributes = {};
        this.dataset = {};
        this._classSet = new Set();
        this.classList = {
          add: (name) => this._classSet.add(name),
          remove: (name) => this._classSet.delete(name),
          contains: (name) => this._classSet.has(name)
        };
        this.ownerDocument = {
          createDocumentFragment: () => new FakeFragment(),
          createElement: () => new FakeElement()
        };
      }

      appendChild(child) {
        this.children.push(child);
        return child;
      }

      removeChild(child) {
        this.children = this.children.filter((node) => node !== child);
      }

      replaceChildren(fragment) {
        this.children = [...fragment.children];
      }

      setAttribute(name, value) {
        this.attributes[name] = value;
        if (name.startsWith("data-")) {
          const key = name
            .slice(5)
            .split("-")
            .map((part, index) =>
              index === 0 ? part : part.charAt(0).toUpperCase() + part.slice(1)
            )
            .join("");
          this.dataset[key] = value;
        }
      }
    }

    const originalDocument = global.document;
    global.document = {
      createElement: () => new FakeElement()
    };

    const state = {
      activeInput: null,
      selectedDate: null,
      viewDate: new Date(2026, 0, 1)
    };
    const nodes = { grid: new FakeElement(), monthLabel: new FakeElement() };
    applyJumpToToday(state, nodes, new Date(2026, 0, 15));
    assert.ok(nodes.grid.children.length > 0);

    global.document = originalDocument;
  });

  it("renders hour quick picks in the time section and applies them manually", () => {
    const originalDocument = global.document;
    const originalEvent = global.Event;
    const originalDate = global.Date;
    const originalWindow = global.window;

    class FakeFragment {
      constructor() {
        this.children = [];
      }

      appendChild(child) {
        this.children.push(child);
        return child;
      }
    }

    class FakeElement {
      constructor(tagName = "div") {
        this.tagName = tagName.toUpperCase();
        this.children = [];
        this.textContent = "";
        this.attributes = {};
        this.dataset = {};
        this.style = {};
        this.value = "";
        this.listeners = {};
        this._classSet = new Set(["hidden"]);
        this.classList = {
          add: (name) => this._classSet.add(name),
          remove: (name) => this._classSet.delete(name),
          contains: (name) => this._classSet.has(name),
          toggle: (name, force) => {
            const shouldAdd = typeof force === "boolean" ? force : !this._classSet.has(name);
            if (shouldAdd) {
              this._classSet.add(name);
            } else {
              this._classSet.delete(name);
            }
          }
        };
        this.ownerDocument = {
          createDocumentFragment: () => new FakeFragment(),
          createElement: (nextTagName) => new FakeElement(nextTagName)
        };
      }

      appendChild(child) {
        this.children.push(child);
        return child;
      }

      removeChild(child) {
        this.children = this.children.filter((node) => node !== child);
      }

      replaceChildren(fragment) {
        this.children = fragment?.children ? [...fragment.children] : [];
      }

      setAttribute(name, value) {
        this.attributes[name] = value;
        if (name.startsWith("data-")) {
          const key = name
            .slice(5)
            .split("-")
            .map((part, index) =>
              index === 0 ? part : part.charAt(0).toUpperCase() + part.slice(1)
            )
            .join("");
          this.dataset[key] = value;
        }
      }

      removeAttribute(name) {
        delete this.attributes[name];
        if (!name.startsWith("data-")) {return;}
        const key = name
          .slice(5)
          .split("-")
          .map((part, index) =>
            index === 0 ? part : part.charAt(0).toUpperCase() + part.slice(1)
          )
          .join("");
        delete this.dataset[key];
      }

      addEventListener(type, handler) {
        this.listeners[type] = this.listeners[type] || [];
        this.listeners[type].push(handler);
      }

      removeEventListener(type, handler) {
        this.listeners[type] = (this.listeners[type] || []).filter((fn) => fn !== handler);
      }

      dispatchEvent(event) {
        if (!event.currentTarget) {
          event.currentTarget = this;
        }
        const handlers = this.listeners[event.type] || [];
        handlers.forEach((handler) => handler(event));
        return true;
      }

      closest(selector) {
        if (selector === "[data-date-picker-quick]" && this.dataset.datePickerQuick) {
          return this;
        }
        if (selector === "[data-date-picker-day]" && this.dataset.datePickerDay) {
          return this;
        }
        if (selector === "[data-date-picker-time-quick]" && this.dataset.datePickerTimeQuick) {
          return this;
        }
        if (selector === "[data-date-picker-time-step]" && this.dataset.datePickerTimeStep) {
          return this;
        }
        return null;
      }
    }

    global.Event = class Event {
      constructor(type, init) {
        this.type = type;
        this.bubbles = init?.bubbles || false;
      }
      preventDefault() {}
    };

    const fixedNow = new originalDate(2026, 0, 17, 15, 37, 0);
    global.Date = class extends originalDate {
      constructor(...args) {
        if (args.length === 0) {
          super(fixedNow.getTime());
          return;
        }
        super(...args);
      }
      static now() {
        return fixedNow.getTime();
      }
    };

    const modal = new FakeElement("div");
    const summaryValue = new FakeElement("div");
    const monthLabel = new FakeElement("div");
    const grid = new FakeElement("div");
    const quickSuggested = new FakeElement("div");
    const suggestedCard = new FakeElement("div");
    const quickSoon = new FakeElement("div");
    const quickMonth = new FakeElement("div");
    const quickLater = new FakeElement("div");
    const timeSection = new FakeElement("div");
    const timeToggle = new FakeElement("input");
    timeToggle.type = "checkbox";
    const timeCaption = new FakeElement("div");
    const timeQuick = new FakeElement("div");
    const timeSpinner = new FakeElement("div");
    const timeHour = new FakeElement("span");
    const timeMinute = new FakeElement("span");
    const timeMeridiem = new FakeElement("button");
    const minuteIncrease = new FakeElement("button");
    minuteIncrease.dataset.datePickerTimeStep = "minute";
    minuteIncrease.dataset.datePickerTimeDirection = "1";
    const prevBtn = new FakeElement("button");
    const nextBtn = new FakeElement("button");
    const jumpBtn = new FakeElement("button");
    const closeBtn = new FakeElement("button");
    const cancelBtn = new FakeElement("button");
    const applyBtn = new FakeElement("button");
    const footer = new FakeElement("div");
    const input = new FakeElement("input");
    input.dataset.datePicker = "true";
    input.dataset.datePickerHours = "true";
    input.dataset.datePickerManual = "true";
    input.dataset.datePickerIndefinite = "true";
    input.dataset.datePickerIndefiniteValue = SUBSECTION_HOLD_UNTIL_RELEASE;
    input.value = "2026-01-20";
    let changeCount = 0;
    let closeCount = 0;
    function onInputChange() {
      changeCount += 1;
    }
    function onDatePickerClose() {
      closeCount += 1;
    }
    input.addEventListener("change", onInputChange);
    input.addEventListener("date-picker-close", onDatePickerClose);

    modal.querySelector = (selector) => {
      if (selector === "#date-picker-summary-value") {return summaryValue;}
      if (selector === "#date-picker-month") {return monthLabel;}
      if (selector === "#date-picker-grid") {return grid;}
      if (selector === "#date-picker-quick-suggested") {return quickSuggested;}
      if (selector === "[data-test-skedpal='date-picker-card-suggested']") {return suggestedCard;}
      if (selector === "#date-picker-quick-soon") {return quickSoon;}
      if (selector === "#date-picker-quick-month") {return quickMonth;}
      if (selector === "#date-picker-quick-later") {return quickLater;}
      if (selector === "[data-test-skedpal='date-picker-time-section']") {return timeSection;}
      if (selector === "[data-test-skedpal='date-picker-time-toggle']") {return timeToggle;}
      if (selector === "[data-test-skedpal='date-picker-time-caption']") {return timeCaption;}
      if (selector === "#date-picker-time-quick") {return timeQuick;}
      if (selector === "[data-test-skedpal='date-picker-time-spinner']") {return timeSpinner;}
      if (selector === "[data-test-skedpal='date-picker-time-hour']") {return timeHour;}
      if (selector === "[data-test-skedpal='date-picker-time-minute']") {return timeMinute;}
      if (selector === "[data-test-skedpal='date-picker-time-meridiem']") {return timeMeridiem;}
      if (selector === "[data-date-picker-prev]") {return prevBtn;}
      if (selector === "[data-date-picker-next]") {return nextBtn;}
      if (selector === "#date-picker-jump") {return jumpBtn;}
      if (selector === "[data-date-picker-close]") {return closeBtn;}
      if (selector === "[data-date-picker-cancel]") {return cancelBtn;}
      if (selector === "[data-date-picker-apply]") {return applyBtn;}
      if (selector === "[data-test-skedpal='date-picker-footer']") {return footer;}
      return null;
    };

    global.document = {
      getElementById: (id) => (id === "date-picker-modal" ? modal : null),
      querySelectorAll: (selector) =>
        selector === "input[data-date-picker]" ? [input] : [],
      createElement: (tagName) => new FakeElement(tagName),
      addEventListener: () => {},
      removeEventListener: () => {}
    };
    global.window = {
      addEventListener: () => {},
      removeEventListener: () => {}
    };

    initDatePicker();
    assert.strictEqual(openDatePickerForInput(input), true);
    assert.strictEqual(modal.dataset.datePickerSkipOpenAnimation, undefined);
    assert.strictEqual(modal.classList.contains("hidden"), false);
    assert.strictEqual(footer.classList.contains("hidden"), false);
    assert.ok(quickSoon.children.length > 0);
    assert.ok(quickSoon.children.some((child) => child.children[0]?.textContent === "Today"));
    assert.strictEqual(quickSoon.children[0].children[0].textContent, "Today");
    assert.strictEqual(timeSection.classList.contains("hidden"), false);
    assert.strictEqual(timeToggle.checked, false);
    assert.strictEqual(timeSpinner.hidden, true);
    assert.strictEqual(timeHour.textContent, "03");
    assert.strictEqual(timeMinute.textContent, "37");
    assert.strictEqual(timeMeridiem.textContent, "PM");
    assert.deepStrictEqual(timeQuick.children.map((child) => child.children[0]?.textContent), []);
    assert.ok(quickLater.children.some((child) => child.children[0]?.textContent === "Until release"));

    timeToggle.checked = true;
    timeToggle.dispatchEvent({ type: "change", currentTarget: timeToggle });
    assert.strictEqual(timeQuick.hidden, true);
    assert.strictEqual(timeCaption.hidden, true);
    assert.strictEqual(timeSpinner.hidden, false);
    assert.deepStrictEqual(timeQuick.children.map((child) => child.children[0]?.textContent), []);

    const dateQuick = quickSoon.children[0];
    quickSoon.dispatchEvent({ type: "click", target: dateQuick });
    assert.strictEqual(input.value, "2026-01-20");
    assert.strictEqual(modal.classList.contains("hidden"), false);
    assert.strictEqual(quickSoon.children[0].attributes["aria-selected"], "true");
    assert.strictEqual(timeQuick.hidden, false);
    assert.strictEqual(timeCaption.hidden, false);
    assert.deepStrictEqual(
      timeQuick.children.map((child) => child.children[0]?.textContent),
      ["+1h", "+2h", "+4h", "+6h"]
    );

    timeToggle.checked = false;
    timeToggle.dispatchEvent({ type: "change", currentTarget: timeToggle });
    assert.strictEqual(timeQuick.children.length, 0);
    assert.strictEqual(timeQuick.hidden, true);
    assert.strictEqual(timeCaption.hidden, true);
    assert.strictEqual(timeSpinner.hidden, true);
    assert.ok(!summaryValue.textContent.includes("12:00 PM"));

    timeToggle.checked = true;
    timeToggle.dispatchEvent({ type: "change", currentTarget: timeToggle });
    assert.strictEqual(timeQuick.hidden, false);
    assert.strictEqual(timeCaption.hidden, false);
    assert.strictEqual(timeSpinner.hidden, false);

    timeSpinner.dispatchEvent({ type: "click", target: minuteIncrease });
    assert.strictEqual(timeMinute.textContent, "38");
    assert.ok(summaryValue.textContent.includes("3:38 PM"));

    const firstQuick = timeQuick.children[0];
    const expectedValue = firstQuick.dataset.datePickerTimeQuick;
    assert.strictEqual(firstQuick.children[0].textContent, "+1h");
    assert.ok(expectedValue.includes(" PM") || expectedValue.includes(" AM"));
    timeQuick.dispatchEvent({ type: "click", target: firstQuick });

    assert.strictEqual(input.value, "2026-01-20");
    assert.strictEqual(modal.classList.contains("hidden"), false);
    assert.strictEqual(timeQuick.children[0].attributes["aria-selected"], "true");
    applyBtn.dispatchEvent({ type: "click", currentTarget: applyBtn });
    assert.strictEqual(input.value, expectedValue);
    assert.strictEqual(changeCount > 0, true);
    assert.strictEqual(modal.classList.contains("hidden"), true);
    assert.strictEqual(modal.dataset.datePickerSkipOpenAnimation, undefined);
    assert.strictEqual(closeCount, 1);

    input.dataset.datePickerSkipOpenAnimation = "true";
    assert.strictEqual(openDatePickerForInput(input), true);
    assert.strictEqual(modal.dataset.datePickerSkipOpenAnimation, "true");
    cancelBtn.dispatchEvent({ type: "click", currentTarget: cancelBtn });
    assert.strictEqual(modal.dataset.datePickerSkipOpenAnimation, undefined);
    assert.strictEqual(closeCount, 2);
    delete input.dataset.datePickerSkipOpenAnimation;

    assert.strictEqual(openDatePickerForInput(input), true);
    assert.strictEqual(timeToggle.checked, true);
    input.value = new originalDate(2026, 6, 25, 17, 0, 0).toISOString();
    assert.strictEqual(openDatePickerForInput(input), true);
    assert.strictEqual(timeToggle.checked, true);
    assert.strictEqual(timeHour.textContent, "05");
    assert.strictEqual(timeMinute.textContent, "00");
    assert.strictEqual(timeMeridiem.textContent, "PM");
    input.dataset.datePickerTimeEnabled = "false";
    assert.strictEqual(openDatePickerForInput(input), true);
    assert.strictEqual(timeToggle.checked, false);
    delete input.dataset.datePickerTimeEnabled;
    const indefiniteQuick = quickLater.children.find(
      (child) => child.dataset.datePickerQuick === SUBSECTION_HOLD_UNTIL_RELEASE
    );
    assert.ok(indefiniteQuick);
    assert.strictEqual(indefiniteQuick.children[0].textContent, "Until release");
    assert.strictEqual(indefiniteQuick.children[1].textContent, "Indefinite");
    quickLater.dispatchEvent({ type: "click", target: indefiniteQuick });
    assert.strictEqual(modal.classList.contains("hidden"), false);
    assert.strictEqual(summaryValue.textContent, "Until release");
    assert.notStrictEqual(input.value, SUBSECTION_HOLD_UNTIL_RELEASE);
    applyBtn.dispatchEvent({ type: "click", currentTarget: applyBtn });
    assert.strictEqual(input.value, SUBSECTION_HOLD_UNTIL_RELEASE);
    assert.strictEqual(modal.classList.contains("hidden"), true);
    assert.strictEqual(closeCount, 3);

    cleanupDatePicker();
    global.document = originalDocument;
    global.Event = originalEvent;
    global.Date = originalDate;
    global.window = originalWindow;
  });

  it("keeps quick pick selections open when manual mode is enabled", () => {
    const originalDocument = global.document;
    const originalEvent = global.Event;
    const originalDate = global.Date;
    const originalWindow = global.window;
    let fixedNow = new originalDate(2099, 0, 11, 9, 0, 0);

    class FakeElement {
      constructor(tagName = "div") {
        this.tagName = tagName.toUpperCase();
        this.children = [];
        this.textContent = "";
        this.attributes = {};
        this.dataset = {};
        this.value = "";
        this.listeners = {};
        this._classSet = new Set(["hidden"]);
        this.classList = {
          add: (name) => this._classSet.add(name),
          remove: (name) => this._classSet.delete(name),
          contains: (name) => this._classSet.has(name),
          toggle: (name, force) => {
            const shouldAdd = typeof force === "boolean" ? force : !this._classSet.has(name);
            if (shouldAdd) {
              this._classSet.add(name);
            } else {
              this._classSet.delete(name);
            }
          }
        };
      }

      appendChild(child) {
        this.children.push(child);
        return child;
      }

      removeChild(child) {
        this.children = this.children.filter((node) => node !== child);
      }

      setAttribute(name, value) {
        this.attributes[name] = value;
        if (name.startsWith("data-")) {
          const key = name
            .slice(5)
            .split("-")
            .map((part, index) =>
              index === 0 ? part : part.charAt(0).toUpperCase() + part.slice(1)
            )
            .join("");
          this.dataset[key] = value;
        }
      }

      addEventListener(type, handler) {
        this.listeners[type] = this.listeners[type] || [];
        this.listeners[type].push(handler);
      }

      removeEventListener(type, handler) {
        this.listeners[type] = (this.listeners[type] || []).filter((fn) => fn !== handler);
      }

      dispatchEvent(event) {
        if (!event.currentTarget) {
          event.currentTarget = this;
        }
        const handlers = this.listeners[event.type] || [];
        handlers.forEach((handler) => handler(event));
        return true;
      }

      closest(selector) {
        if (selector === "[data-date-picker-quick]" && this.dataset.datePickerQuick) {
          return this;
        }
        if (selector === "[data-date-picker-day]" && this.dataset.datePickerDay) {
          return this;
        }
        return null;
      }
    }

    global.Event = class Event {
      constructor(type, init) {
        this.type = type;
        this.bubbles = init?.bubbles || false;
      }
      preventDefault() {}
    };
    global.Date = class extends originalDate {
      constructor(...args) {
        if (args.length === 0) {
          super(fixedNow.getTime());
          return;
        }
        super(...args);
      }
      static now() {
        return fixedNow.getTime();
      }
    };

    const modal = new FakeElement("div");
    const summaryValue = new FakeElement("div");
    const monthLabel = new FakeElement("div");
    const grid = new FakeElement("div");
    const quickSuggested = new FakeElement("div");
    const suggestedCard = new FakeElement("div");
    const quickSoon = new FakeElement("div");
    const quickMonth = new FakeElement("div");
    const quickLater = new FakeElement("div");
    const prevBtn = new FakeElement("button");
    const nextBtn = new FakeElement("button");
    const jumpBtn = new FakeElement("button");
    const closeBtn = new FakeElement("button");
    const cancelBtn = new FakeElement("button");
    const applyBtn = new FakeElement("button");
    const footer = new FakeElement("div");
    const input = new FakeElement("input");
    input.dataset.datePicker = "true";
    input.dataset.datePickerManual = "true";

    modal.querySelector = (selector) => {
      if (selector === "#date-picker-summary-value") {return summaryValue;}
      if (selector === "#date-picker-month") {return monthLabel;}
      if (selector === "#date-picker-grid") {return grid;}
      if (selector === "#date-picker-quick-suggested") {return quickSuggested;}
      if (selector === "[data-test-skedpal='date-picker-card-suggested']") {return suggestedCard;}
      if (selector === "#date-picker-quick-soon") {return quickSoon;}
      if (selector === "#date-picker-quick-month") {return quickMonth;}
      if (selector === "#date-picker-quick-later") {return quickLater;}
      if (selector === "[data-date-picker-prev]") {return prevBtn;}
      if (selector === "[data-date-picker-next]") {return nextBtn;}
      if (selector === "#date-picker-jump") {return jumpBtn;}
      if (selector === "[data-date-picker-close]") {return closeBtn;}
      if (selector === "[data-date-picker-cancel]") {return cancelBtn;}
      if (selector === "[data-date-picker-apply]") {return applyBtn;}
      if (selector === "[data-test-skedpal='date-picker-footer']") {return footer;}
      return null;
    };

    global.document = {
      getElementById: (id) => (id === "date-picker-modal" ? modal : null),
      querySelectorAll: (selector) =>
        selector === "input[data-date-picker]" ? [input] : [],
      createElement: (tagName) => new FakeElement(tagName),
      addEventListener: () => {},
      removeEventListener: () => {}
    };
    global.window = {
      addEventListener: () => {},
      removeEventListener: () => {}
    };

    initDatePicker();
    input.dataset.datePickerInitialValue = "2099-01-12";
    input.dataset.datePickerQuickBaseValue = "2099-01-12";
    input.dispatchEvent(new Event("click", { bubbles: true }));
    const initiallySelectedDay = grid.children.find(
      (child) => child.dataset?.datePickerDay === "2099-01-12"
    );
    assert.strictEqual(initiallySelectedDay?.classList.contains("date-picker-day--selected"), true);
    assert.strictEqual(initiallySelectedDay?.attributes["aria-selected"], "true");
    assert.deepStrictEqual(
      quickSoon.children.slice(0, 3).map((child) => [
        child.children[0]?.textContent,
        child.dataset.datePickerQuick
      ]),
      [
        ["Today", quickSoon.children[0].dataset.datePickerQuick],
        ["Next day", "2099-01-13"],
        ["In 3 days", "2099-01-15"]
      ]
    );
    assert.strictEqual(quickSoon.children.some((child) => child.attributes["aria-selected"] === "true"), false);
    cancelBtn.dispatchEvent({ type: "click", currentTarget: cancelBtn });
    delete input.dataset.datePickerInitialValue;
    delete input.dataset.datePickerQuickBaseValue;

    input.dataset.datePickerInitialValue = "2099-01-12";
    input.dataset.datePickerQuickBaseValue = "2099-01-12";
    input.dataset.datePickerExcludedValue = "2099-01-12";
    grid.children = [];
    quickSoon.children = [];
    quickMonth.children = [];
    quickLater.children = [];
    input.dispatchEvent(new Event("click", { bubbles: true }));
    const disabledCurrentDay = grid.children.find(
      (child) => child.dataset?.datePickerDay === "2099-01-12"
    );
    const selectedToday = grid.children.find(
      (child) => child.dataset?.datePickerDay === "2099-01-11"
    );
    assert.strictEqual(disabledCurrentDay?.disabled, true);
    assert.strictEqual(disabledCurrentDay?.attributes["aria-disabled"], "true");
    assert.strictEqual(disabledCurrentDay?.classList.contains("date-picker-day--selected"), false);
    assert.strictEqual(selectedToday?.classList.contains("date-picker-day--selected"), true);
    assert.deepStrictEqual(
      quickSoon.children.slice(0, 3).map((child) => [
        child.children[0]?.textContent,
        child.dataset.datePickerQuick
      ]),
      [
        ["Today", "2099-01-11"],
        ["Next day", "2099-01-13"],
        ["In 3 days", "2099-01-15"]
      ]
    );
    assert.strictEqual(jumpBtn.hidden, false);
    cancelBtn.dispatchEvent({ type: "click", currentTarget: cancelBtn });

    fixedNow = new originalDate(2099, 0, 12, 9, 0, 0);
    grid.children = [];
    quickSoon.children = [];
    quickMonth.children = [];
    quickLater.children = [];
    input.dispatchEvent(new Event("click", { bubbles: true }));
    const selectedNextDay = grid.children.find(
      (child) => child.dataset?.datePickerDay === "2099-01-13"
    );
    assert.strictEqual(selectedNextDay?.classList.contains("date-picker-day--selected"), true);
    assert.strictEqual(quickSoon.children.some((child) => child.children[0]?.textContent === "Today"), false);
    assert.strictEqual(jumpBtn.hidden, true);
    cancelBtn.dispatchEvent({ type: "click", currentTarget: cancelBtn });
    delete input.dataset.datePickerInitialValue;
    delete input.dataset.datePickerQuickBaseValue;
    delete input.dataset.datePickerExcludedValue;

    input.dataset.datePickerInitialValue = "2099-01-12";
    input.dataset.datePickerQuickBaseValue = "2099-01-12";
    input.dataset.datePickerDefaultNextDayWhenToday = "true";
    input.dispatchEvent(new Event("click", { bubbles: true }));
    const defaultNextDay = grid.children.find(
      (child) => child.dataset?.datePickerDay === "2099-01-13"
    );
    const todayQuickPick = quickSoon.children.find(
      (child) => child.children[0]?.textContent === "Today"
    );
    assert.strictEqual(defaultNextDay?.classList.contains("date-picker-day--selected"), true);
    assert.strictEqual(todayQuickPick?.dataset.datePickerQuick, "2099-01-12");
    cancelBtn.dispatchEvent({ type: "click", currentTarget: cancelBtn });
    delete input.dataset.datePickerInitialValue;
    delete input.dataset.datePickerQuickBaseValue;
    delete input.dataset.datePickerDefaultNextDayWhenToday;

    input.dispatchEvent(new Event("click", { bubbles: true }));
    assert.strictEqual(jumpBtn.hidden, false);
    let quickButton = quickSoon.children.find((child) => child.dataset?.datePickerQuick);
    if (!quickButton) {
      quickButton = new FakeElement("button");
      quickButton.dataset.datePickerQuick = "2026-01-20";
      quickSoon.appendChild(quickButton);
    }
    assert.ok(quickButton);
    quickSoon.dispatchEvent({ type: "click", target: quickButton });
    assert.strictEqual(modal.classList.contains("hidden"), false);

    cleanupDatePicker();
    global.document = originalDocument;
    global.Event = originalEvent;
    global.Date = originalDate;
    global.window = originalWindow;
  });

  it("cleans up date picker listeners when requested", () => {
    const originalDocument = global.document;
    const originalWindow = global.window;
    const originalEvent = global.Event;

    class FakeElement {
      constructor(tagName = "div") {
        this.tagName = tagName.toUpperCase();
        this.children = [];
        this.textContent = "";
        this.attributes = {};
        this.dataset = {};
        this.value = "";
        this.listeners = {};
        this._classSet = new Set(["hidden"]);
        this.classList = {
          add: (name) => this._classSet.add(name),
          remove: (name) => this._classSet.delete(name),
          contains: (name) => this._classSet.has(name),
          toggle: (name, force) => {
            const shouldAdd = typeof force === "boolean" ? force : !this._classSet.has(name);
            if (shouldAdd) {
              this._classSet.add(name);
            } else {
              this._classSet.delete(name);
            }
          }
        };
      }

      appendChild(child) {
        this.children.push(child);
        return child;
      }

      setAttribute(name, value) {
        this.attributes[name] = value;
      }

      addEventListener(type, handler) {
        this.listeners[type] = this.listeners[type] || [];
        this.listeners[type].push(handler);
      }

      removeEventListener(type, handler) {
        this.listeners[type] = (this.listeners[type] || []).filter((fn) => fn !== handler);
      }
    }

    global.Event = class Event {
      constructor(type, init) {
        this.type = type;
        this.bubbles = init?.bubbles || false;
      }
      preventDefault() {}
    };

    const modal = new FakeElement("div");
    const summaryValue = new FakeElement("div");
    const monthLabel = new FakeElement("div");
    const grid = new FakeElement("div");
    const quickSuggested = new FakeElement("div");
    const suggestedCard = new FakeElement("div");
    const quickSoon = new FakeElement("div");
    const quickMonth = new FakeElement("div");
    const quickLater = new FakeElement("div");
    const prevBtn = new FakeElement("button");
    const nextBtn = new FakeElement("button");
    const jumpBtn = new FakeElement("button");
    const closeBtn = new FakeElement("button");
    const cancelBtn = new FakeElement("button");
    const applyBtn = new FakeElement("button");
    const footer = new FakeElement("div");
    const input = new FakeElement("input");
    input.dataset.datePicker = "true";

    modal.querySelector = (selector) => {
      if (selector === "#date-picker-summary-value") {return summaryValue;}
      if (selector === "#date-picker-month") {return monthLabel;}
      if (selector === "#date-picker-grid") {return grid;}
      if (selector === "#date-picker-quick-suggested") {return quickSuggested;}
      if (selector === "[data-test-skedpal='date-picker-card-suggested']") {return suggestedCard;}
      if (selector === "#date-picker-quick-soon") {return quickSoon;}
      if (selector === "#date-picker-quick-month") {return quickMonth;}
      if (selector === "#date-picker-quick-later") {return quickLater;}
      if (selector === "[data-date-picker-prev]") {return prevBtn;}
      if (selector === "[data-date-picker-next]") {return nextBtn;}
      if (selector === "#date-picker-jump") {return jumpBtn;}
      if (selector === "[data-date-picker-close]") {return closeBtn;}
      if (selector === "[data-date-picker-cancel]") {return cancelBtn;}
      if (selector === "[data-date-picker-apply]") {return applyBtn;}
      if (selector === "[data-test-skedpal='date-picker-footer']") {return footer;}
      return null;
    };

    global.document = {
      getElementById: (id) => (id === "date-picker-modal" ? modal : null),
      querySelectorAll: (selector) =>
        selector === "input[data-date-picker]" ? [input] : [],
      createElement: (tagName) => new FakeElement(tagName),
      addEventListener: () => {},
      removeEventListener: () => {}
    };

    let pagehideHandler = null;
    global.window = {
      addEventListener: (type, handler) => {
        if (type === "pagehide") {
          pagehideHandler = handler;
        }
      },
      removeEventListener: () => {}
    };

    cleanupDatePicker();
    initDatePicker();
    pagehideHandler?.();
    initDatePicker();
    cleanupDatePicker();

    global.document = originalDocument;
    global.window = originalWindow;
    global.Event = originalEvent;
  });

  it("applies day selections and responds to jump and escape", () => {
    const originalDocument = global.document;
    const originalWindow = global.window;
    const originalEvent = global.Event;

    class FakeElement {
      constructor(tagName = "div") {
        this.tagName = tagName.toUpperCase();
        this.children = [];
        this.textContent = "";
        this.attributes = {};
        this.dataset = {};
        this.value = "";
        this.listeners = {};
        this._classSet = new Set(["hidden"]);
        this.classList = {
          add: (name) => this._classSet.add(name),
          remove: (name) => this._classSet.delete(name),
          contains: (name) => this._classSet.has(name),
          toggle: (name, force) => {
            const shouldAdd = typeof force === "boolean" ? force : !this._classSet.has(name);
            if (shouldAdd) {
              this._classSet.add(name);
            } else {
              this._classSet.delete(name);
            }
          }
        };
      }

      appendChild(child) {
        this.children.push(child);
        return child;
      }

      setAttribute(name, value) {
        this.attributes[name] = value;
        if (name.startsWith("data-")) {
          const key = name
            .slice(5)
            .split("-")
            .map((part, index) =>
              index === 0 ? part : part.charAt(0).toUpperCase() + part.slice(1)
            )
            .join("");
          this.dataset[key] = value;
        }
      }

      addEventListener(type, handler) {
        this.listeners[type] = this.listeners[type] || [];
        this.listeners[type].push(handler);
      }

      removeEventListener(type, handler) {
        this.listeners[type] = (this.listeners[type] || []).filter((fn) => fn !== handler);
      }

      dispatchEvent(event) {
        if (!event.currentTarget) {
          event.currentTarget = this;
        }
        const handlers = this.listeners[event.type] || [];
        handlers.forEach((handler) => handler(event));
        return true;
      }

      closest(selector) {
        if (selector === "[data-date-picker-quick]" && this.dataset.datePickerQuick) {
          return this;
        }
        if (selector === "[data-date-picker-day]" && this.dataset.datePickerDay) {
          return this;
        }
        return null;
      }
    }

    global.Event = class Event {
      constructor(type, init) {
        this.type = type;
        this.bubbles = init?.bubbles || false;
      }
      preventDefault() {}
    };

    const modal = new FakeElement("div");
    const summaryValue = new FakeElement("div");
    const monthLabel = new FakeElement("div");
    const monthName = new FakeElement("span");
    const yearInput = new FakeElement("input");
    let yearSelected = false;
    yearInput.select = () => {yearSelected = true;};
    const grid = new FakeElement("div");
    const quickSuggested = new FakeElement("div");
    const suggestedCard = new FakeElement("div");
    const quickSoon = new FakeElement("div");
    const quickMonth = new FakeElement("div");
    const quickLater = new FakeElement("div");
    const prevBtn = new FakeElement("button");
    const nextBtn = new FakeElement("button");
    const jumpBtn = new FakeElement("button");
    const closeBtn = new FakeElement("button");
    const cancelBtn = new FakeElement("button");
    const applyBtn = new FakeElement("button");
    const footer = new FakeElement("div");
    const input = new FakeElement("input");
    input.dataset.datePicker = "true";

    modal.querySelector = (selector) => {
      if (selector === "#date-picker-summary-value") {return summaryValue;}
      if (selector === "#date-picker-month") {return monthLabel;}
      if (selector === "#date-picker-month-name") {return monthName;}
      if (selector === "#date-picker-year") {return yearInput;}
      if (selector === "#date-picker-grid") {return grid;}
      if (selector === "#date-picker-quick-suggested") {return quickSuggested;}
      if (selector === "[data-test-skedpal='date-picker-card-suggested']") {return suggestedCard;}
      if (selector === "#date-picker-quick-soon") {return quickSoon;}
      if (selector === "#date-picker-quick-month") {return quickMonth;}
      if (selector === "#date-picker-quick-later") {return quickLater;}
      if (selector === "[data-date-picker-prev]") {return prevBtn;}
      if (selector === "[data-date-picker-next]") {return nextBtn;}
      if (selector === "#date-picker-jump") {return jumpBtn;}
      if (selector === "[data-date-picker-close]") {return closeBtn;}
      if (selector === "[data-date-picker-cancel]") {return cancelBtn;}
      if (selector === "[data-date-picker-apply]") {return applyBtn;}
      if (selector === "[data-test-skedpal='date-picker-footer']") {return footer;}
      return null;
    };

    let keydownHandler = null;
    global.document = {
      getElementById: (id) => (id === "date-picker-modal" ? modal : null),
      querySelectorAll: (selector) =>
        selector === "input[data-date-picker]" ? [input] : [],
      createElement: (tagName) => new FakeElement(tagName),
      addEventListener: (type, handler) => {
        if (type === "keydown") {
          keydownHandler = handler;
        }
      },
      removeEventListener: () => {}
    };

    global.window = {
      addEventListener: () => {},
      removeEventListener: () => {}
    };

    initDatePicker();
    input.dispatchEvent(new Event("click", { bubbles: true }));
    const quickButton = quickSoon.children.find((child) => child.dataset?.datePickerQuick);
    assert.ok(quickButton);
    quickSoon.dispatchEvent({ type: "click", target: quickButton });
    assert.strictEqual(modal.classList.contains("hidden"), false);
    assert.strictEqual(footer.classList.contains("hidden"), false);
    assert.strictEqual(input.value, "");
    applyBtn.dispatchEvent({ type: "click", currentTarget: applyBtn });
    assert.strictEqual(modal.classList.contains("hidden"), true);
    assert.ok(input.value);
    input.value = "";

    input.dispatchEvent(new Event("click", { bubbles: true }));
    jumpBtn.dispatchEvent({ type: "click", currentTarget: jumpBtn });
    assert.strictEqual(footer.classList.contains("hidden"), false);
    prevBtn.dispatchEvent({ type: "click", currentTarget: prevBtn });
    nextBtn.dispatchEvent({ type: "click", currentTarget: nextBtn });

    const dayButton = grid.children.find((child) => child.dataset?.datePickerDay);
    grid.dispatchEvent({ type: "click", target: dayButton });
    assert.strictEqual(modal.classList.contains("hidden"), false);
    assert.strictEqual(input.value, "");
    applyBtn.dispatchEvent({ type: "click", currentTarget: applyBtn });
    assert.ok(input.value);

    input.value = "2026-02-14";
    input.dispatchEvent(new Event("click", { bubbles: true }));
    assert.strictEqual(yearInput.value, "2026");
    const february = new Date(2026, 1, 1).toLocaleDateString(undefined, { month: "long" });
    assert.strictEqual(monthName.textContent, february);
    const originalSummary = summaryValue.textContent;
    yearInput.dispatchEvent({ type: "focus" });
    assert.strictEqual(yearSelected, true);
    yearInput.value = "20";
    yearInput.dispatchEvent({ type: "change" });
    assert.strictEqual(yearInput.value, "2026");
    yearInput.value = "2028";
    let handledEnter = false;
    yearInput.dispatchEvent({ type: "keydown", key: "Enter", isComposing: true });
    assert.strictEqual(grid.children.some((child) => child.dataset.datePickerDay === "2028-02-29"), false);
    yearInput.dispatchEvent({ type: "keydown", key: "Enter", preventDefault: () => {handledEnter = true;} });
    assert.strictEqual(handledEnter, true);
    assert.strictEqual(summaryValue.textContent, originalSummary);
    assert.strictEqual(input.value, "2026-02-14");
    assert.match(monthLabel.textContent, /2028/);
    const leapDay = grid.children.find((child) => child.dataset.datePickerDay === "2028-02-29");
    grid.dispatchEvent({ type: "click", target: leapDay });
    applyBtn.dispatchEvent({ type: "click", currentTarget: applyBtn });
    assert.strictEqual(input.value, "2028-02-29");

    input.dispatchEvent(new Event("click", { bubbles: true }));
    keydownHandler?.({ key: "Escape" });
    assert.strictEqual(modal.classList.contains("hidden"), true);

    input.dispatchEvent(new Event("click", { bubbles: true }));
    modal.dispatchEvent({ type: "click", target: modal });
    assert.strictEqual(modal.classList.contains("hidden"), false);

    closeBtn.dispatchEvent({ type: "click", currentTarget: closeBtn });
    assert.strictEqual(modal.classList.contains("hidden"), true);

    cleanupDatePicker();
    assert.deepStrictEqual(yearInput.listeners, { change: [], keydown: [], focus: [] });
    global.document = originalDocument;
    global.window = originalWindow;
    global.Event = originalEvent;
  });

  it("keeps manual selections open until applied", () => {
    const originalDocument = global.document;
    const originalWindow = global.window;
    const originalEvent = global.Event;
    const originalTasksCache = pageState.tasksCache;

    class FakeElement {
      constructor(tagName = "div") {
        this.tagName = tagName.toUpperCase();
        this.children = [];
        this.textContent = "";
        this.attributes = {};
        this.dataset = {};
        this.value = "";
        this.listeners = {};
        this._classSet = new Set(["hidden"]);
        this.classList = {
          add: (name) => this._classSet.add(name),
          remove: (name) => this._classSet.delete(name),
          contains: (name) => this._classSet.has(name),
          toggle: (name, force) => {
            const shouldAdd = typeof force === "boolean" ? force : !this._classSet.has(name);
            if (shouldAdd) {
              this._classSet.add(name);
            } else {
              this._classSet.delete(name);
            }
          }
        };
      }

      appendChild(child) {
        this.children.push(child);
        return child;
      }

      setAttribute(name, value) {
        this.attributes[name] = value;
        if (name.startsWith("data-")) {
          const key = name
            .slice(5)
            .split("-")
            .map((part, index) =>
              index === 0 ? part : part.charAt(0).toUpperCase() + part.slice(1)
            )
            .join("");
          this.dataset[key] = value;
        }
      }

      addEventListener(type, handler) {
        this.listeners[type] = this.listeners[type] || [];
        this.listeners[type].push(handler);
      }

      removeEventListener(type, handler) {
        this.listeners[type] = (this.listeners[type] || []).filter((fn) => fn !== handler);
      }

      dispatchEvent(event) {
        if (!event.currentTarget) {
          event.currentTarget = this;
        }
        const handlers = this.listeners[event.type] || [];
        handlers.forEach((handler) => handler(event));
        return true;
      }

      closest(selector) {
        if (selector === "[data-date-picker-day]" && this.dataset.datePickerDay) {
          return this;
        }
        return null;
      }
    }

    global.Event = class Event {
      constructor(type, init) {
        this.type = type;
        this.bubbles = init?.bubbles || false;
        this.key = init?.key;
      }
      preventDefault() {}
    };

    const modal = new FakeElement("div");
    const summaryValue = new FakeElement("div");
    const monthLabel = new FakeElement("div");
    const grid = new FakeElement("div");
    const quickSuggested = new FakeElement("div");
    const suggestedCard = new FakeElement("div");
    const quickSoon = new FakeElement("div");
    const quickMonth = new FakeElement("div");
    const quickLater = new FakeElement("div");
    const prevBtn = new FakeElement("button");
    const nextBtn = new FakeElement("button");
    const jumpBtn = new FakeElement("button");
    const closeBtn = new FakeElement("button");
    const cancelBtn = new FakeElement("button");
    const applyBtn = new FakeElement("button");
    const footer = new FakeElement("div");
    const input = new FakeElement("input");
    input.dataset.datePicker = "true";
    input.dataset.datePickerManual = "true";

    modal.querySelector = (selector) => {
      if (selector === "#date-picker-summary-value") {return summaryValue;}
      if (selector === "#date-picker-month") {return monthLabel;}
      if (selector === "#date-picker-grid") {return grid;}
      if (selector === "#date-picker-quick-suggested") {return quickSuggested;}
      if (selector === "[data-test-skedpal='date-picker-card-suggested']") {return suggestedCard;}
      if (selector === "#date-picker-quick-soon") {return quickSoon;}
      if (selector === "#date-picker-quick-month") {return quickMonth;}
      if (selector === "#date-picker-quick-later") {return quickLater;}
      if (selector === "[data-date-picker-prev]") {return prevBtn;}
      if (selector === "[data-date-picker-next]") {return nextBtn;}
      if (selector === "#date-picker-jump") {return jumpBtn;}
      if (selector === "[data-date-picker-close]") {return closeBtn;}
      if (selector === "[data-date-picker-cancel]") {return cancelBtn;}
      if (selector === "[data-date-picker-apply]") {return applyBtn;}
      if (selector === "[data-test-skedpal='date-picker-footer']") {return footer;}
      return null;
    };

    global.document = {
      getElementById: (id) => (id === "date-picker-modal" ? modal : null),
      querySelectorAll: (selector) =>
        selector === "input[data-date-picker]" ? [input] : [],
      createElement: (tagName) => new FakeElement(tagName),
      addEventListener: () => {},
      removeEventListener: () => {}
    };

    global.window = {
      addEventListener: () => {},
      removeEventListener: () => {}
    };

    initDatePicker();
    pageState.tasksCache = [
      {
        id: "task-1",
        repeat: { type: "custom", unit: "week", interval: 1, weeklyDays: [1], weeklyMode: "any" },
        repeatAnchor: "2026-01-03T00:00:00.000Z"
      }
    ];
    input.dataset.reportDelayTask = "task-1";
    applyBtn.dispatchEvent({ type: "click", currentTarget: applyBtn });
    input.dispatchEvent(new Event("keydown", { key: "Enter" }));
    assert.strictEqual(modal.classList.contains("hidden"), false);
    assert.strictEqual(footer.classList.contains("hidden"), false);
    assert.ok(quickSoon.children.length > 0);
    const quickButton = quickSoon.children.find((child) => child.dataset?.datePickerQuick);
    assert.ok(quickButton);
    quickSoon.dispatchEvent({ type: "click", target: quickButton });
    assert.strictEqual(modal.classList.contains("hidden"), false);
    cancelBtn.dispatchEvent({ type: "click", currentTarget: cancelBtn });
    assert.strictEqual(input.dataset.reportDelayTask, "");
    assert.strictEqual(modal.classList.contains("hidden"), true);

    input.dispatchEvent(new Event("keydown", { key: "Enter" }));
    const dayButton = grid.children.find((child) => child.dataset?.datePickerDay);
    grid.dispatchEvent({ type: "click", target: dayButton });
    assert.strictEqual(modal.classList.contains("hidden"), false);
    assert.strictEqual(input.value, "");

    closeBtn.dispatchEvent({ type: "click", currentTarget: closeBtn });
    assert.strictEqual(modal.classList.contains("hidden"), true);

    input.dispatchEvent(new Event("keydown", { key: "Enter" }));
    quickSoon.dispatchEvent({ type: "click", target: quickButton });
    applyBtn.dispatchEvent({ type: "click", currentTarget: applyBtn });
    assert.ok(input.value);
    assert.strictEqual(modal.classList.contains("hidden"), true);

    cleanupDatePicker();
    pageState.tasksCache = originalTasksCache;
    global.document = originalDocument;
    global.window = originalWindow;
    global.Event = originalEvent;
  });
});
