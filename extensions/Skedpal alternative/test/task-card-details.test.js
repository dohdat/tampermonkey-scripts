import assert from "assert";
import { describe, it, afterEach } from "mocha";
import { TASK_DEADLINE_NOTIFICATION_SOURCE } from "../src/constants.js";

class FakeElement {
  constructor(tagName = "div") {
    this.tagName = tagName.toUpperCase();
    this.children = [];
    this.dataset = {};
    this.attributes = {};
    this.className = "";
    this.style = {};
    this.listeners = {};
    this.textContent = "";
    this._classSet = new Set();
    this.classList = {
      add: (...names) => names.forEach((name) => this._classSet.add(name)),
      remove: (...names) => names.forEach((name) => this._classSet.delete(name)),
      toggle: (name, enabled) => enabled ? this._classSet.add(name) : this._classSet.delete(name),
      contains: (name) => this._classSet.has(name)
    };
  }

  appendChild(child) {
    return this.insertBefore(child, null);
  }

  insertBefore(child, reference) {
    child.remove();
    child.parentNode = this;
    const index = reference ? this.children.indexOf(reference) : this.children.length;
    this.children.splice(index, 0, child);
    return child;
  }

  remove() {
    if (!this.parentNode) {return;}
    this.parentNode.children.splice(this.parentNode.children.indexOf(this), 1);
    this.parentNode = null;
  }

  contains(target) {
    return this === target || this.children.some((child) => child.contains(target));
  }

