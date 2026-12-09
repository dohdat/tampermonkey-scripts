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
    this.disabled = false;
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

  insertBefore(child, reference) {
    child.remove();
    const index = reference ? this.children.indexOf(reference) : this.children.length;
    this.children.splice(index, 0, child);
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
const previousAlert = global.alert;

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
      "task-timemap-override-day-chips",
      "task-timemap-override-create-timemap",
      "task-timemap-override-save",
      "task-timemap-override-reset",
      "task-timemap-override-timeline-header-track"
    ].forEach((id) => elements.set(id, new FakeElement(id.includes("select") ? "select" : "div")));
    elements.set("task-timemap-override-create-timemap", new FakeElement("button"));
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
    global.alert = previousAlert;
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
    const reference = rows.querySelector("[data-test-skedpal='task-timemap-global-block']");
    assert.strictEqual(reference.attributes["aria-label"], "Global hours 07:00 to 22:00");
    assert.strictEqual(reference.attributes.role, "img");
    assert.strictEqual(reference.textContent, "");
    const block = rows.querySelector("[data-block]");
    block.dataset.startMinute = "540";
    block.dataset.endMinute = "1080";
    block.dataset.titleOverride = "Morning errands";
    elements.get("task-timemap-override-save")._handlers.click();
    assert.ok(elements.get("task-timemap-overrides").value.includes("Morning errands"));

    renderTaskTimeMapOptions(state.tasksTimeMapsCache, ["tm-1"]);
    domRefs.taskTimeMapOptions._handlers.click({
      target: domRefs.taskTimeMapOptions.querySelector("[data-task-timemap-override]"),
      preventDefault() {},
      stopPropagation() {}
    });
    const sundayChip = elements.get("task-timemap-override-day-chips").children
      .find((chip) => chip.dataset.dayValue === "0");
    elements.get("task-timemap-override-day-chips")._handlers.click({ target: sundayChip });
    const addButton = rows.querySelector("[data-block-add]");
    rows._handlers.click({ target: addButton, currentTarget: rows });
    const firstDayRow = rows.querySelector("[data-day-row]");
    const timelineRows = firstDayRow.querySelectorAll("[data-test-skedpal='timemap-timeline-row']");
    assert.strictEqual(timelineRows.length, 2);
    const removeButton = timelineRows.at(-1).querySelector("[data-day-remove]");
    rows._handlers.click({ target: removeButton, currentTarget: rows });
    assert.ok(!rows.querySelector('[data-day-row="0"]'));
    const duplicateButton = rows.querySelector("[data-day-duplicate]");
    rows._handlers.click({ target: duplicateButton, currentTarget: rows });
    elements.get("task-timemap-override-reset")._handlers.click();
    assert.deepStrictEqual(collectTaskTimeMapOverrides(["tm-1"]), {});
    cleanup();
  });

  it("opens a chooser only on overlap and removes the selected range from the editor header", async () => {
    const { state } = await import("../src/ui/state/page-state.js");
    const { collectTimeMapRules } = await import("../src/ui/time-maps.js");
    const { showTimeMapOverlapPicker } = await import("../src/ui/time-map-range-picker.js");
    const { openTaskRecordTimeMapOverrideModal, initTaskTimeMapOverrides } =
      await import("../src/ui/tasks/task-timemap-overrides.js");
    const rules = [
      { day: 1, startTime: "18:00", endTime: "21:30", titleOverride: "Evening" },
      { day: 1, startTime: "08:00", endTime: "10:00" },
      { day: 1, startTime: "09:00", endTime: "12:30" }
    ];
    state.tasksTimeMapsCache = [{ id: "tm-packed", name: "Non-working hours", rules }];
    const cleanup = initTaskTimeMapOverrides();
    openTaskRecordTimeMapOverrideModal({ id: "task-packed" }, "tm-packed");

    const rows = elements.get("task-timemap-override-day-rows");
    const blocks = rows.querySelectorAll("[data-block]");
    const picker = rows.querySelector("[data-timemap-range-menu]");
    let pickerOpen = false;
    picker.showPopover = () => { pickerOpen = true; };
    picker.hidePopover = () => { pickerOpen = false; };
    picker.matches = (selector) => selector === ":popover-open" && pickerOpen;
    const timeline = blocks[2].parentElement;
    timeline.getBoundingClientRect = () => ({ left: 0, width: 1440 });
    assert.strictEqual(rows.querySelector("[data-test-skedpal='timemap-day-range-picker']"), null);
    assert.strictEqual(showTimeMapOverlapPicker({ block: blocks[2], timeline, startX: 720 }), false);
    assert.strictEqual(showTimeMapOverlapPicker({ block: blocks[2], timeline, startX: 570 }), true);
    const edits = picker.querySelectorAll("[data-test-skedpal='timemap-day-range-edit']");
    assert.deepStrictEqual(edits.map(({ textContent }) => textContent),
      blocks.slice(1).map((block) => block.getAttribute("aria-label")));
    assert.deepStrictEqual(collectTimeMapRules(rows).map(({ startTime }) => startTime),
      rules.map(({ startTime }) => startTime));
    assert.deepStrictEqual(blocks.map((block) => block.dataset.rangeLabelCovered), ["false", "true", "false"]);

    rows._handlers.click({ target: edits[0], currentTarget: rows });
    assert.strictEqual(pickerOpen, false);
    assert.strictEqual(blocks[1].dataset.timeEditorOpen, "true");
    assert.strictEqual(blocks[2].dataset.timeEditorOpen, undefined);
    const header = rows.querySelector("[data-test-skedpal='timemap-block-time-editor-header']");
    const remove = header.querySelector("[data-block-remove]");
    rows._handlers.click({ target: remove, currentTarget: rows });
    assert.deepStrictEqual(rows.querySelectorAll("[data-block]"), [blocks[0], blocks[2]]);
    assert.strictEqual(blocks[1].dataset.timeEditorOpen, undefined);
    rows._handlers.keydown({ target: blocks[2], key: "Enter", preventDefault() {} });
    assert.strictEqual(blocks[2].dataset.timeEditorOpen, "true");
    cleanup();
  });

  it("skips short gaps and only adds two-hour slots", async () => {
    const { state } = await import("../src/ui/state/page-state.js");
    const { collectTimeMapRules } = await import("../src/ui/time-maps.js");
    const { openTaskRecordTimeMapOverrideModal, initTaskTimeMapOverrides } =
      await import("../src/ui/tasks/task-timemap-overrides.js");
    const rules = [
      { day: 0, startTime: "07:00", endTime: "22:00" },
      { day: 1, startTime: "11:15", endTime: "24:00" },
      { day: 1, startTime: "00:00", endTime: "11:00" },
      { day: 1, startTime: "03:00", endTime: "09:00" },
      { day: 2, startTime: "08:00", endTime: "10:00" },
      { day: 2, startTime: "18:00", endTime: "21:30" }
    ];
    state.tasksTimeMapsCache = [{ id: "tm-free", name: "Non-working hours", rules }];
    const cleanup = initTaskTimeMapOverrides();
    openTaskRecordTimeMapOverrideModal({ id: "task-free" }, "tm-free");

    const rows = elements.get("task-timemap-override-day-rows");
    const days = rows.querySelectorAll("[data-day-row]");
    const sundayAdd = days[0].querySelector("[data-block-add]");
    const mondayAdd = days[1].querySelector("[data-block-add]");
    const tuesdayAdd = days[2].querySelector("[data-block-add]");
    rows._handlers.click({ target: sundayAdd, currentTarget: rows });
    rows._handlers.click({ target: mondayAdd, currentTarget: rows });
    rows._handlers.click({ target: tuesdayAdd, currentTarget: rows });
    assert.strictEqual(mondayAdd.getAttribute("aria-disabled"), "true");
    assert.strictEqual(mondayAdd.getAttribute("aria-label"), "No two-hour opening on this day");
    assert.deepStrictEqual(collectTimeMapRules(rows).map(({ day, startTime, endTime }) => [day, startTime, endTime]), [
      [0, "07:00", "22:00"], [0, "00:00", "02:00"],
      [1, "11:15", "24:00"], [1, "00:00", "11:00"], [1, "03:00", "09:00"],
      [2, "08:00", "10:00"], [2, "18:00", "21:30"], [2, "10:00", "12:00"]
    ]);
    cleanup();
  });

  it("shows an empty message when no override days are selected", async () => {
    const { domRefs } = await import("../src/ui/constants.js");
    const { state } = await import("../src/ui/state/page-state.js");
    const { renderTaskTimeMapOptions } = await import("../src/ui/time-maps.js");
    const {
      initTaskTimeMapOverrides,
      renderTaskTimeMapOverrides
    } = await import("../src/ui/tasks/task-timemap-overrides.js");
    domRefs.taskTimeMapOptions = elements.get("task-timemap-options");
    state.tasksTimeMapsCache = [{
      id: "tm-empty",
      name: "Non-working hours",
      color: "#84cc16",
      rules: []
    }];
    renderTaskTimeMapOverrides({});
    renderTaskTimeMapOptions(state.tasksTimeMapsCache, ["tm-empty"]);
    const cleanup = initTaskTimeMapOverrides();

    domRefs.taskTimeMapOptions._handlers.click({
      target: domRefs.taskTimeMapOptions.querySelector("[data-task-timemap-override]"),
      preventDefault() {},
      stopPropagation() {}
    });

    const rows = elements.get("task-timemap-override-day-rows");
    const emptyState = rows.querySelector("[data-test-skedpal='task-timemap-override-empty']");
    assert.ok(emptyState);
    assert.strictEqual(
      emptyState.textContent,
      "No days selected - toggle days above to add them."
    );

    const sundayChip = elements.get("task-timemap-override-day-chips").children
      .find((chip) => chip.dataset.dayValue === "0");
    elements.get("task-timemap-override-day-chips")._handlers.click({ target: sundayChip });
    assert.strictEqual(rows.querySelector("[data-test-skedpal='task-timemap-override-empty']"), null);
    assert.ok(rows.querySelector("[data-day-row]"));
    cleanup();
  });

  it("opens and saves a task record TimeMap override without the task form", async () => {
    const { state } = await import("../src/ui/state/page-state.js");
    const {
      initTaskTimeMapOverrides,
      openTaskRecordTimeMapOverrideModal
    } = await import("../src/ui/tasks/task-timemap-overrides.js");
    const savedUpdates = [];
    const task = {
      id: "task-calendar",
      timeMapIds: ["tm-calendar"],
      timeMapOverrides: {
        "tm-calendar": { rules: [{ day: 5, startTime: "13:00", endTime: "15:00" }] }
      }
    };
    state.tasksTimeMapsCache = [{
      id: "tm-calendar",
      name: "Non-working hours",
      color: "#84cc16",
      rules: [{ day: 5, startTime: "09:00", endTime: "17:00" }]
    }];
    const cleanup = initTaskTimeMapOverrides();

    const opened = openTaskRecordTimeMapOverrideModal(task, "tm-calendar", {
      saveTaskOverridesFn: async (_task, updates) => {
        savedUpdates.push(updates);
        Object.assign(task, updates);
      }
    });
    const rows = elements.get("task-timemap-override-day-rows");
    const block = rows.querySelector("[data-block]");
    block.dataset.startMinute = "840";
    block.dataset.endMinute = "960";
    await elements.get("task-timemap-override-save")._handlers.click();

    assert.strictEqual(opened, true);
    assert.deepStrictEqual(savedUpdates, [{
      timeMapOverrides: {
        "tm-calendar": { rules: [{ day: 5, startTime: "14:00", endTime: "16:00" }] }
      }
    }]);
    assert.deepStrictEqual(task.timeMapIds, ["tm-calendar"]);
    cleanup();
  });

  it("saves a fallback-only change, uses it for scheduling and restores the global mode when toggled back", async () => {
    const { buildTaskTimeMapOverrideWindows } = await import("../src/core/scheduler/slots-utils.js");
    const { state } = await import("../src/ui/state/page-state.js");
    const { initTaskTimeMapOverrides, openTaskRecordTimeMapOverrideModal } =
      await import("../src/ui/tasks/task-timemap-overrides.js");
    const rule = { day: 5, startTime: "09:00", endTime: "17:00" };
    const task = { id: "fallback-task", timeMapIds: ["tm-fallback"] };
    state.tasksTimeMapsCache = [{ id: "tm-fallback", rules: [rule] }];
    const cleanup = initTaskTimeMapOverrides();
    const openOverride = () => openTaskRecordTimeMapOverrideModal(task, "tm-fallback", {
      saveTaskOverridesFn: async () => {}
    });
    const rows = elements.get("task-timemap-override-day-rows");
    const save = elements.get("task-timemap-override-save")._handlers.click;

    openOverride();
    rows.querySelector("[data-block]").dataset.blockMode = "fallback";
    await save();
    assert.deepStrictEqual(task.timeMapOverrides, {
      "tm-fallback": { rules: [{ ...rule, mode: "fallback" }] }
    });
    const windows = buildTaskTimeMapOverrideWindows([task], new Date(2026, 11, 11), new Date(2026, 11, 12));
    assert.deepStrictEqual(windows.map((window) => window.timeMapMode), ["fallback"]);

    openOverride();
    const block = rows.querySelector("[data-block]");
    assert.strictEqual(block.dataset.blockMode, "fallback");
    block.dataset.blockMode = "regular";
    await save();
    assert.deepStrictEqual(task.timeMapOverrides, {});
    cleanup();
  });

  it("saves, reopens and resets a link-only override of the global range", async () => {
    const { state } = await import("../src/ui/state/page-state.js");
    const { initTaskTimeMapOverrides, openTaskRecordTimeMapOverrideModal } =
      await import("../src/ui/tasks/task-timemap-overrides.js");
    const task = { id: "link-task", link: "https://default.example", timeMapIds: ["tm-links"] };
    const rule = { day: 5, startTime: "09:00", endTime: "17:00" };
    state.tasksTimeMapsCache = [{ id: "tm-links", rules: [rule] }];
    const cleanup = initTaskTimeMapOverrides();
    const openOverride = () => openTaskRecordTimeMapOverrideModal(task, "tm-links", {
      saveTaskOverridesFn: async () => {}
    });
    const rows = elements.get("task-timemap-override-day-rows");
    const save = elements.get("task-timemap-override-save")._handlers.click;

    openOverride();
    assert.strictEqual(rows.dataset.linkOverrideBaseTaskLinks, task.link);
    rows.querySelector("[data-block]").dataset.linkOverride = "https://range.example";
    await save();
    assert.deepStrictEqual(task.timeMapOverrides, {
      "tm-links": { contentOnly: true, rules: [{ ...rule, linkOverride: "https://range.example" }] }
    });

    openOverride();
    const block = rows.querySelector("[data-block]");
    assert.strictEqual(block.dataset.linkOverride, "https://range.example");
    delete block.dataset.linkOverride;
    await save();
    assert.deepStrictEqual(task.timeMapOverrides, {});
    cleanup();
  });

  it("saves and reopens a notes-only override without changing the task notes or hours", async () => {
    const { state } = await import("../src/ui/state/page-state.js");
    const { initTaskTimeMapOverrides, openTaskRecordTimeMapOverrideModal } =
      await import("../src/ui/tasks/task-timemap-overrides.js");
    const task = { id: "notes-task", notes: "<p>Task notes</p>", timeMapIds: ["tm-notes"] };
    const rule = { day: 5, startTime: "09:00", endTime: "17:00" };
    state.tasksTimeMapsCache = [{ id: "tm-notes", rules: [rule] }];
    const cleanup = initTaskTimeMapOverrides();
    const openOverride = () => openTaskRecordTimeMapOverrideModal(task, "tm-notes", {
      saveTaskOverridesFn: async () => {}
    });
    const rows = elements.get("task-timemap-override-day-rows");
    const save = elements.get("task-timemap-override-save")._handlers.click;

    openOverride();
    assert.strictEqual(rows.dataset.notesOverrideBaseTaskNotes, task.notes);
    rows.querySelector("[data-block]").dataset.notesOverride = "<p>Range notes</p>";
    await save();
    assert.deepStrictEqual(task.timeMapOverrides, {
      "tm-notes": { contentOnly: true, rules: [{ ...rule, notesOverride: "<p>Range notes</p>" }] }
    });
    assert.strictEqual(task.notes, "<p>Task notes</p>");

    openOverride();
    const block = rows.querySelector("[data-block]");
    assert.strictEqual(block.dataset.notesOverride, "<p>Range notes</p>");
    delete block.dataset.notesOverride;
    await save();
    assert.deepStrictEqual(task.timeMapOverrides, {});
    cleanup();
  });

  it("warns and keeps the override modal open when saving fails", async () => {
    const { state } = await import("../src/ui/state/page-state.js");
    const { initTaskTimeMapOverrides, openTaskRecordTimeMapOverrideModal } =
      await import("../src/ui/tasks/task-timemap-overrides.js");
    const alerts = [];
    global.alert = (message) => alerts.push(message);
    state.tasksTimeMapsCache = [{
      id: "tm-save-error",
      name: "Non-working hours",
      color: "#84cc16",
      rules: [{ day: 5, startTime: "09:00", endTime: "17:00" }]
    }];
    const cleanup = initTaskTimeMapOverrides();
    let saveError = new Error("storage unavailable");

    openTaskRecordTimeMapOverrideModal(
      { id: "task-save-error", timeMapOverrides: {} },
      "tm-save-error",
      {
        saveTaskOverridesFn: async () => {
          throw saveError;
        }
      }
    );
    const saveButton = elements.get("task-timemap-override-save");
    await saveButton._handlers.click();

    assert.deepStrictEqual(alerts, ["Could not save TimeMap override: storage unavailable"]);
    assert.strictEqual(elements.get("task-timemap-override-modal").classList.contains("hidden"), false);
    assert.strictEqual(saveButton.disabled, false);
    saveError = "quota exceeded";
    await saveButton._handlers.click();
    assert.deepStrictEqual(alerts, [
      "Could not save TimeMap override: storage unavailable",
      "Could not save TimeMap override: quota exceeded"
    ]);
    cleanup();
  });

  it("opens a task record override through calendar navigation without the task form", async () => {
    const { state } = await import("../src/ui/state/page-state.js");
    const { initTaskTimeMapOverrides } = await import("../src/ui/tasks/task-timemap-overrides.js");
    const {
      openTaskTimeMapOverrideFromCalendarEventModal
    } = await import("../src/ui/calendar-event-modal-navigation.js");
    let closed = false;
    const task = {
      id: "task-calendar-nav",
      timeMapOverrides: {
        "tm-calendar-nav": { rules: [{ day: 5, startTime: "13:00", endTime: "15:00" }] }
      }
    };
    state.tasksCache = [task];
    state.tasksTimeMapsCache = [{
      id: "tm-calendar-nav",
      name: "Non-working hours",
      color: "#84cc16",
      rules: [{ day: 5, startTime: "09:00", endTime: "17:00" }]
    }];
    const cleanup = initTaskTimeMapOverrides();

    await openTaskTimeMapOverrideFromCalendarEventModal("task-calendar-nav", "tm-calendar-nav", {
      onClose: () => { closed = true; }
    });

    assert.strictEqual(closed, true);
    assert.strictEqual(elements.get("task-timemap-override-title").textContent, "Non-working hours override");
    assert.strictEqual(
      elements.get("task-timemap-override-subtitle").textContent,
      "Changes apply to this task."
    );
    cleanup();
  });

  it("ignores incomplete calendar TimeMap override navigation payloads", async () => {
    const {
      openCalendarEventTimeMapFromCalendarEventModal,
      openTaskTimeMapOverrideFromCalendarEventModal
    } = await import("../src/ui/calendar-event-modal-navigation.js");
    let closed = false;
    const closeOptions = { onClose: () => { closed = true; } };

    await openTaskTimeMapOverrideFromCalendarEventModal("", "tm-missing", closeOptions);
    await openTaskTimeMapOverrideFromCalendarEventModal("task-missing", "", closeOptions);
    await openCalendarEventTimeMapFromCalendarEventModal({ id: "task-missing" }, "", closeOptions);

    assert.strictEqual(closed, false);

    const windowStub = global.window;
    global.window = undefined;
    await openTaskTimeMapOverrideFromCalendarEventModal("task-missing", "tm-missing", closeOptions);
    global.window = windowStub;

    assert.strictEqual(closed, true);
  });

  it("creates a regular TimeMap from an active task override", async () => {
    const { domRefs } = await import("../src/ui/constants.js");
    const { state } = await import("../src/ui/state/page-state.js");
    const { renderTaskTimeMapOptions } = await import("../src/ui/time-maps.js");
    const {
      collectTaskTimeMapOverrides,
      createTimeMapFromActiveOverride,
      initTaskTimeMapOverrides,
      renderTaskTimeMapOverrides
    } = await import("../src/ui/tasks/task-timemap-overrides.js");
    const savedTimeMaps = [];
    const loadTasksCalls = [];
    domRefs.taskTimeMapOptions = elements.get("task-timemap-options");
    state.tasksTimeMapsCache = [
      {
        id: "tm-1",
        name: "Weekend",
        color: "#84cc16",
        rules: [{ day: 6, startTime: "07:00", endTime: "22:00" }]
      },
      {
        id: "tm-existing",
        name: "Weekend override",
        color: "#22c55e",
        rules: [{ day: 1, startTime: "09:00", endTime: "12:00" }]
      }
    ];
    renderTaskTimeMapOverrides({
      "tm-1": { rules: [{ day: 6, startTime: "09:00", endTime: "18:00" }] }
    });
    renderTaskTimeMapOptions(state.tasksTimeMapsCache, ["tm-1"]);
    const cleanup = initTaskTimeMapOverrides();

    domRefs.taskTimeMapOptions._handlers.click({
      target: domRefs.taskTimeMapOptions.querySelector("[data-task-timemap-override]"),
      preventDefault() {},
      stopPropagation() {}
    });
    const rows = elements.get("task-timemap-override-day-rows");
    const block = rows.querySelector("[data-block]");
    block.dataset.startMinute = "600";
    block.dataset.endMinute = "720";
    block.dataset.notesOverride = "<p>Task-only notes</p>";
    const created = await createTimeMapFromActiveOverride({
      createId: () => "tm-created",
      pickColor: () => "#0ea5e9",
      saveTimeMapFn: async (timeMap) => {
        savedTimeMaps.push(timeMap);
      },
      loadTasksFn: async (options) => {
        loadTasksCalls.push(options);
      }
    });

    assert.strictEqual(created?.id, "tm-created");
    assert.strictEqual(created?.name, "Weekend override 2");
    assert.strictEqual(created?.color, "#0ea5e9");
    assert.deepStrictEqual(savedTimeMaps, [{
      id: "tm-created",
      name: "Weekend override 2",
      color: "#0ea5e9",
      rules: [{ day: 6, startTime: "10:00", endTime: "12:00", mode: "regular" }],
      skipHolidays: false,
      holidayFallbackTimeMapIds: []
    }]);
    assert.deepStrictEqual(loadTasksCalls, [{ reloadTimeMaps: true, renderTimeMapList: true }]);
    assert.deepStrictEqual(collectTaskTimeMapOverrides(["tm-1"]), {});
    assert.deepStrictEqual(collectTaskTimeMapOverrides(["tm-created"]), {
      "tm-created": {
        contentOnly: true,
        rules: [{ day: 6, startTime: "10:00", endTime: "12:00", notesOverride: "<p>Task-only notes</p>" }]
      }
    });
    const checkboxes = domRefs.taskTimeMapOptions.querySelectorAll("input[type='checkbox']");
    assert.strictEqual(
      checkboxes.find((checkbox) => checkbox.value === "tm-created")?.checked,
      true
    );
    assert.strictEqual(
      checkboxes.find((checkbox) => checkbox.value === "tm-1")?.checked,
      false
    );
    cleanup();
  });

  it("requires override ranges before creating a regular TimeMap", async () => {
    const { domRefs } = await import("../src/ui/constants.js");
    const { state } = await import("../src/ui/state/page-state.js");
    const { renderTaskTimeMapOptions } = await import("../src/ui/time-maps.js");
    const {
      initTaskTimeMapOverrides,
      renderTaskTimeMapOverrides
    } = await import("../src/ui/tasks/task-timemap-overrides.js");
    const alerts = [];
    domRefs.taskTimeMapOptions = elements.get("task-timemap-options");
    global.alert = (message) => alerts.push(message);
    state.tasksTimeMapsCache = [{
      id: "tm-empty",
      name: "Empty",
      color: "#84cc16",
      rules: [{ day: 6, startTime: "07:00", endTime: "22:00" }]
    }];
    renderTaskTimeMapOverrides({
      "tm-empty": { rules: [{ day: 6, startTime: "09:00", endTime: "18:00" }] }
    });
    renderTaskTimeMapOptions(state.tasksTimeMapsCache, ["tm-empty"]);
    const cleanup = initTaskTimeMapOverrides();

    domRefs.taskTimeMapOptions._handlers.click({
      target: domRefs.taskTimeMapOptions.querySelector("[data-task-timemap-override]"),
      preventDefault() {},
      stopPropagation() {}
    });
    elements.get("task-timemap-override-day-rows").innerHTML = "";
    const createButton = elements.get("task-timemap-override-create-timemap");
    await createButton._handlers.click({
      currentTarget: createButton
    });

    assert.deepStrictEqual(alerts, ["Add at least one TimeMap range before creating a TimeMap."]);
    assert.strictEqual(createButton.disabled, false);
    cleanup();
  });

  it("creates a TimeMap with the base override name and holiday settings", async () => {
    const { domRefs } = await import("../src/ui/constants.js");
    const { state } = await import("../src/ui/state/page-state.js");
    const { renderTaskTimeMapOptions } = await import("../src/ui/time-maps.js");
    const {
      createTimeMapFromActiveOverride,
      initTaskTimeMapOverrides,
      renderTaskTimeMapOverrides
    } = await import("../src/ui/tasks/task-timemap-overrides.js");
    const savedTimeMaps = [];
    domRefs.taskTimeMapOptions = elements.get("task-timemap-options");
    state.tasksTimeMapsCache = [{
      id: "tm-office",
      name: "Office",
      color: "#84cc16",
      skipHolidays: true,
      holidayFallbackTimeMapIds: ["tm-fallback"],
      rules: [{ day: 1, startTime: "09:00", endTime: "17:00" }]
    }];
    renderTaskTimeMapOverrides({
      "tm-office": { rules: [{ day: 1, startTime: "12:00", endTime: "16:00" }] }
    });
    renderTaskTimeMapOptions(state.tasksTimeMapsCache, ["tm-office"]);
    const cleanup = initTaskTimeMapOverrides();

    domRefs.taskTimeMapOptions._handlers.click({
      target: domRefs.taskTimeMapOptions.querySelector("[data-task-timemap-override]"),
      preventDefault() {},
      stopPropagation() {}
    });
    const created = await createTimeMapFromActiveOverride({
      createId: () => "tm-office-created",
      pickColor: () => "#14b8a6",
      saveTimeMapFn: async (timeMap) => {
        savedTimeMaps.push(timeMap);
      },
      loadTasksFn: async () => {}
    });

    assert.strictEqual(created?.name, "Office override");
    assert.deepStrictEqual(savedTimeMaps[0]?.holidayFallbackTimeMapIds, ["tm-fallback"]);
    assert.strictEqual(savedTimeMaps[0]?.skipHolidays, true);
    cleanup();
  });

  it("creates a TimeMap with default id and color helpers", async () => {
    const { domRefs } = await import("../src/ui/constants.js");
    const { state } = await import("../src/ui/state/page-state.js");
    const { renderTaskTimeMapOptions } = await import("../src/ui/time-maps.js");
    const {
      createTimeMapFromActiveOverride,
      initTaskTimeMapOverrides,
      renderTaskTimeMapOverrides
    } = await import("../src/ui/tasks/task-timemap-overrides.js");
    const savedTimeMaps = [];
    domRefs.taskTimeMapOptions = elements.get("task-timemap-options");
    state.tasksTimeMapsCache = [{
      id: "tm-default",
      name: "Default",
      color: "#84cc16",
      rules: [{ day: 3, startTime: "09:00", endTime: "17:00" }]
    }];
    renderTaskTimeMapOverrides({
      "tm-default": { rules: [{ day: 3, startTime: "13:00", endTime: "15:00" }] }
    });
    renderTaskTimeMapOptions(state.tasksTimeMapsCache, ["tm-default"]);
    const cleanup = initTaskTimeMapOverrides();

    domRefs.taskTimeMapOptions._handlers.click({
      target: domRefs.taskTimeMapOptions.querySelector("[data-task-timemap-override]"),
      preventDefault() {},
      stopPropagation() {}
    });
    const created = await createTimeMapFromActiveOverride({
      saveTimeMapFn: async (timeMap) => {
        savedTimeMaps.push(timeMap);
      },
      loadTasksFn: async () => {}
    });

    assert.strictEqual(typeof created?.id, "string");
    assert.ok(created.id.length > 0);
    assert.strictEqual(typeof created.color, "string");
    assert.strictEqual(savedTimeMaps[0]?.name, "Default override");
    cleanup();
  });

  it("clears a task override when saved ranges match the global TimeMap", async () => {
    const { domRefs } = await import("../src/ui/constants.js");
    const { state } = await import("../src/ui/state/page-state.js");
    const { renderTaskTimeMapOptions } = await import("../src/ui/time-maps.js");
    const {
      collectTaskTimeMapOverrides,
      initTaskTimeMapOverrides,
      renderTaskTimeMapOverrides
    } = await import("../src/ui/tasks/task-timemap-overrides.js");
    domRefs.taskTimeMapOptions = elements.get("task-timemap-options");
    state.tasksTimeMapsCache = [{
      id: "tm-clear",
      name: "Clear",
      color: "#84cc16",
      rules: [{ day: 2, startTime: "08:00", endTime: "12:00" }]
    }];
    renderTaskTimeMapOverrides({
      "tm-clear": { rules: [{ day: 2, startTime: "08:00", endTime: "12:00" }] }
    });
    renderTaskTimeMapOptions(state.tasksTimeMapsCache, ["tm-clear"]);
    const cleanup = initTaskTimeMapOverrides();

    domRefs.taskTimeMapOptions._handlers.click({
      target: domRefs.taskTimeMapOptions.querySelector("[data-task-timemap-override]"),
      preventDefault() {},
      stopPropagation() {}
    });
    elements.get("task-timemap-override-save")._handlers.click();

    assert.deepStrictEqual(collectTaskTimeMapOverrides(["tm-clear"]), {});
    cleanup();
  });

  it("clears every range on the selected day and saves the other days", async () => {
    const { dayOptions, domRefs } = await import("../src/ui/constants.js");
    const { state } = await import("../src/ui/state/page-state.js");
    const { renderTaskTimeMapOptions } = await import("../src/ui/time-maps.js");
    const {
      initTaskTimeMapOverrides,
      collectTaskTimeMapOverrides
    } = await import("../src/ui/tasks/task-timemap-overrides.js");
    domRefs.taskTimeMapOptions = elements.get("task-timemap-options");
    const rules = dayOptions.map(({ value: day }) => ({ day, startTime: "07:00", endTime: "12:00" }));
    rules.push({ day: 1, startTime: "20:00", endTime: "23:00" });
    state.tasksTimeMapsCache = [{ id: "tm-all-days", name: "All days", rules }];
    renderTaskTimeMapOptions(state.tasksTimeMapsCache, ["tm-all-days"]);
    const cleanup = initTaskTimeMapOverrides();

    domRefs.taskTimeMapOptions._handlers.click({
      target: domRefs.taskTimeMapOptions.querySelector("[data-task-timemap-override]"),
      preventDefault() {},
      stopPropagation() {}
    });
    const dayChips = elements.get("task-timemap-override-day-chips");
    assert.strictEqual(dayChips.children.length, 7);
    assert.ok(dayChips.children.every((chip) => !chip.disabled));
    assert.ok(dayChips.children.every((chip) => chip.attributes["aria-pressed"] === "true"));

    const rows = elements.get("task-timemap-override-day-rows");
    const removedDayRow = rows.querySelector("[data-day-row=\"1\"]");
    assert.strictEqual(removedDayRow.querySelectorAll("[data-block]").length, 2);
    const removeButton = removedDayRow.querySelectorAll("[data-day-remove]").at(-1);
    assert.strictEqual(removeButton.getAttribute("aria-label"), "Remove all time ranges for this day");
    rows._handlers.click({ target: removeButton, currentTarget: rows });

    const mondayChip = dayChips.children.find((chip) => chip.dataset.dayValue === "1");
    assert.ok(!rows.querySelector("[data-day-row=\"1\"]"));
    assert.strictEqual(mondayChip.disabled, false);
    assert.strictEqual(mondayChip.attributes["aria-pressed"], "false");
    await elements.get("task-timemap-override-save")._handlers.click();
    assert.deepStrictEqual(collectTaskTimeMapOverrides(["tm-all-days"]), {
      "tm-all-days": { rules: rules.filter(({ day }) => day !== 1) }
    });
    cleanup();
  });

  it("removes a newly added override day from the day chips", async () => {
    const { domRefs } = await import("../src/ui/constants.js");
    const { state } = await import("../src/ui/state/page-state.js");
    const { renderTaskTimeMapOptions } = await import("../src/ui/time-maps.js");
    const {
      initTaskTimeMapOverrides,
      renderTaskTimeMapOverrides
    } = await import("../src/ui/tasks/task-timemap-overrides.js");
    const existingRules = [
      { day: 4, startTime: "17:00", endTime: "23:00" },
      { day: 5, startTime: "17:00", endTime: "23:00" },
      { day: 6, startTime: "07:00", endTime: "23:00" }
    ];
    domRefs.taskTimeMapOptions = elements.get("task-timemap-options");
    state.tasksTimeMapsCache = [{
      id: "tm-partial-days",
      name: "Partial days",
      color: "#84cc16",
      rules: existingRules
    }];
    renderTaskTimeMapOverrides({
      "tm-partial-days": { rules: existingRules }
    });
    renderTaskTimeMapOptions(state.tasksTimeMapsCache, ["tm-partial-days"]);
    const cleanup = initTaskTimeMapOverrides();

    domRefs.taskTimeMapOptions._handlers.click({
      target: domRefs.taskTimeMapOptions.querySelector("[data-task-timemap-override]"),
      preventDefault() {},
      stopPropagation() {}
    });
    const dayChips = elements.get("task-timemap-override-day-chips");
    const sundayChip = dayChips.children.find((chip) => chip.dataset.dayValue === "0");
    assert.strictEqual(sundayChip.disabled, false);
    assert.strictEqual(sundayChip.attributes["aria-pressed"], "false");

    dayChips._handlers.click({ target: sundayChip });

    const rows = elements.get("task-timemap-override-day-rows");
    assert.ok(rows.querySelector("[data-day-row=\"0\"]"));
    const updatedSundayChip = dayChips.children.find((chip) => chip.dataset.dayValue === "0");
    assert.strictEqual(updatedSundayChip.disabled, false);
    assert.strictEqual(updatedSundayChip.attributes["aria-pressed"], "true");

    dayChips._handlers.click({ target: updatedSundayChip });

    const removedSundayChip = dayChips.children.find((chip) => chip.dataset.dayValue === "0");
    assert.ok(!rows.querySelector("[data-day-row=\"0\"]"));
    assert.strictEqual(removedSundayChip.disabled, false);
    assert.strictEqual(removedSundayChip.attributes["aria-pressed"], "false");
    cleanup();
  });

  it("does not create a TimeMap when no override target is active", async () => {
    const { state } = await import("../src/ui/state/page-state.js");
    const { createTimeMapFromActiveOverride } = await import("../src/ui/tasks/task-timemap-overrides.js");
    state.tasksTimeMapsCache = [];

    const created = await createTimeMapFromActiveOverride({
      saveTimeMapFn: async () => {
        throw new Error("should not save without an active TimeMap");
      },
      loadTasksFn: async () => {}
    });

    assert.strictEqual(created, null);
  });

  it("refreshes TimeMap override options when selector checkboxes change", async () => {
    const { domRefs } = await import("../src/ui/constants.js");
    const { state } = await import("../src/ui/state/page-state.js");
    const { renderTaskTimeMapOptions, renderTimeMapOptions } = await import("../src/ui/time-maps.js");
    const {
      buildBulkEditTimeMapOverrideAction,
      buildSubsectionTimeMapOverrideAction
    } = await import("../src/ui/time-map-task-option-action.js");
    const { initTaskTimeMapOverrides } = await import("../src/ui/tasks/task-timemap-overrides.js");
    domRefs.taskTimeMapOptions = elements.get("task-timemap-options");
    domRefs.subsectionTimeMapOptions = elements.get("subsection-timemap-options");
    domRefs.taskBulkEditTimeMapOptions = elements.get("task-bulk-edit-timemap-options");
    state.tasksTimeMapsCache = [{
      id: "tm-change",
      name: "Change",
      color: "#84cc16",
      rules: [{ day: 1, startTime: "09:00", endTime: "17:00" }]
    }];
    renderTaskTimeMapOptions(state.tasksTimeMapsCache, ["tm-change"]);
    renderTimeMapOptions(domRefs.subsectionTimeMapOptions, ["tm-change"], state.tasksTimeMapsCache, {
      buildActionNode: buildSubsectionTimeMapOverrideAction
    });
    renderTimeMapOptions(domRefs.taskBulkEditTimeMapOptions, ["tm-change"], state.tasksTimeMapsCache, {
      buildActionNode: buildBulkEditTimeMapOverrideAction
    });
    const cleanup = initTaskTimeMapOverrides();

    [
      domRefs.taskTimeMapOptions,
      domRefs.subsectionTimeMapOptions,
      domRefs.taskBulkEditTimeMapOptions
    ].forEach((container) => {
      const checkbox = container.querySelector("input[type='checkbox']");
      container._handlers.change({ target: checkbox });
      container._handlers.change({ target: new FakeElement("div") });
    });

    assert.ok(domRefs.taskTimeMapOptions.querySelector("[data-task-timemap-override]"));
    assert.ok(domRefs.subsectionTimeMapOptions.querySelector("[data-subsection-timemap-override]"));
    assert.ok(domRefs.taskBulkEditTimeMapOptions.querySelector("[data-task-bulk-edit-timemap-override]"));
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
