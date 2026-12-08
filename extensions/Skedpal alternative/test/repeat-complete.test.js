import assert from "assert";
import { describe, it, before, beforeEach } from "mocha";

import { state } from "../src/ui/state/page-state.js";
import {
  domRefs,
  REPEAT_COMPLETE_COMPLETED_ID,
  REPEAT_COMPLETE_COMPLETED_LIMIT,
  REPEAT_COMPLETE_PREVIEW_LIMIT
} from "../src/ui/constants.js";

class FakeElement {
  constructor(tagName = "div") {
    this.tagName = tagName.toUpperCase();
    this.children = [];
    this.dataset = {};
    this.attributes = {};
    this.className = "";
    this.textContent = "";
    this.innerHTML = "";
    this.id = "";
    this.disabled = false;
    this.value = "";
    this.clicked = false;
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
      },
      contains: (name) => this.className.split(" ").includes(name)
    };
  }

  appendChild(child) {
    child.parentElement = this;
    this.children.push(child);
    if (child?.textContent) {
      this.textContent += child.textContent;
    }
    return child;
  }

  setAttribute(name, value) {
    this.attributes[name] = value;
  }

  getAttribute(name) {
    return this.attributes[name];
  }

  querySelectorAll() {
    return [];
  }

  closest(selector) {
    if (selector === "[data-repeat-complete-edit-date]" && this.dataset.repeatCompleteEditDate) {
      return this;
    }
    if (selector === "[data-repeat-complete-remove-date]" && this.dataset.repeatCompleteRemoveDate) {
      return this;
    }
    if (selector === "[data-repeat-complete-separator]" && this.dataset.repeatCompleteSeparator) {
      return this;
    }
    if (selector === "[data-repeat-complete-selectable]" && this.dataset.repeatCompleteSelectable) {
      return this;
    }
    return this.parentElement?.closest?.(selector) || null;
  }

  click() {
    this.clicked = true;
  }
}

function findByTestId(root, testId) {
  const matches = [];
  const visit = (node) => {
    if (node?.attributes?.["data-test-skedpal"] === testId) {
      matches.push(node);
    }
    Array.from(node?.children || []).forEach(visit);
  };
  visit(root);
  return matches;
}

function buildCompletedIsoList(baseDate, count) {
  const list = [];
  for (let i = 0; i < count; i += 1) {
    const date = new Date(baseDate);
    date.setDate(date.getDate() - i);
    date.setHours(23, 59, 59, 999);
    list.push(date.toISOString());
  }
  return list;
}

