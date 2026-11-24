import assert from "assert";
import { describe, it, beforeEach, afterEach } from "mocha";

import {
  buildPriorityDetailItem,
  buildDurationDetailItem,
  buildDurationSyncDetailItem,
  buildMinBlockDetailItem,
  buildTimeMapDetailItem,
  buildSubtaskScheduleDetailItem,
  buildStartFromDetailItem,
  buildDeadlineDetailItem,
  buildRepeatDetailItem
} from "../src/ui/tasks/task-card-detail-edit.js";
import { closeIconSvg, PRIORITY_MIN } from "../src/ui/constants.js";

class FakeElement {
  constructor(tagName = "div") {
    this.tagName = tagName.toUpperCase();
    this.children = [];
    this.dataset = {};
    this.attributes = {};
    this.className = "";
    this.textContent = "";
    this.value = "";
    this.disabled = false;
    this._handlers = new Map();
    this._classSet = new Set();
    this.classList = {
      add: (...names) => names.forEach((name) => this._classSet.add(name)),
      remove: (...names) => names.forEach((name) => this._classSet.delete(name)),
      contains: (name) => this._classSet.has(name)
    };
  }

  appendChild(child) {
    this.children.push(child);
    return child;
  }

  get options() {
    return this.children.filter((child) => child.tagName === "OPTION");
  }

