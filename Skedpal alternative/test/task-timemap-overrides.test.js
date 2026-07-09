import assert from "assert";
import { afterEach, beforeEach, describe, it } from "mocha";

class FakeElement {
  constructor(tagName = "div") {
    this.tagName = tagName.toUpperCase();
    this.children = [];
    this.dataset = {};
    this.attributes = {};
    this.className = "";
    this.textContent = "";
    this.value = "";
    this.checked = false;
    this.style = {};
    this._handlers = {};
    this._classSet = new Set();
    this.classList = {
      add: (...names) => names.forEach((name) => this._classSet.add(name)),
      remove: (...names) => names.forEach((name) => this._classSet.delete(name)),
      toggle: (name, force) => {
        if (force) {this._classSet.add(name);}
        else {this._classSet.delete(name);}
      },
      contains: (name) => this._classSet.has(name)
    };
  }

  set innerHTML(value) {
    this._innerHTML = value;
    this.children = [];
  }

  get innerHTML() { return this._innerHTML || ""; }
  get options() { return this.children.filter((child) => child.tagName === "OPTION"); }

  appendChild(child) {
    this.children.push(child);
    child.parentNode = this;
    child.parentElement = this;
    return child;
  }

  prepend(child) {
    this.children.unshift(child);
    child.parentNode = this;
    child.parentElement = this;
    return child;
  }

  remove() {
    if (!this.parentNode) {return;}
    this.parentNode.children = this.parentNode.children.filter((child) => child !== this);
    this.parentNode = null;
    this.parentElement = null;
  }

  setAttribute(name, value) {
    this.attributes[name] = value;
    if (name.startsWith("data-")) {
      const key = name.slice(5).replace(/-([a-z])/gu, (_, char) => char.toUpperCase());
      this.dataset[key] = value;
    }
  }

  getAttribute(name) { return this.attributes[name]; }
  addEventListener(type, handler) { this._handlers[type] = handler; }
  removeEventListener(type, handler) {
    if (this._handlers[type] === handler) {delete this._handlers[type];}
  }

  matches(selector) {
    return selector === "input[type='checkbox']" && this.tagName === "INPUT";
  }

  closest(selector) {
    let node = this;
    while (node) {
      if (matchesSelector(node, selector)) {return node;}
      node = node.parentNode;
    }
    return null;
  }

  querySelectorAll(selector) {
    const matches = [];
    walk(this, (node) => {
      if (matchesSelector(node, selector)) {matches.push(node);}
    });
    return matches;
  }

  querySelector(selector) {
    return this.querySelectorAll(selector)[0] || null;
  }
}

