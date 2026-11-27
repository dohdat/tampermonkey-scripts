import assert from "assert";
import { describe, it, beforeEach } from "mocha";

class FakeElement {
  constructor(tagName = "div") {
    this.tagName = tagName.toUpperCase();
    this.children = [];
    this.dataset = {};
    this.attributes = {};
    this.className = "";
    this.textContent = "";
    this.type = "";
    this.value = "";
    this.checked = false;
    this.style = {};
  }

  appendChild(child) {
    child.parentElement = this;
    this.children.push(child);
    return child;
  }

  setAttribute(name, value) {
    this.attributes[name] = String(value);
    if (name.startsWith("data-")) {
      const datasetKey = name.slice(5).replace(/-([a-z])/g, (_, char) => char.toUpperCase());
      this.dataset[datasetKey] = String(value);
    }
  }

  matches(selector) {
    const attrMatch = selector.match(/^\[([^=\]]+)(?:="([^"]*)")?\]$/);
    if (attrMatch) {
      const [, attrName, attrValue] = attrMatch;
      const value = this.attributes[attrName];
      return attrValue === undefined ? value !== undefined : value === attrValue;
    }
    return false;
  }

  closest(selector) {
    let node = this;
    while (node) {
      if (node.matches?.(selector)) {return node;}
      node = node.parentElement;
    }
    return null;
  }

  querySelector(selector) {
    return this.querySelectorAll(selector)[0] || null;
  }

  querySelectorAll(selector) {
    const matches = [];
    const visit = (node) => {
      if (node?.matches?.(selector)) {
        matches.push(node);
      }
      (node?.children || []).forEach(visit);
    };
    this.children.forEach(visit);
    return matches;
  }

  remove() {
    if (!this.parentElement) {return;}
    this.parentElement.children = this.parentElement.children.filter((child) => child !== this);
    this.parentElement = null;
  }

  set innerHTML(value) {
    this._innerHTML = value;
  }
}

function findByTestId(root, testId) {
  return root.querySelector(`[data-test-skedpal="${testId}"]`);
}

function buildHolidayTrigger() {
  const root = new FakeElement("div");
  root.setAttribute("data-test-skedpal", "calendar-grid");
  const header = new FakeElement("div");
  header.setAttribute("data-test-skedpal", "calendar-day-header");
  const trigger = new FakeElement("button");
  trigger.setAttribute("data-holiday-range-trigger", "2026-01-06");
  header.appendChild(trigger);
  root.appendChild(header);
  return { root, header, trigger };
}

function appendHolidayTrigger(root, dateKey) {
  const header = new FakeElement("div");
  header.setAttribute("data-test-skedpal", "calendar-day-header");
  const trigger = new FakeElement("button");
  trigger.setAttribute("data-holiday-range-trigger", dateKey);
  header.appendChild(trigger);
  root.appendChild(header);
  return { header, trigger };
}

function buildToolbarHolidayTrigger() {
  const root = new FakeElement("div");
  root.setAttribute("data-test-skedpal", "calendar-view");
  const titleWrap = new FakeElement("div");
  titleWrap.setAttribute("data-test-skedpal", "calendar-toolbar-title-wrap");
  const trigger = new FakeElement("button");
  trigger.setAttribute("data-holiday-range-trigger", "2026-01-06");
  titleWrap.appendChild(trigger);
  root.appendChild(titleWrap);
  return { root, titleWrap, trigger };
}

async function flushAsyncHandlers() {
  await Promise.resolve();
  await Promise.resolve();
}