  setAttribute(name, value) {
    const stringValue = String(value);
    this.attributes[name] = stringValue;
    if (name.startsWith("data-")) {
      const key = name
        .slice(5)
        .split("-")
        .map((part, index) => (index === 0 ? part : part.charAt(0).toUpperCase() + part.slice(1)))
        .join("");
      this.dataset[key] = stringValue;
    }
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

  querySelector(selector) {
    const match = selector.match(/^\[data-test-skedpal=['"]?([^'"\]]+)['"]?\]$/);
    if (!match) {return null;}
    const target = match[1];
    const visit = (node) => {
      if (node.dataset?.testSkedpal === target) {return node;}
      for (const child of node.children || []) {
        const found = visit(child);
        if (found) {return found;}
      }
      return null;
    };
    return visit(this);
  }
}

const originalDocument = global.document;

function installDomStubs() {
  global.document = {
    createElement: (tagName) => {
      const element = new FakeElement(tagName);
      element.setAttribute("data-test-skedpal", `test-${tagName}`);
      return element;
    }
  };
}

function buildDetailItemElement() {
  const item = new FakeElement("div");
  const valueEl = new FakeElement("div");
  item.setAttribute("data-test-skedpal", "detail-item");
  valueEl.setAttribute("data-test-skedpal", "detail-value");
  item.appendChild(valueEl);
  item.valueEl = valueEl;
  return { item, valueEl };
}

describe("task card detail edit builders", () => {
  beforeEach(() => {
    installDomStubs();
  });

  afterEach(() => {
    global.document = originalDocument;
  });

  it("builds priority detail items and cleans up listeners", async () => {
    let updateCalls = 0;
    let applied = 0;
    const task = { priority: 2 };
    const result = buildPriorityDetailItem({
      task,
      buildDetailItemElement,
      iconSvg: "<svg />",
      applyPrioritySelectColor: (select) => {
        select.dataset.priority = select.value;
        applied += 1;
      },
      onUpdate: async (payload) => {
        updateCalls += 1;
        assert.deepStrictEqual(payload, { priority: 3 });
      }
    });

    const select = result.item.valueEl.children[0];
    assert.strictEqual(select.children[0].children[0].tagName, "SELECTEDCONTENT");
    const { options } = select;
    assert.strictEqual(options[0].textContent, "P1");
    assert.strictEqual(options[4].textContent, "P5");
    select.value = "3";
    const handlers = [...(select._handlers.get("change") || [])];
    await handlers[0]();
    assert.strictEqual(updateCalls, 1);
    assert.strictEqual(applied > 0, true);

    result.cleanup();
  });

  it("reverts priority selection when updates fail", async () => {
    const originalError = console.error;
    console.error = () => {};
    const task = { priority: 1 };
    const result = buildPriorityDetailItem({
      task,
      buildDetailItemElement,
      iconSvg: "<svg />",
      applyPrioritySelectColor: () => {},
      onUpdate: async () => {
        throw new Error("fail");
      }
    });
    const select = result.item.valueEl.children[0];
    select.value = "2";
    const handlers = [...(select._handlers.get("change") || [])];
    await handlers[0]();
    assert.strictEqual(select.value, "1");
    result.cleanup();
    console.error = originalError;
  });

  it("falls back to minimum priority when priority is missing", async () => {
    const originalError = console.error;
    console.error = () => {};
    const task = { priority: 0 };
    const result = buildPriorityDetailItem({
      task,
      buildDetailItemElement,
      iconSvg: "<svg />",
      applyPrioritySelectColor: () => {},
      onUpdate: async () => {
        throw new Error("fail");
      }
    });
    const select = result.item.valueEl.children[0];
    select.value = "2";
    const handlers = [...(select._handlers.get("change") || [])];
    await handlers[0]();
    assert.strictEqual(select.value, String(PRIORITY_MIN));
    result.cleanup();
    console.error = originalError;
  });

  it("builds duration detail items", async () => {
    let updateCalls = 0;
    const task = { durationMin: 30 };
    const result = buildDurationDetailItem({
      task,
      buildDetailItemElement,
      iconSvg: "<svg />",
      onUpdate: async (payload) => {
        updateCalls += 1;
        assert.deepStrictEqual(payload, { durationMin: 45 });
      }
    });
    const select = result.item.valueEl.children[0];
    assert.deepStrictEqual(
      select.options.map((option) => option.textContent),
      ["15m", "30m", "45m", "1h", "1h30", "2h", "Custom..."]
    );
    assert.strictEqual(
      select.children.find?.((child) => child.value === "420"),
      undefined
    );
    select.value = "45";
    const handlers = [...(select._handlers.get("change") || [])];
    await handlers[0]();
    assert.strictEqual(updateCalls, 1);
    result.cleanup();
  });

  it("keeps min block linked when duration detail dropdown changes", async () => {
    let updateCalls = 0;
    const task = { durationMin: 30, minBlockMin: 30 };
    const result = buildDurationDetailItem({
      task,
      buildDetailItemElement,
      iconSvg: "<svg />",
      onUpdate: async (payload) => {
        updateCalls += 1;
        assert.deepStrictEqual(payload, { durationMin: 60, minBlockMin: 60 });
      }
    });
    const select = result.item.valueEl.children[0];
    select.value = "60";
    const handlers = [...(select._handlers.get("change") || [])];
    await handlers[0]();
    assert.strictEqual(updateCalls, 1);
    result.cleanup();
  });

  it("adds a custom duration option when missing", () => {
    const task = { durationMin: 75 };
    const result = buildDurationDetailItem({
      task,
      buildDetailItemElement,
      iconSvg: "<svg />",
      onUpdate: async () => {}
    });
    const select = result.item.valueEl.children[0];
    const customOption = select.children.find?.((child) => child.value === "__custom__");
    assert.ok(customOption);
    assert.strictEqual(customOption.textContent, "Custom...");
    assert.strictEqual(customOption.dataset.testSkedpal, "task-detail-duration-option-custom");
    assert.strictEqual(select.value, "__custom__");
    result.cleanup();
  });

  it("builds min block detail items", async () => {
    let updateCalls = 0;
    const task = { durationMin: 60, minBlockMin: 30 };
    const result = buildMinBlockDetailItem({
      task,
      buildDetailItemElement,
      iconSvg: "<svg />",
      onUpdate: async (payload) => {
        updateCalls += 1;
        assert.deepStrictEqual(payload, { minBlockMin: 45 });
      }
    });
    const select = result.item.valueEl.children[0];
    assert.strictEqual(select.dataset.testSkedpal, "task-detail-min-block-select");
    assert.deepStrictEqual(
      select.options.map((option) => option.textContent),
      ["15m", "30m", "45m", "1h", "1h30", "2h", "Custom..."]
    );
    assert.strictEqual(
      select.children.find?.((child) => child.value === "420"),
      undefined
    );
    select.value = "45";
    const handlers = [...(select._handlers.get("change") || [])];
    await handlers[0]();
    assert.strictEqual(updateCalls, 1);
    result.cleanup();
  });

  it("keeps duration linked when min block detail dropdown changes", async () => {
    let updateCalls = 0;
    const task = { durationMin: 60, minBlockMin: 60 };
    const result = buildMinBlockDetailItem({
      task,
      buildDetailItemElement,
      iconSvg: "<svg />",
      onUpdate: async (payload) => {
        updateCalls += 1;
        assert.deepStrictEqual(payload, { minBlockMin: 30, durationMin: 30 });
      }
    });
    const select = result.item.valueEl.children[0];
    select.value = "30";
    const handlers = [...(select._handlers.get("change") || [])];
    await handlers[0]();
    assert.strictEqual(updateCalls, 1);
    result.cleanup();
  });

  it("builds duration sync detail button and links min block to duration", async () => {
    let updateCalls = 0;
    const task = { durationMin: 60, minBlockMin: 30 };
    const result = buildDurationSyncDetailItem({
      task,
      onUpdate: async (payload) => {
        updateCalls += 1;
        assert.deepStrictEqual(payload, { minBlockMin: 60 });
      }
    });
    const button = result.item.children[0];
    const [label, track] = button.children;
    assert.strictEqual(result.item.dataset.testSkedpal, "task-detail-duration-sync");
    assert.strictEqual(button.dataset.testSkedpal, "task-detail-duration-sync-btn");
    assert.strictEqual(button.attributes["aria-pressed"], "false");
    assert.strictEqual(button.attributes["aria-label"], "Sync with duration");
    assert.strictEqual(label.textContent, "Sync");
    assert.strictEqual(track.dataset.testSkedpal, "task-detail-duration-sync-track");
    assert.strictEqual(track.children[0].dataset.testSkedpal, "task-detail-duration-sync-thumb");

    const handlers = [...(button._handlers.get("click") || [])];
    await handlers[0]({ preventDefault() {} });
    assert.strictEqual(updateCalls, 1);
    result.cleanup();
    assert.strictEqual(button._handlers.get("click")?.size || 0, 0);
  });

  it("unlinks duration sync by restoring the default bounded min block", async () => {
    let updateCalls = 0;
    const task = { durationMin: 60, minBlockMin: 60 };
    const result = buildDurationSyncDetailItem({
      task,
      onUpdate: async (payload) => {
        updateCalls += 1;
        assert.deepStrictEqual(payload, { minBlockMin: 15 });
      }
    });
    const button = result.item.children[0];
    assert.strictEqual(button.attributes["aria-pressed"], "true");

    const handlers = [...(button._handlers.get("click") || [])];
    await handlers[0]({ preventDefault() {} });
    assert.strictEqual(updateCalls, 1);
    result.cleanup();
  });

  it("clamps displayed min block to duration", () => {
    const task = { durationMin: 30, minBlockMin: 90 };
    const result = buildMinBlockDetailItem({
      task,
      buildDetailItemElement,
      iconSvg: "<svg />",
      onUpdate: async () => {}
    });
    const select = result.item.valueEl.children[0];
    assert.strictEqual(select.value, "30");
    result.cleanup();
  });

  it("adds a custom min block option when missing", () => {
    const task = { durationMin: 30, minBlockMin: 10 };
    const result = buildMinBlockDetailItem({
      task,
      buildDetailItemElement,
      iconSvg: "<svg />",
      onUpdate: async () => {}
    });
    const select = result.item.valueEl.children[0];
    const customOption = select.children.find?.((child) => child.value === "__custom__");
    assert.ok(customOption);
    assert.strictEqual(customOption.textContent, "Custom...");
    assert.strictEqual(customOption.dataset.testSkedpal, "task-detail-min-block-option-custom");
    assert.strictEqual(select.value, "__custom__");
    result.cleanup();
  });

  it("opens custom duration editing without applying a select update", async () => {
    let updateCalls = 0;
    let customCalls = 0;
    const task = { durationMin: 30 };
    const result = buildDurationDetailItem({
      task,
      buildDetailItemElement,
      iconSvg: "<svg />",
      onUpdate: async () => {
        updateCalls += 1;
      },
      onCustom: async () => {
        customCalls += 1;
      }
    });
    const select = result.item.valueEl.children[0];
    select.value = "__custom__";
    const handlers = [...(select._handlers.get("change") || [])];
    await handlers[0]();
    assert.strictEqual(updateCalls, 0);
    assert.strictEqual(customCalls, 1);
    assert.strictEqual(select.value, "30");
    result.cleanup();
  });

  it("opens custom min block editing without applying a select update", async () => {
    let updateCalls = 0;
    let customCalls = 0;
    const task = { durationMin: 60, minBlockMin: 30 };
    const result = buildMinBlockDetailItem({
      task,
      buildDetailItemElement,
      iconSvg: "<svg />",
      onUpdate: async () => {
        updateCalls += 1;
      },
      onCustom: async () => {
        customCalls += 1;
      }
    });
    const select = result.item.valueEl.children[0];
    select.value = "__custom__";
    const handlers = [...(select._handlers.get("change") || [])];
    await handlers[0]();
    assert.strictEqual(updateCalls, 0);
    assert.strictEqual(customCalls, 1);
    assert.strictEqual(select.value, "30");
    result.cleanup();
  });

  it("skips invalid duration updates and restores on failure", async () => {
    const originalError = console.error;
    console.error = () => {};
    const task = { durationMin: 30 };
    const result = buildDurationDetailItem({
      task,
      buildDetailItemElement,
      iconSvg: "<svg />",
      onUpdate: async () => {
        throw new Error("fail");
      }
    });
    const select = result.item.valueEl.children[0];
    select.value = "bad";
    const handlers = [...(select._handlers.get("change") || [])];
    await handlers[0]();
    select.value = "45";
    await handlers[0]();
    assert.strictEqual(select.value, "30");
    result.cleanup();
    console.error = originalError;
  });

  it("skips invalid min block updates and restores on failure", async () => {
    const originalError = console.error;
    console.error = () => {};
    const task = { durationMin: 60, minBlockMin: 30 };
    const result = buildMinBlockDetailItem({
      task,
      buildDetailItemElement,
      iconSvg: "<svg />",
      onUpdate: async () => {
        throw new Error("fail");
      }
    });
    const select = result.item.valueEl.children[0];
    select.value = "bad";
    const handlers = [...(select._handlers.get("change") || [])];
    await handlers[0]();
    select.value = "45";
    await handlers[0]();
    assert.strictEqual(select.value, "30");
    result.cleanup();
    console.error = originalError;
  });

  it("skips updates when values are unchanged or invalid", async () => {
    let updateCalls = 0;
    const task = { priority: 2, durationMin: 30 };
    const priorityResult = buildPriorityDetailItem({
      task,
      buildDetailItemElement,
      iconSvg: "<svg />",
      applyPrioritySelectColor: () => {},
      onUpdate: async () => {
        updateCalls += 1;
      }
    });
    const prioritySelect = priorityResult.item.valueEl.children[0];
    prioritySelect.value = "2";
    const priorityHandlers = [...(prioritySelect._handlers.get("change") || [])];
    await priorityHandlers[0]();

    prioritySelect.value = "nope";
    await priorityHandlers[0]();
    assert.strictEqual(updateCalls, 0);
    priorityResult.cleanup();

    const durationResult = buildDurationDetailItem({
      task,
      buildDetailItemElement,
      iconSvg: "<svg />",
      onUpdate: async () => {
        updateCalls += 1;
      }
    });
    const durationSelect = durationResult.item.valueEl.children[0];
    durationSelect.value = "30";
    const durationHandlers = [...(durationSelect._handlers.get("change") || [])];
    await durationHandlers[0]();
    assert.strictEqual(updateCalls, 0);
    durationResult.cleanup();

    const minBlockResult = buildMinBlockDetailItem({
      task: { ...task, minBlockMin: 30 },
      buildDetailItemElement,
      iconSvg: "<svg />",
      onUpdate: async () => {
        updateCalls += 1;
      }
    });
    const minBlockSelect = minBlockResult.item.valueEl.children[0];
    minBlockSelect.value = "30";
    const minBlockHandlers = [...(minBlockSelect._handlers.get("change") || [])];
    await minBlockHandlers[0]();
    assert.strictEqual(updateCalls, 0);
    minBlockResult.cleanup();
  });

  it("builds timemap detail items", async () => {
    let updateCalls = 0;
    const task = { timeMapIds: ["tm-1"] };
    const result = buildTimeMapDetailItem({
      task,
      buildDetailItemElement,
      iconSvg: "<svg />",
      timeMapOptions: [
        { id: "tm-1", label: "Focus" },
        { id: "tm-2", label: "Deep work" }
      ],
      onUpdate: async (payload) => {
        updateCalls += 1;
        assert.deepStrictEqual(payload, { timeMapIds: ["tm-2"] });
      }
    });
    const select = result.item.valueEl.children[0];
    assert.deepStrictEqual(
      select.options.map((option) => option.textContent),
      ["Focus", "Deep work", "Custom..."]
    );
    assert.strictEqual(
      select.children.some((child) => child.dataset.testSkedpal === "task-detail-timemap-option-none"),
      false
    );
    assert.strictEqual(
      select.children.at(-1).dataset.testSkedpal,
      "task-detail-timemap-option-custom"
    );
    select.value = "tm-2";
    const handlers = [...(select._handlers.get("change") || [])];
    await handlers[0]();
    assert.strictEqual(updateCalls, 1);
    result.cleanup();
  });

  it("opens custom timemap editing from the detail dropdown", async () => {
    let updateCalls = 0;
    let customCalls = 0;
    const task = { timeMapIds: ["tm-1"] };
    const result = buildTimeMapDetailItem({
      task,
      buildDetailItemElement,
      iconSvg: "<svg />",
      timeMapOptions: [{ id: "tm-1", label: "Focus" }],
      onUpdate: async () => {
        updateCalls += 1;
      },
      onCustom: async () => {
        customCalls += 1;
      }
    });
    const select = result.item.valueEl.children[0];
    select.value = "__custom__";
    const handlers = [...(select._handlers.get("change") || [])];
    await handlers[0]();
    assert.strictEqual(select.value, "tm-1");
    assert.strictEqual(updateCalls, 0);
    assert.strictEqual(customCalls, 1);
    result.cleanup();
  });

  it("builds subtask schedule detail items", async () => {
    let updateCalls = 0;
    const task = { subtaskScheduleMode: "parallel" };
    const result = buildSubtaskScheduleDetailItem({
      task,
      buildDetailItemElement,
      iconSvg: "<svg />",
      onUpdate: async (payload) => {
        updateCalls += 1;
        assert.deepStrictEqual(payload, { subtaskScheduleMode: "sequential" });
      }
    });
    const select = result.item.valueEl.children[0];
    assert.strictEqual(select.dataset.testSkedpal, "task-detail-subtask-schedule-select");
    assert.deepStrictEqual(
      select.options.map((option) => option.textContent),
      ["Parallel", "Sequential", "Sequential (One at a time)"]
    );
    select.value = "sequential";
    const handlers = [...(select._handlers.get("change") || [])];
    await handlers[0]();
    assert.strictEqual(updateCalls, 1);
    result.cleanup();
  });

  it("normalizes invalid subtask schedule detail values and restores on failure", async () => {
    const originalError = console.error;
    console.error = () => {};
    const result = buildSubtaskScheduleDetailItem({
      task: { subtaskScheduleMode: "invalid" },
      buildDetailItemElement,
      iconSvg: "<svg />",
      onUpdate: async () => {
        throw new Error("fail");
      }
    });
    const select = result.item.valueEl.children[0];
    assert.strictEqual(select.value, "parallel");
    select.value = "sequential-single";
    const handlers = [...(select._handlers.get("change") || [])];
    await handlers[0]();
    assert.strictEqual(select.value, "parallel");
    result.cleanup();
    console.error = originalError;
  });

  it("handles multiple timemap selections and update failures", async () => {
    let updateCalls = 0;
    const originalError = console.error;
    console.error = () => {};
    const task = { timeMapIds: ["tm-1", "tm-2"] };
    const result = buildTimeMapDetailItem({
      task,
      buildDetailItemElement,
      iconSvg: "<svg />",
      timeMapOptions: [
        { id: "tm-1", label: "Focus" },
        { id: "tm-2", label: "Deep work" }
      ],
      onUpdate: async () => {
        updateCalls += 1;
        throw new Error("fail");
      }
    });
    const select = result.item.valueEl.children[0];
    assert.strictEqual(select.value, "__multiple__");
    const handlers = [...(select._handlers.get("change") || [])];
    await handlers[0]();
    assert.strictEqual(updateCalls, 0);
    assert.strictEqual(select.children.at(-1).dataset.testSkedpal, "task-detail-timemap-option-custom");

    select.value = "tm-1";
    await handlers[0]();
    assert.strictEqual(select.value, "__multiple__");
    result.cleanup();
    console.error = originalError;
  });

  it("handles empty timemap options and empty selections", async () => {
    let updateCalls = 0;
    const task = { timeMapIds: "nope" };
    const result = buildTimeMapDetailItem({
      task,
      buildDetailItemElement,
      iconSvg: "<svg />",
      timeMapOptions: null,
      onUpdate: async () => {
        updateCalls += 1;
      }
    });
    const select = result.item.valueEl.children[0];
    select.value = "";
    const handlers = [...(select._handlers.get("change") || [])];
    await handlers[0]();
    assert.strictEqual(updateCalls, 0);
    result.cleanup();
  });

  it("creates timemap options with empty ids", () => {
    const task = { timeMapIds: [] };
    const result = buildTimeMapDetailItem({
      task,
      buildDetailItemElement,
      iconSvg: "<svg />",
      timeMapOptions: [{ id: "", label: "Empty" }],
      onUpdate: async () => {}
    });
    const select = result.item.valueEl.children[0];
    const option = select.children.find?.(
      (child) => child.attributes?.["data-test-skedpal"] === "task-detail-timemap-option-"
    );
    assert.ok(option);
    result.cleanup();
  });

  it("falls back to default duration when missing", async () => {
    const originalError = console.error;
    console.error = () => {};
    const task = { durationMin: 0 };
    const result = buildDurationDetailItem({
      task,
      buildDetailItemElement,
      iconSvg: "<svg />",
      onUpdate: async () => {
        throw new Error("fail");
      }
    });
    const select = result.item.valueEl.children[0];
    select.value = "45";
    const handlers = [...(select._handlers.get("change") || [])];
    await handlers[0]();
    assert.strictEqual(select.value, "30");
    result.cleanup();
    console.error = originalError;
  });

  it("restores timemap selections after failed updates", async () => {
    const originalError = console.error;
    console.error = () => {};
    const task = { timeMapIds: [] };
    const result = buildTimeMapDetailItem({
      task,
      buildDetailItemElement,
      iconSvg: "<svg />",
      timeMapOptions: [{ id: "tm-1", label: "Focus" }],
      onUpdate: async () => {
        throw new Error("fail");
      }
    });
    const select = result.item.valueEl.children[0];
    select.value = "tm-1";
    const handlers = [...(select._handlers.get("change") || [])];
    await handlers[0]();
    assert.strictEqual(select.value, "");
    result.cleanup();
    console.error = originalError;
  });

  it("builds start and deadline detail items", () => {
    let cleared = 0;
    const task = { startFrom: "2026-02-01T09:00:00.000Z", deadline: "2026-02-02T10:00:00.000Z" };
    const startResult = buildStartFromDetailItem({
      task,
      buildDetailItemElement,
      iconSvg: "<svg />",
      formatDateTime: (value) => value,
      onClear: () => {
        cleared += 1;
      }
    });
    const startButton = startResult.item.valueEl.children[1];
    assert.ok(startResult.item.valueEl.classList.contains("task-details__value--date"));
    assert.strictEqual(startButton.attributes["aria-label"], "Clear start from");
    assert.strictEqual(startButton.children[0].innerHTML, closeIconSvg);
    const startHandlers = [...(startButton._handlers.get("click") || [])];
    startHandlers[0]({ preventDefault: () => {} });
    startResult.cleanup();
    assert.strictEqual(startButton._handlers.get("click").size, 0);

    const deadlineResult = buildDeadlineDetailItem({
      task,
      buildDetailItemElement,
      iconSvg: "<svg />",
      formatDateTime: (value) => value,
      onClear: () => {
        cleared += 1;
      }
    });
    const deadlineButton = deadlineResult.item.valueEl.children[1];
    assert.ok(deadlineResult.item.valueEl.classList.contains("task-details__value--date"));
    assert.strictEqual(deadlineButton.children[0].innerHTML, closeIconSvg);
    const deadlineHandlers = [...(deadlineButton._handlers.get("click") || [])];
    deadlineHandlers[0]({ preventDefault: () => {} });
    deadlineResult.cleanup();

    assert.strictEqual(cleared, 2);
  });

  it("returns empty detail items when values are missing", () => {
    const task = { startFrom: "", deadline: "" };
    const startResult = buildStartFromDetailItem({
      task,
      buildDetailItemElement,
      iconSvg: "<svg />",
      formatDateTime: (value) => value,
      onClear: () => {}
    });
    const deadlineResult = buildDeadlineDetailItem({
      task,
      buildDetailItemElement,
      iconSvg: "<svg />",
      formatDateTime: (value) => value,
      onClear: () => {}
    });
    assert.strictEqual(startResult.item, null);
    assert.strictEqual(deadlineResult.item, null);
  });

  it("builds repeat detail items when repeating", () => {
    let cleared = 0;
    const result = buildRepeatDetailItem({
      buildDetailItemElement,
      iconSvg: "<svg />",
      repeatSummary: "Every week",
      isRepeating: true,
      onClear: () => {
        cleared += 1;
      }
    });
    const select = result.item.valueEl.children[0];
    assert.deepStrictEqual(
      select.options.map((option) => option.textContent),
      ["Every week", "Edit schedule..."]
    );
    const clearButton = result.item.valueEl.children[1];
    assert.strictEqual(clearButton.children[0].innerHTML, closeIconSvg);
    const handlers = [...(clearButton._handlers.get("click") || [])];
    handlers[0]({ preventDefault: () => {} });
    result.cleanup();
    assert.strictEqual(cleared, 1);
  });

  it("skips clear actions when not repeating", () => {
    const result = buildRepeatDetailItem({
      buildDetailItemElement,
      iconSvg: "<svg />",
      repeatSummary: "Does not repeat",
      isRepeating: false,
      onClear: () => {}
    });
    assert.strictEqual(result.item.valueEl.children.length, 1);
    assert.strictEqual(result.item.valueEl.children[0].dataset.testSkedpal, "task-detail-repeat-select");
    result.cleanup();
  });

  it("opens custom repeat editing from the detail dropdown", async () => {
    let customCalls = 0;
    const result = buildRepeatDetailItem({
      buildDetailItemElement,
      iconSvg: "<svg />",
      repeatSummary: "Does not repeat",
      isRepeating: false,
      onClear: () => {},
      onCustom: async () => {
        customCalls += 1;
      }
    });
    const select = result.item.valueEl.children[0];
    assert.deepStrictEqual(select.options.map((option) => option.textContent), ["Does not repeat", "Custom..."]);
    select.value = "__custom__";
    const handlers = [...(select._handlers.get("change") || [])];
    await handlers[0]();
    assert.strictEqual(select.value, "__current__");
    assert.strictEqual(customCalls, 1);
    result.cleanup();
  });

  it("skips cleanup work when interactions are disabled", () => {
    const task = {
      startFrom: "2026-02-01T09:00:00.000Z",
      deadline: "2026-02-02T10:00:00.000Z"
    };
    const startResult = buildStartFromDetailItem({
      task,
      buildDetailItemElement,
      iconSvg: "<svg />",
      formatDateTime: (value) => value,
      onClear: () => {},
      disableInteractions: true
    });
    const deadlineResult = buildDeadlineDetailItem({
      task,
      buildDetailItemElement,
      iconSvg: "<svg />",
      formatDateTime: (value) => value,
      onClear: () => {},
      disableInteractions: true
    });
    const repeatResult = buildRepeatDetailItem({
      buildDetailItemElement,
      iconSvg: "<svg />",
      repeatSummary: "Every week",
      isRepeating: true,
      onClear: () => {},
      disableInteractions: true
    });
    startResult.cleanup();
    deadlineResult.cleanup();
    repeatResult.cleanup();
  });

  it("skips listeners when interactions are disabled", () => {
    const task = { priority: 1, durationMin: 30, minBlockMin: 15, timeMapIds: [] };
    const priorityResult = buildPriorityDetailItem({
      task,
      buildDetailItemElement,
      iconSvg: "<svg />",
      applyPrioritySelectColor: () => {},
      onUpdate: async () => {},
      disableInteractions: true
    });
    const durationResult = buildDurationDetailItem({
      task,
      buildDetailItemElement,
      iconSvg: "<svg />",
      onUpdate: async () => {},
      disableInteractions: true
    });
    const minBlockResult = buildMinBlockDetailItem({
      task,
      buildDetailItemElement,
      iconSvg: "<svg />",
      onUpdate: async () => {},
      disableInteractions: true
    });
    const timeMapResult = buildTimeMapDetailItem({
      task,
      buildDetailItemElement,
      iconSvg: "<svg />",
      timeMapOptions: [],
      onUpdate: async () => {},
      disableInteractions: true
    });
    const subtaskScheduleResult = buildSubtaskScheduleDetailItem({
      task,
      buildDetailItemElement,
      iconSvg: "<svg />",
      onUpdate: async () => {},
      disableInteractions: true
    });
    const prioritySelect = priorityResult.item.valueEl.children[0];
    const durationSelect = durationResult.item.valueEl.children[0];
    const minBlockSelect = minBlockResult.item.valueEl.children[0];
    const timeMapSelect = timeMapResult.item.valueEl.children[0];
    const subtaskScheduleSelect = subtaskScheduleResult.item.valueEl.children[0];
    assert.strictEqual(prioritySelect._handlers.size, 0);
    assert.strictEqual(durationSelect._handlers.size, 0);
    assert.strictEqual(minBlockSelect._handlers.size, 0);
    assert.strictEqual(timeMapSelect._handlers.size, 0);
    assert.strictEqual(subtaskScheduleSelect._handlers.size, 0);
    priorityResult.cleanup();
    durationResult.cleanup();
    minBlockResult.cleanup();
    timeMapResult.cleanup();
    subtaskScheduleResult.cleanup();
  });
});
