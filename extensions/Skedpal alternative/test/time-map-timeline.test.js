import assert from "assert";
import { afterEach, describe, it } from "mocha";
import {
  createTimeBlock,
  createTimeline,
  createTimelineRow,
  minutesToTimeString,
  normalizeTimeRange,
  setTimeBlockMinutes,
  setupTimeMapTimelineInteractions,
  setupTimeMapTimelineRowReorderInteractions,
  syncTimeMapTimelineHeader,
  toggleTimeBlockMode,
  timeStringToMinutes
} from "../src/ui/time-map-timeline.js";
import {
  ONE,
  TIME_MAP_LABEL_HOURS,
  TIME_MAP_MINUTES_IN_DAY,
  TIME_MAP_MINUTE_STEP,
  ZERO
} from "../src/ui/constants.js";
import {
  TIME_MAP_RULE_MODE_FALLBACK,
  TIME_MAP_RULE_MODE_REGULAR
} from "../src/constants.js";
import { favoriteIconSvg, removeAllIconSvg, titleOverridePencilIconSvg } from "../src/ui/constants.js";
import { createTimeMapRangeNotesEditor } from "../src/ui/time-map-range-notes-editor.js";

class FakeElement {
  constructor(tagName = "div") {
    this.tagName = tagName.toUpperCase();
    this.children = [];
    this.dataset = {};
    this.attributes = {};
    this.className = "";
    this.textContent = "";
    this.style = {};
    this.parentElement = null;
    this._handlers = new Map();
    this._classSet = new Set();
    this.classList = {
      add: (...names) => names.forEach((name) => this._classSet.add(name)),
      remove: (...names) => names.forEach((name) => this._classSet.delete(name)),
      toggle: (name, force) => {
        if (force === undefined) {
          if (this._classSet.has(name)) {
            this._classSet.delete(name);
            return false;
          }
          this._classSet.add(name);
          return true;
        }
        if (force) {
          this._classSet.add(name);
          return true;
        }
        this._classSet.delete(name);
        return false;
      },
      contains: (name) => this._classSet.has(name)
    };
    this._capturedPointerId = null;
    this._releasedPointerId = null;
  }

  appendChild(child) {
    if (child.parentElement && child.parentElement !== this) {
      const previousIndex = child.parentElement.children.indexOf(child);
      if (previousIndex !== -1) {
        child.parentElement.children.splice(previousIndex, 1);
      }
    }
    if (child.parentElement === this) {
      const currentIndex = this.children.indexOf(child);
      if (currentIndex !== -1) {
        this.children.splice(currentIndex, 1);
      }
    }
    child.parentElement = this;
    this.children.push(child);
    return child;
  }

  insertBefore(child, referenceChild) {
    if (child.parentElement && child.parentElement !== this) {
      const previousIndex = child.parentElement.children.indexOf(child);
      if (previousIndex !== -1) {
        child.parentElement.children.splice(previousIndex, 1);
      }
    }
    const currentIndex = this.children.indexOf(child);
    if (currentIndex !== -1) {
      this.children.splice(currentIndex, 1);
    }
    child.parentElement = this;
    if (!referenceChild) {
      this.children.push(child);
      return child;
    }
    const referenceIndex = this.children.indexOf(referenceChild);
    if (referenceIndex === -1) {
      this.children.push(child);
      return child;
    }
    this.children.splice(referenceIndex, 0, child);
    return child;
  }

  remove() {
    if (!this.parentElement) {return;}
    this.parentElement.children = this.parentElement.children.filter((child) => child !== this);
    this.parentElement = null;
  }

  contains(target) {
    if (this === target) {return true;}
    return this.children.some((child) => child.contains?.(target));
  }

  setAttribute(name, value) {
    this.attributes[name] = value;
    if (name.startsWith("data-")) {
      const key = name
        .slice(5)
        .replace(/-([a-z])/g, (_match, letter) => letter.toUpperCase());
      this.dataset[key] = value;
    }
  }

  getAttribute(name) {
    return this.attributes[name] ?? null;
  }

  set innerHTML(value) {
    this.markup = value;
    if (value === "") {this.children = [];}
  }

  get innerHTML() {
    return this.markup;
  }