  hasAttribute(name) {
    return Object.hasOwn(this.attributes, name);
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
    return this.listeners[event.type]?.(event);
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

  removeAttribute(name) {
    delete this.attributes[name];
  }

  toggleAttribute(name, enabled) {
    if (enabled) {this.setAttribute(name, "");} else {this.removeAttribute(name);}
  }
}

const originalDocument = global.document;
const originalNavigator = global.navigator;
const originalSetTimeout = global.setTimeout;
const originalClearTimeout = global.clearTimeout;

function installDomStubs() {
  global.document = {
    createElement: (tagName) => new FakeElement(tagName),
    querySelectorAll: () => [],
    querySelector: () => null,
    getElementById: () => null
  };
}

installDomStubs();

const {
  buildTaskCreatedHelper,
  buildReminderDetailItem,
  buildTaskNotesActions,
  buildTaskNotesDetails
} = await import("../src/ui/tasks/task-card-details.js");
const { formatCalendarEventDateTime, formatCalendarEventTiming, formatEventStartTime } =
  await import("../src/ui/calendar-event-formatting.js");

function buildDetailItemElement({ label } = {}) {
  const item = new FakeElement("div");
  item.detailLabel = label;
  const valueEl = new FakeElement("div");
  item.appendChild(valueEl);
  return { item, valueEl };
}

describe("task card details", () => {
  afterEach(() => {
    global.document = originalDocument;
    Object.defineProperty(globalThis, "navigator", {
      value: originalNavigator,
      configurable: true
    });
    global.setTimeout = originalSetTimeout;
    global.clearTimeout = originalClearTimeout;
  });

  it("wires the shared notes grammar button to its editor and the feature setting", async () => {
    installDomStubs();
    const { state } = await import("../src/ui/state/page-state.js");
    const { syncTaskGrammarFeature } = await import("../src/ui/tasks/task-grammar-feature.js");
    const { hideNotificationBanner } = await import("../src/ui/notifications.js");
    const previousSettings = state.settingsCache;
    const previousWindow = globalThis.window;
    globalThis.window = { setTimeout: () => 1, clearTimeout() {} };
    let resetFeedback;
    globalThis.setTimeout = (callback) => { resetFeedback = callback; return 1; };
    globalThis.clearTimeout = () => {};
    let finishRequest;
    let calls = 0;
    state.settingsCache = { ...previousSettings, fixGrammarEnabled: false };
    const { actions, cleanup } = buildTaskNotesActions({
      task: { notes: "A note" },
      editorActions: {
        fixGrammar: () => {
          calls += 1;
          return new Promise((resolve) => { finishRequest = resolve; });
        }
      }
    });
    const button = actions.children.find((child) => child.attributes["data-test-skedpal"] === "task-notes-grammar");
    const event = { type: "click", preventDefault() {}, stopPropagation() {} };
    try {
      assert.equal(button.hidden, true);
      await button.dispatchEvent(event);
      assert.equal(calls, 0);
      state.settingsCache.fixGrammarEnabled = true;
      syncTaskGrammarFeature(state.settingsCache, {
        querySelectorAll(selector) {
          assert.ok(selector.includes("task-notes-grammar"));
          return [button];
        }
      });
      assert.equal(button.hidden, false);
      assert.equal(button.attributes["aria-label"], "Fix grammar");
      const pending = button.dispatchEvent(event);
      assert.equal(button.attributes["aria-busy"], "true");
      await button.dispatchEvent(event);
      assert.equal(calls, 1);
      finishRequest(() => {});
      await pending;
      assert.equal(button.attributes["aria-label"], "Grammar fixed");
      assert.equal(button.attributes["aria-busy"], undefined);
      assert.equal(button.disabled, false);
      resetFeedback();
      assert.equal(button.attributes["aria-label"], "Fix grammar");
    } finally {
      cleanup();
      hideNotificationBanner();
      globalThis.window = previousWindow;
      state.settingsCache = previousSettings;
    }
    assert.equal(button.listeners.click, undefined);
  });

  it("expands and restores the same task notes editor and cleans up the Escape handler", async () => {
    installDomStubs();
    const { setupTaskNotesFocus } = await import("../src/ui/tasks/task-notes-focus.js");
    const section = new FakeElement("div");
    const body = section.appendChild(new FakeElement("div"));
    const editor = body.appendChild(new FakeElement("div"));
    const actions = body.appendChild(new FakeElement("div"));
    body.ownerDocument = new FakeElement("document");
    body.ownerDocument.body = new FakeElement("body");
    body.ownerDocument.createElement = (tagName) => new FakeElement(tagName);
    body.ownerDocument.defaultView = body.ownerDocument;
    body.ownerDocument.getComputedStyle = () => ({
      blockSize: "684.5px",
      marginBlockStart: "6px",
      marginBlockEnd: "7px"
    });
    const footer = section.appendChild(new FakeElement("footer"));
    const cleanup = setupTaskNotesFocus(body, actions, { taskTitle: "Example task" });
    const header = body.children.at(-1);
    assert.strictEqual(header.attributes["data-test-skedpal"], "notes-focus-header");
    assert.strictEqual(header.children[0].textContent, "Notes");
    assert.strictEqual(header.children[1].tagName, "H2");
    assert.strictEqual(header.children[1].textContent, "Example task");
    const [button] = actions.children;
    button.click = button.listeners.click;
    button.focus = () => {};
    button.click();
    const [dialog] = body.ownerDocument.body.children;
    assert.strictEqual(dialog.hidden, false);
    assert.strictEqual(dialog.attributes["aria-label"], "Expanded notes");
    assert.strictEqual(body.attributes["data-notes-expanded"], "");
    const [placeholder] = section.children;
    assert.deepEqual(section.children, [placeholder, footer]);
    assert.strictEqual(placeholder.attributes["data-test-skedpal"], "notes-focus-placeholder");
    assert.strictEqual(placeholder.attributes["aria-hidden"], "true");
    assert.deepEqual(placeholder.style, {
      blockSize: "684.5px",
      marginBlockStart: "6px",
      marginBlockEnd: "7px"
    });
    assert.deepEqual(dialog.children, [body]);
    assert.strictEqual(button.attributes["aria-label"], "Restore notes");
    assert.strictEqual(body.children[0], editor);
    body.ownerDocument.dispatchEvent({ type: "keydown", key: "Enter" });
    assert.strictEqual(dialog.hidden, false);
    dialog.setAttribute("data-skedpal-modal-suspended", "");
    body.ownerDocument.dispatchEvent({ type: "keydown", key: "Escape", preventDefault: () => assert.fail("Notes handled Escape under another dialog") });
    assert.strictEqual(dialog.hidden, false);
    dialog.removeAttribute("data-skedpal-modal-suspended");
    const backdropClick = { type: "click", target: dialog, stopPropagation() { this.stopped = true; } };
    dialog.dispatchEvent(backdropClick);
    assert.strictEqual(backdropClick.stopped, true);
    assert.strictEqual(dialog.hidden, false);
    body.querySelector = (selector) => selector === ".ce-settings .ce-popover--opened" ? {} : null;
    const settingsEscape = {
      type: "keydown", key: "Escape",
      preventDefault() { this.defaultPrevented = true; }
    };
    body.ownerDocument.dispatchEvent(settingsEscape);
    assert.strictEqual(settingsEscape.defaultPrevented, true);
    assert.strictEqual(dialog.hidden, false);
    delete body.querySelector;
    body.ownerDocument.dispatchEvent({ type: "keydown", key: "Escape", preventDefault() {}, stopPropagation() {} });
    assert.strictEqual(dialog.hidden, true);
    assert.strictEqual(body.attributes["data-notes-expanded"], undefined);
    assert.deepEqual(section.children, [body, footer]);
    assert.strictEqual(button.attributes["aria-label"], "Expand notes");
    assert.strictEqual(body.children[0], editor);
    button.click();
    button.click();
    assert.strictEqual(dialog.hidden, true);
    button.click();
    cleanup();
    assert.strictEqual(dialog.hidden, true);
    assert.deepEqual(section.children, [body, footer]);
    assert.strictEqual(Object.keys(dialog.listeners).length, 0);
    assert.strictEqual(body.ownerDocument.listeners.keydown, undefined);
    assert.strictEqual(button.listeners.click, undefined);
    assert.strictEqual(body.classList.contains("notes-focus-panel"), false);
    assert.strictEqual(body.children.includes(header), false);
  });

  it("opens expanded notes above a popover and associates its pointer targets with the original editor", async () => {
    installDomStubs();
    const { isTargetInExpandedNotesFor, setupTaskNotesFocus } = await import("../src/ui/tasks/task-notes-focus.js");
    const owner = new FakeElement("div");
    const body = owner.appendChild(new FakeElement("div"));
    const actions = body.appendChild(new FakeElement("div"));
    const ownerDocument = new FakeElement("document");
    ownerDocument.body = new FakeElement("body");
    ownerDocument.createElement = (tagName) => Object.assign(new FakeElement(tagName), {
      matches(selector) {return selector === ":popover-open" && this.popoverOpen === true;},
      showPopover() {this.popoverOpen = true;},
      hidePopover() {this.popoverOpen = false;}
    });
    owner.contains = (node) => owner.children.includes(node);
    body.closest = () => owner;
    body.ownerDocument = ownerDocument;
    const cleanup = setupTaskNotesFocus(body, actions);
    const [button] = actions.children;
    button.isConnected = true;
    button.focus = () => {ownerDocument.activeElement = button;};
    button.dispatchEvent({ type: "click" });
    const [dialog] = ownerDocument.body.children;
    const target = { closest: () => dialog };
    assert.strictEqual(dialog.popoverOpen, true);
    assert.ok(isTargetInExpandedNotesFor(target, owner));
    assert.ok(!isTargetInExpandedNotesFor(target, new FakeElement("div")));
    button.dispatchEvent({ type: "click" });
    await Promise.resolve();
    assert.strictEqual(dialog.popoverOpen, false);
    assert.ok(!isTargetInExpandedNotesFor(target, owner));
    assert.strictEqual(body.parentNode, owner);
    assert.strictEqual(ownerDocument.activeElement, button);
    cleanup();
  });

  it("expands overflowing Notes on a text click and preserves the caret", async () => {
    installDomStubs();
    const { setupTaskNotesFocus } = await import("../src/ui/tasks/task-notes-focus.js");
    const section = new FakeElement("section");
    const body = section.appendChild(new FakeElement());
    const editor = body.appendChild(new FakeElement());
    const paragraph = editor.appendChild(new FakeElement("p"));
    const anchorNode = paragraph.appendChild(new FakeElement("span"));
    const actions = body.appendChild(new FakeElement());
    const ownerDocument = body.ownerDocument = editor.ownerDocument = new FakeElement("document");
    ownerDocument.body = new FakeElement("body");
    ownerDocument.createElement = (tagName) => new FakeElement(tagName);
    body.querySelector = () => editor;
    editor.clientHeight = 100;
    editor.scrollHeight = 100;
    editor.scrollTop = 40;
    ownerDocument.activeElement = paragraph;
    let refocused = false;
    paragraph.focus = () => { refocused = true; };
    let restoredCaret;
    const selection = { isCollapsed: true, anchorNode, anchorOffset: 3, removeAllRanges() {}, addRange() {} };
    ownerDocument.getSelection = () => selection;
    ownerDocument.createRange = () => ({ setStart: (...value) => { restoredCaret = value; }, collapse() {} });
    const cleanup = setupTaskNotesFocus(body, actions, { expandOnOverflowClick: true });
    const clickText = () => editor.dispatchEvent({ type: "click", detail: 1, target: paragraph });
    const image = { matches: (selector) => selector === '[data-test-skedpal="task-notes-attachment-image"]' };
    const clickImage = (detail) => editor.dispatchEvent({ type: "click", detail, target: { closest: () => image } });
    let imageExpansion;
    global.setTimeout = (callback) => {imageExpansion = callback; return 1;};
    global.clearTimeout = () => {imageExpansion = null;};
    try {
      clickText();
      assert.strictEqual(body.parentNode, section);
      editor.scrollHeight = 220;
      editor.dispatchEvent({ type: "click", target: { closest: () => ({}) } });
      assert.strictEqual(body.parentNode, section);
      selection.isCollapsed = false;
      clickText();
      assert.strictEqual(body.parentNode, section);
      selection.isCollapsed = true;
      clickImage(1);
      assert.strictEqual(typeof imageExpansion, "function");
      assert.strictEqual(body.parentNode, section);
      clickImage(2);
      assert.strictEqual(imageExpansion, null);
      clickImage(1);
      ownerDocument.dispatchEvent({ type: "pointerdown" });
      assert.strictEqual(imageExpansion, null);
      clickImage(1);
      imageExpansion();
      assert.strictEqual(body.hasAttribute("data-notes-expanded"), true);
      actions.children[0].focus = () => {};
      actions.children[0].dispatchEvent({ type: "click" });
      assert.strictEqual(body.parentNode, section);
      clickText();
      assert.strictEqual(actions.children[0].attributes["aria-expanded"], "true");
      assert.strictEqual(body.parentNode, ownerDocument.body.children[0]);
      assert.strictEqual(refocused, true);
      assert.deepStrictEqual(restoredCaret, [anchorNode, 3]);
      assert.strictEqual(editor.scrollTop, 40);
      clickText();
      assert.strictEqual(body.hasAttribute("data-notes-expanded"), true);
    } finally {
      cleanup();
    }
    assert.strictEqual(body.parentNode, section);
    assert.strictEqual(editor.listeners.click, undefined);
  });

  it("publishes the latest checklist in the task title after clicking outside the card", async () => {
    installDomStubs();
    const { setupTaskNotesTitleDeferral } = await import("../src/ui/tasks/task-notes-title-deferral.js");
    const { getTaskNotesTitleDisplayTask } = await import("../src/ui/tasks/task-checklist-title.js");
    const task = { id: "task-title-click-out", title: "Test", notes: "[ ] Test 1", checklistTitleEnabled: true };
    const card = new FakeElement("div");
    const notes = new FakeElement("div");
    card.ownerDocument = new FakeElement("div");
    card.contains = (target) => target === notes;
    const controller = setupTaskNotesTitleDeferral(task, card);
    try {
      assert.strictEqual(controller.defer(), true);
      task.notes = "[x] Test 1";
      card.ownerDocument.dispatchEvent({ type: "click", target: notes });
      assert.strictEqual(controller.isChecklistTitleDeferred(), true);
      assert.strictEqual(getTaskNotesTitleDisplayTask(task).notes, "[ ] Test 1");
      card.ownerDocument.dispatchEvent({ type: "click", target: new FakeElement("div") });
      assert.strictEqual(controller.isChecklistTitleDeferred(), false);
      assert.strictEqual(getTaskNotesTitleDisplayTask(task).notes, "[x] Test 1");
      assert.strictEqual(controller.defer(), false);
      card.dispatchEvent({ type: "focusin" });
      assert.strictEqual(controller.defer(), true);
    } finally {
      controller.cleanup();
    }
    assert.strictEqual(card.ownerDocument.listeners.click, undefined);
    assert.strictEqual(card.listeners.focusin, undefined);
    assert.strictEqual(controller.isChecklistTitleDeferred(), false);
  });

  it("returns null when there are no active reminders", () => {
    installDomStubs();
    const result = buildReminderDetailItem({
      task: {
        id: "task-1",
        reminders: [{ remindAt: "2026-02-01T09:00:00Z", dismissedAt: "2026-02-01T08:00:00Z" }]
      },
      buildDetailItemElement,
      reminderIconSvg: "<svg />"
    });
    assert.strictEqual(result, null);
  });

  it("renders reminder labels with unknown times", () => {
    installDomStubs();
    const item = buildReminderDetailItem({
      task: {
        id: "task-2",
        reminders: [
          { remindAt: "", dismissedAt: null },
          { remindAt: "bad", dismissedAt: null }
        ]
      },
      buildDetailItemElement,
      reminderIconSvg: "<svg />"
    });
    assert.ok(item);
    const valueEl = item.children[0];
    const label = valueEl.children.find(
      (child) => child.attributes?.["data-test-skedpal"] === "task-reminders-label"
    );
    assert.strictEqual(label.textContent, "Unknown time");
  });

  it("renders singular reminder labels with formatted times", () => {
    installDomStubs();
    const date = new Date(2026, 1, 1, 9, 0, 49);
    const scheduled = formatCalendarEventTiming(date, new Date(2026, 1, 1, 9, 30, 49));
    const item = buildReminderDetailItem({
      task: {
        id: "task-3",
        reminders: [{ id: "reminder-3", remindAt: date.toISOString(), dismissedAt: null }]
      },
      buildDetailItemElement,
      reminderIconSvg: "<svg />"
    });
    const valueEl = item.children[0];
    assert.strictEqual(item.detailLabel, "Reminders");
    const label = valueEl.children.find(
      (child) => child.attributes?.["data-test-skedpal"] === "task-reminders-label"
    );
    assert.strictEqual(label.textContent, `${scheduled.date} · ${formatEventStartTime(date)}`);
    const editBtn = valueEl.children.find((child) => child.attributes?.["data-test-skedpal"] === "task-reminder-edit");
    assert.strictEqual(editBtn.attributes["aria-label"], "Edit reminder");
    assert.strictEqual(editBtn.attributes["aria-haspopup"], undefined);
    assert.strictEqual(editBtn.dataset.openTaskReminderPicker, "task-3");
    assert.strictEqual(editBtn.dataset.editTaskReminderId, "reminder-3");
    const deleteBtn = valueEl.children.find((child) => child.attributes?.["data-test-skedpal"] === "task-reminder-delete");
    assert.strictEqual(deleteBtn.dataset.deleteTaskReminder, "task-3");
    assert.strictEqual(deleteBtn.dataset.deleteTaskReminderId, "reminder-3");
  });

  it("returns no created helper for missing or invalid dates", () => {
    installDomStubs();

    assert.strictEqual(buildTaskCreatedHelper({}), null);
    assert.strictEqual(buildTaskCreatedHelper({ createdAt: "bad-date" }), null);
  });

  it("renders the edit control without an accept button in task details", () => {
    installDomStubs();
    const item = buildReminderDetailItem({
      task: {
        id: "task-accept",
        reminders: [
          { id: "later", remindAt: "2026-02-03T09:00:00Z", dismissedAt: "" },
          { id: "next", remindAt: "2026-02-02T08:00:00Z", dismissedAt: "" }
        ]
      },
      buildDetailItemElement,
      reminderIconSvg: "<svg />"
    });

    const valueEl = item.children[0];
    const acceptBtn = valueEl.children.find(
      (child) => child.attributes?.["data-test-skedpal"] === "task-reminder-accept"
    );

    assert.strictEqual(acceptBtn, undefined);
    const editBtn = valueEl.children.find(
      (child) => child.attributes?.["data-test-skedpal"] === "task-reminder-edit"
    );
    assert.strictEqual(editBtn.attributes["aria-label"], "Edit reminders");
    assert.strictEqual(editBtn.attributes["aria-haspopup"], "menu");
    assert.strictEqual(editBtn.dataset.taskDetailMenu, "remind");
    assert.strictEqual(editBtn.dataset.taskDetailMenuTaskId, "task-accept");
    assert.strictEqual(item.attributes["data-task-detail-menu-anchor"], "true");
  });

  it("uses a valid reminder date when an older record has an invalid time", () => {
    installDomStubs();
    const item = buildReminderDetailItem({
      task: {
        id: "task-4",
        reminders: [
          { remindAt: "bad", dismissedAt: null },
          { remindAt: "2026-02-01T09:00:00Z", dismissedAt: null }
        ]
      },
      buildDetailItemElement,
      reminderIconSvg: "<svg />"
    });
    const valueEl = item.children[0];
    const label = valueEl.children.find(
      (child) => child.attributes?.["data-test-skedpal"] === "task-reminders-label"
    );
    assert.strictEqual(label.textContent, formatCalendarEventDateTime(new Date("2026-02-01T09:00:00Z")));
  });

  it("shows the editable reminder count beside the field name and the earliest date as its value", () => {
    installDomStubs();
    const item = buildReminderDetailItem({
      task: {
        id: "task-5",
        reminders: [
          { id: "later", remindAt: "2026-02-03T09:00:00Z", dismissedAt: null },
          { id: "next", remindAt: "2026-02-02T08:00:00Z", dismissedAt: null },
          { id: "deadline", remindAt: "2026-02-04T08:00:00Z", source: TASK_DEADLINE_NOTIFICATION_SOURCE },
          { id: "dismissed", remindAt: "2026-02-01T08:00:00Z", dismissedAt: "2026-02-01T09:00:00Z" }
        ]
      },
      buildDetailItemElement,
      reminderIconSvg: "<svg />"
    });
    const valueEl = item.children[0];
    assert.strictEqual(item.detailLabel, "Reminders (2)");
    const label = valueEl.children.find(
      (child) => child.attributes?.["data-test-skedpal"] === "task-reminders-label"
    );
    assert.strictEqual(label.textContent, formatCalendarEventDateTime(new Date("2026-02-02T08:00:00Z")));
  });

  it("renders the notes editor immediately when the task has no notes content", () => {
    installDomStubs();

    const { item } = buildTaskNotesDetails({
      id: "task-notes-empty",
      notes: "   "
    });

    assert.ok(item);
    assert.strictEqual(item.attributes["data-test-skedpal"], "task-notes-details");
    const bodyWrap = item.children[0];
    const editorHolder = bodyWrap.children[0];
    const actions = bodyWrap.children[1];
    assert.strictEqual(bodyWrap.attributes["data-test-skedpal"], "task-notes-section-body");
    assert.strictEqual(editorHolder.attributes["data-test-skedpal"], "task-notes-editorjs");
    assert.strictEqual(editorHolder.dataset.editorState, "ready");
    assert.strictEqual(editorHolder.dataset.notesEmpty, "true");
    assert.strictEqual(actions.attributes["data-test-skedpal"], "task-notes-actions");
    assert.strictEqual(actions.children[0].attributes["data-test-skedpal"], "task-notes-copy");
    assert.strictEqual(actions.children.length, 2);
    const clearNotes = actions.children[1];
    assert.strictEqual(clearNotes.attributes["data-test-skedpal"], "task-notes-clear");
    assert.strictEqual(clearNotes.attributes["aria-label"], "Clear notes");
  });

  it("copies live notes, clears notes, and cleans up note action listeners", async () => {
    installDomStubs();
    const copied = [];
    let clearOptions = null;
    let timer = null;
    let timerCleared = false;
    Object.defineProperty(globalThis, "navigator", {
      value: {
        clipboard: {
          writeText: async (text) => copied.push(text)
        }
      },
      configurable: true
    });
    global.setTimeout = (handler, delay) => {
      timer = { handler, delay };
      return timer;
    };
    global.clearTimeout = (timerRef) => {
      if (timerRef === timer) {
        timerCleared = true;
      }
    };

    const { actions, cleanup } = buildTaskNotesActions({
      task: { id: "task-actions", notes: "<p>Fallback</p>" },
      editorActions: {
        getNotesText: async () => "Live notes",
        clearNotes: async (options) => {
          clearOptions = options;
        }
      }
    });
    const copyButton = actions.children[0];
    const clearButton = actions.children[1];

    await copyButton.dispatchEvent({ type: "click", preventDefault() {}, stopPropagation() {} });
    assert.deepStrictEqual(copied, ["Live notes"]);
    assert.strictEqual(copyButton.attributes["aria-label"], "Copied");
    assert.strictEqual(copyButton.children[0].attributes["data-test-skedpal"], "task-notes-copy-success-icon");

    await copyButton.dispatchEvent({ type: "click", preventDefault() {}, stopPropagation() {} });
    assert.deepStrictEqual(copied, ["Live notes", "Live notes"]);
    assert.strictEqual(timerCleared, true);

    timer.handler();
    assert.strictEqual(copyButton.attributes["aria-label"], "Copy notes");
    assert.strictEqual(copyButton.children[0].attributes["data-test-skedpal"], "task-notes-copy-icon");

    assert.strictEqual(clearOptions, null);
    await clearButton.dispatchEvent({ type: "click", preventDefault() {}, stopPropagation() {} });
    assert.deepStrictEqual(clearOptions, { focus: true });
    cleanup();
    assert.deepStrictEqual(actions.listeners, {});
    assert.deepStrictEqual(copyButton.listeners, {});
    assert.deepStrictEqual(clearButton.listeners, {});
  });

  it("copies saved task notes when live editor text is unavailable", async () => {
    installDomStubs();
    const copied = [];
    Object.defineProperty(globalThis, "navigator", {
      value: {
        clipboard: {
          writeText: async (text) => copied.push(text)
        }
      },
      configurable: true
    });

    const { actions, cleanup } = buildTaskNotesActions({
      task: { id: "task-actions-fallback", notes: "<p>Saved fallback</p>" },
      editorActions: {}
    });
    const copyButton = actions.children[0];

    await copyButton.dispatchEvent({ type: "click", preventDefault() {}, stopPropagation() {} });
    assert.deepStrictEqual(copied, ["Saved fallback"]);
    cleanup();
  });

  it("clears pending copy feedback timers on cleanup", async () => {
    installDomStubs();
    let timer = null;
    let timerCleared = false;
    Object.defineProperty(globalThis, "navigator", {
      value: {
        clipboard: {
          writeText: async () => {}
        }
      },
      configurable: true
    });
    global.setTimeout = (handler, delay) => {
      timer = { handler, delay };
      return timer;
    };
    global.clearTimeout = (timerRef) => {
      if (timerRef === timer) {
        timerCleared = true;
      }
    };

    const { actions, cleanup } = buildTaskNotesActions({
      task: { id: "task-actions-cleanup", notes: "Copy me" },
      editorActions: {}
    });

    await actions.children[0].dispatchEvent({ type: "click", preventDefault() {}, stopPropagation() {} });
    cleanup();
    assert.strictEqual(timerCleared, true);
  });

  it("handles clipboard copy failures without throwing", async () => {
    installDomStubs();
    const originalWarn = console.warn;
    let warned = false;
    Object.defineProperty(globalThis, "navigator", {
      value: {
        clipboard: {
          writeText: async () => {
            throw new Error("blocked");
          }
        }
      },
      configurable: true
    });
    console.warn = () => {
      warned = true;
    };

    try {
      const { actions, cleanup } = buildTaskNotesActions({
        task: { id: "task-copy-failure", notes: "Copy me" },
        editorActions: {}
      });
      await actions.children[0].dispatchEvent({ type: "click", preventDefault() {}, stopPropagation() {} });
      assert.strictEqual(warned, true);
      cleanup();
    } finally {
      console.warn = originalWarn;
    }
  });

  it("falls back to task note draft clearing when editor clear is unavailable", async () => {
    installDomStubs();
    const { actions, cleanup } = buildTaskNotesActions({
      task: null,
      editorActions: {}
    });

    await actions.children[1].dispatchEvent({ type: "click", preventDefault() {}, stopPropagation() {} });
    cleanup();
  });

  it("renders notes details without wiring interactions when disabled", () => {
    installDomStubs();

    const { item } = buildTaskNotesDetails(
      {
        id: "task-notes-static",
        notes: "Line one\nLine two"
      },
      { disableInteractions: true }
    );

    assert.ok(item);
    const bodyWrap = item.children[0];
    const notesBody = bodyWrap.children[0];

    assert.strictEqual(bodyWrap.attributes["data-test-skedpal"], "task-notes-section-body");
    assert.strictEqual(notesBody.attributes["data-test-skedpal"], "task-notes");
    assert.ok(notesBody.innerHTML.includes("Line one"));
  });
});
