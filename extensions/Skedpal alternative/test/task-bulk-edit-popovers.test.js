import assert from "assert";
import { beforeEach, describe, it } from "mocha";

class FakeClassList {
  constructor() {
    this.values = new Set();
  }

  add(...names) {
    names.forEach((name) => this.values.add(name));
  }

  remove(...names) {
    names.forEach((name) => this.values.delete(name));
  }

  toggle(name, force) {
    if (force === undefined) {
      if (this.values.has(name)) {
        this.values.delete(name);
        return false;
      }
      this.values.add(name);
      return true;
    }
    if (force) {
      this.values.add(name);
      return true;
    }
    this.values.delete(name);
    return false;
  }

  contains(name) {
    return this.values.has(name);
  }
}

class FakeElement {
  constructor(tagName = "div") {
    this.tagName = tagName.toUpperCase();
    this.children = [];
    this.parentNode = null;
    this.parentElement = null;
    this.attributes = {};
    this.dataset = {};
    this.classList = new FakeClassList();
    this.listeners = {};
    this.style = {};
    this.value = "";
    this.textContent = "";
    this.innerHTML = "";
    this.disabled = false;
    this.focusCalls = 0;
    this.type = "";
  }

  get className() {
    return [...this.classList.values].join(" ");
  }

  set className(value) {
    this.classList.values = new Set(String(value || "").split(/\s+/).filter(Boolean));
  }

  get firstChild() {
    return this.children[0] || null;
  }

  get nextSibling() {
    if (!this.parentNode) {return null;}
    const index = this.parentNode.children.indexOf(this);
    return index === -1 ? null : this.parentNode.children[index + 1] || null;
  }

  addEventListener(type, handler) {
    this.listeners[type] = handler;
  }

  removeEventListener(type, handler) {
    if (this.listeners[type] === handler) {
      delete this.listeners[type];
    }
  }

  dispatchEvent(event) {
    if (!event.target) {
      try {
        event.target = this;
      } catch {
        Object.defineProperty(event, "target", { value: this });
      }
    }
    this.listeners[event.type]?.(event);
    if (event.bubbles) {
      this.parentNode?.dispatchEvent?.(event);
    }
  }

  trigger(type, event = {}) {
    this.dispatchEvent({ ...event, type, target: event.target || this, bubbles: true });
  }

  click() { this.trigger("click"); }

  focus() {
    this.focusCalls += 1;
  }

  appendChild(child) {
    if (!child) {return child;}
    child.parentNode?.removeChild?.(child);
    child.parentNode = this;
    child.parentElement = this;
    this.children.push(child);
    return child;
  }

  insertBefore(child, before) {
    if (!child) {return child;}
    child.parentNode?.removeChild?.(child);
    child.parentNode = this;
    child.parentElement = this;
    const index = before ? this.children.indexOf(before) : -1;
    if (index === -1) {
      this.children.push(child);
      return child;
    }
    this.children.splice(index, 0, child);
    return child;
  }

  removeChild(child) {
    const index = this.children.indexOf(child);
    if (index !== -1) {
      this.children.splice(index, 1);
      child.parentNode = null;
      child.parentElement = null;
    }
    return child;
  }

  setAttribute(name, value) {
    this.attributes[name] = String(value);
    if (name.startsWith("data-")) {
      const key = name
        .slice(5)
        .replace(/-([a-z])/g, (_match, letter) => letter.toUpperCase());
      this.dataset[key] = String(value);
    }
  }

  getAttribute(name) {
    return this.attributes[name] || null;
  }

  showPopover() { this.popoverOpen = true; }

  hidePopover() { this.popoverOpen = false; }