function matchesSelector(node, selector) {
  if (selector === "[data-day-row]") {return node.dataset?.dayRow !== undefined;}
  if (selector === "[data-block]") {return node.dataset?.block !== undefined;}
  if (selector === "[data-block-add]") {return node.dataset?.blockAdd !== undefined;}
  if (selector === "[data-block-remove]") {return node.dataset?.blockRemove !== undefined;}
  if (selector === "[data-day-duplicate]") {return node.dataset?.dayDuplicate !== undefined;}
  if (selector === "input[type='checkbox']") {return node.tagName === "INPUT";}
  if (selector === "input[type='checkbox']:checked") {return node.tagName === "INPUT" && node.checked;}
  const testAttr = selector.match(/^\[data-test-skedpal='([^']+)'\]$/u);
  if (testAttr) {return node.attributes?.["data-test-skedpal"] === testAttr[1];}
  const dataAttr = selector.match(/^\[data-([a-z-]+)(?:="([^"]+)")?\]$/u);
  if (!dataAttr) {return false;}
  const key = dataAttr[1].replace(/-([a-z])/gu, (_, char) => char.toUpperCase());
  if (dataAttr[2] === undefined) {return node.dataset?.[key] !== undefined;}
  return String(node.dataset?.[key]) === dataAttr[2];
}

function walk(node, visit) {
  visit(node);
  (node.children || []).forEach((child) => walk(child, visit));
}

const previousDocument = global.document;
const previousWindow = global.window;

function createDocumentStub(elements, closeButtons) {
  return {
    createElement: (tag) => new FakeElement(tag),
    getElementById: (id) => elements.get(id) || null,
    querySelectorAll: (selector) =>
      selector === "[data-task-timemap-override-close]" ? closeButtons : [],
    addEventListener() {},
    removeEventListener() {},
    body: new FakeElement("body")
  };
}

describe("task TimeMap overrides UI", () => {
  let elements;
  let closeButtons;

  beforeEach(() => {
    elements = new Map();
    [
      "task-timemap-options",
      "task-timemap-overrides",
      "task-bulk-edit-timemap-options",
      "task-bulk-edit-timemap-overrides",
      "subsection-timemap-options",
      "subsection-timemap-overrides",
      "task-timemap-override-modal",
      "task-timemap-override-panel",
      "task-timemap-override-title",
      "task-timemap-override-subtitle",
      "task-timemap-override-day-rows",
      "task-timemap-override-day-select",
      "task-timemap-override-day-add",
      "task-timemap-override-save",
      "task-timemap-override-reset",
      "task-timemap-override-timeline-header-track"
    ].forEach((id) => elements.set(id, new FakeElement(id.includes("select") ? "select" : "div")));
    elements.set("task-timemap-override-day-add", new FakeElement("button"));
    elements.set("task-timemap-override-save", new FakeElement("button"));
    elements.set("task-timemap-override-reset", new FakeElement("button"));
    elements.get("task-timemap-overrides").value = "{}";
    elements.get("task-bulk-edit-timemap-overrides").value = "{}";
    elements.get("subsection-timemap-overrides").value = "{}";
    closeButtons = [new FakeElement("button"), new FakeElement("button")];
    global.document = createDocumentStub(elements, closeButtons);
    global.window = { addEventListener() {}, removeEventListener() {} };
  });

  afterEach(() => {
    global.document = previousDocument;
    global.window = previousWindow;
  });

  it("opens edits saves and resets task-only TimeMap overrides", async () => {
    const { domRefs } = await import("../src/ui/constants.js");
    const { state } = await import("../src/ui/state/page-state.js");
    const { renderTaskTimeMapOptions } = await import("../src/ui/time-maps.js");
    const {
      collectTaskTimeMapOverrides,
      initTaskTimeMapOverrides,
      renderTaskTimeMapOverrides,
      resetTaskTimeMapOverrides
    } = await import("../src/ui/tasks/task-timemap-overrides.js");
    domRefs.taskTimeMapOptions = elements.get("task-timemap-options");
    state.tasksTimeMapsCache = [{
      id: "tm-1",
      name: "Weekend",
      color: "#84cc16",
      rules: [{ day: 6, startTime: "07:00", endTime: "22:00" }]
    }];
    renderTaskTimeMapOverrides({ "tm-1": { rules: [{ day: 6, startTime: "09:00", endTime: "18:00" }] } });
    assert.deepStrictEqual(collectTaskTimeMapOverrides(["tm-1"]), {
      "tm-1": { rules: [{ day: 6, startTime: "09:00", endTime: "18:00" }] }
    });
    resetTaskTimeMapOverrides();
    renderTaskTimeMapOptions(state.tasksTimeMapsCache, ["tm-1"]);
    const cleanup = initTaskTimeMapOverrides();
    const optionButton = domRefs.taskTimeMapOptions.querySelector("[data-task-timemap-override]");
    domRefs.taskTimeMapOptions._handlers.click({
      target: optionButton,
      preventDefault() {},
      stopPropagation() {}
    });
    const rows = elements.get("task-timemap-override-day-rows");
    const block = rows.querySelector("[data-block]");
    block.dataset.startMinute = "540";
    block.dataset.endMinute = "1080";
    elements.get("task-timemap-override-save")._handlers.click();
    assert.ok(elements.get("task-timemap-overrides").value.includes("tm-1"));

    renderTaskTimeMapOptions(state.tasksTimeMapsCache, ["tm-1"]);
    domRefs.taskTimeMapOptions._handlers.click({
      target: domRefs.taskTimeMapOptions.querySelector("[data-task-timemap-override]"),
      preventDefault() {},
      stopPropagation() {}
    });
    elements.get("task-timemap-override-day-select").value = "0";
    elements.get("task-timemap-override-day-add")._handlers.click();
    const addButton = rows.querySelector("[data-block-add]");
    rows._handlers.click({ target: addButton, currentTarget: rows });
    const firstDayRow = rows.querySelector("[data-day-row]");
    const beforeRemoveCount = firstDayRow.querySelectorAll("[data-test-skedpal='timemap-timeline-row']").length;
    const removeButton = firstDayRow.querySelector("[data-block-remove]");
    rows._handlers.click({ target: removeButton, currentTarget: rows });
    assert.strictEqual(
      firstDayRow.querySelectorAll("[data-test-skedpal='timemap-timeline-row']").length,
      beforeRemoveCount - 1
    );
    const duplicateButton = rows.querySelector("[data-day-duplicate]");
    rows._handlers.click({ target: duplicateButton, currentTarget: rows });
    elements.get("task-timemap-override-reset")._handlers.click();
    assert.deepStrictEqual(collectTaskTimeMapOverrides(["tm-1"]), {});
    cleanup();
  });

  it("opens saves and resets subsection TimeMap overrides", async () => {
    const { domRefs } = await import("../src/ui/constants.js");
    const { state } = await import("../src/ui/state/page-state.js");
    const { renderTimeMapOptions } = await import("../src/ui/time-maps.js");
    const { buildSubsectionTimeMapOverrideAction } = await import("../src/ui/time-map-task-option-action.js");
    const {
      collectSubsectionTimeMapOverrides,
      initTaskTimeMapOverrides,
      renderSubsectionTimeMapOverrides
    } = await import("../src/ui/tasks/task-timemap-overrides.js");
    domRefs.taskTimeMapOptions = elements.get("task-timemap-options");
    domRefs.subsectionTimeMapOptions = elements.get("subsection-timemap-options");
    state.tasksTimeMapsCache = [{
      id: "tm-2",
      name: "Maintenance",
      color: "#22c55e",
      rules: [{ day: 2, startTime: "08:00", endTime: "17:00" }]
    }];
    renderSubsectionTimeMapOverrides({
      "tm-2": { rules: [{ day: 2, startTime: "10:00", endTime: "12:00" }] }
    });
    renderTimeMapOptions(domRefs.subsectionTimeMapOptions, ["tm-2"], state.tasksTimeMapsCache, {
      buildActionNode: buildSubsectionTimeMapOverrideAction
    });
    const cleanup = initTaskTimeMapOverrides();

    domRefs.subsectionTimeMapOptions._handlers.click({
      target: domRefs.subsectionTimeMapOptions.querySelector("[data-subsection-timemap-override]"),
      preventDefault() {},
      stopPropagation() {}
    });
    const rows = elements.get("task-timemap-override-day-rows");
    const block = rows.querySelector("[data-block]");
    block.dataset.startMinute = "540";
    block.dataset.endMinute = "720";
    elements.get("task-timemap-override-save")._handlers.click();
    assert.deepStrictEqual(collectSubsectionTimeMapOverrides(["tm-2"]), {
      "tm-2": { rules: [{ day: 2, startTime: "09:00", endTime: "12:00" }] }
    });

    domRefs.subsectionTimeMapOptions._handlers.click({
      target: domRefs.subsectionTimeMapOptions.querySelector("[data-subsection-timemap-override]"),
      preventDefault() {},
      stopPropagation() {}
    });
    elements.get("task-timemap-override-reset")._handlers.click();
    assert.deepStrictEqual(collectSubsectionTimeMapOverrides(["tm-2"]), {});
    cleanup();
  });

  it("opens saves and collects bulk edit TimeMap overrides", async () => {
    const { domRefs } = await import("../src/ui/constants.js");
    const { state } = await import("../src/ui/state/page-state.js");
    const { renderTimeMapOptions } = await import("../src/ui/time-maps.js");
    const { buildBulkEditTimeMapOverrideAction } = await import("../src/ui/time-map-task-option-action.js");
    const {
      collectBulkEditTimeMapOverrides,
      initTaskTimeMapOverrides,
      resetBulkEditTimeMapOverrides
    } = await import("../src/ui/tasks/task-timemap-overrides.js");
    domRefs.taskTimeMapOptions = elements.get("task-timemap-options");
    domRefs.taskBulkEditTimeMapOptions = elements.get("task-bulk-edit-timemap-options");
    state.tasksTimeMapsCache = [{
      id: "tm-bulk",
      name: "Bulk",
      color: "#22c55e",
      rules: [{ day: 4, startTime: "08:00", endTime: "17:00" }]
    }];
    renderTimeMapOptions(domRefs.taskBulkEditTimeMapOptions, ["tm-bulk"], state.tasksTimeMapsCache, {
      buildActionNode: buildBulkEditTimeMapOverrideAction
    });
    const cleanup = initTaskTimeMapOverrides();

    domRefs.taskBulkEditTimeMapOptions._handlers.click({
      target: domRefs.taskBulkEditTimeMapOptions.querySelector("[data-task-bulk-edit-timemap-override]"),
      preventDefault() {},
      stopPropagation() {}
    });
    const rows = elements.get("task-timemap-override-day-rows");
    const block = rows.querySelector("[data-block]");
    block.dataset.startMinute = "600";
    block.dataset.endMinute = "720";
    elements.get("task-timemap-override-save")._handlers.click();

    assert.deepStrictEqual(collectBulkEditTimeMapOverrides(["tm-bulk"]), {
      "tm-bulk": { rules: [{ day: 4, startTime: "10:00", endTime: "12:00" }] }
    });
    resetBulkEditTimeMapOverrides();
    assert.deepStrictEqual(collectBulkEditTimeMapOverrides(["tm-bulk"]), {});
    cleanup();
  });
});
