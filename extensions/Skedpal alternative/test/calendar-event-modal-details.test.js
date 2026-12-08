import assert from "assert";
import { beforeEach, describe, it } from "mocha";

class FakeElement {
  constructor(tagName = "div") {
    this.tagName = tagName.toUpperCase();
    this.children = [];
    this.dataset = {};
    this.className = "";
    this.textContent = "";
    this.innerHTML = "";
    this.style = {};
    this.attributes = {};
    this.listeners = {};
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
      toggle: (name, enabled) => enabled ? this.classList.add(name) : this.classList.remove(name),
      contains: (name) => this.className.split(" ").includes(name)
    };
  }

  appendChild(child) {
    return this.insertBefore(child, null);
  }

  insertBefore(child, reference) {
    child.remove();
    child.parentElement = this;
    child.parentNode = this;
    const index = reference ? this.children.indexOf(reference) : this.children.length;
    this.children.splice(index, 0, child);
    return child;
  }

  setAttribute(name, value) {
    this.attributes[name] = value;
  }

  hasAttribute(name) { return Object.hasOwn(this.attributes, name); }
  removeAttribute(name) { delete this.attributes[name]; }
  toggleAttribute(name, enabled) {
    if (enabled) {this.setAttribute(name, "");} else {this.removeAttribute(name);}
  }

  remove() {
    if (this.parentElement) {
      this.parentElement.children = this.parentElement.children.filter((child) => child !== this);
      this.parentElement = null;
      this.parentNode = null;
    }
  }

  addEventListener(type, handler) {
    this.listeners[type] = handler;
  }

  removeEventListener(type, handler) {
    if (this.listeners[type] === handler) {
      delete this.listeners[type];
    }
  }
}

function findZoomButton(container, type) {
  const visit = (node) => {
    for (const child of node.children || []) {
      if (child?.dataset?.zoomType && (!type || child.dataset.zoomType === type)) {
        return child;
      }
      const match = visit(child);
      if (match) {
        return match;
      }
    }
    return null;
  };
  return visit(container);
}

function findActionButton(container, type) {
  const visit = (node) => {
    for (const child of node.children || []) {
      if (child?.dataset?.detailActionType && (!type || child.dataset.detailActionType === type)) {
        return child;
      }
      const match = visit(child);
      if (match) {
        return match;
      }
    }
    return null;
  };
  return visit(container);
}