  matches(selector) {
    if (selector === ":popover-open") {return Boolean(this.popoverOpen);}
    const attrMatch = selector.match(/^\[([^=\]]+)="([^"]+)"\]$/);
    if (attrMatch) {
      return this.attributes[attrMatch[1]] === attrMatch[2];
    }
    const attrExistsMatch = selector.match(/^\[([^=\]]+)\]$/);
    if (attrExistsMatch) {
      return Object.prototype.hasOwnProperty.call(this.attributes, attrExistsMatch[1]);
    }
    if (selector.startsWith(".")) {
      return this.classList.contains(selector.slice(1));
    }
    return selector.toUpperCase() === this.tagName;
  }

  querySelectorAll(selector) {
    const matches = [];
    for (const child of this.children) {
      if (child.matches(selector)) {
        matches.push(child);
      }
      matches.push(...child.querySelectorAll(selector));
    }
    return matches;
  }

  querySelector(selector) {
    return this.querySelectorAll(selector)[0] || null;
  }

  closest(selector) {
    let node = this;
    while (node) {
      if (node.matches(selector)) {return node;}
      node = node.parentElement;
    }
    return null;
  }
}

let documentListeners = {};

global.document = {
  createElement: (tagName = "div") => new FakeElement(tagName),
  querySelector: () => null,
  querySelectorAll: () => [],
  getElementById: () => null,
  addEventListener: (type, handler) => {
    documentListeners[type] = handler;
  },
  removeEventListener: (type, handler) => {
    if (documentListeners[type] === handler) {
      delete documentListeners[type];
    }
  }
};

const {
  closeBulkEditFieldPopovers,
  ensureBulkEditPopoverUi,
  focusBulkEditFieldPill,
  resetBulkEditFieldPills,
  setupBulkEditFieldControlListeners,
  setupBulkEditPopoverListeners,
  syncBulkEditFieldPills
} = await import("../src/ui/tasks/task-bulk-edit-popovers.js");

function createOption(value, text) {
  const option = new FakeElement("option");
  option.value = value;
  option.textContent = text;
  return option;
}

function appendField(fields, testId, control) {
  const field = new FakeElement("label");
  field.setAttribute("data-test-skedpal", testId);
  field.classList.add("field");
  const label = new FakeElement("span");
  label.classList.add("field-label");
  field.appendChild(label);
  field.appendChild(control);
  fields.appendChild(field);
  return field;
}