  matchesDataAttribute(selector) {
    const match = selector.match(/^\[data-([\w-]+)(?:='([^']+)')?\]$/u);
    if (!match) {return false;}
    const key = match[1].replace(/-([a-z])/g, (_part, letter) => letter.toUpperCase());
    return match[2] === undefined ? this.dataset[key] !== undefined : this.dataset[key] === match[2];
  }

  querySelectorAll(selector) {
    return this.children.flatMap((child) => [
      ...(child.matchesDataAttribute(selector) ? [child] : []),
      ...child.querySelectorAll(selector)
    ]);
  }

  replaceChildren(fragment) {
    this.children = [];
    [...(fragment?.children || [])].forEach((child) => this.appendChild(child));
  }

  focus() {
    global.document.activeElement = this;
  }

  blur() {
    if (global.document.activeElement !== this) {return;}
    global.document.activeElement = null;
    this.dispatchEvent({ type: "change" });
  }

  querySelector(selector) {
    if (selector === "[data-block-label]") {
      return this.children.find((child) => child?.dataset?.blockLabel) || null;
    }
    if (selector === "[data-timeline]") {
      return this.children.find((child) => child?.dataset?.timeline !== undefined) || null;
    }
    if (selector === "[data-block]") {
      return this.children.find((child) => child?.dataset?.block !== undefined) || null;
    }
    if (selector === "[data-test-skedpal='timemap-timeline-header-track']") {
      return this.children.find(
        (child) => child?.attributes?.["data-test-skedpal"] === "timemap-timeline-header-track"
      ) || null;
    }
    if (selector === "[data-test-skedpal='timemap-block-title-override-indicator']") {
      return this.children.find(
        (child) => child?.attributes?.["data-test-skedpal"] === "timemap-block-title-override-indicator"
      ) || null;
    }
    return this.querySelectorAll(selector)[0] ?? null;
  }

  addEventListener(type, handler) {
    if (!this._handlers.has(type)) {
      this._handlers.set(type, new Set());
    }
    this._handlers.get(type).add(handler);
  }

  removeEventListener(type, handler) {
    this._handlers.get(type)?.delete(handler);
  }

  dispatchEvent(event) {
    const handlers = this._handlers.get(event.type);
    if (!handlers) {return;}
    handlers.forEach((handler) => handler(event));
  }

  closest(selector) {
    let current = this;
    while (current) {
      if (current.matchesDataAttribute(selector)) {return current;}
      if (selector === "[data-timeline-handle]" && current.dataset?.timelineHandle) {
        return current;
      }
      if (selector === "[data-block-remove]" && current.dataset?.blockRemove) {
        return current;
      }
      if (selector === "[data-block-add]" && current.dataset?.blockAdd) {
        return current;
      }
      if (selector === "[data-day-duplicate]" && current.dataset?.dayDuplicate) {
        return current;
      }
      if (selector === "[data-day-duplicate-picker]" && current.dataset?.dayDuplicatePicker) {
        return current;
      }
      if (selector === "[data-timeline-row-drag]" && current.dataset?.timelineRowDrag) {
        return current;
      }
      if (selector === "[data-block]" && current.dataset?.block) {
        return current;
      }
      if (selector === "[data-timeline]" && current.dataset?.timeline) {
        return current;
      }
      if (
        selector === "[data-test-skedpal='timemap-timeline-row']"
        && current.attributes?.["data-test-skedpal"] === "timemap-timeline-row"
      ) {
        return current;
      }
      current = current.parentElement;
    }
    return null;
  }

  getBoundingClientRect() {
    return this._rect || this._defaultRect || { width: 200, left: 0 };
  }

  setPointerCapture(pointerId) {
    this._capturedPointerId = pointerId;
  }

  releasePointerCapture(pointerId) {
    this._releasedPointerId = pointerId;
  }
}

const previousDocument = global.document;
const previousWindow = global.window;

function installDomStubs() {
  global.document = {
    createElement: (tag) => new FakeElement(tag),
    getElementById: () => null
  };
}

describe("time map timeline helpers", () => {
  afterEach(() => {
    global.document = previousDocument;
    global.window = previousWindow;
  });

  it("uses three-hour timeline label intervals", () => {
    assert.deepStrictEqual(TIME_MAP_LABEL_HOURS, [0, 3, 6, 9, 12, 15, 18, 21, 24]);
  });

  it("converts between time strings and minutes", () => {
    assert.strictEqual(timeStringToMinutes("09:30", 0), 570);
    assert.strictEqual(timeStringToMinutes("bad", 15), 15);
    assert.strictEqual(timeStringToMinutes("", 20), 20);
    assert.strictEqual(timeStringToMinutes("1e308:1e308", 30), 30);
    assert.strictEqual(minutesToTimeString(TIME_MAP_MINUTES_IN_DAY), "24:00");
  });

  it("normalizes time ranges to step boundaries", () => {
    const normalized = normalizeTimeRange(540, 720);
    assert.deepStrictEqual(normalized, { start: 540, end: 720 });
    const padded = normalizeTimeRange(540, 540 + TIME_MAP_MINUTE_STEP - 1);
    assert.strictEqual(padded.end - padded.start, TIME_MAP_MINUTE_STEP);
    const reversed = normalizeTimeRange(720, 540);
    assert.ok(reversed.end > reversed.start);
    const shortRange = normalizeTimeRange(7, 8);
    assert.strictEqual(shortRange.end - shortRange.start, TIME_MAP_MINUTE_STEP);
  });

  it("creates timeline blocks with minutes metadata", () => {
    installDomStubs();
    const block = createTimeBlock(1, { startTime: "09:00", endTime: "14:00" });
    assert.strictEqual(block.dataset.block, 1);
    assert.strictEqual(block.dataset.blockMode, TIME_MAP_RULE_MODE_REGULAR);
    assert.strictEqual(block.dataset.startMinute, "540");
    assert.strictEqual(block.dataset.endMinute, "840");
    assert.strictEqual(block.dataset.blockCompact, "false");
    assert.strictEqual(block.children[0].attributes["data-test-skedpal"], "timemap-block-handle-start");
    assert.strictEqual(block.children[0].children.length, 0);
    assert.strictEqual(block.children[2].attributes["data-test-skedpal"], "timemap-block-handle-end");
    assert.strictEqual(block.children[2].children.length, 0);
    const label = block.querySelector("[data-block-label]");
    assert.ok(label.textContent.includes("09:00"));
    assert.strictEqual(block.attributes["aria-label"], "9:00 AM - 2:00 PM");
    assert.strictEqual(block.attributes["data-skedpal-tooltip"], "9:00 AM - 2:00 PM");
    assert.strictEqual(block.attributes.title, undefined);
    assert.strictEqual(
      block.children.some((child) => child?.dataset?.blockRemove === "true"),
      false
    );
  });

  it("marks time ranges with a task title override", () => {
    installDomStubs();
    const block = createTimeBlock(1, {
      startTime: "09:00",
      endTime: "14:00",
      titleOverride: "Morning errands"
    }, { allowTitleOverride: true });
    const indicator = block.querySelector("[data-test-skedpal='timemap-block-title-override-indicator']");

    assert.ok(indicator);
    assert.strictEqual(indicator.children[0].innerHTML, titleOverridePencilIconSvg);
    assert.strictEqual(indicator.children[1].innerHTML, favoriteIconSvg);
    assert.strictEqual(indicator.attributes["data-skedpal-tooltip"], "Task title override: Morning errands");
    assert.strictEqual(block.attributes["aria-label"], "9:00 AM - 2:00 PM, task title override: Morning errands");
  });

  it("uses a compact label for short timeline windows", () => {
    installDomStubs();
    const block = createTimeBlock(1, { startTime: "20:00", endTime: "22:00" });
    const label = block.querySelector("[data-block-label]");
    assert.strictEqual(block.dataset.blockCompact, "true");
    assert.strictEqual(label.textContent, "20-22");
    assert.strictEqual(block.attributes["aria-label"], "8:00 PM - 10:00 PM");
    assert.strictEqual(block.attributes["data-skedpal-tooltip"], "8:00 PM - 10:00 PM");
    assert.strictEqual(block.attributes.title, undefined);
  });

  it("keeps minute precision in compact labels when needed", () => {
    installDomStubs();
    const block = createTimeBlock(1, { startTime: "20:30", endTime: "22:15" });
    const label = block.querySelector("[data-block-label]");
    assert.strictEqual(block.dataset.blockCompact, "true");
    assert.strictEqual(label.textContent, "20:30-22:15");
    assert.strictEqual(block.attributes["aria-label"], "8:30 PM - 10:15 PM");
    assert.strictEqual(block.attributes["data-skedpal-tooltip"], "8:30 PM - 10:15 PM");
    assert.strictEqual(block.attributes.title, undefined);
  });

  it("builds timelines with default blocks", () => {
    installDomStubs();
    const timelineStack = createTimeline(1, []);
    assert.strictEqual(timelineStack.children.length, 1);
    const timelineRow = timelineStack.children[0];
    assert.strictEqual(timelineRow.children.length, 3);
    assert.strictEqual(
      timelineRow.children[0].attributes["data-test-skedpal"],
      "timemap-block-drag-handle"
    );
    const timeline = timelineRow.children[1];
    assert.strictEqual(timeline.dataset.timeline, 1);
    assert.strictEqual(timeline.children.length, 1);
    assert.strictEqual(timeline.children[0].dataset.startMinute, "420");
    assert.strictEqual(timeline.children[0].dataset.endMinute, "1380");
    assert.ok(timeline.children[0].attributes["aria-label"].includes("7:00 AM"));
    assert.ok(timeline.children[0].attributes["aria-label"].includes("11:00 PM"));
    assert.strictEqual(timeline.children[0].attributes.title, undefined);
    const actions = timelineRow.children[2];
    assert.strictEqual(actions.attributes["data-test-skedpal"], "timemap-timeline-actions");
    assert.strictEqual(actions.children[0].dataset.blockRemove, "true");
  });

  it("creates a dedicated row per time range", () => {
    installDomStubs();
    const timelineStack = createTimeline(1, [
      { startTime: "09:00", endTime: "12:00" },
      { startTime: "13:00", endTime: "15:00" }
    ]);
    assert.strictEqual(timelineStack.children.length, 2);

    const extraRow = createTimelineRow(1, { startTime: "16:00", endTime: "17:00" });
    assert.strictEqual(extraRow.children.length, 3);
    assert.strictEqual(extraRow.children[1].children.length, 1);
    assert.strictEqual(
      extraRow.children[0].attributes["data-skedpal-tooltip"],
      "Reorder time range"
    );
    assert.strictEqual(
      extraRow.children[2].children[0].attributes["data-skedpal-tooltip"],
      "Remove time range"
    );
  });

  it("tracks and toggles fallback mode on time blocks", () => {
    installDomStubs();
    const block = createTimeBlock(1, {
      startTime: "16:00",
      endTime: "17:00",
      mode: TIME_MAP_RULE_MODE_FALLBACK
    });

    assert.strictEqual(block.dataset.blockMode, TIME_MAP_RULE_MODE_FALLBACK);
    assert.strictEqual(block.attributes["aria-label"], "4:00 PM - 5:00 PM (Fallback)");
    assert.strictEqual(block.attributes.title, undefined);

    const toggledMode = toggleTimeBlockMode(block);
    assert.strictEqual(toggledMode, TIME_MAP_RULE_MODE_REGULAR);
    assert.strictEqual(block.dataset.blockMode, TIME_MAP_RULE_MODE_REGULAR);
    assert.strictEqual(block.attributes["aria-label"], "4:00 PM - 5:00 PM");

    const revertedMode = toggleTimeBlockMode(block);
    assert.strictEqual(revertedMode, TIME_MAP_RULE_MODE_FALLBACK);
    assert.strictEqual(block.dataset.blockMode, TIME_MAP_RULE_MODE_FALLBACK);
    assert.strictEqual(block.attributes["aria-label"], "4:00 PM - 5:00 PM (Fallback)");
    assert.strictEqual(toggleTimeBlockMode({ closest: () => null }), null);
  });

  it("syncs timeline headers when present or missing", () => {
    const header = new FakeElement("div");
    const headerTrack = new FakeElement("div");
    headerTrack.setAttribute("data-test-skedpal", "timemap-timeline-header-track");
    header.appendChild(headerTrack);
    global.document = {
      createElement: (tag) => new FakeElement(tag),
      getElementById: (id) => (id === "timemap-timeline-header" ? header : null)
    };
    syncTimeMapTimelineHeader();
    assert.strictEqual(headerTrack.children.length, TIME_MAP_LABEL_HOURS.length);

    global.document = {
      createElement: (tag) => new FakeElement(tag),
      getElementById: () => null
    };
    assert.doesNotThrow(() => syncTimeMapTimelineHeader());
  });

  it("handles drag interactions on time blocks", () => {
    const originalElement = global.Element;
    const container = new FakeElement("div");
    const timeline = new FakeElement("div");
    timeline.dataset.timeline = "mon";
    const block = new FakeElement("div");
    block.dataset.block = "mon";
    block.dataset.startMinute = "60";
    block.dataset.endMinute = "120";
    timeline.appendChild(block);
    container.appendChild(timeline);

    global.Element = FakeElement;
    global.document = {
      createElement: (tag) => new FakeElement(tag),
      getElementById: () => null
    };
    global.window = {
      _handlers: new Map(),
      addEventListener(type, handler) {
        if (!this._handlers.has(type)) {
          this._handlers.set(type, new Set());
        }
        this._handlers.get(type).add(handler);
      },
      removeEventListener(type, handler) {
        this._handlers.get(type)?.delete(handler);
      }
    };

    const cleanup = setupTimeMapTimelineInteractions(container);
    const pointerDownHandlers = [...(container._handlers.get("pointerdown") || [])];
    pointerDownHandlers[0]({
      target: block,
      pointerType: "mouse",
      button: 0,
      clientX: 0,
      clientY: 0,
      pointerId: 1
    });

    const pointerMoveHandlers = [...(global.window._handlers.get("pointermove") || [])];
    if (pointerMoveHandlers.length) {
      pointerMoveHandlers[0]({ pointerId: 1, clientX: 20 });
    }

    const pointerUpHandlers = [...(global.window._handlers.get("pointerup") || [])];
    if (pointerUpHandlers.length) {
      pointerUpHandlers[0]({ pointerId: 1 });
    }
    cleanup();
    global.Element = originalElement;
  });

  it("updates start and end handles during drags", () => {
    const originalElement = global.Element;
    const container = new FakeElement("div");
    const timeline = new FakeElement("div");
    timeline.dataset.timeline = "mon";
    timeline._rect = { width: 200, left: 0 };
    const block = new FakeElement("div");
    block.dataset.block = "mon";
    block.dataset.startMinute = "60";
    block.dataset.endMinute = "120";

    const startHandle = new FakeElement("span");
    startHandle.setAttribute("data-timeline-handle", "start");
    block.appendChild(startHandle);
    const endHandle = new FakeElement("span");
    endHandle.setAttribute("data-timeline-handle", "end");
    block.appendChild(endHandle);

    timeline.appendChild(block);
    container.appendChild(timeline);

    global.Element = FakeElement;
    global.window = {
      _handlers: new Map(),
      addEventListener(type, handler) {
        if (!this._handlers.has(type)) {
          this._handlers.set(type, new Set());
        }
        this._handlers.get(type).add(handler);
      },
      removeEventListener(type, handler) {
        this._handlers.get(type)?.delete(handler);
      }
    };

    const cleanup = setupTimeMapTimelineInteractions(container);
    const pointerDown = [...(container._handlers.get("pointerdown") || [])][0];

    pointerDown({
      target: startHandle,
      pointerType: "mouse",
      button: 0,
      clientX: 0,
      clientY: 0,
      pointerId: 3
    });
    const pointerMove = [...(global.window._handlers.get("pointermove") || [])][0];
    pointerMove?.({ pointerId: 3, clientX: 20 });
    assert.ok(Number(block.dataset.startMinute) >= 0);

    pointerDown({
      target: endHandle,
      pointerType: "mouse",
      button: 0,
      clientX: 0,
      clientY: 0,
      pointerId: 4
    });
    pointerMove?.({ pointerId: 4, clientX: 20 });
    assert.ok(Number(block.dataset.endMinute) >= 0);

    cleanup();
    global.Element = originalElement;
  });

  it("crosses other ranges into fitting gaps and stops resizing at neighboring edges", () => {
    const originalElement = global.Element;
    installDomStubs();
    global.Element = FakeElement;
    global.window = new FakeElement("window");

    const container = new FakeElement("div");
    const stack = createTimeline(1, [
      { startTime: "18:00", endTime: "20:00" },
      { startTime: "12:00", endTime: "14:00" },
      { startTime: "08:00", endTime: "10:00" },
      { startTime: "21:00", endTime: "21:30" }
    ]);
    container.appendChild(stack);
    const timeline = stack.children[1].querySelector("[data-timeline]");
    timeline._rect = { left: 0, width: TIME_MAP_MINUTES_IN_DAY };
    const block = timeline.querySelector("[data-block]");
    const startHandle = block.querySelector("[data-timeline-handle='start']");
    const endHandle = block.querySelector("[data-timeline-handle='end']");
    const cleanup = setupTimeMapTimelineInteractions(container);

    function drag(target, from, ...steps) {
      const pointerId = 1;
      container.dispatchEvent({ type: "pointerdown", target, pointerType: "mouse", button: 0, clientX: from, pointerId });
      steps.forEach(([clientX, start, end]) => {
        global.window.dispatchEvent({ type: "pointermove", clientX, pointerId });
        assertTimes(start, end);
      });
      global.window.dispatchEvent({ type: "pointerup", pointerId });
    }

    function assertTimes(start, end) {
      assert.deepStrictEqual([block.dataset.startMinute, block.dataset.endMinute], [String(start), String(end)]);
    }

    try {
      drag(block, 780,
        [1170, 960, 1080], [1230, 960, 1080], [1320, 1290, 1410],
        [1170, 1290, 1410], [1050, 960, 1080]);
      drag(block, 1020,
        [540, 600, 720], [450, 360, 480], [540, 360, 480], [630, 600, 720]);
      drag(startHandle, 600, [360, 600, 720]);
      drag(endHandle, 720, [1380, 600, 1080]);

      setTimeBlockMinutes(block, 540, 660);
      drag(block, 570, [585, 540, 660], [630, 600, 720], [480, 360, 480]);
    } finally {
      cleanup();
      global.Element = originalElement;
    }
  });

  it("does not start timeline dragging from row action controls", () => {
    const originalElement = global.Element;
    const container = new FakeElement("div");
    const row = new FakeElement("div");
    row.setAttribute("data-test-skedpal", "timemap-timeline-row");
    const timeline = new FakeElement("div");
    timeline.dataset.timeline = "mon";
    const block = new FakeElement("div");
    block.dataset.block = "mon";
    block.dataset.startMinute = "420";
    block.dataset.endMinute = "1080";
    const actions = new FakeElement("div");
    const addButton = new FakeElement("button");
    addButton.setAttribute("data-block-add", "true");
    const duplicateButton = new FakeElement("button");
    duplicateButton.setAttribute("data-day-duplicate", "true");
    const duplicatePicker = new FakeElement("div");
    duplicatePicker.setAttribute("data-day-duplicate-picker", "true");
    timeline.appendChild(block);
    actions.appendChild(addButton);
    actions.appendChild(duplicateButton);
    actions.appendChild(duplicatePicker);
    row.appendChild(new FakeElement("button"));
    row.appendChild(timeline);
    row.appendChild(actions);
    container.appendChild(row);

    global.Element = FakeElement;
    global.window = {
      _handlers: new Map(),
      addEventListener(type, handler) {
        if (!this._handlers.has(type)) {
          this._handlers.set(type, new Set());
        }
        this._handlers.get(type).add(handler);
      },
      removeEventListener(type, handler) {
        this._handlers.get(type)?.delete(handler);
      }
    };

    const cleanup = setupTimeMapTimelineInteractions(container);
    const pointerDown = [...(container._handlers.get("pointerdown") || [])][0];
    [addButton, duplicateButton, duplicatePicker].forEach((target) => {
      let prevented = false;
      pointerDown({
        target,
        pointerType: "mouse",
        button: 0,
        clientX: 20,
        pointerId: 11,
        preventDefault() {
          prevented = true;
        }
      });
      assert.strictEqual(prevented, false);
      assert.strictEqual((global.window._handlers.get("pointermove") || new Set()).size, 0);
    });

    cleanup();
    global.Element = originalElement;
  });

  it("repositions a time block when dragging from the timeline track", () => {
    const originalElement = global.Element;
    const container = new FakeElement("div");
    const timeline = new FakeElement("div");
    timeline.dataset.timeline = "mon";
    timeline._rect = { width: 240, left: 0 };
    const block = new FakeElement("div");
    block.dataset.block = "mon";
    block.dataset.startMinute = "60";
    block.dataset.endMinute = "180";
    timeline.appendChild(block);
    container.appendChild(timeline);

    global.Element = FakeElement;
    global.window = {
      _handlers: new Map(),
      addEventListener(type, handler) {
        if (!this._handlers.has(type)) {
          this._handlers.set(type, new Set());
        }
        this._handlers.get(type).add(handler);
      },
      removeEventListener(type, handler) {
        this._handlers.get(type)?.delete(handler);
      }
    };

    const cleanup = setupTimeMapTimelineInteractions(container);
    const pointerDown = [...(container._handlers.get("pointerdown") || [])][0];
    const pointerMove = () => [...(global.window._handlers.get("pointermove") || [])][0];
    const pointerUp = () => [...(global.window._handlers.get("pointerup") || [])][0];

    pointerDown({
      target: timeline,
      pointerType: "mouse",
      button: 0,
      clientX: 210,
      pointerId: 7,
      preventDefault() {}
    });
    assert.strictEqual(block.attributes.title, undefined);
    pointerMove()?.({
      pointerId: 7,
      clientX: 210,
      preventDefault() {}
    });

    assert.ok(Number(block.dataset.startMinute) > 60);
    assert.strictEqual(block.attributes.title, undefined);
    assert.ok(block.attributes["aria-label"].includes(" - "));
    assert.strictEqual(block._capturedPointerId, 7);

    pointerUp()?.({ pointerId: 7 });
    assert.strictEqual(block._releasedPointerId, 7);
    assert.strictEqual(block.attributes.title, undefined);
    assert.ok(block.attributes["aria-label"].includes(" - "));

    cleanup();
    global.Element = originalElement;
  });

  it("opens precise time fields after clicking a compact range", () => {
    const originalElement = global.Element;
    const defaultRect = FakeElement.prototype._defaultRect;
    const documentListeners = new Map();
    global.document = {
      createElement: (tag) => new FakeElement(tag),
      createDocumentFragment: () => new FakeElement("fragment"),
      getElementById: () => null,
      addEventListener(type, handler) {
        documentListeners.set(type, handler);
      },
      removeEventListener(type, handler) {
        if (documentListeners.get(type) === handler) {
          documentListeners.delete(type);
        }
      }
    };
    const container = new FakeElement("div");
    container.dataset.titleOverrideBaseTaskTitle = "Original task title";
    container.dataset.linkOverrideBaseTaskLinks = "[Original](https://original.example)";
    container.dataset.notesOverrideBaseTaskNotes = "<p>Task <strong>notes</strong></p>";
    const timeline = new FakeElement("div");
    timeline.dataset.timeline = "mon";
    const block = createTimeBlock(
      ONE,
      { startTime: "16:30", endTime: "16:45" },
      { allowTitleOverride: true }
    );
    timeline._rect = { left: 100, width: 800, top: 200, bottom: 230 };
    block._rect = { left: 500, width: 20, top: 202, bottom: 228 };
    FakeElement.prototype._defaultRect = { left: 0, width: 200, top: 0, bottom: 30, height: 30 };
    timeline.appendChild(block);
    container.appendChild(timeline);

    global.Element = FakeElement;
    global.window = {
      innerHeight: 240,
      _handlers: new Map(),
      addEventListener(type, handler) {
        if (!this._handlers.has(type)) {
          this._handlers.set(type, new Set());
        }
        this._handlers.get(type).add(handler);
      },
      removeEventListener(type, handler) {
        this._handlers.get(type)?.delete(handler);
      }
    };

    const cleanup = setupTimeMapTimelineInteractions(container);
    const pointerDown = [...(container._handlers.get("pointerdown") || [])][0];
    const pointerUp = () => [...(global.window._handlers.get("pointerup") || [])][0];
    pointerDown({
      target: block,
      pointerType: "mouse",
      button: 0,
      clientX: 170,
      pointerId: 12,
      preventDefault() {}
    });
    pointerUp()?.({ pointerId: 12 });

    const editor = timeline.children.find((child) => child.dataset?.blockTimeEditor);
    const [header, fields, titleField, linkField, notesField] = editor.children;
    const [heading, fallbackButton, removeButton, closeButton] = header.children;
    const [startInput, startTrigger, startMenu] = fields.children[0].children[1].children;
    const [endInput, endTrigger, endMenu] = fields.children[1].children[1].children;
    const titleInput = titleField.children[1].children[0];
    const titleClear = titleField.children[1].children[1];
    assert.strictEqual(block.dataset.blockCompact, "true");
    assert.strictEqual(block.dataset.timeEditorOpen, "true");
    assert.strictEqual(heading.textContent, "Mon time range");
    assert.strictEqual(fallbackButton.getAttribute("aria-label"), "Use as fallback");
    assert.strictEqual(removeButton.dataset.blockRemove, "true");
    assert.strictEqual(closeButton.getAttribute("aria-label"), "Close time range editor");
    assert.strictEqual(editor.children.at(-1), notesField);
    assert.strictEqual(fields.children.length, 2);
    assert.strictEqual(editor.getAttribute("aria-labelledby"), heading.id);
    assert.strictEqual(startInput.value, "4:30 PM");
    assert.strictEqual(endInput.value, "4:45 PM");
    assert.strictEqual(startInput.attributes.title, undefined);
    assert.strictEqual(endInput.attributes.title, undefined);
    assert.strictEqual(editor.style.left, "310px");
    assert.strictEqual(editor.style.top, "auto");
    assert.strictEqual(editor.style.bottom, "36px");
    assert.strictEqual(titleInput.value, "Original task title");
    assert.ok(titleClear.classList.contains("hidden"));
    assert.strictEqual(fallbackButton.getAttribute("aria-pressed"), "false");
    assert.strictEqual(
      fallbackButton.attributes["data-skedpal-tooltip"],
      "Fallback ranges are used only when no regular time is available"
    );
    fallbackButton.dispatchEvent({ type: "click" });
    assert.strictEqual(block.dataset.blockMode, TIME_MAP_RULE_MODE_FALLBACK);
    assert.strictEqual(fallbackButton.getAttribute("aria-pressed"), "true");
    assert.strictEqual(
      fallbackButton.attributes["data-skedpal-tooltip"],
      "This range is used only when no regular TimeMap time is available"
    );
    fallbackButton.dispatchEvent({ type: "click" });
    assert.strictEqual(block.dataset.blockMode, TIME_MAP_RULE_MODE_REGULAR);
    assert.strictEqual(fallbackButton.getAttribute("aria-pressed"), "false");

    titleInput.value = "Evening routine";
    titleInput.dispatchEvent({ type: "input" });
    assert.strictEqual(block.dataset.titleOverride, "Evening routine");
    assert.strictEqual(
      block.querySelector("[data-test-skedpal='timemap-block-title-override-indicator']")
        ?.attributes["data-skedpal-tooltip"],
      "Task title override: Evening routine"
    );
    assert.ok(!titleClear.classList.contains("hidden"));
    titleClear.dispatchEvent({ type: "click", preventDefault() {} });
    assert.strictEqual(block.dataset.titleOverride, "");
    assert.strictEqual(titleInput.value, "Original task title");
    assert.ok(titleClear.classList.contains("hidden"));
    assert.strictEqual(
      block.querySelector("[data-test-skedpal='timemap-block-title-override-indicator']"),
      null
    );

    const [linkHeader, , linkList] = linkField.children;
    const [, resetLinks, addLink] = linkHeader.children;
    const linkUrls = () => linkList.querySelectorAll("[data-test-skedpal='task-link-url-input']");
    assert.deepStrictEqual(linkUrls().map((input) => input.value), ["https://original.example"]);
    assert.ok(resetLinks.classList.contains("hidden"));
    const removeOriginal = linkList.querySelector("[data-task-link-remove='true']");
    linkList.dispatchEvent({ type: "click", target: removeOriginal, currentTarget: linkList, preventDefault() {} });
    assert.strictEqual(block.dataset.linkOverride, "");
    addLink.dispatchEvent({ type: "click", currentTarget: addLink, preventDefault() {} });
    linkUrls()[0].value = "https://range.example";
    linkList.dispatchEvent({ type: "input", currentTarget: linkList });
    assert.strictEqual(block.dataset.linkOverride, "https://range.example");
    assert.ok(!resetLinks.classList.contains("hidden"));
    resetLinks.dispatchEvent({ type: "click" });
    assert.strictEqual(block.dataset.linkOverride, undefined);
    assert.deepStrictEqual(linkUrls().map((input) => input.value), ["https://original.example"]);

    const [notesHeader, notesBody] = notesField.children;
    assert.strictEqual(notesBody.children[0].className, "task-notes-editorjs");
    assert.strictEqual(notesBody.className, "calendar-event-modal__detail-value--notes-editor");
    assert.ok(notesBody.children[0].classList.contains("calendar-event-modal__notes-editor"));
    assert.strictEqual(notesHeader.children[0].textContent, "Notes when scheduled here");

    pointerDown({
      target: block,
      pointerType: "mouse",
      button: 0,
      clientX: 170,
      pointerId: 14,
      preventDefault() {}
    });
    pointerUp()?.({ pointerId: 14 });
    assert.strictEqual(timeline.children.find((child) => child.dataset?.blockTimeEditor), editor);

    endTrigger.dispatchEvent({ type: "click" });
    const lastOption = endMenu.children.at(-1);
    assert.strictEqual(lastOption.textContent, "24:00");
    documentListeners.get("pointerdown")({ target: lastOption });
    assert.strictEqual(timeline.children.includes(editor), true);
    endMenu.dispatchEvent({ type: "click", target: { closest: () => lastOption } });
    assert.strictEqual(block.dataset.endMinute, String(TIME_MAP_MINUTES_IN_DAY));
    assert.strictEqual(endInput.value, "24:00");

    startTrigger.dispatchEvent({ type: "click" });
    assert.strictEqual(startMenu.children.at(-1).textContent, "11:45 PM");
    startTrigger.dispatchEvent({ type: "click" });
    startInput.value = "24:00";
    startInput.dispatchEvent({ type: "change" });
    assert.strictEqual(startInput.value, "4:30 PM");

    startInput.focus();
    startInput.value = "4:15 PM";
    startInput.dispatchEvent({ type: "keydown", key: "Enter", currentTarget: startInput, preventDefault() {} });
    assert.strictEqual(block.dataset.startMinute, "975");
    endInput.value = "invalid";
    endInput.dispatchEvent({ type: "change" });
    assert.strictEqual(endInput.value, "24:00");
    endInput.value = "17:00";
    endInput.dispatchEvent({ type: "change" });
    assert.strictEqual(block.dataset.endMinute, "1020");

    startInput.dispatchEvent({ type: "wheel", deltaY: ZERO, preventDefault() {} });
    endInput.dispatchEvent({ type: "wheel", deltaY: ZERO, preventDefault() {} });
    assert.strictEqual(block.dataset.startMinute, "975");
    assert.strictEqual(block.dataset.endMinute, "1020");

    let preventedWheel = false;
    startInput.dispatchEvent({
      type: "wheel",
      deltaY: -ONE,
      preventDefault() { preventedWheel = true; }
    });
    endInput.dispatchEvent({ type: "wheel", deltaY: ONE, preventDefault() {} });
    assert.strictEqual(preventedWheel, true);
    assert.strictEqual(block.dataset.startMinute, "990");
    assert.strictEqual(block.dataset.endMinute, "1005");
    startInput.dispatchEvent({ type: "wheel", deltaY: ONE, preventDefault() {} });
    endInput.dispatchEvent({ type: "wheel", deltaY: -ONE, preventDefault() {} });
    assert.strictEqual(block.dataset.startMinute, "975");
    assert.strictEqual(block.dataset.endMinute, "1020");

    fallbackButton.dispatchEvent({ type: "click" });
    closeButton.dispatchEvent({ type: "click" });
    assert.ok(!timeline.children.includes(editor));
    assert.strictEqual(block.dataset.timeEditorOpen, undefined);
    assert.strictEqual(closeButton._handlers.get("click").size, 0);
    assert.strictEqual(fallbackButton._handlers.get("click").size, 0);
    assert.strictEqual(linkList._handlers.get("input").size, 0);
    assert.strictEqual(resetLinks._handlers.get("click").size, 0);

    global.window.innerHeight = 1000;
    pointerDown({
      target: block,
      pointerType: "mouse",
      button: 0,
      clientX: 170,
      pointerId: 13,
      preventDefault() {}
    });
    pointerUp()?.({ pointerId: 13 });
    const belowEditor = timeline.children.find((child) => child.dataset?.blockTimeEditor);
    assert.strictEqual(belowEditor.querySelector("[data-test-skedpal='timemap-block-time-editor-fallback']").getAttribute("aria-pressed"), "true");
    assert.ok(belowEditor.querySelector("[data-test-skedpal='task-notes-editorjs']"));
    assert.strictEqual(belowEditor.style.top, "36px");
    assert.strictEqual(belowEditor.style.bottom, "auto");
    documentListeners.get("pointerdown")({ target: belowEditor.children[1].children[0].children[1] });
    assert.strictEqual(timeline.children.includes(belowEditor), true);
    const belowStart = belowEditor.children[1].children[0].children[1].children[0];
    belowStart.focus();
    belowStart.value = "4:00 PM";
    documentListeners.get("pointerdown")({ target: new FakeElement("button") });
    assert.strictEqual(timeline.children.includes(belowEditor), false);
    assert.strictEqual(block.dataset.startMinute, "960");

    const closest = timeline.closest.bind(timeline);
    timeline.closest = (selector) => selector === ".task-modal__form"
      ? { getBoundingClientRect: () => ({ top: 80, bottom: 250 }) }
      : closest(selector);
    pointerDown({
      target: block,
      pointerType: "mouse",
      button: 0,
      clientX: 170,
      pointerId: 14,
      preventDefault() {}
    });
    pointerUp()?.({ pointerId: 14 });
    const modalEditor = timeline.children.find((child) => child.dataset?.blockTimeEditor);
    assert.strictEqual(modalEditor.style.bottom, "36px");
    modalEditor.dispatchEvent({ type: "keydown", key: "Escape", preventDefault() {}, stopPropagation() {} });
    assert.strictEqual(timeline.children.includes(modalEditor), false);

    cleanup();
    assert.strictEqual(documentListeners.has("pointerdown"), false);
    FakeElement.prototype._defaultRect = defaultRect;
    global.Element = originalElement;
  });

  it("reorders timeline rows when dragging from the row drag handle", () => {
    const originalElement = global.Element;
    installDomStubs();
    const container = new FakeElement("div");
    const firstRow = createTimelineRow("mon", { startTime: "01:00", endTime: "03:00" });
    const secondRow = createTimelineRow("mon", { startTime: "04:00", endTime: "06:00" });
    const addButton = new FakeElement("button");
    addButton.setAttribute("data-block-add", "true");
    const duplicateButton = new FakeElement("button");
    duplicateButton.setAttribute("data-day-duplicate", "true");
    const duplicatePicker = new FakeElement("div");
    duplicatePicker.setAttribute("data-day-duplicate-picker", "true");
    const secondActions = secondRow.children[2];
    secondActions.appendChild(addButton);
    secondActions.appendChild(duplicateButton);
    secondActions.appendChild(duplicatePicker);
    firstRow._rect = { top: 0, height: 40, width: 240, left: 0 };
    secondRow._rect = { top: 50, height: 40, width: 240, left: 0 };
    container.appendChild(firstRow);
    container.appendChild(secondRow);

    global.Element = FakeElement;
    const cleanup = setupTimeMapTimelineRowReorderInteractions(container);
    const dragStart = [...(container._handlers.get("dragstart") || [])][0];
    const dragOver = [...(container._handlers.get("dragover") || [])][0];
    const drop = [...(container._handlers.get("drop") || [])][0];

    dragStart({
      type: "dragstart",
      target: secondRow.children[0],
      dataTransfer: {
        effectAllowed: "",
        setData() {}
      }
    });
    dragOver({
      type: "dragover",
      target: firstRow,
      clientY: 10,
      dataTransfer: {},
      preventDefault() {}
    });
    assert.strictEqual(firstRow.classList.contains("timemap-timeline-row--drop-before"), true);
    drop({
      type: "drop",
      target: firstRow,
      clientY: 10,
      preventDefault() {}
    });

    assert.strictEqual(container.children[0], secondRow);
    assert.strictEqual(container.children[1], firstRow);
    assert.strictEqual(firstRow.classList.contains("timemap-timeline-row--drop-before"), false);
    assert.strictEqual(secondActions.children.includes(addButton), false);
    assert.strictEqual(firstRow.children[2].children.includes(addButton), true);
    assert.strictEqual(firstRow.children[2].children.includes(duplicateButton), true);
    assert.strictEqual(firstRow.children[2].children.includes(duplicatePicker), true);

    cleanup();
    global.Element = originalElement;
  });

  it("handles row reorder edge cases and cleanup", () => {
    const originalElement = global.Element;
    installDomStubs();
    const container = new FakeElement("div");
    const firstRow = createTimelineRow("mon", { startTime: "01:00", endTime: "03:00" });
    const secondRow = createTimelineRow("mon", { startTime: "04:00", endTime: "06:00" });
    const otherContainer = new FakeElement("div");
    const otherRow = createTimelineRow("tue", { startTime: "07:00", endTime: "08:00" });
    container.appendChild(firstRow);
    container.appendChild(secondRow);
    otherContainer.appendChild(otherRow);

    global.Element = FakeElement;
    const cleanup = setupTimeMapTimelineRowReorderInteractions(container);
    const dragStart = [...(container._handlers.get("dragstart") || [])][0];
    const dragOver = [...(container._handlers.get("dragover") || [])][0];
    const drop = [...(container._handlers.get("drop") || [])][0];
    const dragEnd = [...(container._handlers.get("dragend") || [])][0];

    dragStart({ type: "dragstart", target: firstRow.children[0] });
    dragOver({ type: "dragover", target: firstRow, clientY: 0 });
    dragOver({ type: "dragover", target: otherRow, clientY: 0 });
    drop({ type: "drop", target: otherRow, clientY: 0 });
    assert.strictEqual(firstRow.classList.contains("timemap-timeline-row--dragging"), false);

    dragStart({ type: "dragstart", target: secondRow.children[0] });
    dragOver({
      type: "dragover",
      target: firstRow,
      clientY: 0,
      preventDefault() {}
    });
    assert.strictEqual(firstRow.classList.contains("timemap-timeline-row--drop-before"), true);
    assert.strictEqual(container.children[0], secondRow);
    dragEnd();
    assert.strictEqual(secondRow.classList.contains("timemap-timeline-row--dragging"), false);
    assert.strictEqual(firstRow.classList.contains("timemap-timeline-row--drop-before"), false);

    cleanup();
    global.Element = originalElement;
  });

  it("updates the reorder indicator when the drop position changes", () => {
    const originalElement = global.Element;
    installDomStubs();
    const container = new FakeElement("div");
    const firstRow = createTimelineRow("mon", { startTime: "01:00", endTime: "03:00" });
    const secondRow = createTimelineRow("mon", { startTime: "04:00", endTime: "06:00" });
    firstRow._rect = { top: 0, height: 40, width: 240, left: 0 };
    secondRow._rect = { top: 50, height: 40, width: 240, left: 0 };
    container.appendChild(firstRow);
    container.appendChild(secondRow);

    global.Element = FakeElement;
    const cleanup = setupTimeMapTimelineRowReorderInteractions(container);
    const dragStart = [...(container._handlers.get("dragstart") || [])][0];
    const dragOver = [...(container._handlers.get("dragover") || [])][0];

    dragStart({ type: "dragstart", target: firstRow.children[0] });
    dragOver({
      type: "dragover",
      target: secondRow,
      clientY: 85,
      dataTransfer: {},
      preventDefault() {}
    });

    assert.strictEqual(secondRow.classList.contains("timemap-timeline-row--drop-after"), true);
    assert.strictEqual(secondRow.classList.contains("timemap-timeline-row--drop-before"), false);

    cleanup();
    global.Element = originalElement;
  });

  it("ignores noop reorder starts and inactive drops", () => {
    const originalElement = global.Element;
    installDomStubs();
    const container = new FakeElement("div");
    const row = createTimelineRow("mon", { startTime: "01:00", endTime: "03:00" });
    container.appendChild(row);

    global.Element = FakeElement;
    const cleanup = setupTimeMapTimelineRowReorderInteractions(container);
    const dragStart = [...(container._handlers.get("dragstart") || [])][0];
    const drop = [...(container._handlers.get("drop") || [])][0];

    dragStart({ type: "dragstart", target: new FakeElement("button") });
    drop({ type: "drop", target: row });

    cleanup();
    global.Element = originalElement;
  });

  it("ignores invalid drag targets and pointer moves", () => {
    const originalElement = global.Element;
    const container = new FakeElement("div");
    const timeline = new FakeElement("div");
    timeline.dataset.timeline = "mon";
    const block = new FakeElement("div");
    block.dataset.block = "mon";
    block.dataset.startMinute = "bad";
    block.dataset.endMinute = "120";
    timeline.appendChild(block);
    container.appendChild(timeline);

    global.Element = FakeElement;
    global.window = {
      _handlers: new Map(),
      addEventListener(type, handler) {
        if (!this._handlers.has(type)) {
          this._handlers.set(type, new Set());
        }
        this._handlers.get(type).add(handler);
      },
      removeEventListener(type, handler) {
        this._handlers.get(type)?.delete(handler);
      }
    };

    const cleanup = setupTimeMapTimelineInteractions(container);
    const pointerDown = [...(container._handlers.get("pointerdown") || [])][0];

    pointerDown({ pointerType: "mouse", button: 0 });

    global.Element = undefined;
    pointerDown({ target: block, pointerType: "mouse", button: 0 });

    global.Element = FakeElement;
    pointerDown({ target: {}, pointerType: "mouse", button: 0 });
    pointerDown({ target: block, pointerType: "mouse", button: 1 });

    block.dataset.blockRemove = "true";
    pointerDown({ target: block, pointerType: "mouse", button: 0 });
    delete block.dataset.blockRemove;

    const orphan = new FakeElement("div");
    pointerDown({ target: orphan, pointerType: "mouse", button: 0 });

    const rowDragHandle = new FakeElement("button");
    rowDragHandle.setAttribute("data-timeline-row-drag", "true");
    pointerDown({ target: rowDragHandle, pointerType: "mouse", button: 0 });

    pointerDown({ target: block, pointerType: "mouse", button: 0, clientX: 0, clientY: 0, pointerId: 2 });

    block.dataset.startMinute = "60";
    block.dataset.endMinute = "120";
    pointerDown({ target: block, pointerType: "mouse", button: 0, clientX: 0, clientY: 0, pointerId: 1 });
    const pointerMove = [...(global.window._handlers.get("pointermove") || [])][0];
    pointerMove?.({ pointerId: 2, clientX: 0 });

    cleanup();
    global.Element = originalElement;
  });

  it("uses the shared notes toolbar and preserves a cleared range on reopen", async () => {
    installDomStubs();
    global.document.createElement = (tag) => Object.assign(new FakeElement(tag), { ownerDocument: global.document });
    const block = new FakeElement("div");
    const original = "<p>Task <strong>notes</strong></p>";
    const mounts = [];
    const mount = (options) => {
      const entry = { ...options, currentNotes: options.initialHtml };
      mounts.push(entry);
      options.holder.dataset.editorState = "ready";
      return Object.assign(() => {}, {
        getNotesValue: async () => entry.currentNotes,
        fixGrammar: async () => null,
        clearNotes({ focus }) {
          assert.strictEqual(focus, true);
          entry.currentNotes = "";
          options.onSave(entry.currentNotes);
        }
      });
    };
    const task = { baseTaskNotes: original, baseTaskTitle: "Task name" };
    const first = createTimeMapRangeNotesEditor(block, task, mount);
    const [holder, toolbar, focusHeader] = first.node.children[1].children;
    assert.strictEqual(toolbar.getAttribute("data-test-skedpal"), "task-notes-actions");
    const [grammar, copy, clearButton, expand] = toolbar.children;
    assert.strictEqual(grammar.getAttribute("aria-label"), "Fix grammar");
    assert.strictEqual(copy.getAttribute("aria-label"), "Copy notes");
    assert.strictEqual(expand.getAttribute("aria-label"), "Expand notes");
    assert.strictEqual(focusHeader.children[1].textContent, "Task name");
    assert.strictEqual(clearButton.getAttribute("aria-label"), "Clear notes");
    assert.strictEqual(clearButton.children[0].innerHTML, removeAllIconSvg);
    assert.strictEqual(holder.dataset.notesEmpty, "false");
    assert.strictEqual(mounts[0].initialHtml, original);

    clearButton.dispatchEvent({ type: "click", preventDefault() {}, stopPropagation() {} });
    assert.strictEqual(mounts.length, 1);
    assert.strictEqual(block.dataset.notesOverride, "");
    assert.strictEqual(holder.dataset.notesEmpty, "true");
    await first.cleanup();
    assert.strictEqual(clearButton._handlers.get("click")?.size, 0);
    assert.strictEqual(expand._handlers.get("click")?.size, 0);

    const reopened = createTimeMapRangeNotesEditor(block, task, mount);
    assert.strictEqual(mounts[1].initialHtml, "");
    assert.strictEqual(mounts[1].holder.dataset.notesEmpty, "true");
    await reopened.cleanup();
  });

  it("keeps shared notes edits scoped to a range and flushes the last edit before reopening", async () => {
    installDomStubs();
    const block = new FakeElement("div");
    const mounts = [];
    let finishSnapshot;
    const snapshot = new Promise((resolve) => { finishSnapshot = resolve; });
    const mount = (options) => {
      const entry = { ...options, destroyed: false };
      mounts.push(entry);
      options.holder.dataset.editorState = "ready";
      return Object.assign(() => { entry.destroyed = true; }, { getNotesValue: () => snapshot });
    };
    const original = "<p>Task <strong>notes</strong></p>";
    const first = createTimeMapRangeNotesEditor(block, { baseTaskNotes: original }, mount);
    assert.strictEqual(mounts[0].initialHtml, original);
    mounts[0].onNotesChange("");
    assert.strictEqual(block.dataset.notesOverride, "");

    const closed = first.cleanup();
    const reopened = createTimeMapRangeNotesEditor(block, { baseTaskNotes: original }, mount);
    assert.strictEqual(mounts.length, 1);
    assert.strictEqual(mounts[0].destroyed, false);
    mounts[0].onSave("<p>Stale</p>");
    assert.strictEqual(block.dataset.notesOverride, "");
    finishSnapshot("<p>Last <strong>edit</strong></p>");
    await closed;
    assert.strictEqual(mounts[0].destroyed, true);
    assert.strictEqual(mounts[1].initialHtml, "<p>Last <strong>edit</strong></p>");
    assert.strictEqual(block.dataset.notesOverride, "<p>Last <strong>edit</strong></p>");
    await reopened.cleanup();
  });

  it("ignores zero-width timelines and mismatched pointerup events", () => {
    const originalElement = global.Element;
    const container = new FakeElement("div");
    const timeline = new FakeElement("div");
    timeline.dataset.timeline = "mon";
    timeline._rect = { width: 0, left: 0 };
    const block = new FakeElement("div");
    block.dataset.block = "mon";
    block.dataset.startMinute = "60";
    block.dataset.endMinute = "120";
    timeline.appendChild(block);
    container.appendChild(timeline);

    global.Element = FakeElement;
    global.window = {
      _handlers: new Map(),
      addEventListener(type, handler) {
        if (!this._handlers.has(type)) {
          this._handlers.set(type, new Set());
        }
        this._handlers.get(type).add(handler);
      },
      removeEventListener(type, handler) {
        this._handlers.get(type)?.delete(handler);
      }
    };

    const cleanup = setupTimeMapTimelineInteractions(container);
    const pointerDown = [...(container._handlers.get("pointerdown") || [])][0];
    const pointerMove = () => [...(global.window._handlers.get("pointermove") || [])][0];
    const pointerUp = () => [...(global.window._handlers.get("pointerup") || [])][0];

    pointerDown({
      target: block,
      pointerType: "mouse",
      button: 0,
      clientX: 10,
      clientY: 0,
      pointerId: 9,
      preventDefault() {}
    });
    pointerMove()?.({ pointerId: 9, clientX: 40, preventDefault() {} });
    pointerUp()?.({ pointerId: 10 });
    pointerUp()?.({ pointerId: 9 });

    cleanup();
    global.Element = originalElement;
  });
});