function findClearDateButton(container, field) {
  const visit = (node) => {
    for (const child of node.children || []) {
      if (child?.dataset?.detailDateClearField === field) {
        return child;
      }
      const match = visit(child);
      if (match) {
        return match;
      }
    }
    return null;
  };
  return visit(container);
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

function findRowByLabel(container, labelText) {
  const rows = findByTestId(container, "calendar-event-modal-detail-row");
  return rows.find((row) => row.children?.[0]?.textContent === labelText);
}

function findDirectSection(container, testId) {
  return Array.from(container.children || [])
    .find((child) => child.attributes?.["data-test-skedpal"] === testId);
}

function getSectionTitle(container, testId) {
  return findByTestId(findDirectSection(container, testId), `${testId}-title`)?.[0]?.textContent;
}

function findHierarchyItem(container, labelText) {
  const visit = (node) => {
    for (const child of node.children || []) {
      if (child?.dataset?.hierarchyLabel === labelText) {
        return child;
      }
      const match = visit(child);
      if (match) {
        return match;
      }
    }
    return null;
  };
  return visit(container);
}

describe("calendar event modal details", () => {
  let state = null;
  let renderTaskDetailRows = null;
  let renderExternalDetailRows = null;
  let cleanupCalendarEventModalDetails = null;
  let flushCalendarEventModalDetailNotes = null;

  beforeEach(async () => {
    global.document = {
      createElement: (tagName) => {
        const node = new FakeElement(tagName);
        node.ownerDocument = global.document;
        node.showPopover = () => { node.popoverOpen = true; };
        node.hidePopover = () => { node.popoverOpen = false; };
        return node;
      },
      querySelectorAll: () => [],
      querySelector: () => null,
      getElementById: () => null,
      keydown: null,
      addEventListener(type, handler) { this[type] = handler; },
      removeEventListener(type, handler) { if (this[type] === handler) {this[type] = null;} }
    };

    ({ state } = await import("../src/ui/state/page-state.js"));
    ({
      cleanupCalendarEventModalDetails,
      flushCalendarEventModalDetailNotes,
      renderExternalDetailRows,
      renderTaskDetailRows
    } = await import("../src/ui/calendar-event-modal-details.js"));

    state.settingsCache = {
      sections: [{ id: "section-1", name: "Work" }],
      subsections: { "section-1": [{ id: "sub-1", name: "Planning" }] }
    };
    state.tasksTimeMapsCache = [{ id: "tm-1", name: "Focus", color: "#22c55e" }];
  });

  it("returns early when the container is missing", () => {
    assert.doesNotThrow(() =>
      renderTaskDetailRows(
        { id: "task-1", section: "section-1", subsection: "sub-1" },
        { timeMapId: "tm-1" },
        null,
        () => {}
      )
    );
  });

  it("flushes pending note editors before a modal completion reads the task", async () => {
    await flushCalendarEventModalDetailNotes();
  });

  it("does not invoke zoom when the handler is missing", () => {
    const container = new FakeElement("div");
    renderTaskDetailRows(
      {
        id: "task-1",
        section: "section-1",
        subsection: "sub-1",
        durationMin: 30
      },
      { timeMapId: "tm-1" },
      container,
      null
    );

    const zoomButton = findZoomButton(container, "subsection");
    assert.ok(zoomButton);
    assert.doesNotThrow(() => zoomButton.listeners.click({ currentTarget: zoomButton }));
    assert.strictEqual(findRowByLabel(container, "Priority"), undefined);
  });

  it("groups task details into hierarchy, constraints, and details sections", () => {
    const container = new FakeElement("div");
    renderTaskDetailRows(
      {
        id: "task-1",
        section: "section-1",
        subsection: "sub-1",
        durationMin: 30,
        minBlockMin: 15,
        priority: 4,
        scheduleGroupId: "parents-errands",
        scheduleGroupName: "Parents errands",
        link: "https://example.com",
        notes: "Prep notes"
      },
      { timeMapId: "tm-1" },
      container,
      null
    );

    assert.ok(container.className.includes("calendar-event-modal__details--task"));
    assert.strictEqual(
      getSectionTitle(container, "calendar-event-modal-hierarchy-section"),
      "Hierarchy"
    );
    assert.strictEqual(
      getSectionTitle(container, "calendar-event-modal-constraints-section"),
      "Constraints"
    );
    assert.strictEqual(
      getSectionTitle(container, "calendar-event-modal-extra-section"),
      "Details"
    );
    assert.strictEqual(findHierarchyItem(container, "Section")?.textContent, "Work");
    assert.strictEqual(findHierarchyItem(container, "Subsection")?.textContent, "Planning");
    assert.strictEqual(findRowByLabel(container, "Priority")?.children?.[1]?.textContent, "P2");
    assert.strictEqual(findRowByLabel(container, "Task batch")?.children?.[1]?.textContent, "Parents errands");
    assert.strictEqual(
      findRowByLabel(container, "Task batch")?.children?.[1]?.dataset?.detailActionType,
      "task-batch"
    );
  });

  it("invokes the action handler when clicking the task batch detail", () => {
    const container = new FakeElement("div");
    let action = null;
    renderTaskDetailRows(
      {
        id: "task-1",
        scheduleGroupId: "parents-errands",
        scheduleGroupName: "Parents errands"
      },
      { timeMapId: "tm-1" },
      container,
      (payload) => {
        action = payload;
      }
    );

    const taskBatchButton = findActionButton(container, "task-batch");
    assert.ok(taskBatchButton);
    assert.strictEqual(taskBatchButton.dataset.scheduleGroupId, "parents-errands");
    taskBatchButton.listeners.click({ currentTarget: taskBatchButton });
    assert.deepStrictEqual(action, {
      type: "task-batch",
      timeMapId: "",
      scheduleGroupId: "parents-errands"
    });
  });

  it("renders the repeat schedule for repeating tasks", () => {
    const container = new FakeElement("div");
    renderTaskDetailRows(
      {
        id: "task-1",
        section: "section-1",
        repeat: {
          type: "custom",
          unit: "week",
          interval: 2,
          weeklyDays: [1, 3],
          weeklyMode: "all"
        }
      },
      { timeMapId: "tm-1" },
      container,
      null
    );

    const repeatRow = findRowByLabel(container, "Repeat");
    assert.ok(repeatRow);
    assert.strictEqual(repeatRow.children?.[1]?.textContent, "Every 2 weeks, on Mon, Wed");
  });

  it("renders duration and min block rows for tasks", () => {
    const container = new FakeElement("div");
    renderTaskDetailRows(
      { id: "task-1", durationMin: 45, minBlockMin: 15 },
      { timeMapId: "tm-1" },
      container,
      null
    );

    const durationRow = findRowByLabel(container, "Duration");
    const minBlockRow = findRowByLabel(container, "Min block");
    assert.strictEqual(durationRow?.children?.[1]?.textContent, "45 min");
    assert.strictEqual(minBlockRow?.children?.[1]?.textContent, "15 min");
  });

  it("renders the TimeMap detail as an edit action", () => {
    const container = new FakeElement("div");
    let action = null;
    renderTaskDetailRows(
      { id: "task-1", durationMin: 45 },
      { timeMapId: "tm-1" },
      container,
      (payload) => {
        action = payload;
      }
    );

    const timeMapRow = findRowByLabel(container, "TimeMap");
    const timeMapButton = findActionButton(container, "timemap");
    assert.ok(timeMapButton);
    assert.strictEqual(timeMapRow?.children?.[1], timeMapButton);
    assert.strictEqual(timeMapButton.textContent, "Focus");
    assert.strictEqual(timeMapButton.dataset.timeMapId, "tm-1");
    let prevented = false;
    let stopped = false;
    timeMapButton.listeners.click({
      currentTarget: timeMapButton,
      preventDefault: () => { prevented = true; },
      stopPropagation: () => { stopped = true; }
    });
    assert.strictEqual(prevented, true);
    assert.strictEqual(stopped, true);
    assert.deepStrictEqual(action, { type: "timemap", timeMapId: "tm-1" });
  });

  it("marks overridden TimeMaps in the calendar task details", () => {
    const container = new FakeElement("div");
    renderTaskDetailRows(
      {
        id: "task-1",
        durationMin: 45,
        timeMapOverrides: {
          "tm-1": { rules: [{ day: 5, startTime: "13:00", endTime: "15:00" }] }
        }
      },
      { timeMapId: "tm-1" },
      container,
      null
    );

    const timeMapButton = findActionButton(container, "timemap");
    assert.ok(timeMapButton);
    assert.strictEqual(timeMapButton.textContent, "Focus");
    assert.strictEqual(timeMapButton.title, "Edit TimeMap override");
    assert.ok(findByTestId(timeMapButton, "calendar-event-modified-timemap-icon")?.[0]);
  });

  it("ignores malformed TimeMap detail actions", () => {
    const container = new FakeElement("div");
    let action = null;
    renderTaskDetailRows(
      { id: "task-1", durationMin: 45 },
      { timeMapId: "tm-1" },
      container,
      (payload) => {
        action = payload;
      }
    );

    const timeMapButton = findActionButton(container, "timemap");
    assert.ok(timeMapButton);
    assert.doesNotThrow(() => timeMapButton.listeners.click({}));
    assert.strictEqual(action, null);

    const actionType = timeMapButton.dataset.detailActionType;
    timeMapButton.dataset.detailActionType = "";
    timeMapButton.listeners.click({ currentTarget: timeMapButton });
    assert.strictEqual(action, null);

    timeMapButton.dataset.detailActionType = actionType;
    delete timeMapButton.dataset.timeMapId;
    timeMapButton.listeners.click({ currentTarget: timeMapButton });
    assert.deepStrictEqual(action, { type: "timemap", timeMapId: "" });
  });

  it("does not invoke TimeMap detail actions when the handler is missing", () => {
    const container = new FakeElement("div");
    renderTaskDetailRows(
      { id: "task-1", durationMin: 45 },
      { timeMapId: "tm-1" },
      container,
      null
    );

    const timeMapButton = findActionButton(container, "timemap");
    assert.ok(timeMapButton);
    assert.doesNotThrow(() => timeMapButton.listeners.click({ currentTarget: timeMapButton }));
  });

  it("renders task notes with shared editor actions", async () => {
    let copiedText = "";
    let resetTimer = null;
    const originalNavigator = globalThis.navigator;
    const originalSetTimeout = globalThis.setTimeout;
    const originalClearTimeout = globalThis.clearTimeout;
    Object.defineProperty(globalThis, "navigator", {
      configurable: true,
      value: {
        clipboard: {
          writeText: async (text) => {
            copiedText = text;
          }
        }
      }
    });
    globalThis.setTimeout = (handler, delay) => {
      resetTimer = { handler, delay };
      return resetTimer;
    };
    globalThis.clearTimeout = (timer) => {
      if (timer === resetTimer) {
        resetTimer = null;
      }
    };
    const container = new FakeElement("div");

    try {
      renderTaskDetailRows(
        {
          id: "task-1",
          notes: "<p>First line<br>Second line</p><ul><li>Checklist</li></ul>"
        },
        { timeMapId: "tm-1" },
        container,
        null
      );

      const notesRow = findRowByLabel(container, "Notes");
      const copyButton = findByTestId(notesRow, "task-notes-copy")?.[0];
      const clearButton = findByTestId(notesRow, "task-notes-clear")?.[0];
      const expandButton = findByTestId(notesRow, "calendar-event-modal-notes-expand")?.[0];
      const editorHolder = findByTestId(notesRow, "task-notes-editorjs")?.[0];
      assert.ok(notesRow);
      assert.ok(copyButton);
      assert.ok(clearButton);
      assert.ok(editorHolder);
      assert.deepStrictEqual(expandButton.parentElement.children.slice(-3), [copyButton, clearButton, expandButton]);
      assert.strictEqual(expandButton.attributes["aria-expanded"], "false");
      const expandIcon = expandButton.children[0].innerHTML;
      let focused = false;
      expandButton.click = expandButton.listeners.click;
      expandButton.focus = () => { focused = true; };
      expandButton.listeners.click();
      assert.strictEqual(expandButton.attributes["aria-expanded"], "true");
      assert.strictEqual(expandButton.attributes["aria-label"], "Restore notes");
      assert.notStrictEqual(expandButton.children[0].innerHTML, expandIcon);
      assert.strictEqual(findByTestId(notesRow, "task-notes-editorjs")[0], editorHolder);
      const [dialog] = findByTestId(notesRow, "notes-focus-dialog");
      assert.strictEqual(dialog.hidden, false);
      assert.strictEqual(editorHolder.parentElement.parentElement, dialog);
      assert.ok(findByTestId(notesRow, "notes-focus-header")[0]);
      focused = false;
      global.document.keydown({ key: "Escape", preventDefault() {}, stopPropagation() {} });
      assert.strictEqual(focused, true);
      assert.strictEqual(dialog.hidden, true);
      assert.strictEqual(findByTestId(notesRow, "notes-focus-dialog").length, 0);
      assert.strictEqual(global.document.keydown, null);
      assert.strictEqual(expandButton.attributes["aria-expanded"], "false");
      assert.strictEqual(expandButton.children[0].innerHTML, expandIcon);
      assert.strictEqual(findByTestId(notesRow, "calendar-event-modal-copy-notes")?.[0], undefined);
      assert.strictEqual(findByTestId(notesRow, "calendar-event-modal-edit-notes")?.[0], undefined);
      assert.ok(
        notesRow.children?.[1]?.className.includes("calendar-event-modal__detail-value--notes-editor")
      );
      assert.strictEqual(notesRow.children?.[1]?.dataset?.notesEditing, "true");

      await copyButton.listeners.click({ preventDefault() {}, stopPropagation() {} });

      assert.strictEqual(copiedText, "First line\nSecond line\nChecklist");
      assert.strictEqual(copyButton.attributes["aria-label"], "Copied");
      assert.strictEqual(copyButton.attributes["data-skedpal-tooltip"], "Copied");
      assert.ok(copyButton.classList.contains("task-notes-section__action--copied"));
      assert.strictEqual(copyButton.children?.[0]?.attributes?.["data-test-skedpal"], "task-notes-copy-success-icon");
      assert.strictEqual(resetTimer?.delay, 1200);

      resetTimer.handler();

      assert.strictEqual(copyButton.attributes["aria-label"], "Copy notes");
      assert.strictEqual(copyButton.attributes["data-skedpal-tooltip"], "Copy notes");
      assert.strictEqual(copyButton.classList.contains("task-notes-section__action--copied"), false);
      assert.strictEqual(copyButton.children?.[0]?.attributes?.["data-test-skedpal"], "task-notes-copy-icon");
      cleanupCalendarEventModalDetails();
      assert.strictEqual(copyButton.listeners.click, undefined);
      assert.strictEqual(clearButton.listeners.click, undefined);
    } finally {
      globalThis.setTimeout = originalSetTimeout;
      globalThis.clearTimeout = originalClearTimeout;
      Object.defineProperty(globalThis, "navigator", {
        configurable: true,
        value: originalNavigator
      });
    }
  });

  it("preserves the modal scroll position when EditorJS notes controls add a block", () => {
    const originalRaf = globalThis.requestAnimationFrame;
    const originalCancelRaf = globalThis.cancelAnimationFrame;
    const frames = [];
    const canceledFrames = new Set();
    globalThis.requestAnimationFrame = (handler) => {
      const frameId = frames.length;
      frames.push(handler);
      return frameId;
    };
    globalThis.cancelAnimationFrame = (frameId) => {
      canceledFrames.add(frameId);
    };
    const modalBody = new FakeElement("div");
    modalBody.className = "calendar-event-modal__body";
    modalBody.scrollTop = 120;
    const container = new FakeElement("div");
    modalBody.appendChild(container);

    try {
      renderTaskDetailRows(
        {
          id: "task-1",
          notes: "Testing task"
        },
        { timeMapId: "tm-1" },
        container,
        null
      );

      const notesRow = findRowByLabel(container, "Notes");
      const notesValue = notesRow.children?.[1];
      const editorHolder = findByTestId(notesRow, "task-notes-editorjs")?.[0];
      const addButton = new FakeElement("button");
      addButton.className = "ce-toolbar__plus";
      editorHolder.appendChild(addButton);

      notesValue.listeners.click({ target: addButton });
      modalBody.scrollTop = 360;
      frames[0]();

      assert.strictEqual(modalBody.scrollTop, 120);

      modalBody.scrollTop = 420;
      frames[1]();

      assert.strictEqual(modalBody.scrollTop, 120);

      cleanupCalendarEventModalDetails();

      assert.strictEqual(notesValue.listeners.pointerdown, undefined);
      assert.strictEqual(notesValue.listeners.mousedown, undefined);
      assert.strictEqual(notesValue.listeners.click, undefined);
    } finally {
      globalThis.requestAnimationFrame = originalRaf;
      globalThis.cancelAnimationFrame = originalCancelRaf;
    }
  });

  it("renders the task notes editor without a label edit button", () => {
    const container = new FakeElement("div");
    let action = null;
    const task = {
      id: "task-1",
      notes: "Prep notes"
    };
    renderTaskDetailRows(
      task,
      { timeMapId: "tm-1" },
      container,
      (payload) => {
        action = payload;
      }
    );

    const notesRow = findRowByLabel(container, "Notes");
    const editorHolder = findByTestId(notesRow, "task-notes-editorjs")?.[0];
    assert.strictEqual(action, null);
    assert.ok(editorHolder);
    assert.strictEqual(findByTestId(notesRow, "calendar-event-modal-edit-notes")?.[0], undefined);
    assert.ok(notesRow.children?.[1]?.className.includes("calendar-event-modal__detail-value--notes-editor"));
    assert.strictEqual(notesRow.children?.[1]?.dataset?.notesEditing, "true");
  });

  it("renders an editable empty notes row with the shared editor holder", () => {
    const container = new FakeElement("div");
    const task = {
      id: "task-empty-notes",
      notes: ""
    };
    renderTaskDetailRows(
      task,
      { timeMapId: "tm-1" },
      container,
      () => {
        throw new Error("unexpected detail action");
      }
    );

    const notesRow = findRowByLabel(container, "Notes");
    assert.ok(notesRow);
    const editorHolder = findByTestId(notesRow, "task-notes-editorjs")?.[0];
    assert.ok(editorHolder);
    assert.ok(editorHolder.className.includes("task-notes-editorjs"));
    assert.ok(editorHolder.className.includes("calendar-event-modal__notes-editor"));
    assert.ok(findByTestId(notesRow, "task-notes-copy")?.[0]);
    assert.ok(findByTestId(notesRow, "task-notes-clear")?.[0]);
    assert.strictEqual(findByTestId(notesRow, "calendar-event-modal-copy-notes")?.[0], undefined);
    assert.strictEqual(findByTestId(notesRow, "calendar-event-modal-edit-notes")?.[0], undefined);
    assert.strictEqual(editorHolder.dataset.notesEmpty, "true");
    assert.strictEqual(editorHolder.dataset.editorState, "ready");
  });

  it("renders static notes when the task id is missing", () => {
    const container = new FakeElement("div");
    renderTaskDetailRows(
      {
        id: "",
        notes: "Prep notes"
      },
      { timeMapId: "tm-1" },
      container,
      () => {
        throw new Error("unexpected detail action");
      }
    );

    const notesRow = findRowByLabel(container, "Notes");
    assert.strictEqual(notesRow.children?.[1]?.textContent, "Prep notes");
    assert.strictEqual(findByTestId(notesRow, "task-notes-editorjs")?.[0], undefined);
    assert.strictEqual(findByTestId(notesRow, "task-notes-copy")?.[0], undefined);
    assert.strictEqual(findByTestId(notesRow, "task-notes-clear")?.[0], undefined);
    assert.strictEqual(notesRow.children?.[1]?.dataset?.notesEditing, undefined);
  });

  it("renders each link from the matching TimeMap range in modal details", () => {
    const container = new FakeElement("div");
    renderTaskDetailRows(
      {
        id: "task-1",
        link: "https://default.example",
        timeMapOverrides: {
          "tm-1": { rules: [{ day: 1, startTime: "09:00", endTime: "10:00",
            linkOverride: "https://first.example\nhttps://second.example/spec" }] }
        }
      },
      { timeMapId: "tm-1", start: new Date(2026, 0, 5, 9, 15) },
      container,
      null
    );

    const linksRow = findRowByLabel(container, "Links");
    assert.deepStrictEqual(findByTestId(linksRow, "calendar-event-modal-task-links")[0]?.children.map((link) => link.href), [
      "https://first.example", "https://second.example/spec"
    ]);
  });

  it("renders scheduled range notes and keeps the task checklist editable", () => {
    const container = new FakeElement("div");
    const task = {
      id: "task-1",
      notes: "<ul><li>[ ] Task checklist item</li></ul>",
      timeMapOverrides: {
        "tm-1": { rules: [{ day: 1, startTime: "09:00", endTime: "10:00",
          notesOverride: "<p>Bring <strong>notes</strong></p>" }] }
      }
    };
    renderTaskDetailRows(task, { timeMapId: "tm-1", start: new Date(2026, 0, 5, 9, 15) }, container, null);

    const notesRow = findRowByLabel(container, "Notes");
    const notes = findByTestId(notesRow, "calendar-event-modal-range-notes")[0];
    assert.strictEqual(notes.innerHTML, "<p>Bring <strong>notes</strong></p>");
    assert.strictEqual(findByTestId(notesRow, "task-notes-editorjs").length, 0);
    const checklist = findRowByLabel(container, "Task checklist");
    assert.ok(findByTestId(checklist, "task-notes-editorjs")[0]);

    renderTaskDetailRows(task, { timeMapId: "tm-1", start: new Date(2026, 0, 5, 10) }, container, null);
    assert.ok(findByTestId(findRowByLabel(container, "Notes"), "task-notes-editorjs")[0]);
    assert.ok(!findRowByLabel(container, "Task checklist"));
  });

  it("renders clear buttons for task start and due dates", () => {
    const container = new FakeElement("div");
    renderTaskDetailRows(
      {
        id: "task-1",
        deadline: "2026-05-04T07:00:00.000Z",
        startFrom: "2026-05-02T07:00:00.000Z"
      },
      { timeMapId: "tm-1" },
      container,
      null
    );

    const dueClear = findClearDateButton(container, "deadline");
    const startClear = findClearDateButton(container, "startFrom");
    assert.ok(dueClear);
    assert.ok(startClear);
    assert.strictEqual(dueClear.dataset.detailDateClearTaskId, "task-1");
    assert.strictEqual(startClear.dataset.detailDateClearTaskId, "task-1");
    assert.strictEqual(dueClear.attributes["aria-label"], "Delete deadline");
    assert.strictEqual(startClear.attributes["aria-label"], "Delete start date");
    assert.strictEqual(
      findByTestId(container, "calendar-event-modal-clear-deadline")?.[0],
      dueClear
    );
    assert.strictEqual(
      findByTestId(container, "calendar-event-modal-clear-start-from")?.[0],
      startClear
    );
  });

  it("invokes the detail action handler when clearing task dates", () => {
    const container = new FakeElement("div");
    let action = null;
    renderTaskDetailRows(
      {
        id: "task-1",
        deadline: "2026-05-04T07:00:00.000Z",
        startFrom: "2026-05-02T07:00:00.000Z"
      },
      { timeMapId: "tm-1" },
      container,
      (payload) => {
        action = payload;
      }
    );

    const startClear = findClearDateButton(container, "startFrom");
    assert.ok(startClear);
    startClear.listeners.click({
      currentTarget: startClear,
      preventDefault() {},
      stopPropagation() {}
    });

    assert.deepStrictEqual(action, {
      type: "clear-date",
      field: "startFrom",
      taskId: "task-1"
    });
  });

  it("renders titled task links in modal details", () => {
    const container = new FakeElement("div");
    renderTaskDetailRows(
      {
        id: "task-1",
        link: "[Release Notes](https://release.example/notes)"
      },
      { timeMapId: "tm-1" },
      container,
      null
    );

    const linkRow = findRowByLabel(container, "Link");
    const linkValue = findByTestId(linkRow, "calendar-event-modal-task-links")[0]?.children[0];
    assert.ok(linkValue);
    assert.strictEqual(linkValue.href, "https://release.example/notes");
    assert.strictEqual(linkValue.textContent, "Release Notes");
    assert.strictEqual(linkValue.title, undefined);
    assert.strictEqual(linkValue.attributes["data-skedpal-tooltip"], "https://release.example/notes");
  });

  it("renders the top-most parent task for nested subtasks", () => {
    const container = new FakeElement("div");
    state.tasksCache = [
      { id: "root-task", title: "Prepare release", section: "section-1", subsection: "sub-1" },
      {
        id: "parent-task",
        title: "Verification",
        section: "section-1",
        subsection: "sub-1",
        subtaskParentId: "root-task"
      },
      {
        id: "child-task",
        title: "Wdio tests",
        section: "section-1",
        subsection: "sub-1",
        subtaskParentId: "parent-task"
      }
    ];

    renderTaskDetailRows(
      state.tasksCache[2],
      { timeMapId: "tm-1" },
      container,
      null
    );

    const parentButton = findHierarchyItem(container, "Parent task");
    assert.ok(parentButton);
    assert.strictEqual(
      container.children[0]?.attributes?.["data-test-skedpal"],
      "calendar-event-modal-hierarchy-section"
    );
    assert.strictEqual(parentButton.textContent, "Prepare release");
    assert.strictEqual(parentButton.tagName, "BUTTON");
    assert.strictEqual(parentButton.dataset.zoomType, "task");
    assert.strictEqual(parentButton.dataset.zoomTaskId, "root-task");
  });

  it("invokes the zoom handler with the root parent task payload", () => {
    const container = new FakeElement("div");
    let zoomed = null;
    state.tasksCache = [
      { id: "root-task", title: "Prepare release" },
      { id: "child-task", title: "Wdio tests", subtaskParentId: "root-task" }
    ];

    renderTaskDetailRows(
      state.tasksCache[1],
      { timeMapId: "tm-1" },
      container,
      (payload) => {
        zoomed = payload;
      }
    );

    const parentButton = findHierarchyItem(container, "Parent task");
    parentButton.listeners.click({ currentTarget: parentButton });
    assert.deepStrictEqual(zoomed, {
      type: "task",
      taskId: "root-task",
      sectionId: "",
      subsectionId: ""
    });
  });

  it("renders the repeat count row for streak-enabled repeating tasks", () => {
    const container = new FakeElement("div");
    const now = new Date();
    const yesterday = new Date(now);
    yesterday.setDate(yesterday.getDate() - 1);
    renderTaskDetailRows(
      {
        id: "task-1",
        repeat: { type: "custom", unit: "day", interval: 1, dayMode: "completion" },
        streakEnabled: true,
        completedOccurrences: [yesterday.toISOString(), now.toISOString()]
      },
      { timeMapId: "tm-1" },
      container,
      null
    );

    const streakRow = findRowByLabel(container, "Streak");
    assert.ok(streakRow);
    assert.ok(streakRow.children?.[1]?.textContent.includes("Current 2"));
    assert.ok(streakRow.children?.[1]?.textContent.includes("Best 2"));
  });

  it("renders a last-chance streak label when the open cycle is nearly due", () => {
    const originalNow = Date.now;
    const now = new Date("2026-04-13T22:30:00");
    Date.now = () => now.getTime();

    try {
      const container = new FakeElement("div");
      const yesterday = new Date(now);
      yesterday.setDate(yesterday.getDate() - 1);
      renderTaskDetailRows(
        {
          id: "task-1",
          repeat: { type: "custom", unit: "day", interval: 1, dayMode: "completion" },
          streakEnabled: true,
          completedOccurrences: [yesterday.toISOString()]
        },
        { timeMapId: "tm-1" },
        container,
        null
      );

      const streakRow = findRowByLabel(container, "Streak");
      assert.ok(streakRow);
      assert.ok(streakRow.children?.[1]?.textContent.includes("Last chance"));
    } finally {
      Date.now = originalNow;
    }
  });

  it("renders an at-risk streak label before the last-chance window", () => {
    const originalNow = Date.now;
    const now = new Date("2026-04-13T18:30:00");
    Date.now = () => now.getTime();

    try {
      const container = new FakeElement("div");
      const yesterday = new Date(now);
      yesterday.setDate(yesterday.getDate() - 1);
      renderTaskDetailRows(
        {
          id: "task-1",
          repeat: { type: "custom", unit: "day", interval: 1, dayMode: "completion" },
          streakEnabled: true,
          completedOccurrences: [yesterday.toISOString()]
        },
        { timeMapId: "tm-1" },
        container,
        null
      );

      const streakRow = findRowByLabel(container, "Streak");
      assert.ok(streakRow);
      assert.ok(streakRow.children?.[1]?.textContent.includes("At risk"));
    } finally {
      Date.now = originalNow;
    }
  });

  it("renders a reset streak label when the streak is broken", () => {
    const originalNow = Date.now;
    const now = new Date("2026-04-13T12:00:00");
    Date.now = () => now.getTime();

    try {
      const container = new FakeElement("div");
      const twoDaysAgo = new Date(now);
      twoDaysAgo.setDate(twoDaysAgo.getDate() - 2);
      renderTaskDetailRows(
        {
          id: "task-1",
          repeat: { type: "custom", unit: "day", interval: 1, dayMode: "completion" },
          streakEnabled: true,
          completedOccurrences: [twoDaysAgo.toISOString()]
        },
        { timeMapId: "tm-1" },
        container,
        null
      );

      const streakRow = findRowByLabel(container, "Streak");
      assert.ok(streakRow);
      assert.ok(streakRow.children?.[1]?.textContent.includes("Reset"));
    } finally {
      Date.now = originalNow;
    }
  });

  it("omits the repeat count row when repeat tracking is disabled", () => {
    const container = new FakeElement("div");
    const now = new Date();
    const yesterday = new Date(now);
    yesterday.setDate(yesterday.getDate() - 1);
    renderTaskDetailRows(
      {
        id: "task-1",
        repeat: { type: "custom", unit: "day", interval: 1, dayMode: "completion" },
        streakEnabled: false,
        completedOccurrences: [yesterday.toISOString(), now.toISOString()]
      },
      { timeMapId: "tm-1" },
      container,
      null
    );

    const streakRow = findRowByLabel(container, "Streak");
    assert.strictEqual(streakRow, undefined);
  });

  it("cleans up zoom listeners and renders external rows without links", () => {
    const container = new FakeElement("div");
    renderTaskDetailRows(
      {
        id: "task-1",
        section: "section-1",
        subsection: "sub-1",
        priority: 2,
        durationMin: 30
      },
      { timeMapId: "tm-1" },
      container,
      () => {}
    );

    const zoomButton = findZoomButton(container, "subsection");
    const timeMapButton = findActionButton(container, "timemap");
    const notesCopyButton = findByTestId(container, "task-notes-copy")?.[0];
    const notesClearButton = findByTestId(container, "task-notes-clear")?.[0];
    const startClearButton = findClearDateButton(container, "startFrom");
    assert.ok(zoomButton?.listeners?.click);
    assert.ok(timeMapButton?.listeners?.click);
    assert.ok(notesCopyButton?.listeners?.click);
    assert.ok(notesClearButton?.listeners?.click);
    assert.strictEqual(startClearButton, null);
    cleanupCalendarEventModalDetails();
    assert.strictEqual(zoomButton.listeners.click, undefined);
    assert.strictEqual(timeMapButton.listeners.click, undefined);
    assert.strictEqual(notesCopyButton.listeners.click, undefined);
    assert.strictEqual(notesClearButton.listeners.click, undefined);

    const externalContainer = new FakeElement("div");
    renderExternalDetailRows(
      {
        id: "event-1",
        calendarId: "cal-1",
        link: ""
      },
      externalContainer
    );
    const hasAnchors = externalContainer.children.some((row) =>
      row.children.some((child) => child.tagName === "A")
    );
    assert.strictEqual(hasAnchors, false);
  });

  it("renders a labelled Google Calendar link without a URL tooltip", () => {
    const container = new FakeElement("div");
    const fullLink =
      "https://www.google.com/calendar/event?eid=cWh2OGNpYXV4cmFyZTB1cWFlNHN2NmdyNWs";

    renderExternalDetailRows(
      {
        id: "event-1",
        calendarId: "cal-1",
        link: fullLink
      },
      container
    );

    const linkRow = findRowByLabel(container, "Link");
    const linkValue = linkRow?.children?.[1];
    assert.ok(linkValue);
    assert.strictEqual(linkValue.tagName, "A");
    assert.strictEqual(linkValue.href, fullLink);
    assert.strictEqual(linkValue.textContent, "Open in Google Calendar");
    assert.strictEqual(linkValue.attributes["aria-label"], "Open in Google Calendar");
    assert.strictEqual(linkValue.title, undefined);
    assert.strictEqual(linkValue.attributes["data-skedpal-tooltip"], undefined);
    assert.strictEqual(linkValue.attributes["data-skedpal-tooltip-ignore"], "true");
  });

  it("renders separate meeting and calendar links for external events when both exist", () => {
    const container = new FakeElement("div");
    const meetingLink = "https://cisco.webex.com/cisco/j.php?MTID=meeting123";
    const calendarLink = "https://calendar.google.com/calendar/event?eid=external123";

    renderExternalDetailRows(
      {
        id: "event-1",
        calendarId: "cal-1",
        title: `[Cisco] Review ${meetingLink} #UID:abc123`,
        link: calendarLink
      },
      container
    );

    const meetingRow = findRowByLabel(container, "Meeting");
    const calendarRow = findRowByLabel(container, "Calendar Link");
    const eventIdRow = findRowByLabel(container, "Event ID");
    assert.ok(meetingRow);
    assert.ok(calendarRow);
    assert.strictEqual(eventIdRow, undefined);
    assert.strictEqual(meetingRow.children?.[1]?.href, meetingLink);
    assert.strictEqual(meetingRow.children?.[1]?.textContent, "cisco.webex.com/cisco/j.php");
    assert.strictEqual(calendarRow.children?.[1]?.href, calendarLink);
    assert.strictEqual(calendarRow.children?.[1]?.textContent, "Open in Google Calendar");
  });

  it("shows source details and promotes Gmail and Calendar links out of the description", () => {
    const container = new FakeElement("div");
    const calendarLink = "https://calendar.google.com/calendar/event?eid=flight";
    const gmailLink = "https://mail.google.com/mail?extsrc=cal&plid=123";
    renderExternalDetailRows({
      calendarId: "personal",
      colorHex: "#88dd44",
      location: "San Jose SJC",
      organizer: { displayName: "Trip planner", email: "planner@example.com" },
      attendees: [
        { email: "planner@example.com", organizer: true },
        { displayName: "Traveler", email: "traveler@example.com" }
      ],
      link: calendarLink,
      description: "Flight details https://g.co/calendar\n\nCreated from Gmail.\n" + gmailLink
    }, container);

    assert.strictEqual(findRowByLabel(container, "Location").children[1].textContent, "San Jose SJC");
    assert.strictEqual(findRowByLabel(container, "Organizer").children[1].textContent, "Trip planner");
    assert.strictEqual(findRowByLabel(container, "Guests").children[1].textContent, "Traveler");
    assert.match(findRowByLabel(container, "Description").children[1].textContent, /^Flight details\n+Created from Gmail\.$/);
    const rows = container.children[0].children[0].children;
    const links = rows.map((row) => row.children[1]).filter((value) => value.tagName === "A");
    assert.deepStrictEqual(links.map((link) => [link.textContent, link.href]), [
      ["Open in Google Calendar", calendarLink],
      ["Open in Gmail", gmailLink]
    ]);
    assert.ok(links.every((link) => link.attributes["data-skedpal-tooltip-ignore"] === "true"));
    assert.strictEqual(rows.at(-1).children[0].textContent, "Calendar");
    assert.strictEqual(rows.at(-1).children[2].style.backgroundColor, "#88dd44");
  });

  it("shows the external event's availability in the details popup", () => {
    const container = new FakeElement("div");
    renderExternalDetailRows({ calendarId: "personal", isBlocking: false }, container);
    assert.strictEqual(findRowByLabel(container, "Availability").children[1].textContent, "Free");

    renderExternalDetailRows({ calendarId: "personal", isBlocking: true }, container);
    assert.strictEqual(findRowByLabel(container, "Availability").children[1].textContent, "Busy");

    renderExternalDetailRows({ calendarId: "personal" }, container);
    assert.strictEqual(findRowByLabel(container, "Availability").children[1].textContent, "Busy");
  });

  it("renders meeting links from external event descriptions", () => {
    const container = new FakeElement("div");
    const meetingLink = "https://zoom.us/j/123456";
    const calendarLink = "https://calendar.google.com/calendar/event?eid=external123";

    renderExternalDetailRows(
      {
        id: "event-1",
        calendarId: "cal-1",
        title: "Planning sync",
        description: `Notes\n\nVideo link: ${meetingLink}`,
        link: calendarLink
      },
      container
    );

    const meetingRow = findRowByLabel(container, "Meeting");
    const calendarRow = findRowByLabel(container, "Calendar Link");
    assert.strictEqual(meetingRow.children?.[1]?.href, meetingLink);
    assert.strictEqual(calendarRow.children?.[1]?.href, calendarLink);
  });

  it("renders external event descriptions as multiline plain text", () => {
    const container = new FakeElement("div");

    renderExternalDetailRows(
      {
        id: "event-1",
        calendarId: "cal-1",
        title: "Sofi Interview",
        description:
          "<p>Date/Time: May 11, 2026 11:00am-12:00pm PDT -Coding - React</p>" +
          "<p>Interviewers: Benoit Chevalier; Principal Web Platform Engineer</p>",
        link: "https://calendar.google.com/calendar/event?eid=external123"
      },
      container
    );

    const descriptionRow = findRowByLabel(container, "Description");
    assert.ok(descriptionRow);
    assert.strictEqual(
      descriptionRow.children?.[1]?.textContent,
      "Date/Time: May 11, 2026 11:00am-12:00pm PDT -Coding - React\nInterviewers: Benoit Chevalier; Principal Web Platform Engineer"
    );
    assert.ok(
      descriptionRow.children?.[0]?.className.includes("calendar-event-modal__detail-label--multiline")
    );
    assert.ok(
      descriptionRow.children?.[1]?.className.includes("calendar-event-modal__detail-value--multiline")
    );
  });

  it("keeps separate external links when the calendar link is not URL-shaped", () => {
    const container = new FakeElement("div");
    const meetingLink = "https://zoom.us/j/123456";
    const calendarLink = "not a url";

    renderExternalDetailRows(
      {
        id: "event-1",
        calendarId: "cal-1",
        title: "Planning sync",
        description: `Video link: ${meetingLink}`,
        link: calendarLink
      },
      container
    );

    assert.strictEqual(findRowByLabel(container, "Meeting")?.children?.[1]?.href, meetingLink);
    assert.strictEqual(findRowByLabel(container, "Calendar Link")?.children?.[1]?.href, calendarLink);
  });

  it("deduplicates external links when the title link matches the calendar link", () => {
    const container = new FakeElement("div");
    const sharedLink = "https://calendar.google.com/calendar/event?eid=shared123";

    renderExternalDetailRows(
      {
        id: "event-1",
        calendarId: "cal-1",
        title: `Calendar event ${sharedLink}`,
        link: sharedLink
      },
      container
    );

    assert.ok(findRowByLabel(container, "Link"));
    assert.strictEqual(findRowByLabel(container, "Meeting"), undefined);
    assert.strictEqual(findRowByLabel(container, "Calendar Link"), undefined);
  });

  it("uses only the hostname when a link has no meaningful path", () => {
    const container = new FakeElement("div");
    const fullLink = "https://example.com?source=calendar";

    renderExternalDetailRows(
      {
        id: "event-1",
        calendarId: "cal-1",
        link: fullLink
      },
      container
    );

    const linkRow = findRowByLabel(container, "Link");
    const linkValue = linkRow?.children?.[1];
    assert.ok(linkValue);
    assert.strictEqual(linkValue.textContent, "example.com");
    assert.strictEqual(linkValue.title, undefined);
    assert.strictEqual(linkValue.attributes["data-skedpal-tooltip"], fullLink);
  });

  it("falls back to a compact truncated label for invalid links", () => {
    const container = new FakeElement("div");
    const invalidLink = "not-a-valid-link-value-that-should-still-render-compactly-in-the-modal";

    renderTaskDetailRows(
      {
        id: "task-1",
        section: "section-1",
        link: invalidLink
      },
      { timeMapId: "tm-1" },
      container,
      null
    );

    const linkRow = findRowByLabel(container, "Link");
    const linkValue = findByTestId(linkRow, "calendar-event-modal-task-links")[0]?.children[0];
    assert.ok(linkValue);
    assert.strictEqual(linkValue.tagName, "A");
    assert.strictEqual(linkValue.href, invalidLink);
    assert.ok(linkValue.textContent.length <= 36);
    assert.ok(linkValue.textContent.includes("..."));
    assert.ok(linkValue.textContent.startsWith("not-a-valid-link"));
    assert.ok(linkValue.textContent.endsWith("the-modal"));
    assert.strictEqual(linkValue.title, undefined);
    assert.strictEqual(linkValue.attributes["data-skedpal-tooltip"], invalidLink);
  });

  it("omits empty external metadata rows and keeps the compact link row", () => {
    const container = new FakeElement("div");
    renderExternalDetailRows(
      {
        id: "",
        calendarId: "",
        link: "https://example.com"
      },
      container
    );

    assert.strictEqual(container.children.length, 1);
    assert.strictEqual(getSectionTitle(container, "calendar-event-modal-external-section"), undefined);
    const linkRow = findRowByLabel(container, "Link");
    assert.strictEqual(linkRow?.children?.[1]?.textContent, "example.com");
  });

  it("invokes the zoom handler with section metadata", () => {
    const container = new FakeElement("div");
    let zoomed = null;
    renderTaskDetailRows(
      {
        id: "task-1",
        section: "section-1",
        subsection: "sub-1"
      },
      { timeMapId: "tm-1" },
      container,
      (payload) => {
        zoomed = payload;
      }
    );

    const zoomButton = findZoomButton(container, "subsection");
    zoomButton.listeners.click({ currentTarget: zoomButton });
    assert.deepStrictEqual(zoomed, {
      type: "subsection",
      sectionId: "section-1",
      subsectionId: "sub-1"
    });
  });

  it("ignores malformed zoom click payloads", () => {
    const container = new FakeElement("div");
    renderTaskDetailRows(
      {
        id: "task-1",
        section: "section-1",
        subsection: "sub-1"
      },
      { timeMapId: "tm-1" },
      container,
      () => {}
    );

    const zoomButton = findZoomButton(container, "subsection");
    assert.ok(zoomButton);
    assert.doesNotThrow(() => zoomButton.listeners.click({ currentTarget: {} }));
    assert.doesNotThrow(() => zoomButton.listeners.click({ currentTarget: { dataset: {} } }));
  });

  it("returns early when the external container is missing", () => {
    assert.doesNotThrow(() =>
      renderExternalDetailRows({ id: "event-1", calendarId: "cal-1" }, null)
    );
  });
});