function buildNodes() {
  const banner = new FakeElement("div");
  const fields = new FakeElement("div");
  banner.appendChild(fields);

  const priorityInput = new FakeElement("select");
  priorityInput.appendChild(createOption("", "Keep"));
  priorityInput.appendChild(createOption("5", "P1"));
  priorityInput.appendChild(createOption("4", "P2"));
  priorityInput.appendChild(createOption("3", "P3"));
  appendField(fields, "task-bulk-edit-priority-field", priorityInput);

  const durationWrap = new FakeElement("div");
  durationWrap.classList.add("field-input-wrap");
  const durationInput = new FakeElement("input");
  const durationIncreaseBtn = new FakeElement("button");
  const durationDecreaseBtn = new FakeElement("button");
  durationIncreaseBtn.setAttribute("data-test-skedpal", "task-bulk-edit-duration-increase");
  durationDecreaseBtn.setAttribute("data-test-skedpal", "task-bulk-edit-duration-decrease");
  durationInput.value = "30";
  durationWrap.appendChild(durationInput);
  durationWrap.appendChild(durationIncreaseBtn);
  durationWrap.appendChild(durationDecreaseBtn);
  appendField(fields, "task-bulk-edit-duration-field", durationWrap);

  const startFromInput = new FakeElement("input");
  appendField(fields, "task-bulk-edit-start-from-field", startFromInput);

  const deadlineInput = new FakeElement("input");
  deadlineInput.value = "2026-04-14";
  deadlineInput.dataset.bulkEditDateMode = "set";
  appendField(fields, "task-bulk-edit-deadline-field", deadlineInput);

  const timeMapMode = new FakeElement("select");
  timeMapMode.appendChild(createOption("keep", "Keep"));
  timeMapMode.appendChild(createOption("replace", "Replace"));
  appendField(fields, "task-bulk-edit-timemap-mode-field", timeMapMode);
  const timeMapWrap = new FakeElement("div");
  timeMapWrap.setAttribute("data-test-skedpal", "task-bulk-edit-timemap-wrap");
  const timeMapOptions = new FakeElement("div");
  timeMapOptions.setAttribute("data-test-skedpal", "task-bulk-edit-timemap-options");
  timeMapWrap.appendChild(timeMapOptions);
  banner.appendChild(timeMapWrap);

  const footerActions = new FakeElement("div");
  footerActions.setAttribute("data-test-skedpal", "task-bulk-edit-footer-actions");
  const duplicateButton = new FakeElement("button");
  duplicateButton.setAttribute("data-test-skedpal", "task-bulk-edit-duplicate");
  footerActions.appendChild(duplicateButton);
  banner.appendChild(footerActions);

  const moveToField = new FakeElement("label");
  moveToField.setAttribute("data-test-skedpal", "task-bulk-edit-move-to-field");
  const moveToTrigger = new FakeElement("button");
  moveToTrigger.setAttribute("data-test-skedpal", "task-bulk-edit-move-to-trigger");
  const moveToPanel = new FakeElement("div");
  moveToPanel.setAttribute("data-test-skedpal", "task-bulk-edit-move-to-panel");
  const moveToSearchInput = new FakeElement("input");
  const moveToInput = new FakeElement("input");
  const moveToOptions = new FakeElement("div");
  const moveToEmptyState = new FakeElement("div");
  moveToField.appendChild(moveToTrigger);
  moveToField.appendChild(moveToPanel);
  banner.appendChild(moveToField);

  return {
    banner,
    priorityInput,
    durationInput,
    durationIncreaseBtn,
    durationDecreaseBtn,
    startFromInput,
    deadlineInput,
    timeMapMode,
    timeMapOptions,
    moveToTrigger,
    moveToPanel,
    moveToSearchInput,
    moveToInput,
    moveToOptions,
    moveToEmptyState,
    footerActions,
    duplicateButton
  };
}