describe("repeat complete modal", () => {
  let openRepeatCompleteModal = null;
  let closeRepeatCompleteModal = null;
  let refreshOpenRepeatCompleteModal = null;
  let setRepeatCompleteSelection = null;
  let getRepeatCompleteSelection = null;
  let setRepeatCompleteEditTarget = null;
  let getRepeatCompleteEditTarget = null;
  let handleRepeatCompleteListClick = null;
  let handleRepeatCompleteConfirm = null;
  let handleRepeatCompleteDatePickerChange = null;

  before(async () => {
    global.Element = FakeElement;
    global.document = {
      createElement: (tagName) => new FakeElement(tagName),
      getElementById: () => null,
      body: new FakeElement("body")
    };
    domRefs.repeatCompleteModal = new FakeElement("div");
    domRefs.repeatCompleteList = new FakeElement("div");
    domRefs.repeatCompleteEmpty = new FakeElement("div");
    domRefs.repeatCompleteConfirmBtn = new FakeElement("button");
    state.settingsCache = { ...state.settingsCache, schedulingHorizonDays: 14 };
    const module = await import("../src/ui/tasks/repeat-complete.js");
    openRepeatCompleteModal = module.openRepeatCompleteModal;
    closeRepeatCompleteModal = module.closeRepeatCompleteModal;
    refreshOpenRepeatCompleteModal = module.refreshOpenRepeatCompleteModal;
    setRepeatCompleteSelection = module.setRepeatCompleteSelection;
    getRepeatCompleteSelection = module.getRepeatCompleteSelection;
    setRepeatCompleteEditTarget = module.setRepeatCompleteEditTarget;
    getRepeatCompleteEditTarget = module.getRepeatCompleteEditTarget;
    const listClickModule = await import("../src/ui/tasks/repeat-complete-list-click.js");
    handleRepeatCompleteListClick = listClickModule.handleRepeatCompleteListClick;
    handleRepeatCompleteConfirm = listClickModule.handleRepeatCompleteConfirm;
    handleRepeatCompleteDatePickerChange = listClickModule.handleRepeatCompleteDatePickerChange;
  });

  beforeEach(() => {
    domRefs.repeatCompleteList.children = [];
    domRefs.repeatCompleteList.className = "";
    domRefs.repeatCompleteEmpty.children = [];
    domRefs.repeatCompleteEmpty.className = "";
    domRefs.repeatCompleteModal.className = "";
    domRefs.repeatCompleteModal.dataset = {};
    domRefs.repeatCompleteConfirmBtn.className = "";
    domRefs.repeatCompleteConfirmBtn.textContent = "";
    domRefs.repeatCompleteConfirmBtn.disabled = false;
    document.body.className = "";
    state.settingsCache = { ...state.settingsCache, schedulingHorizonDays: 14 };
    state.tasksCache = [];
  });

  it("shows recent completions alongside upcoming occurrences by default", () => {
    const task = {
      id: "task-1",
      title: "Repeat task",
      startFrom: new Date(2026, 0, 5, 8, 0, 0, 0),
      repeat: { type: "custom", unit: "day", interval: 1 },
      completedOccurrences: buildCompletedIsoList(new Date(2026, 0, 10), 8)
    };

    openRepeatCompleteModal(task);

    const separators = findByTestId(
      domRefs.repeatCompleteList,
      "repeat-complete-completed-separator"
    );
    assert.strictEqual(separators.length, 1);
    const wraps = findByTestId(
      domRefs.repeatCompleteList,
      "repeat-complete-completed-wrap"
    );
    assert.strictEqual(wraps.length, 1);
    assert.strictEqual(wraps[0].className.includes("hidden"), false);
    assert.strictEqual(separators[0].getAttribute("aria-expanded"), "true");
    const rows = findByTestId(
      domRefs.repeatCompleteList,
      "repeat-complete-completed-option"
    );
    assert.strictEqual(rows.length, REPEAT_COMPLETE_COMPLETED_LIMIT);
    assert.strictEqual(domRefs.repeatCompleteConfirmBtn.disabled, false);
  });

  it("can restore the collapsed state of recent completions", () => {
    const task = {
      id: "task-expanded-history",
      title: "Repeat task",
      startFrom: new Date(2026, 0, 5, 8, 0, 0, 0),
      repeat: { type: "custom", unit: "day", interval: 1 },
      completedOccurrences: buildCompletedIsoList(new Date(2026, 0, 10), 2)
    };

    openRepeatCompleteModal(task, { expandCompleted: false });

    const wraps = findByTestId(
      domRefs.repeatCompleteList,
      "repeat-complete-completed-wrap"
    );
    assert.strictEqual(wraps.length, 1);
    assert.strictEqual(wraps[0].className.includes("hidden"), true);
  });

  it("marks handoff opens to skip entry animation and clears the flag on close", () => {
    const task = {
      id: "task-no-open-animation",
      title: "Repeat task",
      startFrom: new Date(2026, 0, 5, 8, 0, 0, 0),
      repeat: { type: "custom", unit: "day", interval: 1 },
      completedOccurrences: []
    };
    domRefs.repeatCompleteModal.className = "hidden";

    openRepeatCompleteModal(task, { skipOpenAnimation: true });

    assert.strictEqual(domRefs.repeatCompleteModal.dataset.repeatCompleteSkipOpenAnimation, "true");

    closeRepeatCompleteModal();

    assert.strictEqual(domRefs.repeatCompleteModal.dataset.repeatCompleteSkipOpenAnimation, undefined);
  });

  it("can skip body scroll locking for calendar modal handoffs", () => {
    const task = {
      id: "task-skip-body-lock",
      title: "Repeat task",
      startFrom: new Date(2026, 0, 5, 8, 0, 0, 0),
      repeat: { type: "custom", unit: "day", interval: 1 },
      completedOccurrences: []
    };
    domRefs.repeatCompleteModal.className = "hidden";

    openRepeatCompleteModal(task, { skipBodyScrollLock: true });

    assert.strictEqual(
      domRefs.repeatCompleteModal.dataset.repeatCompleteSkipBodyScrollLock,
      "true"
    );
    assert.strictEqual(document.body.classList.contains("modal-open"), false);

    closeRepeatCompleteModal();

    assert.strictEqual(
      domRefs.repeatCompleteModal.dataset.repeatCompleteSkipBodyScrollLock,
      undefined
    );
    assert.strictEqual(document.body.classList.contains("modal-open"), false);
  });

  it("selects the first available occurrence by default", () => {
    const task = {
      id: "task-default-select",
      title: "Repeat task",
      startFrom: new Date(2026, 0, 5, 8, 0, 0, 0),
      repeat: { type: "custom", unit: "day", interval: 1 },
      completedOccurrences: []
    };

    openRepeatCompleteModal(task);

    const options = findByTestId(domRefs.repeatCompleteList, "repeat-complete-option");
    assert.ok(options.length >= 1);
    assert.ok(options[0].className.includes("repeat-complete-option--selected"));
    assert.strictEqual(
      domRefs.repeatCompleteModal.dataset.repeatCompleteSelectedTask,
      task.id
    );
    assert.strictEqual(domRefs.repeatCompleteConfirmBtn.disabled, false);
  });

  it("supports array-like DOM children when syncing the default selection", () => {
    const originalAppendChild = FakeElement.prototype.appendChild;
    FakeElement.prototype.appendChild = function appendChild(child) {
      child.parentElement = this;
      const nextChildren = Array.from(this.children || []);
      nextChildren.push(child);
      this.children = {
        length: nextChildren.length,
        item(index) {
          return nextChildren[index] || null;
        },
        ...nextChildren
      };
      return child;
    };

    try {
      const task = {
        id: "task-html-collection",
        title: "Repeat task",
        startFrom: new Date(2026, 0, 5, 8, 0, 0, 0),
        repeat: { type: "custom", unit: "day", interval: 1 },
        completedOccurrences: []
      };

      assert.doesNotThrow(() => openRepeatCompleteModal(task));
      assert.strictEqual(domRefs.repeatCompleteConfirmBtn.disabled, false);
    } finally {
      FakeElement.prototype.appendChild = originalAppendChild;
    }
  });

  it("renders edit and remove actions only for the most recent completed entry", () => {
    const latest = new Date(2026, 0, 10, 23, 59, 59, 999);
    const task = {
      id: "task-remove-latest",
      title: "Repeat task",
      startFrom: new Date(2026, 0, 5, 8, 0, 0, 0),
      repeat: { type: "custom", unit: "day", interval: 1 },
      completedOccurrences: [
        latest.toISOString(),
        new Date(2026, 0, 9, 23, 59, 59, 999).toISOString(),
        new Date(2026, 0, 8, 23, 59, 59, 999).toISOString()
      ]
    };

    openRepeatCompleteModal(task);

    const removeButtons = findByTestId(
      domRefs.repeatCompleteList,
      "repeat-complete-remove-latest"
    );
    assert.strictEqual(removeButtons.length, 1);
    assert.strictEqual(removeButtons[0].dataset.repeatCompleteRemoveTask, task.id);
    assert.strictEqual(removeButtons[0].dataset.repeatCompleteRemoveDate, latest.toISOString());
    const editButtons = findByTestId(
      domRefs.repeatCompleteList,
      "repeat-complete-edit-latest"
    );
    assert.strictEqual(editButtons.length, 1);
    assert.strictEqual(editButtons[0].dataset.repeatCompleteEditTask, task.id);
    assert.strictEqual(editButtons[0].dataset.repeatCompleteEditDate, latest.toISOString());
  });

  it("switches the confirm action into update mode when editing a completed occurrence", () => {
    const latest = new Date(2026, 0, 10, 23, 59, 59, 999);
    const task = {
      id: "task-edit-latest",
      title: "Repeat task",
      startFrom: new Date(2026, 0, 5, 8, 0, 0, 0),
      repeat: { type: "custom", unit: "day", interval: 1 },
      completedOccurrences: [latest.toISOString()]
    };

    openRepeatCompleteModal(task);
    setRepeatCompleteEditTarget(task.id, latest.toISOString());

    assert.deepStrictEqual(getRepeatCompleteEditTarget(), {
      taskId: task.id,
      occurrenceIso: latest.toISOString()
    });
    assert.strictEqual(domRefs.repeatCompleteConfirmBtn.textContent, "Update completion");
    assert.strictEqual(domRefs.repeatCompleteConfirmBtn.disabled, false);

    setRepeatCompleteEditTarget("", "");
    assert.deepStrictEqual(getRepeatCompleteEditTarget(), {
      taskId: "",
      occurrenceIso: ""
    });
    assert.strictEqual(domRefs.repeatCompleteConfirmBtn.textContent, "Mark complete");
  });

  it("opens the date picker when editing the latest completed entry", async () => {
    const latest = new Date(2026, 0, 10, 23, 59, 59, 999);
    const task = {
      id: "task-edit-date-picker",
      title: "Repeat task",
      startFrom: new Date(2026, 0, 5, 8, 0, 0, 0),
      repeat: { type: "custom", unit: "day", interval: 1 },
      completedOccurrences: [latest.toISOString()]
    };
    const pickerInput = new FakeElement("input");
    const originalGetElementById = document.getElementById;

    document.getElementById = (id) =>
      id === "repeat-complete-date-picker" ? pickerInput : null;

    try {
      openRepeatCompleteModal(task);
      const [editButton] = findByTestId(
        domRefs.repeatCompleteList,
        "repeat-complete-edit-latest"
      );

      await handleRepeatCompleteListClick({ target: editButton });

      assert.strictEqual(pickerInput.clicked, true);
      assert.strictEqual(pickerInput.value, "2026-01-10");
      assert.strictEqual(pickerInput.dataset.repeatCompleteMoveTask, task.id);
      assert.strictEqual(pickerInput.dataset.repeatCompleteMoveFrom, latest.toISOString());
      assert.strictEqual(domRefs.repeatCompleteConfirmBtn.textContent, "Mark complete");
    } finally {
      document.getElementById = originalGetElementById;
    }
  });

  it("handles occurrence selection and completed section toggles from list clicks", async () => {
    const option = new FakeElement("button");
    option.dataset.repeatCompleteSelectable = "true";
    option.dataset.repeatCompleteTask = "task-list-click";
    option.dataset.repeatCompleteDate = new Date(2026, 0, 12, 23, 59, 59, 999).toISOString();
    domRefs.repeatCompleteList.children = [option];
    domRefs.repeatCompleteModal.dataset = {};

    await handleRepeatCompleteListClick({ target: option });

    assert.deepStrictEqual(getRepeatCompleteSelection(), {
      taskId: "task-list-click",
      occurrenceIso: option.dataset.repeatCompleteDate,
      occurrenceId: ""
    });

    const separator = new FakeElement("button");
    const section = new FakeElement("div");
    separator.dataset.repeatCompleteSeparator = "true";
    separator.setAttribute("aria-controls", "completed-section");
    section.classList.add("hidden");
    const originalGetElementById = document.getElementById;
    document.getElementById = (id) => (id === "completed-section" ? section : null);

    try {
      await handleRepeatCompleteListClick({ target: separator });
      assert.strictEqual(section.classList.contains("hidden"), false);
      assert.strictEqual(separator.attributes["aria-expanded"], "true");

      await handleRepeatCompleteListClick({ target: separator });
      assert.strictEqual(section.classList.contains("hidden"), true);
      assert.strictEqual(separator.attributes["aria-expanded"], "false");
    } finally {
      document.getElementById = originalGetElementById;
    }
  });

  it("routes remove and confirm clicks through repeat occurrence actions", async () => {
    const removeButton = new FakeElement("button");
    removeButton.dataset.repeatCompleteRemoveTask = "missing-repeat-task";
    removeButton.dataset.repeatCompleteRemoveDate = new Date(
      2026,
      0,
      10,
      23,
      59,
      59,
      999
    ).toISOString();

    await handleRepeatCompleteListClick({ target: removeButton });

    setRepeatCompleteSelection("", "");
    await assert.doesNotReject(() => handleRepeatCompleteConfirm());

    state.tasksCache = [];
    setRepeatCompleteSelection(
      "missing-repeat-task",
      new Date(2026, 0, 12, 23, 59, 59, 999).toISOString()
    );
    await assert.doesNotReject(() => handleRepeatCompleteConfirm());
  });

  it("moves the edited completion when a date picker date is selected", async () => {
    const input = new FakeElement("input");
    input.value = "2026-01-12";
    input.dataset.repeatCompleteMoveTask = "missing-date-picker-change";
    input.dataset.repeatCompleteMoveFrom = new Date(2026, 0, 10, 23, 59, 59, 999).toISOString();
    state.tasksCache = [];

    await assert.doesNotReject(() => handleRepeatCompleteDatePickerChange({ currentTarget: input }));

    assert.strictEqual(input.value, "");
    assert.strictEqual(input.dataset.repeatCompleteMoveTask, undefined);
    assert.strictEqual(input.dataset.repeatCompleteMoveFrom, undefined);
  });

  it("ignores invalid completion date picker selections", async () => {
    const input = new FakeElement("input");
    const calls = [];
    input.value = "2026-02-31";
    input.dataset.repeatCompleteMoveTask = "task-invalid-date-picker-change";
    input.dataset.repeatCompleteMoveFrom = new Date(2026, 0, 10, 23, 59, 59, 999).toISOString();

    await handleRepeatCompleteDatePickerChange({ currentTarget: input });

    assert.deepStrictEqual(calls, []);
    assert.strictEqual(input.value, "");
  });

  it("formats completed section ranges across different years", () => {
    const task = {
      id: "task-cross-year",
      title: "Cross year completed",
      startFrom: new Date(2026, 0, 5, 8, 0, 0, 0),
      repeat: { type: "custom", unit: "day", interval: 1 },
      completedOccurrences: [
        new Date(2026, 0, 2, 23, 59, 59, 999).toISOString(),
        new Date(2025, 11, 31, 23, 59, 59, 999).toISOString()
      ]
    };

    openRepeatCompleteModal(task);

    const separators = findByTestId(
      domRefs.repeatCompleteList,
      "repeat-complete-completed-separator"
    );
    assert.strictEqual(separators.length, 1);
    assert.ok(separators[0].textContent.includes("2025-Jan 2026"));
  });

  it("renders completed separator text once without a time icon", () => {
    const task = {
      id: "task-separator-copy",
      title: "Repeat task",
      startFrom: new Date(2026, 0, 5, 20, 0, 0, 0),
      repeat: { type: "custom", unit: "day", interval: 1 },
      completedOccurrences: [new Date(2026, 0, 10, 23, 59, 59, 999).toISOString()]
    };

    openRepeatCompleteModal(task);

    const separators = findByTestId(
      domRefs.repeatCompleteList,
      "repeat-complete-completed-separator"
    );
    const timeIcons = findByTestId(domRefs.repeatCompleteList, "repeat-complete-time-icon");

    assert.strictEqual(separators.length, 1);
    assert.strictEqual(findByTestId(separators[0], "repeat-complete-separator-title")[0].textContent, "Recently completed");
    assert.strictEqual(findByTestId(separators[0], "repeat-complete-separator-summary")[0].textContent, "Jan 2026 · 1 occurrence");
    assert.strictEqual(timeIcons.length, 0);
  });

  it("shows the empty state when no occurrences are available", () => {
    domRefs.repeatCompleteEmpty.className = "hidden";
    const task = {
      id: "task-empty",
      title: "Past task",
      deadline: new Date(2020, 0, 1, 12, 0, 0, 0),
      repeat: { type: "none" },
      completedOccurrences: []
    };

    openRepeatCompleteModal(task);

    assert.strictEqual(domRefs.repeatCompleteEmpty.className.includes("hidden"), false);
  });

  it("renders an out-of-range section when upcoming items exceed the horizon", () => {
    state.settingsCache = { ...state.settingsCache, schedulingHorizonDays: 1 };
    const task = {
      id: "task-range",
      title: "Weekly task",
      startFrom: new Date(),
      repeat: { type: "custom", unit: "day", interval: 1 },
      completedOccurrences: []
    };

    openRepeatCompleteModal(task);

    const outOfRange = findByTestId(
      domRefs.repeatCompleteList,
      "repeat-complete-out-of-range"
    );
    assert.strictEqual(outOfRange.length, 1);
    const rows = findByTestId(outOfRange[0], "repeat-complete-option");
    assert.strictEqual(rows.length, REPEAT_COMPLETE_PREVIEW_LIMIT);
  });

  it("shows only the first three available occurrences", () => {
    const task = {
      id: "task-available-preview",
      title: "Repeat task",
      startFrom: new Date(2026, 0, 5, 8, 0, 0, 0),
      repeat: { type: "custom", unit: "day", interval: 1 },
      completedOccurrences: []
    };

    openRepeatCompleteModal(task);

    const options = findByTestId(domRefs.repeatCompleteList, "repeat-complete-option");
    assert.strictEqual(options.length, REPEAT_COMPLETE_PREVIEW_LIMIT);
  });

  it("keeps overlapping yearly ranges in the available section", () => {
    const OriginalDate = Date;
    const fixedNow = new OriginalDate(2026, 2, 9, 12, 0, 0, 0);
    global.Date = class extends OriginalDate {
      constructor(...args) {
        if (args.length === 0) {
          return new OriginalDate(fixedNow.getTime());
        }
        return new OriginalDate(...args);
      }
      static now() {
        return fixedNow.getTime();
      }
    };

    try {
      state.settingsCache = { ...state.settingsCache, schedulingHorizonDays: 14 };
      const task = {
        id: "task-year-overlap",
        title: "Yearly overlap",
        startFrom: new Date(2026, 2, 1, 8, 0, 0, 0),
        repeat: {
          type: "custom",
          unit: "year",
          interval: 1,
          yearlyRangeStartDate: "2026-03-01",
          yearlyRangeEndDate: "2026-04-15"
        },
        completedOccurrences: []
      };

      openRepeatCompleteModal(task);

      const options = findByTestId(domRefs.repeatCompleteList, "repeat-complete-option");
      assert.ok(options.length >= 1);
      const timeLabels = findByTestId(domRefs.repeatCompleteList, "repeat-complete-time");
      assert.ok(timeLabels.some((node) => node.textContent === "Unscheduled"));
    } finally {
      global.Date = OriginalDate;
    }
  });

  it("parses completed occurrences stored as local date keys", () => {
    const task = {
      id: "task-local",
      title: "Local completed",
      startFrom: new Date(2026, 0, 5, 8, 0, 0, 0),
      repeat: { type: "custom", unit: "day", interval: 1 },
      completedOccurrences: ["2026-01-05", "bad-value"]
    };

    openRepeatCompleteModal(task);

    const rows = findByTestId(
      domRefs.repeatCompleteList,
      "repeat-complete-completed-option"
    );
    assert.ok(rows.length >= 1);
  });

  it("closes the modal while preserving its scroll position and confirm button", () => {
    const task = {
      id: "task-close",
      title: "Close modal",
      startFrom: new Date(2026, 0, 5, 8, 0, 0, 0),
      repeat: { type: "custom", unit: "day", interval: 1 },
      completedOccurrences: []
    };

    const scrollBody = new FakeElement("div");
    const originalParent = domRefs.repeatCompleteList.parentElement;
    scrollBody.appendChild(domRefs.repeatCompleteList);
    domRefs.repeatCompleteModal.classList.add("hidden");
    openRepeatCompleteModal(task);
    assert.strictEqual(domRefs.repeatCompleteModal.className.includes("hidden"), false);
    document.body.classList.add("modal-open");
    scrollBody.scrollTop = 68;
    setRepeatCompleteEditTarget(task.id, "2026-01-04T23:59:59.999Z");
    const selectedLabel = domRefs.repeatCompleteConfirmBtn.textContent;
    try {
      closeRepeatCompleteModal();
      assert.ok(domRefs.repeatCompleteModal.className.includes("hidden"));
      assert.strictEqual(document.body.className.includes("modal-open"), false);
      assert.strictEqual(scrollBody.scrollTop, 68);
      assert.strictEqual(domRefs.repeatCompleteConfirmBtn.disabled, false);
      assert.strictEqual(domRefs.repeatCompleteConfirmBtn.textContent, selectedLabel);
      assert.strictEqual(getRepeatCompleteSelection().taskId, "");

      openRepeatCompleteModal(task);
      assert.strictEqual(scrollBody.scrollTop, 0);
      assert.strictEqual(domRefs.repeatCompleteConfirmBtn.disabled, false);
      assert.notStrictEqual(domRefs.repeatCompleteConfirmBtn.textContent, selectedLabel);
    } finally {
      domRefs.repeatCompleteList.parentElement = originalParent;
    }
  });

  it("clears the selected occurrence and disables confirm when selection is reset", () => {
    const task = {
      id: "task-reset-selection",
      title: "Reset selection",
      startFrom: new Date(2026, 0, 5, 8, 0, 0, 0),
      repeat: { type: "custom", unit: "day", interval: 1 },
      completedOccurrences: []
    };

    openRepeatCompleteModal(task);
    setRepeatCompleteSelection("", "");

    assert.deepStrictEqual(getRepeatCompleteSelection(), {
      taskId: "",
      occurrenceIso: "",
      occurrenceId: ""
    });
    assert.strictEqual(domRefs.repeatCompleteConfirmBtn.disabled, true);
  });

  it("returns an empty selection when the modal ref is unavailable", () => {
    const originalModal = domRefs.repeatCompleteModal;
    domRefs.repeatCompleteModal = null;

    try {
      assert.deepStrictEqual(getRepeatCompleteSelection(), {
        taskId: "",
        occurrenceIso: "",
        occurrenceId: ""
      });
      assert.deepStrictEqual(getRepeatCompleteEditTarget(), { taskId: "", occurrenceIso: "" });
      assert.doesNotThrow(() => setRepeatCompleteSelection("task-1", "2026-01-05T23:59:59.999Z"));
    } finally {
      domRefs.repeatCompleteModal = originalModal;
    }
  });

  it("uses scheduled instance times when available", () => {
    const start = new Date();
    start.setHours(9, 0, 0, 0);
    const end = new Date(start);
    end.setHours(10, 0, 0, 0);
    const task = {
      id: "task-time",
      title: "Timed task",
      startFrom: start,
      repeat: { type: "custom", unit: "day", interval: 1 },
      scheduledInstances: [
        {
          occurrenceId: "task-time-occ-0",
          start: start.toISOString(),
          end: end.toISOString()
        }
      ],
      completedOccurrences: []
    };

    openRepeatCompleteModal(task);

    const times = findByTestId(domRefs.repeatCompleteList, "repeat-complete-time");
    assert.ok(times.length >= 1);
    assert.notStrictEqual(times[0].textContent, "Unscheduled");
  });

  it("shows recorded completion times for completed occurrences", () => {
    const start = new Date(2026, 3, 21, 16, 45, 0, 0);
    const end = new Date(2026, 3, 21, 17, 15, 0, 0);
    const task = {
      id: "task-completed-time",
      title: "Completed timed task",
      startFrom: new Date(2026, 3, 1, 8, 0, 0, 0),
      repeat: { type: "custom", unit: "day", interval: 1 },
      scheduledInstances: [
        {
          occurrenceId: "task-completed-time-2026-04-21",
          start: start.toISOString(),
          end: end.toISOString()
        }
      ],
      completedOccurrences: [
        {
          occurrenceDate: "2026-04-21",
          completedAt: new Date(2026, 3, 22, 6, 30, 0, 0).toISOString()
        }
      ]
    };

    openRepeatCompleteModal(task, { expandCompleted: true });

    const rows = findByTestId(
      domRefs.repeatCompleteList,
      "repeat-complete-completed-option"
    );
    const times = findByTestId(rows[0], "repeat-complete-time");
    assert.strictEqual(rows.length, 1);
    assert.strictEqual(times.length, 1);
    assert.strictEqual(times[0].textContent, "Completed 6:30 AM");
  });

  it("uses range-window time matching when occurrence ids are missing", () => {
    const OriginalDate = Date;
    const fixedNow = new OriginalDate(2026, 2, 9, 12, 0, 0, 0);
    global.Date = class extends OriginalDate {
      constructor(...args) {
        if (args.length === 0) {
          return new OriginalDate(fixedNow.getTime());
        }
        return new OriginalDate(...args);
      }
      static now() {
        return fixedNow.getTime();
      }
    };

    try {
      const start = new Date(2026, 2, 12, 9, 0, 0, 0);
      const end = new Date(2026, 2, 12, 10, 0, 0, 0);
      const task = {
        id: "task-time-fallback",
        title: "Timed yearly range",
        startFrom: new Date(2026, 2, 1, 8, 0, 0, 0),
        repeat: {
          type: "custom",
          unit: "year",
          interval: 1,
          yearlyRangeStartDate: "2026-03-01",
          yearlyRangeEndDate: "2026-04-15"
        },
        scheduledInstances: [
          {
            start: start.toISOString(),
            end: end.toISOString(),
            occurrenceId: null
          }
        ],
        completedOccurrences: []
      };

      openRepeatCompleteModal(task);

      const times = findByTestId(domRefs.repeatCompleteList, "repeat-complete-time");
      assert.ok(times.length >= 1);
      assert.notStrictEqual(times[0].textContent, "Unscheduled");
    } finally {
      global.Date = OriginalDate;
    }
  });

  it("renders yearly range labels for yearly range repeats", () => {
    const startFrom = new Date(2026, 0, 5, 8, 0, 0, 0);
    const task = {
      id: "task-year",
      title: "Yearly range",
      startFrom,
      repeat: {
        type: "custom",
        unit: "year",
        interval: 1,
        yearlyRangeStartDate: "2026-01-01",
        yearlyRangeEndDate: "2026-01-15"
      },
      completedOccurrences: []
    };

    openRepeatCompleteModal(task);

    const labels = findByTestId(domRefs.repeatCompleteList, "repeat-complete-label");
    assert.ok(labels.length >= 1);
    assert.ok(labels[0].textContent.includes(" - "));
  });

  it("renders yearly range labels for completed yearly range repeats", () => {
    const task = {
      id: "task-year-completed",
      title: "Yearly range completed",
      startFrom: new Date(2026, 0, 5, 8, 0, 0, 0),
      repeat: {
        type: "custom",
        unit: "year",
        interval: 1,
        yearlyRangeStartDate: "2026-01-01",
        yearlyRangeEndDate: "2026-01-15"
      },
      completedOccurrences: [new Date(2026, 0, 15, 23, 59, 59, 999).toISOString()]
    };

    openRepeatCompleteModal(task);

    const labels = findByTestId(domRefs.repeatCompleteList, "repeat-complete-label");
    assert.ok(labels.some((node) => node.textContent.includes(" - ")));
  });

  it("falls back to the default scheduling horizon when the saved value is invalid", () => {
    const OriginalDate = Date;
    const fixedNow = new OriginalDate(2026, 0, 10, 12, 0, 0, 0);
    global.Date = class extends OriginalDate {
      constructor(...args) {
        if (args.length === 0) {
          return new OriginalDate(fixedNow.getTime());
        }
        return new OriginalDate(...args);
      }
      static now() {
        return fixedNow.getTime();
      }
    };

    try {
      state.settingsCache = { ...state.settingsCache, schedulingHorizonDays: 0 };
      const task = {
        id: "task-default-horizon",
        title: "Default horizon",
        startFrom: new Date(2026, 0, 10, 8, 0, 0, 0),
        repeat: { type: "custom", unit: "day", interval: 1 },
        completedOccurrences: []
      };

      openRepeatCompleteModal(task);

      const outOfRange = findByTestId(
        domRefs.repeatCompleteList,
        "repeat-complete-out-of-range"
      );
      assert.strictEqual(outOfRange.length, 0);
    } finally {
      global.Date = OriginalDate;
    }
  });

  it("projects available, out-of-range, and completed entries for completion-based daily repeats", () => {
    const OriginalDate = Date;
    const fixedNow = new OriginalDate(2026, 0, 10, 12, 0, 0, 0);
    global.Date = class extends OriginalDate {
      constructor(...args) {
        if (args.length === 0) {
          return new OriginalDate(fixedNow.getTime());
        }
        return new OriginalDate(...args);
      }
      static now() {
        return fixedNow.getTime();
      }
    };

    try {
      state.settingsCache = { ...state.settingsCache, schedulingHorizonDays: 1 };
      const task = {
        id: "task-completion-daily",
        title: "Completion daily",
        repeatAnchor: new Date(2026, 0, 1, 8, 0, 0, 0),
        repeat: {
          type: "custom",
          unit: "day",
          interval: 1,
          dayMode: "completion"
        },
        completedOccurrences: ["2026-01-09", "2026-01-08"]
      };

      openRepeatCompleteModal(task);

      const available = findByTestId(domRefs.repeatCompleteList, "repeat-complete-option");
      const outOfRange = findByTestId(domRefs.repeatCompleteList, "repeat-complete-out-of-range");
      const completedSeparator = findByTestId(
        domRefs.repeatCompleteList,
        "repeat-complete-completed-separator"
      );
      const children = Array.from(domRefs.repeatCompleteList.children);
      const completedIndex = children.findIndex(
        (child) => child.attributes?.["data-test-skedpal"] === "repeat-complete-completed-separator"
      );
      const outOfRangeIndex = children.findIndex(
        (child) => child.attributes?.["data-test-skedpal"] === "repeat-complete-separator"
      );

      assert.ok(available.length >= 1);
      assert.strictEqual(outOfRange.length, 1);
      assert.strictEqual(completedSeparator.length, 1);
      assert.ok(completedIndex !== -1 && outOfRangeIndex !== -1);
      assert.ok(completedIndex < outOfRangeIndex);
    } finally {
      global.Date = OriginalDate;
    }
  });

  it("uses singular separator labels and stops completion-based repeats at the max count", () => {
    const OriginalDate = Date;
    const fixedNow = new OriginalDate(2026, 0, 10, 12, 0, 0, 0);
    global.Date = class extends OriginalDate {
      constructor(...args) {
        if (args.length === 0) {
          return new OriginalDate(fixedNow.getTime());
        }
        return new OriginalDate(...args);
      }
      static now() {
        return fixedNow.getTime();
      }
    };

    try {
      state.settingsCache = { ...state.settingsCache, schedulingHorizonDays: 1 };
      const task = {
        id: "task-completion-count",
        title: "Completion count",
        repeatAnchor: new Date(2026, 0, 1, 8, 0, 0, 0),
        repeat: {
          type: "custom",
          unit: "day",
          interval: 1,
          dayMode: "completion",
          end: { type: "after", count: 4 }
        },
        completedOccurrences: ["2026-01-09"]
      };

      openRepeatCompleteModal(task);

      const outOfRangeSeparator = findByTestId(
        domRefs.repeatCompleteList,
        "repeat-complete-separator"
      );
      const completedSeparator = findByTestId(
        domRefs.repeatCompleteList,
        "repeat-complete-completed-separator"
      );
      const outOfRangeWrap = findByTestId(
        domRefs.repeatCompleteList,
        "repeat-complete-out-of-range"
      );

      assert.strictEqual(outOfRangeWrap.length, 1);
      assert.match(outOfRangeSeparator[0].textContent, / · 1 occurrence$/);
      assert.match(completedSeparator[0].textContent, / · 1 occurrence$/);
    } finally {
      global.Date = OriginalDate;
    }
  });

  it("uses scheduled blocks for the first completion-based daily occurrence even when ids do not match", () => {
    const OriginalDate = Date;
    const fixedNow = new OriginalDate(2026, 0, 10, 12, 0, 0, 0);
    global.Date = class extends OriginalDate {
      constructor(...args) {
        if (args.length === 0) {
          return new OriginalDate(fixedNow.getTime());
        }
        return new OriginalDate(...args);
      }
      static now() {
        return fixedNow.getTime();
      }
    };

    try {
      const fallbackStart = new Date(2026, 0, 10, 9, 0, 0, 0);
      const fallbackEnd = new Date(2026, 0, 10, 10, 0, 0, 0);
      const task = {
        id: "task-completion-scheduled",
        title: "Completion scheduled",
        repeatAnchor: new Date(2026, 0, 1, 8, 0, 0, 0),
        repeat: {
          type: "custom",
          unit: "day",
          interval: 1,
          dayMode: "completion"
        },
        scheduledInstances: [
          {
            start: fallbackStart.toISOString(),
            end: fallbackEnd.toISOString(),
            occurrenceId: "mismatch-occurrence"
          }
        ],
        completedOccurrences: ["2026-01-09"]
      };

      openRepeatCompleteModal(task);

      const times = findByTestId(domRefs.repeatCompleteList, "repeat-complete-time");
      assert.ok(times.length >= 1);
      assert.notStrictEqual(times[0].textContent, "Unscheduled");
    } finally {
      global.Date = OriginalDate;
    }
  });

  it("shows the matched scheduled day when a completion-based occurrence is moved later", () => {
    const OriginalDate = Date;
    const fixedNow = new OriginalDate(2026, 3, 7, 23, 0, 0, 0);
    global.Date = class extends OriginalDate {
      constructor(...args) {
        if (args.length === 0) {
          return new OriginalDate(fixedNow.getTime());
        }
        return new OriginalDate(...args);
      }
      static now() {
        return fixedNow.getTime();
      }
    };

    try {
      const movedStart = new OriginalDate(2026, 3, 9, 20, 30, 0, 0);
      const movedEnd = new OriginalDate(2026, 3, 9, 21, 0, 0, 0);
      const task = {
        id: "task-completion-moved-later",
        title: "Vacuum and mop",
        repeatAnchor: new OriginalDate(2026, 3, 3, 8, 0, 0, 0),
        repeat: {
          type: "custom",
          unit: "day",
          interval: 4,
          dayMode: "completion"
        },
        scheduledInstances: [
          {
            start: movedStart.toISOString(),
            end: movedEnd.toISOString(),
            occurrenceId: "task-completion-moved-later-2026-04-07"
          }
        ],
        completedOccurrences: ["2026-04-03"]
      };

      openRepeatCompleteModal(task);

      const labels = findByTestId(domRefs.repeatCompleteList, "repeat-complete-label");
      const times = findByTestId(domRefs.repeatCompleteList, "repeat-complete-time");
      const meta = findByTestId(domRefs.repeatCompleteList, "repeat-complete-meta");
      assert.ok(labels.length >= 1);
      assert.strictEqual(labels[0].textContent, "4/9/2026");
      assert.strictEqual(times[0].textContent, "8:30 PM - 9:00 PM");
      assert.strictEqual(meta[0].textContent, "Thu");
    } finally {
      global.Date = OriginalDate;
    }
  });

  it("clamps overdue completion-based daily repeats to today and ignores future stale blocks", () => {
    const OriginalDate = Date;
    const fixedNow = new OriginalDate(2026, 3, 6, 12, 0, 0, 0);
    global.Date = class extends OriginalDate {
      constructor(...args) {
        if (args.length === 0) {
          return new OriginalDate(fixedNow.getTime());
        }
        return new OriginalDate(...args);
      }
      static now() {
        return fixedNow.getTime();
      }
    };

    try {
      const task = {
        id: "task-completion-overdue",
        title: "Take out the trash",
        repeatAnchor: new Date(2026, 3, 1, 8, 0, 0, 0),
        repeat: {
          type: "custom",
          unit: "day",
          interval: 4,
          dayMode: "completion"
        },
        completedOccurrences: ["2026-04-01"],
        scheduledInstances: [
          {
            start: new Date(2026, 3, 9, 7, 0, 0, 0).toISOString(),
            end: new Date(2026, 3, 9, 7, 15, 0, 0).toISOString(),
            occurrenceId: "task-completion-overdue-2026-04-09"
          }
        ]
      };

      openRepeatCompleteModal(task);

      const labels = findByTestId(domRefs.repeatCompleteList, "repeat-complete-label");
      const times = findByTestId(domRefs.repeatCompleteList, "repeat-complete-time");
      assert.ok(labels.length >= 1);
      assert.strictEqual(labels[0].textContent, "4/6/2026");
      assert.strictEqual(times[0].textContent, "Unscheduled");
    } finally {
      global.Date = OriginalDate;
    }
  });

  it("uses the subtask's own completion chain when projecting completion-based occurrences", () => {
    const OriginalDate = Date;
    const fixedNow = new OriginalDate(2026, 3, 11, 12, 0, 0, 0);
    global.Date = class extends OriginalDate {
      constructor(...args) {
        if (args.length === 0) {
          return new OriginalDate(fixedNow.getTime());
        }
        return new OriginalDate(...args);
      }
      static now() {
        return fixedNow.getTime();
      }
    };

    try {
      const parent = {
        id: "parent-repeat",
        title: "Washing clothes tasks",
        repeatAnchor: new Date(2026, 3, 6, 8, 0, 0, 0),
        repeat: {
          type: "custom",
          unit: "day",
          interval: 7,
          dayMode: "completion"
        },
        completedOccurrences: []
      };
      const task = {
        id: "fold-child",
        title: "Fold clothes",
        subtaskParentId: "parent-repeat",
        repeatAnchor: new Date(2026, 3, 11, 8, 0, 0, 0),
        repeat: {
          type: "custom",
          unit: "day",
          interval: 7,
          dayMode: "completion"
        },
        completedOccurrences: ["2026-04-11"],
        scheduledInstances: []
      };
      state.tasksCache = [parent, task];

      openRepeatCompleteModal(task);

      const options = findByTestId(domRefs.repeatCompleteList, "repeat-complete-option");
      const availableLabels = options.map((option) =>
        findByTestId(option, "repeat-complete-label")[0]?.textContent || ""
      );
      const availableTimes = options.map((option) =>
        findByTestId(option, "repeat-complete-time")[0]?.textContent || ""
      );
      assert.ok(availableLabels.includes("4/18/2026"));
      assert.ok(!availableLabels.includes("4/13/2026"));
      assert.strictEqual(availableTimes[0], "Unscheduled");
    } finally {
      global.Date = OriginalDate;
    }
  });

  it("falls back to the task's own completion chain when the parent repeat does not match", () => {
    const OriginalDate = Date;
    const fixedNow = new OriginalDate(2026, 3, 11, 12, 0, 0, 0);
    global.Date = class extends OriginalDate {
      constructor(...args) {
        if (args.length === 0) {
          return new OriginalDate(fixedNow.getTime());
        }
        return new OriginalDate(...args);
      }
      static now() {
        return fixedNow.getTime();
      }
    };

    try {
      state.tasksCache = [
        {
          id: "parent-mismatch",
          title: "Laundry parent",
          repeatAnchor: new Date(2026, 3, 6, 8, 0, 0, 0),
          repeat: {
            type: "custom",
            unit: "week",
            interval: 1
          }
        }
      ];
      const task = {
        id: "fold-fallback",
        title: "Fold clothes",
        subtaskParentId: "parent-mismatch",
        repeatAnchor: new Date(2026, 3, 11, 8, 0, 0, 0),
        repeat: {
          type: "custom",
          unit: "day",
          interval: 7,
          dayMode: "completion"
        },
        completedOccurrences: ["2026-04-11"],
        scheduledInstances: []
      };

      openRepeatCompleteModal(task);

      const options = findByTestId(domRefs.repeatCompleteList, "repeat-complete-option");
      const availableLabels = options.map((option) =>
        findByTestId(option, "repeat-complete-label")[0]?.textContent || ""
      );
      assert.ok(availableLabels.includes("4/18/2026"));
      assert.ok(!availableLabels.includes("4/13/2026"));
    } finally {
      global.Date = OriginalDate;
    }
  });

  it("uses today as the fallback anchor for completion-based daily repeats without an anchor", () => {
    const OriginalDate = Date;
    const fixedNow = new OriginalDate(2026, 3, 11, 12, 0, 0, 0);
    global.Date = class extends OriginalDate {
      constructor(...args) {
        if (args.length === 0) {
          return new OriginalDate(fixedNow.getTime());
        }
        return new OriginalDate(...args);
      }
      static now() {
        return fixedNow.getTime();
      }
    };

    try {
      const task = {
        id: "anchor-fallback",
        title: "Anchor fallback",
        repeat: {
          type: "custom",
          unit: "day",
          interval: 3,
          dayMode: "completion"
        },
        completedOccurrences: [],
        scheduledInstances: []
      };

      openRepeatCompleteModal(task);

      const options = findByTestId(domRefs.repeatCompleteList, "repeat-complete-option");
      const availableLabels = options.map((option) =>
        findByTestId(option, "repeat-complete-label")[0]?.textContent || ""
      );
      assert.ok(availableLabels.includes("4/11/2026"));
    } finally {
      global.Date = OriginalDate;
    }
  });

  it("stops projecting completion-based daily repeats after the end date", () => {
    const OriginalDate = Date;
    const fixedNow = new OriginalDate(2026, 0, 10, 12, 0, 0, 0);
    global.Date = class extends OriginalDate {
      constructor(...args) {
        if (args.length === 0) {
          return new OriginalDate(fixedNow.getTime());
        }
        return new OriginalDate(...args);
      }
      static now() {
        return fixedNow.getTime();
      }
    };

    try {
      const task = {
        id: "task-completion-ended",
        title: "Completion ended",
        repeatAnchor: new Date(2026, 0, 1, 8, 0, 0, 0),
        repeat: {
          type: "custom",
          unit: "day",
          interval: 1,
          dayMode: "completion",
          end: { type: "on", date: "2026-01-09" }
        },
        completedOccurrences: ["2026-01-09", "2026-01-08"]
      };

      openRepeatCompleteModal(task);

      const available = findByTestId(domRefs.repeatCompleteList, "repeat-complete-option");
      const completedSeparator = findByTestId(
        domRefs.repeatCompleteList,
        "repeat-complete-completed-separator"
      );

      assert.strictEqual(available.length, 0);
      assert.strictEqual(completedSeparator.length, 1);
      assert.strictEqual(domRefs.repeatCompleteEmpty.className.includes("hidden"), false);
    } finally {
      global.Date = OriginalDate;
    }
  });

  it("returns early when refreshing a hidden repeat-complete modal", () => {
    domRefs.repeatCompleteModal.className = "hidden";
    assert.doesNotThrow(() => refreshOpenRepeatCompleteModal());
  });

  it("returns early when refreshing without a stored task id", () => {
    domRefs.repeatCompleteModal.className = "";
    delete domRefs.repeatCompleteModal.dataset.repeatCompleteTaskId;
    assert.doesNotThrow(() => refreshOpenRepeatCompleteModal());
  });

  it("closes the repeat-complete modal when the stored task no longer exists", () => {
    domRefs.repeatCompleteModal.className = "";
    domRefs.repeatCompleteModal.dataset.repeatCompleteTaskId = "missing-task";
    state.tasksCache = [];

    refreshOpenRepeatCompleteModal();

    assert.ok(domRefs.repeatCompleteModal.className.includes("hidden"));
  });

  it("refreshes the repeat-complete modal when the stored task still exists", () => {
    const task = {
      id: "task-refresh",
      title: "Refresh modal",
      startFrom: new Date(2026, 0, 5, 8, 0, 0, 0),
      repeat: { type: "custom", unit: "day", interval: 1 },
      completedOccurrences: []
    };
    state.tasksCache = [task];
    domRefs.repeatCompleteModal.className = "";
    domRefs.repeatCompleteModal.dataset.repeatCompleteTaskId = task.id;

    refreshOpenRepeatCompleteModal();

    assert.strictEqual(domRefs.repeatCompleteModal.dataset.repeatCompleteTaskId, task.id);
  });

  it("keeps the completed history expanded while refreshing the open modal", () => {
    const originalGetElementById = document.getElementById;
    const task = {
      id: "task-refresh-expanded",
      title: "Refresh expanded modal",
      startFrom: new Date(2026, 0, 5, 8, 0, 0, 0),
      repeat: { type: "custom", unit: "day", interval: 1 },
      completedOccurrences: buildCompletedIsoList(new Date(2026, 0, 10), 2)
    };

    try {
      state.tasksCache = [task];
      openRepeatCompleteModal(task, { expandCompleted: true });
      document.getElementById = (id) =>
        id === REPEAT_COMPLETE_COMPLETED_ID
          ? findByTestId(domRefs.repeatCompleteList, "repeat-complete-completed-wrap")[0] || null
          : originalGetElementById(id);

      refreshOpenRepeatCompleteModal();

      const wraps = findByTestId(
        domRefs.repeatCompleteList,
        "repeat-complete-completed-wrap"
      );
      assert.strictEqual(wraps[wraps.length - 1].className.includes("hidden"), false);
    } finally {
      document.getElementById = originalGetElementById;
    }
  });

});