describe("calendar holidays", () => {
  beforeEach(() => {
    global.document = {
      createElement: (tagName) => new FakeElement(tagName),
      getElementById: () => null,
      querySelectorAll: () => [],
      querySelector: () => null
    };
  });

  it("clears existing weekends inside weekday-only holiday ranges", async () => {
    const { buildHolidayDateRangeUpdate } = await import("../src/ui/calendar-holidays.js?range-update=1");

    const nextSettings = buildHolidayDateRangeUpdate(
      { holidayDates: ["2026-07-25", "2026-07-26", "2026-07-30"] },
      "2026-07-23",
      "2026-07-27",
      { weekdaysOnly: true }
    );

    assert.deepStrictEqual(nextSettings.holidayDates, [
      "2026-07-23",
      "2026-07-24",
      "2026-07-27",
      "2026-07-30"
    ]);
  });

  it("builds a holiday range popover with date fields and range actions", async () => {
    const { buildHolidayRangePopover } = await import("../src/ui/calendar-holidays.js?popover=1");

    const popover = buildHolidayRangePopover("2026-01-06", { holidayDates: ["2026-01-06"] });

    assert.strictEqual(findByTestId(popover, "calendar-holiday-range-title").textContent, "Holiday range");
    assert.strictEqual(popover.attributes.role, "dialog");
    assert.strictEqual(findByTestId(popover, "calendar-holiday-range-subtitle").textContent, "Tue, Jan 6 · Holiday");
    assert.strictEqual(findByTestId(popover, "calendar-holiday-range-start").value, "2026-01-06");
    assert.strictEqual(findByTestId(popover, "calendar-holiday-range-start").type, "text");
    assert.strictEqual(findByTestId(popover, "calendar-holiday-range-start").dataset.datePicker, "true");
    assert.strictEqual(findByTestId(popover, "calendar-holiday-range-end").value, "2026-01-06");
    assert.strictEqual(findByTestId(popover, "calendar-holiday-range-start-display").textContent, "Jan 6, 2026");
    assert.strictEqual(findByTestId(popover, "calendar-holiday-range-summary-count").textContent, "1 day selected");
    assert.strictEqual(findByTestId(popover, "calendar-holiday-range-summary-range").textContent, "Jan 6");
    assert.strictEqual(findByTestId(popover, "calendar-holiday-range-start-control").attributes["aria-labelledby"], "calendar-holiday-range-start-label calendar-holiday-range-start-display");
    assert.strictEqual(findByTestId(popover, "calendar-holiday-range-toggle-day"), null);
    assert.strictEqual(findByTestId(popover, "calendar-holiday-range-unmark-text").textContent, "Unmark range");
    assert.strictEqual(findByTestId(popover, "calendar-holiday-range-unmark").hidden, false);
    assert.strictEqual(findByTestId(popover, "calendar-holiday-range-mark-text").textContent, "Mark range");
    assert.strictEqual(findByTestId(popover, "calendar-holiday-range-weekdays").checked, true);
    assert.ok(findByTestId(popover, "calendar-holiday-range-close"));
  });

  it("turns weekdays-only off by default when opened from a weekend", async () => {
    const { buildHolidayRangePopover } = await import("../src/ui/calendar-holidays.js?weekend-popover=1");

    const popover = buildHolidayRangePopover("2026-07-25", {});

    assert.strictEqual(findByTestId(popover, "calendar-holiday-range-subtitle").textContent, "Sat, Jul 25");
    assert.strictEqual(findByTestId(popover, "calendar-holiday-range-summary-count").textContent, "1 day selected");
    assert.strictEqual(findByTestId(popover, "calendar-holiday-range-weekdays").checked, false);
  });

  it("updates formatted date labels and selected count when range inputs change", async () => {
    const {
      buildHolidayRangePopover,
      handleHolidayRangeInputChange
    } = await import("../src/ui/calendar-holidays.js?summary=1");
    const popover = buildHolidayRangePopover("2026-01-09", {});
    const end = findByTestId(popover, "calendar-holiday-range-end");
    end.value = "2026-01-12";

    assert.strictEqual(handleHolidayRangeInputChange({ target: end }), true);
    assert.strictEqual(findByTestId(popover, "calendar-holiday-range-end-display").textContent, "Jan 12, 2026");
    assert.strictEqual(findByTestId(popover, "calendar-holiday-range-summary-count").textContent, "2 days selected");
    assert.strictEqual(findByTestId(popover, "calendar-holiday-range-summary-range").textContent, "Jan 9 → Jan 12");

    const weekdays = findByTestId(popover, "calendar-holiday-range-weekdays");
    weekdays.checked = false;
    assert.strictEqual(handleHolidayRangeInputChange({ target: weekdays }), true);
    assert.strictEqual(findByTestId(popover, "calendar-holiday-range-summary-count").textContent, "4 days selected");
  });

  it("shows Unmark range only when the selection includes a marked holiday", async () => {
    const {
      buildHolidayRangePopover,
      handleHolidayRangeInputChange
    } = await import("../src/ui/calendar-holidays.js?unmark-visibility=1");
    const settings = { holidayDates: ["2026-01-10"] };
    const popover = buildHolidayRangePopover("2026-01-09", settings);
    const unmark = findByTestId(popover, "calendar-holiday-range-unmark");
    const end = findByTestId(popover, "calendar-holiday-range-end");
    const weekdays = findByTestId(popover, "calendar-holiday-range-weekdays");
    assert.strictEqual(unmark.hidden, true);

    end.value = "2026-01-12";
    handleHolidayRangeInputChange({ target: end }, settings);
    assert.strictEqual(unmark.hidden, true);

    weekdays.checked = false;
    handleHolidayRangeInputChange({ target: weekdays }, settings);
    assert.strictEqual(unmark.hidden, false);

    end.value = "2026-01-09";
    handleHolidayRangeInputChange({ target: end }, settings);
    assert.strictEqual(unmark.hidden, true);
  });

  it("opens the shared date picker when a range date control is clicked", async () => {
    const {
      buildHolidayRangePopover,
      handleHolidayToggleClick
    } = await import("../src/ui/calendar-holidays.js?picker=1");
    const popover = buildHolidayRangePopover("2026-01-09", {});
    const control = findByTestId(popover, "calendar-holiday-range-start-control");
    const input = findByTestId(popover, "calendar-holiday-range-start");
    let openedInput = null;
    let stopped = false;

    assert.strictEqual(handleHolidayToggleClick({
      target: control,
      isTrusted: true,
      stopPropagation: () => { stopped = true; }
    }, {
      openDatePickerForInputFn: (targetInput) => {
        openedInput = targetInput;
        return true;
      }
    }), true);
    assert.strictEqual(openedInput, input);
    assert.strictEqual(stopped, true);
  });

  it("opens the shared date picker from range date control keyboard activation", async () => {
    const {
      buildHolidayRangePopover,
      handleHolidayRangePickerKeydown
    } = await import("../src/ui/calendar-holidays.js?picker-key=1");
    const popover = buildHolidayRangePopover("2026-01-09", {});
    const control = findByTestId(popover, "calendar-holiday-range-end-control");
    const input = findByTestId(popover, "calendar-holiday-range-end");
    let openedInput = null;
    let prevented = false;
    let stopped = false;

    assert.strictEqual(handleHolidayRangePickerKeydown({
      target: control,
      key: "Enter",
      isTrusted: true,
      preventDefault: () => { prevented = true; },
      stopPropagation: () => { stopped = true; }
    }, {
      openDatePickerForInputFn: (targetInput) => {
        openedInput = targetInput;
        return true;
      }
    }), true);
    assert.strictEqual(openedInput, input);
    assert.strictEqual(prevented, true);
    assert.strictEqual(stopped, true);
  });

  it("focuses range date input when the shared date picker is unavailable", async () => {
    const {
      buildHolidayRangePopover,
      handleHolidayToggleClick
    } = await import("../src/ui/calendar-holidays.js?picker-error=1");
    const popover = buildHolidayRangePopover("2026-01-09", {});
    const control = findByTestId(popover, "calendar-holiday-range-start-control");
    const input = findByTestId(popover, "calendar-holiday-range-start");
    let focusCount = 0;
    input.focus = () => {
      focusCount += 1;
    };

    assert.strictEqual(handleHolidayToggleClick({
      target: control,
      isTrusted: true,
      stopPropagation: () => {}
    }, {
      openDatePickerForInputFn: () => false
    }), true);
    assert.strictEqual(focusCount, 1);
  });

  it("ignores non-activation keys for range date controls", async () => {
    const {
      buildHolidayRangePopover,
      handleHolidayRangePickerKeydown
    } = await import("../src/ui/calendar-holidays.js?picker-ignore-key=1");
    const popover = buildHolidayRangePopover("2026-01-09", {});

    assert.strictEqual(handleHolidayRangePickerKeydown({
      target: findByTestId(popover, "calendar-holiday-range-end-control"),
      key: "Tab",
      isTrusted: true
    }), false);
  });

  it("ignores activation keys outside a holiday range popover", async () => {
    const { handleHolidayRangePickerKeydown } = await import("../src/ui/calendar-holidays.js?picker-orphan-key=1");
    const orphanControl = new FakeElement("button");
    orphanControl.setAttribute("data-holiday-range-picker", "start");

    assert.strictEqual(handleHolidayRangePickerKeydown({
      target: orphanControl,
      key: "Enter",
      isTrusted: true
    }), false);
  });

  it("does not focus range date input when the shared date picker opens", async () => {
    const {
      buildHolidayRangePopover,
      handleHolidayToggleClick
    } = await import("../src/ui/calendar-holidays.js?picker-focus=1");
    const popover = buildHolidayRangePopover("2026-01-09", {});
    const control = findByTestId(popover, "calendar-holiday-range-start-control");
    const input = findByTestId(popover, "calendar-holiday-range-start");
    let focusCount = 0;
    input.focus = () => {
      focusCount += 1;
    };

    assert.strictEqual(handleHolidayToggleClick({
      target: control,
      isTrusted: true,
      stopPropagation: () => {}
    }, {
      openDatePickerForInputFn: () => true
    }), true);
    assert.strictEqual(focusCount, 0);
  });

  it("opens and closes the holiday range popover through the delegated handler", async () => {
    const { handleHolidayToggleClick } = await import("../src/ui/calendar-holidays.js?open=1");
    const { root, header, trigger } = buildHolidayTrigger();
    let prevented = false;

    assert.strictEqual(handleHolidayToggleClick({
      target: trigger,
      preventDefault: () => { prevented = true; },
      stopPropagation: () => {}
    }, { calendarGrid: root, settings: {} }), true);
    assert.strictEqual(prevented, true);
    assert.ok(findByTestId(header, "calendar-holiday-range-popover"));

    assert.strictEqual(handleHolidayToggleClick({
      target: trigger,
      preventDefault: () => {},
      stopPropagation: () => {}
    }, { calendarGrid: root, settings: {} }), true);
    assert.strictEqual(findByTestId(header, "calendar-holiday-range-popover"), null);
  });

  it("opens the same holiday range popover from the split calendar toolbar", async () => {
    const { handleHolidayToggleClick } = await import("../src/ui/calendar-holidays.js?split-toolbar=1");
    const { root, titleWrap, trigger } = buildToolbarHolidayTrigger();

    assert.strictEqual(handleHolidayToggleClick({
      target: trigger,
      preventDefault: () => {},
      stopPropagation: () => {}
    }, { holidayRangeRoot: root, settings: {} }), true);
    assert.ok(findByTestId(titleWrap, "calendar-holiday-range-popover"));

    assert.strictEqual(handleHolidayToggleClick({
      target: trigger,
      preventDefault: () => {},
      stopPropagation: () => {}
    }, { holidayRangeRoot: root, settings: {} }), true);
    assert.strictEqual(findByTestId(titleWrap, "calendar-holiday-range-popover"), null);
  });

  it("handles popover close and ignores unrelated clicks", async () => {
    const { handleHolidayToggleClick } = await import("../src/ui/calendar-holidays.js?close=1");
    const { root, header, trigger } = buildHolidayTrigger();

    handleHolidayToggleClick({
      target: trigger,
      preventDefault: () => {},
      stopPropagation: () => {}
    }, { calendarGrid: root, settings: {} });
    const popover = findByTestId(header, "calendar-holiday-range-popover");
    assert.strictEqual(handleHolidayToggleClick({ target: findByTestId(popover, "calendar-holiday-range-title") }), true);
    assert.strictEqual(handleHolidayToggleClick({ target: new FakeElement("button") }), false);
    assert.strictEqual(handleHolidayToggleClick({
      target: findByTestId(popover, "calendar-holiday-range-close"),
      preventDefault: () => {},
      stopPropagation: () => {}
    }, { calendarGrid: root, settings: {} }), true);
    assert.strictEqual(findByTestId(header, "calendar-holiday-range-popover"), null);
  });

  it("ignores orphaned holiday range actions and unrelated input changes", async () => {
    const {
      handleHolidayRangeInputChange,
      handleHolidayToggleClick
    } = await import("../src/ui/calendar-holidays.js?ignore=1");
    const orphanAction = new FakeElement("button");
    orphanAction.setAttribute("data-holiday-range-action", "mark");

    assert.strictEqual(handleHolidayToggleClick({
      target: orphanAction,
      preventDefault: () => {},
      stopPropagation: () => {}
    }), false);
    assert.strictEqual(handleHolidayRangeInputChange({ target: new FakeElement("input") }), false);
  });

  it("persists marked holiday ranges from the popover action", async () => {
    const { handleHolidayToggleClick } = await import("../src/ui/calendar-holidays.js?mark=1");
    const { root, header, trigger } = buildHolidayTrigger();
    let savedSettings = null;
    let appliedSettings = null;
    let renderCount = 0;
    const options = {
      calendarGrid: root,
      settings: { holidayDates: ["2026-01-10"] },
      saveSettingsFn: async (nextSettings) => { savedSettings = nextSettings; },
      applySettingsFn: (nextSettings) => { appliedSettings = nextSettings; },
      renderCalendarFn: () => { renderCount += 1; },
      onError: (error) => { throw error; }
    };

    handleHolidayToggleClick({
      target: trigger,
      preventDefault: () => {},
      stopPropagation: () => {}
    }, options);
    const popover = findByTestId(header, "calendar-holiday-range-popover");
    findByTestId(popover, "calendar-holiday-range-end").value = "2026-01-08";
    handleHolidayToggleClick({
      target: findByTestId(popover, "calendar-holiday-range-mark"),
      preventDefault: () => {},
      stopPropagation: () => {}
    }, options);
    await flushAsyncHandlers();

    assert.deepStrictEqual(savedSettings.holidayDates, [
      "2026-01-06",
      "2026-01-07",
      "2026-01-08",
      "2026-01-10"
    ]);
    assert.strictEqual(appliedSettings, savedSettings);
    assert.strictEqual(renderCount, 1);
  });

  it("unmarks a single holiday when the range dates match", async () => {
    const { handleHolidayToggleClick } = await import("../src/ui/calendar-holidays.js?unmark=1");
    const { root, header, trigger } = buildHolidayTrigger();
    let savedSettings = null;
    const options = {
      calendarGrid: root,
      settings: { holidayDates: ["2026-01-06", "2026-01-07"] },
      saveSettingsFn: async (nextSettings) => { savedSettings = nextSettings; },
      applySettingsFn: () => {},
      renderCalendarFn: () => {},
      onError: (error) => { throw error; }
    };

    handleHolidayToggleClick({
      target: trigger,
      preventDefault: () => {},
      stopPropagation: () => {}
    }, options);
    const popover = findByTestId(header, "calendar-holiday-range-popover");
    handleHolidayToggleClick({
      target: findByTestId(popover, "calendar-holiday-range-unmark"),
      preventDefault: () => {},
      stopPropagation: () => {}
    }, options);
    await flushAsyncHandlers();

    assert.deepStrictEqual(savedSettings.holidayDates, ["2026-01-07"]);
  });

  it("marks an inclusive holiday range with shift-click", async () => {
    const { handleHolidayToggleClick } = await import("../src/ui/calendar-holidays.js?shift=1");
    const { root, trigger } = buildHolidayTrigger();
    const { trigger: endTrigger } = appendHolidayTrigger(root, "2026-01-09");
    let savedSettings = null;
    const options = {
      calendarGrid: root,
      settings: { holidayDates: [] },
      saveSettingsFn: async (nextSettings) => { savedSettings = nextSettings; },
      applySettingsFn: () => {},
      renderCalendarFn: () => {},
      onError: (error) => { throw error; }
    };

    handleHolidayToggleClick({
      target: trigger,
      preventDefault: () => {},
      stopPropagation: () => {}
    }, options);
    handleHolidayToggleClick({
      target: endTrigger,
      shiftKey: true,
      preventDefault: () => {},
      stopPropagation: () => {}
    }, options);
    await flushAsyncHandlers();

    assert.deepStrictEqual(savedSettings.holidayDates, [
      "2026-01-06",
      "2026-01-07",
      "2026-01-08",
      "2026-01-09"
    ]);
  });
});