describe("task bulk edit popovers", () => {
  beforeEach(() => {
    documentListeners = {};
    global.document = {
      createElement: (tagName = "div") => new FakeElement(tagName),
      querySelector: () => null,
      querySelectorAll: () => [],
      getElementById: () => null,
      addEventListener: (type, handler) => {
        documentListeners[type] = handler;
      },
      removeEventListener: (type, handler) => {
        if (documentListeners[type] === handler) {
          delete documentListeners[type];
        }
      }
    };
  });

  it("opens Reminder under More and passes quick dates or Custom", () => {
    const nodes = buildNodes();
    nodes.reminderBtn = new FakeElement("button");
    nodes.reminderBtn.setAttribute("data-bulk-edit-popover-trigger", "reminder");
    nodes.footerActions.appendChild(nodes.reminderBtn);
    ensureBulkEditPopoverUi(nodes);
    const selections = [];
    const cleanup = setupBulkEditPopoverListeners(nodes, {
      onReminderSelect: (selection) => selections.push(selection)
    });
    const more = nodes.banner.querySelector('[data-test-skedpal="task-bulk-edit-more-trigger"]');
    const panel = nodes.banner.querySelector('[data-test-skedpal="task-bulk-edit-reminder-panel"]');
    more.trigger("click");
    nodes.reminderBtn.trigger("click");
    assert.strictEqual(panel.classList.contains("hidden"), false);
    assert.deepStrictEqual(panel.children.map((button) => button.textContent), [
      "Today", "Tomorrow", "In 2 days", "Next week", "In 2 weeks", "Custom..."
    ]);
    panel.children[0].trigger("click");
    panel.children.at(-1).trigger("click");
    assert.deepStrictEqual(selections, [{ offsetDays: "0" }, null]);
    panel.children[0].trigger("keydown", { key: "Escape" });
    assert.strictEqual(nodes.reminderBtn.focusCalls, 1);
    assert.strictEqual(panel.classList.contains("hidden"), true);
    cleanup();
  });

  it("wraps bulk edit fields in pill popovers and syncs labels", () => {
    const nodes = buildNodes();
    nodes.zoneInput = new FakeElement("select");
    nodes.taskBatchInput = new FakeElement("select");
    appendField(nodes.banner, "task-bulk-edit-zone-field", nodes.zoneInput);
    appendField(nodes.banner, "task-bulk-edit-task-batch-field", nodes.taskBatchInput);

    ensureBulkEditPopoverUi(nodes);
    syncBulkEditFieldPills(nodes);

    const priorityTrigger = nodes.banner.querySelector('[data-test-skedpal="task-bulk-edit-priority-trigger"]');
    const durationTrigger = nodes.banner.querySelector('[data-test-skedpal="task-bulk-edit-duration-trigger"]');
    const deadlineTrigger = nodes.banner.querySelector('[data-test-skedpal="task-bulk-edit-deadline-trigger"]');

    assert.strictEqual(
      priorityTrigger.querySelector('[data-test-skedpal="task-bulk-edit-priority-trigger-label"]').textContent,
      "Priority"
    );
    assert.strictEqual(
      durationTrigger.querySelector('[data-test-skedpal="task-bulk-edit-duration-trigger-label"]').textContent,
      "Duration · 30m"
    );
    assert.strictEqual(
      deadlineTrigger.querySelector('[data-test-skedpal="task-bulk-edit-deadline-trigger-label"]').textContent,
      "Deadline · 2026-04-14"
    );
    assert.strictEqual(
      nodes.banner.querySelector('[data-test-skedpal="task-bulk-edit-duration-step-value"]').textContent,
      "30m"
    );
    assert.ok(nodes.banner.querySelector('[data-test-skedpal="task-bulk-edit-priority-options"]'));
    const priorityOptions = nodes.banner.querySelectorAll('[data-test-skedpal="task-bulk-edit-priority-options-option"]');
    assert.deepStrictEqual(
      priorityOptions.map((option) => option.querySelector('[data-test-skedpal="task-bulk-edit-priority-options-option-label"]').textContent),
      ["P1", "P2", "P3"]
    );
    assert.ok(priorityOptions[0].classList.contains("priority-dropdown__option"));
    assert.strictEqual(priorityOptions[0].getAttribute("data-priority"), "5");
    assert.ok(priorityOptions[0].querySelector('[data-test-skedpal="task-bulk-edit-priority-options-option-icon"]'));
    for (const field of ["timemap", "zone", "task-batch"]) {
      const caret = nodes.banner.querySelector(`[data-test-skedpal="task-bulk-edit-${field}-trigger-caret"]`);
      assert.strictEqual(caret.getAttribute("aria-hidden"), "true");
      assert.match(caret.innerHTML, /<svg\b/);
    }
    assert.strictEqual(
      nodes.banner.querySelector('[data-test-skedpal="task-bulk-edit-timemap-mode-options"]'),
      null
    );
    assert.strictEqual(
      nodes.timeMapMode.closest('[data-bulk-edit-popover="timeMap"]').parentNode,
      nodes.banner.querySelector('[data-test-skedpal="task-bulk-edit-more-panel"]')
    );
    assert.strictEqual(
      nodes.footerActions.parentNode,
      nodes.banner.querySelector('[data-test-skedpal="task-bulk-edit-more-panel"]')
    );
  });

  it("searches Calendar patterns below Task batch and can undo a pending choice", () => {
    const nodes = buildNodes();
    const select = new FakeElement("select");
    select.appendChild(createOption("", "Keep"));
    select.appendChild(createOption("none", "None"));
    select.appendChild(createOption("meeting-prep", "Meeting prep"));
    nodes.calendarPatternInput = select;
    nodes.taskBatchInput = new FakeElement("select");
    appendField(nodes.banner, "task-bulk-edit-task-batch-field", nodes.taskBatchInput);
    appendField(nodes.banner, "task-bulk-edit-calendar-pattern-field", select);
    ensureBulkEditPopoverUi(nodes);
    resetBulkEditFieldPills(nodes);
    const cleanup = setupBulkEditPopoverListeners(nodes);

    const more = nodes.banner.querySelector('[data-test-skedpal="task-bulk-edit-more-trigger"]');
    const morePanel = nodes.banner.querySelector('[data-test-skedpal="task-bulk-edit-more-panel"]');
    const trigger = morePanel.querySelector('[data-test-skedpal="task-bulk-edit-calendar-pattern-trigger"]');
    const panel = morePanel.querySelector('[data-test-skedpal="task-bulk-edit-calendar-pattern-panel"]');
    const search = panel.querySelector("[data-bulk-edit-select-search]");
    const empty = panel.querySelector("[data-bulk-edit-select-empty]");
    assert.deepStrictEqual(morePanel.children.map((child) =>
      child.dataset.bulkEditPopover || child.getAttribute("data-test-skedpal")
    ), ["task-bulk-edit-move-to-field", "timeMap", "taskBatch", "calendarPattern", "task-bulk-edit-footer-actions"]);
    more.trigger("click");
    trigger.trigger("click");
    assert.strictEqual(panel.classList.contains("hidden"), false);
    assert.strictEqual(search.getAttribute("aria-label"), "Search patterns");
    assert.strictEqual(search.focusCalls, 1);
    const [keep, none, meetingPrep] = panel.querySelectorAll("[data-bulk-edit-select-option]");
    assert.strictEqual(keep.getAttribute("aria-pressed"), "true");
    assert.strictEqual(none.textContent, "None");
    assert.strictEqual(
      meetingPrep.querySelector(".task-calendar-pattern-preview").getAttribute("data-calendar-pattern"),
      "meeting-prep"
    );
    search.value = "not a pattern";
    search.trigger("input");
    search.trigger("keydown", { key: "ArrowDown" });
    assert.strictEqual(empty.classList.contains("hidden"), false);
    assert.strictEqual(meetingPrep.hidden, true);

    search.value = "MEETING";
    search.trigger("input");
    search.trigger("keydown", { key: "ArrowDown" });
    assert.strictEqual(empty.classList.contains("hidden"), true);
    assert.strictEqual(keep.hidden, true);
    assert.strictEqual(none.hidden, true);
    assert.strictEqual(meetingPrep.focusCalls, 1);
    search.trigger("keydown", { key: "Enter" });
    assert.strictEqual(select.value, "meeting-prep");
    assert.strictEqual(morePanel.classList.contains("hidden"), true);
    assert.strictEqual(more.focusCalls, 1);
    assert.match(trigger.querySelector(".task-bulk-edit-pill__label").textContent, /Meeting prep/);

    more.trigger("click");
    trigger.trigger("click");
    assert.strictEqual(search.value, "");
    panel.querySelector("[data-bulk-edit-select-option]").trigger("click");
    assert.strictEqual(select.value, "");
    assert.strictEqual(trigger.querySelector(".task-bulk-edit-pill__label").textContent, "Calendar pattern");
    cleanup();
  });

  it("opens one popover, applies select options, and closes on outside mousedown", () => {
    const nodes = buildNodes();
    ensureBulkEditPopoverUi(nodes);
    resetBulkEditFieldPills(nodes);
    const cleanup = setupBulkEditPopoverListeners(nodes);

    const priorityTrigger = nodes.banner.querySelector('[data-test-skedpal="task-bulk-edit-priority-trigger"]');
    const priorityPanel = nodes.banner.querySelector('[data-test-skedpal="task-bulk-edit-priority-panel"]');
    priorityTrigger.trigger("click", { target: priorityTrigger });
    assert.strictEqual(priorityTrigger.getAttribute("aria-expanded"), "true");
    assert.strictEqual(priorityPanel.classList.contains("hidden"), false);

    const option = nodes.banner.querySelectorAll('[data-test-skedpal="task-bulk-edit-priority-options-option"]')[2];
    option.trigger("click", { target: option });
    assert.strictEqual(nodes.priorityInput.value, "3");
    assert.strictEqual(
      priorityTrigger.querySelector('[data-test-skedpal="task-bulk-edit-priority-trigger-label"]').textContent,
      "Priority · P3"
    );
    assert.strictEqual(priorityPanel.classList.contains("hidden"), true);

    const moreTrigger = nodes.banner.querySelector('[data-test-skedpal="task-bulk-edit-more-trigger"]');
    const morePanel = nodes.banner.querySelector('[data-test-skedpal="task-bulk-edit-more-panel"]');
    moreTrigger.trigger("click", { target: moreTrigger });
    assert.strictEqual(moreTrigger.getAttribute("aria-expanded"), "true");
    assert.strictEqual(morePanel.classList.contains("hidden"), false);

    priorityTrigger.trigger("click", { target: priorityTrigger });
    documentListeners.mousedown({ target: new FakeElement("div") });
    assert.strictEqual(priorityPanel.classList.contains("hidden"), true);
    assert.strictEqual(morePanel.classList.contains("hidden"), true);

    cleanup();
    assert.strictEqual(documentListeners.mousedown, undefined);
  });

  it("uses right-click menu quick date choices for bulk edit start and deadline", () => {
    const nodes = buildNodes();
    ensureBulkEditPopoverUi(nodes);
    resetBulkEditFieldPills(nodes);
    let openedInput = null;
    const cleanup = setupBulkEditPopoverListeners(nodes, {
      openDatePickerForInputFn: (input) => {
        openedInput = input;
        return true;
      }
    });

    const startTrigger = nodes.banner.querySelector('[data-test-skedpal="task-bulk-edit-start-from-trigger"]');
    const startPanel = nodes.banner.querySelector('[data-test-skedpal="task-bulk-edit-start-from-panel"]');
    const startOptions = nodes.banner.querySelectorAll('[data-bulk-edit-date-option="startFrom"]');
    assert.deepStrictEqual(
      startOptions.map((option) => option.textContent),
      ["Delete", "Today", "Tomorrow", "In 2 days", "Next week", "In 2 weeks"]
    );
    assert.strictEqual(
      nodes.startFromInput.closest('[data-test-skedpal="task-bulk-edit-start-from-field"]').classList.contains("task-bulk-edit-date-backing-field"),
      true
    );
    assert.strictEqual(
      nodes.banner.querySelector('[data-test-skedpal="task-bulk-edit-start-from-trigger-option-custom"]').getAttribute("aria-pressed"),
      "false"
    );

    startTrigger.trigger("click", { target: startTrigger });
    nodes.banner.querySelector('[data-test-skedpal="task-bulk-edit-start-from-trigger-option-0"]').trigger("click");
    assert.strictEqual(nodes.startFromInput.dataset.bulkEditDateMode, "set");
    assert.match(nodes.startFromInput.value, /^\d{4}-\d{2}-\d{2}$/);
    assert.strictEqual(startPanel.classList.contains("hidden"), true);
    const startLabel = startTrigger.querySelector('[data-test-skedpal="task-bulk-edit-start-from-trigger-label"]').textContent;
    assert.ok(startLabel.startsWith("Start"));
    assert.ok(startLabel.includes(nodes.startFromInput.value));

    const deadlineTrigger = nodes.banner.querySelector('[data-test-skedpal="task-bulk-edit-deadline-trigger"]');
    const deadlinePanel = nodes.banner.querySelector('[data-test-skedpal="task-bulk-edit-deadline-panel"]');
    deadlineTrigger.trigger("click", { target: deadlineTrigger });
    nodes.banner.querySelector('[data-test-skedpal="task-bulk-edit-deadline-trigger-option-custom"]').trigger("click");
    assert.strictEqual(openedInput, nodes.deadlineInput);
    assert.strictEqual(nodes.deadlineInput.dataset.datePicker, "true");
    assert.strictEqual(nodes.deadlineInput.dataset.datePickerManual, "true");
    assert.strictEqual(nodes.deadlineInput.focusCalls, 0);
    assert.strictEqual(deadlinePanel.classList.contains("hidden"), true);

    nodes.banner.querySelector('[data-test-skedpal="task-bulk-edit-deadline-trigger-option-clear"]').trigger("click");
    assert.strictEqual(nodes.deadlineInput.value, "");
    assert.strictEqual(nodes.deadlineInput.dataset.bulkEditDateMode, "clear");
    const deadlineLabel = deadlineTrigger.querySelector('[data-test-skedpal="task-bulk-edit-deadline-trigger-label"]').textContent;
    assert.ok(deadlineLabel.startsWith("Deadline"));
    assert.ok(deadlineLabel.includes("Delete"));

    cleanup();
  });

  it("keeps only one nested bulk edit more panel open", () => {
    const nodes = buildNodes();
    ensureBulkEditPopoverUi(nodes);
    resetBulkEditFieldPills(nodes);
    const cleanup = setupBulkEditPopoverListeners(nodes);

    const moreTrigger = nodes.banner.querySelector('[data-test-skedpal="task-bulk-edit-more-trigger"]');
    const morePanel = nodes.banner.querySelector('[data-test-skedpal="task-bulk-edit-more-panel"]');
    const timeMapTrigger = nodes.banner.querySelector('[data-test-skedpal="task-bulk-edit-timemap-trigger"]');
    const timeMapPanel = nodes.banner.querySelector('[data-test-skedpal="task-bulk-edit-timemap-panel"]');
    moreTrigger.trigger("click", { target: moreTrigger });
    nodes.moveToPanel.classList.remove("hidden");
    nodes.moveToTrigger.setAttribute("aria-expanded", "true");

    timeMapTrigger.trigger("click", { target: timeMapTrigger });

    assert.strictEqual(morePanel.classList.contains("hidden"), false);
    assert.strictEqual(timeMapPanel.classList.contains("hidden"), false);
    assert.strictEqual(timeMapTrigger.getAttribute("aria-expanded"), "true");
    assert.strictEqual(nodes.moveToPanel.classList.contains("hidden"), true);
    assert.strictEqual(nodes.moveToTrigger.getAttribute("aria-expanded"), "false");

    timeMapTrigger.trigger("click", { target: timeMapTrigger });

    assert.strictEqual(morePanel.classList.contains("hidden"), false);
    assert.strictEqual(timeMapPanel.classList.contains("hidden"), true);
    assert.strictEqual(timeMapTrigger.getAttribute("aria-expanded"), "false");

    cleanup();
  });

  it("opens More fields as native popovers and dismisses them independently", () => {
    const originalCss = globalThis.CSS;
    globalThis.CSS = { supports: () => true };
    try {
      const nodes = buildNodes();
      nodes.zoneInput = new FakeElement("select");
      nodes.taskBatchInput = new FakeElement("select");
      appendField(nodes.banner, "task-bulk-edit-zone-field", nodes.zoneInput);
      appendField(nodes.banner, "task-bulk-edit-task-batch-field", nodes.taskBatchInput);
      ensureBulkEditPopoverUi(nodes);
      const cleanup = setupBulkEditPopoverListeners(nodes);
      nodes.banner.querySelector('[data-test-skedpal="task-bulk-edit-more-trigger"]').trigger("click");

      let previousPanel;
      for (const key of ["timeMap", "zone", "taskBatch"]) {
        const trigger = nodes.banner.querySelector(`[data-bulk-edit-popover-trigger="${key}"]`);
        const panel = nodes.banner.querySelector(`[data-bulk-edit-popover-panel="${key}"]`);
        trigger.trigger("click");
        assert.strictEqual(panel.getAttribute("popover"), "manual");
        assert.ok(panel.matches(":popover-open"));
        assert.ok(!previousPanel?.matches(":popover-open"));
        previousPanel = panel;
      }

      previousPanel.trigger("keydown", { key: "Escape" });
      assert.ok(!previousPanel.matches(":popover-open"));
      const taskBatchTrigger = nodes.banner.querySelector('[data-bulk-edit-popover-trigger="taskBatch"]');
      assert.strictEqual(taskBatchTrigger.focusCalls, 1);
      assert.strictEqual(
        nodes.banner.querySelector('[data-test-skedpal="task-bulk-edit-more-trigger"]').getAttribute("aria-expanded"),
        "true"
      );
      taskBatchTrigger.trigger("click");
      cleanup();
      assert.ok(!previousPanel.matches(":popover-open"));
      assert.strictEqual(nodes.banner.listeners.keydown, undefined);
    } finally {
      if (originalCss === undefined) {delete globalThis.CSS;}
      else {globalThis.CSS = originalCss;}
    }
  });

  it("keeps the more menu open and marks timemap replace when timemap options are changed", () => {
    const nodes = buildNodes();
    const checkbox = new FakeElement("input");
    checkbox.type = "checkbox";
    nodes.timeMapOptions.appendChild(checkbox);
    ensureBulkEditPopoverUi(nodes);
    resetBulkEditFieldPills(nodes);
    const cleanupControls = setupBulkEditFieldControlListeners(nodes);
    const cleanupPopovers = setupBulkEditPopoverListeners(nodes);

    const moreTrigger = nodes.banner.querySelector('[data-test-skedpal="task-bulk-edit-more-trigger"]');
    const morePanel = nodes.banner.querySelector('[data-test-skedpal="task-bulk-edit-more-panel"]');
    const timeMapTrigger = nodes.banner.querySelector('[data-test-skedpal="task-bulk-edit-timemap-trigger"]');
    const timeMapPanel = nodes.banner.querySelector('[data-test-skedpal="task-bulk-edit-timemap-panel"]');
    moreTrigger.trigger("click", { target: moreTrigger });
    timeMapTrigger.trigger("click", { target: timeMapTrigger });

    nodes.timeMapOptions.trigger("click", { target: nodes.timeMapOptions });
    assert.strictEqual(nodes.timeMapMode.value, "");

    checkbox.trigger("change", { target: checkbox });

    assert.strictEqual(nodes.timeMapMode.value, "replace");
    assert.strictEqual(morePanel.classList.contains("hidden"), false);
    assert.strictEqual(timeMapPanel.classList.contains("hidden"), false);
    assert.strictEqual(moreTrigger.getAttribute("aria-expanded"), "true");
    assert.strictEqual(timeMapTrigger.getAttribute("aria-expanded"), "true");

    cleanupPopovers();
    cleanupControls();
  });

  it("focuses requested field pills and closes all popovers", () => {
    const nodes = buildNodes();
    ensureBulkEditPopoverUi(nodes);
    resetBulkEditFieldPills(nodes);

    const moreTrigger = nodes.banner.querySelector('[data-test-skedpal="task-bulk-edit-more-trigger"]');
    const morePanel = nodes.banner.querySelector('[data-test-skedpal="task-bulk-edit-more-panel"]');
    assert.strictEqual(focusBulkEditFieldPill(nodes, "timeMap"), true);
    assert.strictEqual(moreTrigger.getAttribute("aria-expanded"), "true");
    assert.strictEqual(morePanel.classList.contains("hidden"), false);

    assert.strictEqual(focusBulkEditFieldPill(nodes, "duration"), true);
    assert.strictEqual(morePanel.classList.contains("hidden"), true);
    assert.strictEqual(nodes.durationInput.focusCalls, 1);
    assert.strictEqual(
      nodes.banner.querySelector('[data-test-skedpal="task-bulk-edit-duration-panel"]').classList.contains("hidden"),
      false
    );

    closeBulkEditFieldPopovers(nodes);
    assert.strictEqual(
      nodes.banner.querySelector('[data-test-skedpal="task-bulk-edit-duration-panel"]').classList.contains("hidden"),
      true
    );
    assert.strictEqual(focusBulkEditFieldPill(nodes, "missing"), false);
  });
});
