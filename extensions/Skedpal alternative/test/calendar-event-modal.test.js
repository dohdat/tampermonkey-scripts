import "fake-indexeddb/auto";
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
    this.innerHTML = "";
    this.value = "";
    this.checked = false;
    this.href = "";
    this.target = "";
    this.rel = "";
    this.style = { cssText: "" };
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
    return child;
  }

  setAttribute(name, value) {
    this.attributes[name] = value;
  }

  removeAttribute(name) {
    delete this.attributes[name];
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
    this.lastDispatched = event;
    const handler = this.listeners[event.type];
    if (handler) {
      handler(event);
    }
    return true;
  }

  blur() {
    this._blurred = true;
  }

  closest(selector) {
    let current = this;
    while (current) {
      if (selector.startsWith(".") && current.className.split(" ").includes(selector.slice(1))) {
        return current;
      }
      current = current.parentElement;
    }
    return null;
  }

  querySelectorAll() {
    return [];
  }
}

function buildDomRefs() {
  const modal = new FakeElement("div");
  modal.className = "hidden";
  const body = new FakeElement("div");
  body.className = "calendar-event-modal__body";
  modal.appendChild(body);
  modal.querySelector = (selector) => selector === ".calendar-event-modal__body" ? body : null;
  const actions = [
    new FakeElement("button"),
    new FakeElement("button"),
    new FakeElement("button"),
    new FakeElement("button"),
    new FakeElement("button"),
    new FakeElement("button"),
    new FakeElement("button"),
    new FakeElement("button")
  ];
  actions[0].dataset.calendarEventAction = "complete";
  actions[1].dataset.calendarEventAction = "zoom";
  actions[1].className = "calendar-event-modal__icon-btn";
  actions[2].dataset.calendarEventAction = "defer";
  actions[2].className = "calendar-event-modal__icon-btn";
  actions[3].dataset.calendarEventAction = "history";
  actions[4].dataset.calendarEventAction = "edit";
  actions[5].dataset.calendarEventAction = "delete";
  actions[6].dataset.calendarEventAction = "duplicate";
  actions[7].dataset.calendarEventAction = "collapse";
  const repeatCompleteModal = new FakeElement("div");
  repeatCompleteModal.className = "hidden";
  return {
    modal,
    body,
    title: new FakeElement("h3"),
    time: body.appendChild(new FakeElement("p")),
    details: body.appendChild(new FakeElement("div")),
    complete: new FakeElement("input"),
    defer: new FakeElement("input"),
    close: new FakeElement("button"),
    toolbar: new FakeElement("div"),
    repeatCompleteModal,
    repeatCompleteList: new FakeElement("div"),
    repeatCompleteEmpty: new FakeElement("div"),
    repeatCompleteConfirmBtn: new FakeElement("button"),
    actions
  };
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

function getActionButton(refs, action) {
  return refs.actions.find((button) => button.dataset.calendarEventAction === action);
}

function findDetailRow(root, labelText) {
  return findByTestId(root, "calendar-event-modal-detail-row")
    .find((row) => row.children?.[0]?.textContent === labelText);
}

function findClearDateButton(root, field) {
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
  return visit(root);
}

function findHierarchyItem(root, labelText) {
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
  return visit(root);
}

describe("calendar event modal", () => {
  let refs = null;
  let openCalendarEventModal = null;
  let openExternalEventModal = null;
  let initCalendarEventModal = null;
  let closeCalendarEventModal = null;
  let cleanupCalendarEventModal = null;
  let isCalendarEventModalOpen = null;
  let formatCalendarEventWindow = null;
  let state = null;
  let domRefs = null;
  let calendarEventModalNavigationEvent = "";
  let dispatchedWindowEvents = null;

  beforeEach(async () => {
    refs = buildDomRefs();
    dispatchedWindowEvents = [];
    const documentListeners = {};
    const windowListeners = {};
    global.document = {
      createElement: (tagName) => new FakeElement(tagName),
      createTextNode: (textContent) => ({ textContent }),
      querySelectorAll: () => [],
      addEventListener: (type, handler) => {
        documentListeners[type] = handler;
      },
      removeEventListener: (type, handler) => {
        if (documentListeners[type] === handler) {
          delete documentListeners[type];
        }
      },
      getElementById: (id) => {
        if (id === "calendar-event-modal") {return refs.modal;}
        if (id === "calendar-event-modal-title") {return refs.title;}
        if (id === "calendar-event-modal-time") {return refs.time;}
        if (id === "calendar-event-modal-details") {return refs.details;}
        if (id === "calendar-event-modal-complete-checkbox") {return refs.complete;}
        if (id === "calendar-event-modal-defer-date") {return refs.defer;}
        if (id === "task-list") {return new FakeElement("div");}
        return null;
      }
    };
    global.document.body = new FakeElement("body");
    global.document.head = new FakeElement("head");
    global.window = {
      addEventListener: (type, handler) => {
        windowListeners[type] = handler;
      },
      removeEventListener: (type, handler) => {
        if (windowListeners[type] === handler) {
          delete windowListeners[type];
        }
      },
      dispatchEvent: (event) => {
        dispatchedWindowEvents.push(event);
      },
      location: { href: "https://example.com" },
      innerWidth: 900,
      innerHeight: 700,
      open: () => {},
      __skedpalRenderCalendar: async () => {}
    };
    global.requestAnimationFrame = (cb) => cb();
    global.history = { pushState: () => {}, replaceState: () => {} };
    global.Event = class Event {
      constructor(type, init) {
        this.type = type;
        this.bubbles = init?.bubbles || false;
      }
    };
    global.CustomEvent = class CustomEvent {
      constructor(type, init) {
        this.type = type;
        this.detail = init?.detail || null;
      }
    };

    ({ domRefs, CALENDAR_EVENT_MODAL_NAVIGATION_EVENT: calendarEventModalNavigationEvent } = await import("../src/ui/constants.js"));
    ({ state } = await import("../src/ui/state/page-state.js"));
    ({
      openCalendarEventModal,
      openExternalEventModal,
      initCalendarEventModal,
      closeCalendarEventModal,
      cleanupCalendarEventModal,
      isCalendarEventModalOpen,
      formatCalendarEventWindow
    } = await import("../src/ui/calendar-event-modal.js"));
    delete globalThis.__skedpalTestCalendarModalDeleteTask;
    delete window.__skedpalOpenTaskTimeMapOverrideFromModal;

    domRefs.calendarEventModal = refs.modal;
    domRefs.calendarEventModalTitle = refs.title;
    domRefs.calendarEventModalTime = refs.time;
    domRefs.calendarEventModalDetails = refs.details;
    domRefs.calendarEventModalComplete = refs.complete;
    domRefs.calendarEventModalDeferInput = refs.defer;
    domRefs.calendarEventModalToolbar = refs.toolbar;
    domRefs.calendarEventModalCloseButtons = [refs.close];
    domRefs.calendarEventModalActionButtons = refs.actions;
    domRefs.repeatCompleteModal = refs.repeatCompleteModal;
    domRefs.repeatCompleteList = refs.repeatCompleteList;
    domRefs.repeatCompleteEmpty = refs.repeatCompleteEmpty;
    domRefs.repeatCompleteConfirmBtn = refs.repeatCompleteConfirmBtn;
    domRefs.taskList = new FakeElement("div");
    window.__skedpalZoomFromModal = ({ type, sectionId, subsectionId, taskId }) => {
      state.zoomFilter = { type, sectionId, subsectionId, taskId };
    };
    refs.documentListeners = documentListeners;
    refs.windowListeners = windowListeners;

    state.tasksCache = [
      {
        id: "task-1",
        title: "Prep for interview",
        durationMin: 90,
        priority: 3,
        deadline: new Date(2026, 0, 10).toISOString(),
        startFrom: new Date(2026, 0, 6).toISOString(),
        link: "https://example.com",
        notes: "First line\nSecond line",
        section: "section-work",
        subsection: "subsection-1",
        timeMapIds: ["tm-1"],
        scheduleGroupId: "parents-errands",
        scheduleGroupName: "Parents errands",
        completed: false
      }
    ];
    state.settingsCache = {
      sections: [{ id: "section-work", name: "Work" }],
      subsections: { "section-work": [{ id: "subsection-1", name: "Planning" }] }
    };
    state.tasksTimeMapsCache = [{ id: "tm-1", name: "Focus", color: "#22c55e" }];
    state.calendarExternalEvents = [];
    global.chrome = {
      runtime: {
        lastError: null,
        sendMessage: (_message, callback) => callback({ ok: true })
      }
    };
  });

  it("formats a same-day window with date and time", () => {
    const start = new Date(2026, 0, 6, 9, 0, 0);
    const end = new Date(2026, 0, 6, 10, 30, 0);
    const label = formatCalendarEventWindow(start, end);
    assert.ok(label.includes("|"));
    assert.ok(label.includes("9"));
  });

  it("formats a cross-day window with both dates", () => {
    const start = new Date(2026, 0, 6, 23, 0, 0);
    const end = new Date(2026, 0, 7, 1, 0, 0);
    const label = formatCalendarEventWindow(start, end);
    const startLabel = start.toLocaleDateString(undefined, {
      weekday: "long",
      month: "short",
      day: "numeric"
    });
    const endLabel = end.toLocaleDateString(undefined, {
      weekday: "long",
      month: "short",
      day: "numeric"
    });
    assert.ok(label.includes(startLabel));
    assert.ok(label.includes(endLabel));
  });

  it("renders event details and action icons", () => {
    state.tasksCache[0].link = "[GitLab](https://first.example)\n[Slack](https://second.example)";
    const eventMeta = {
      taskId: "task-1",
      timeMapId: "tm-1",
      start: new Date(2026, 0, 6, 9, 0, 0),
      end: new Date(2026, 0, 6, 10, 30, 0)
    };

    initCalendarEventModal();
    refs.actions[2].listeners.click({ currentTarget: refs.actions[2] });
    assert.strictEqual(domRefs.calendarEventModal, refs.modal);
    assert.ok(typeof domRefs.calendarEventModal.classList.remove === "function");
    const modalFromDom = document.getElementById("calendar-event-modal");
    assert.ok(modalFromDom);
    refs.body.scrollTop = 100;
    openCalendarEventModal(eventMeta);

    assert.strictEqual(refs.modal.classList.contains("hidden"), false);
    assert.strictEqual(refs.body.scrollTop, 0);
    assert.strictEqual(refs.title.textContent, "Prep for interview");
    const notesRow = findDetailRow(refs.details, "Notes");
    assert.ok(findByTestId(notesRow, "task-notes-editorjs")[0]);
    assert.strictEqual(findByTestId(notesRow, "task-checklist-title-control").length, 0);
    assert.deepStrictEqual(notesRow.parentElement.children.map((row) => row.children[0].textContent), ["Links", "Notes"]);
    const [links] = findByTestId(refs.details, "calendar-event-modal-task-links");
    assert.deepStrictEqual(links?.children.map((link) => link.textContent), ["GitLab", "Slack"]);
    assert.deepStrictEqual(refs.details.children.map((child) => child.attributes["data-test-skedpal"]), [
      "calendar-event-modal-hierarchy-section",
      "calendar-event-modal-extra-section",
      "calendar-event-modal-constraints-section"
    ]);
    const timeMapRow = findDetailRow(refs.details, "TimeMap");
    const timeMapValue = timeMapRow?.children?.[1];
    assert.strictEqual(timeMapValue?.style?.color, "#22c55e");
    const priorityRow = findDetailRow(refs.details, "Priority");
    const [priorityBadge] = findByTestId(priorityRow, "calendar-event-modal-priority");
    assert.strictEqual(priorityBadge?.textContent, "P3");
    assert.strictEqual(priorityBadge?.dataset.priority, "3");
    const constraintRows = timeMapRow.parentElement.children;
    assert.strictEqual(constraintRows[constraintRows.indexOf(timeMapRow) - 1], priorityRow);
    refs.actions.filter((button) => !["zoom", "defer"].includes(button.dataset.calendarEventAction)).forEach((btn) => {
      assert.ok(btn.innerHTML.length > 0);
    });
    assert.ok(refs.actions[0].innerHTML.includes("calendar-event-modal-complete-icon-default"));
    assert.ok(refs.actions[0].innerHTML.includes("calendar-event-modal-complete-icon-hover"));
    const [zoomIcon] = findByTestId(refs.actions[1], "calendar-event-modal-zoom-icon");
    assert.match(zoomIcon?.innerHTML, /class="task-drag-handle__dot"/);
    const [deferIcon] = findByTestId(refs.actions[2], "calendar-event-modal-defer-icon");
    assert.match(deferIcon?.innerHTML, /<svg/);
    assert.strictEqual(refs.actions[0].attributes["data-skedpal-tooltip"], "Complete");
    assert.strictEqual(refs.actions[1].attributes["data-skedpal-tooltip"], "Zoom in");
    assert.strictEqual(refs.actions[2].attributes["data-skedpal-tooltip"], "Defer");
    assert.strictEqual(getActionButton(refs, "history").attributes["data-skedpal-tooltip"], "Completion history");
    assert.strictEqual(getActionButton(refs, "edit").attributes["data-skedpal-tooltip"], "Edit");
    assert.strictEqual(getActionButton(refs, "delete").attributes["data-skedpal-tooltip"], "Delete");
    refs.actions.forEach((btn) => {
      assert.strictEqual(btn.attributes.title, undefined);
    assert.ok(btn.attributes["aria-label"]);
    });
    assert.strictEqual(refs.defer.lastDispatched?.type, "click");
  });

  it("opens the task TimeMap override editor for overridden calendar events", async () => {
    let openedOverride = null;
    window.__skedpalOpenTaskTimeMapOverrideFromModal = (payload) => {
      openedOverride = payload;
      return true;
    };
    state.tasksCache[0].timeMapOverrides = {
      "tm-1": { rules: [{ day: 5, startTime: "13:00", endTime: "15:00" }] }
    };
    const eventMeta = {
      taskId: "task-1",
      timeMapId: "tm-1",
      start: new Date(2026, 0, 6, 9, 0, 0),
      end: new Date(2026, 0, 6, 10, 30, 0)
    };

    openCalendarEventModal(eventMeta);
    const timeMapValue = findDetailRow(refs.details, "TimeMap")?.children?.[1];
    assert.strictEqual(timeMapValue?.textContent, "Focus");
    assert.ok(findByTestId(timeMapValue, "calendar-event-modified-timemap-icon")?.[0]);

    let prevented = false;
    let stopped = false;
    await timeMapValue.listeners.click({
      currentTarget: timeMapValue,
      preventDefault: () => { prevented = true; },
      stopPropagation: () => { stopped = true; }
    });

    assert.strictEqual(prevented, true);
    assert.strictEqual(stopped, true);
    assert.deepStrictEqual(openedOverride, { taskId: "task-1", timeMapId: "tm-1" });
    assert.strictEqual(refs.modal.classList.contains("hidden"), true);
  });

  it("renders the checked complete icon when the active task is completed", () => {
    state.tasksCache[0].completed = true;
    const eventMeta = {
      taskId: "task-1",
      timeMapId: "tm-1",
      start: new Date(2026, 0, 6, 9, 0, 0),
      end: new Date(2026, 0, 6, 10, 30, 0)
    };

    initCalendarEventModal();
    openCalendarEventModal(eventMeta);

    assert.ok(refs.actions[0].innerHTML.includes("calendar-event-modal-complete-icon-checked"));
    assert.strictEqual(refs.actions[0].innerHTML.includes("calendar-event-modal-complete-icon-hover"), false);
    assert.strictEqual(refs.actions[0].attributes["aria-pressed"], "true");
    assert.strictEqual(refs.actions[0].attributes["data-skedpal-tooltip"], "Mark incomplete");
  });

  it("disables Complete until all checklist items are checked", () => {
    state.tasksCache[0].notes = "[ ] Milk\n[x] Prune juice";
    const eventMeta = {
      taskId: "task-1",
      timeMapId: "tm-1",
      start: new Date(2026, 0, 6, 9, 0, 0),
      end: new Date(2026, 0, 6, 10, 30, 0)
    };

    openCalendarEventModal(eventMeta);

    const completeAction = getActionButton(refs, "complete");
    assert.strictEqual(findByTestId(refs.title, "task-checklist-title-suffix")[0]?.textContent, " (1/2)");
    assert.strictEqual(refs.complete.disabled, true);
    assert.strictEqual(completeAction.disabled, true);
    assert.strictEqual(completeAction.attributes["data-skedpal-tooltip"], "Complete every checklist item first");
    assert.match(completeAction.innerHTML, /calendar-event-modal-complete-icon-hover[^>]*><svg data-test-skedpal="checkbox-blocked-icon"/);

    state.tasksCache[0].notes = "[x] Milk\n[x] Prune juice";
    openCalendarEventModal(eventMeta);

    assert.strictEqual(refs.complete.disabled, false);
    assert.strictEqual(getActionButton(refs, "complete").disabled, false);
    assert.doesNotMatch(getActionButton(refs, "complete").innerHTML, /checkbox-blocked-icon/);
  });

  it("keeps checklist progress stable until the task modal closes", async () => {
    const { deferCalendarEventChecklistTitle, getDeferredCalendarEventChecklistTitle } = await import(
      "../src/ui/calendar-event-modal-state.js"
    );
    const { previewTaskNotesDraft } = await import("../src/ui/tasks/task-detail-updates.js");
    const eventMeta = {
      taskId: "task-1",
      timeMapId: "tm-1",
      start: new Date(2026, 0, 6, 9, 0, 0),
      end: new Date(2026, 0, 6, 10, 30, 0)
    };
    state.zoomFilter = null;
    const task = state.tasksCache.find((entry) => entry.id === eventMeta.taskId);
    task.notes = "[ ] Milk";
    const getProgress = () => findByTestId(refs.title, "task-checklist-title-suffix").at(-1)?.textContent;

    openCalendarEventModal(eventMeta);
    assert.strictEqual(isCalendarEventModalOpen(), true);
    assert.strictEqual(refs.modal.hidden, false);
    assert.strictEqual(getProgress(), " (0/1)");
    deferCalendarEventChecklistTitle(task);
    assert.ok(getDeferredCalendarEventChecklistTitle(eventMeta.taskId));
    previewTaskNotesDraft(task, "[x] Milk", { deferTitleUpdates: true, occurrence: eventMeta });
    assert.strictEqual(getProgress(), " (0/1)");

    closeCalendarEventModal();

    assert.strictEqual(refs.modal.classList.contains("hidden"), true);
    assert.strictEqual(refs.modal.hidden, true);
    assert.strictEqual(isCalendarEventModalOpen(), false);
    assert.strictEqual(getDeferredCalendarEventChecklistTitle(eventMeta.taskId), null);

    openCalendarEventModal(eventMeta);
    assert.strictEqual(getProgress(), " (1/1)");
    closeCalendarEventModal();
  });

  it("closes the mounted modal when the cached modal reference is detached", () => {
    const staleModal = new FakeElement("div");
    staleModal.isConnected = false;
    domRefs.calendarEventModal = staleModal;
    refs.modal.classList.remove("hidden");
    refs.modal.hidden = false;

    closeCalendarEventModal();

    assert.strictEqual(refs.modal.classList.contains("hidden"), true);
    assert.strictEqual(refs.modal.hidden, true);
  });

  it("marks only the active calendar event as selected", () => {
    const eventMeta = {
      taskId: "task-1",
      timeMapId: "tm-1",
      start: new Date(2026, 0, 6, 9, 0, 0),
      end: new Date(2026, 0, 6, 10, 30, 0)
    };
    const firstAnchor = new FakeElement("div");
    const secondAnchor = new FakeElement("div");

    openCalendarEventModal(eventMeta, firstAnchor);

    assert.strictEqual(firstAnchor.classList.contains("calendar-event--selected"), true);
    assert.strictEqual(firstAnchor.attributes["aria-selected"], "true");
    assert.strictEqual(firstAnchor.attributes["aria-expanded"], "true");

    openCalendarEventModal(eventMeta, secondAnchor);

    assert.strictEqual(firstAnchor.classList.contains("calendar-event--selected"), false);
    assert.strictEqual(firstAnchor.attributes["aria-selected"], undefined);
    assert.strictEqual(firstAnchor.attributes["aria-expanded"], undefined);
    assert.strictEqual(secondAnchor.classList.contains("calendar-event--selected"), true);

    closeCalendarEventModal();

    assert.strictEqual(secondAnchor.classList.contains("calendar-event--selected"), false);
    assert.strictEqual(secondAnchor.attributes["aria-expanded"], undefined);
  });

  it("shows all task actions and the defer input in task mode", () => {
    const eventMeta = {
      taskId: "task-1",
      timeMapId: "tm-1",
      start: new Date(2026, 0, 6, 9, 0, 0),
      end: new Date(2026, 0, 6, 10, 30, 0)
    };
    state.zoomFilter = null;

    openCalendarEventModal(eventMeta);

    refs.actions.filter((button) => !["collapse", "duplicate"].includes(button.dataset.calendarEventAction)).forEach((button) => {
      assert.strictEqual(button.hidden, false);
      assert.strictEqual(button.className.includes("hidden"), false);
    });
    assert.strictEqual(refs.defer.hidden, false);
    assert.strictEqual(refs.defer.disabled, false);
  });

  it("uses the scheduled event day as the defer picker context", () => {
    const eventMeta = {
      taskId: "task-1",
      timeMapId: "tm-1",
      start: new Date(2026, 0, 8, 9, 0, 0),
      end: new Date(2026, 0, 8, 9, 30, 0)
    };

    openCalendarEventModal(eventMeta);

    assert.strictEqual(refs.defer.dataset.datePickerInitialValue, "2026-01-08");
    assert.strictEqual(refs.defer.dataset.datePickerQuickBaseValue, "2026-01-08");
    assert.strictEqual(refs.defer.dataset.datePickerExcludedValue, undefined);
  });

  it("renders detail rows without link markup", () => {
    state.tasksCache = [
      {
        id: "task-2",
        title: "Status review",
        durationMin: 30,
        section: "section-work",
        subsection: "",
        completed: false
      }
    ];
    const eventMeta = {
      taskId: "task-2",
      timeMapId: "",
      start: new Date(2026, 0, 8, 9, 0, 0),
      end: new Date(2026, 0, 8, 9, 30, 0)
    };

    openCalendarEventModal(eventMeta);

    assert.ok(refs.details.children.length > 0);
    assert.strictEqual(findByTestId(refs.details, "calendar-event-modal-task-links").length, 0);
  });

  it("clears task dates from the calendar detail rows and keeps the modal open", async () => {
    const eventMeta = {
      taskId: "task-1",
      timeMapId: "tm-1",
      start: new Date(2026, 0, 6, 9, 0, 0),
      end: new Date(2026, 0, 6, 10, 30, 0)
    };

    initCalendarEventModal();
    openCalendarEventModal(eventMeta);
    const dueClear = findClearDateButton(refs.details, "deadline");
    assert.ok(dueClear);

    await dueClear.listeners.click({
      currentTarget: dueClear,
      preventDefault() {},
      stopPropagation() {}
    });

    const updatedTask = state.tasksCache.find((task) => task.id === "task-1");
    assert.strictEqual(updatedTask?.deadline, null);
    assert.ok(updatedTask?.startFrom);
    assert.strictEqual(findDetailRow(refs.details, "Deadline"), undefined);
    assert.ok(findDetailRow(refs.details, "Start from"));
    assert.strictEqual(refs.modal.classList.contains("hidden"), false);
  });

  it("zooms to subsection when clicking detail value", async () => {
    const eventMeta = {
      taskId: "task-1",
      timeMapId: "tm-1",
      start: new Date(2026, 0, 6, 9, 0, 0),
      end: new Date(2026, 0, 6, 10, 30, 0)
    };

    openCalendarEventModal(eventMeta);

    const value = findHierarchyItem(refs.details, "Subsection");
    assert.strictEqual(value?.dataset?.zoomType, "subsection");
    await value?.listeners?.click?.({ currentTarget: value });

    assert.strictEqual(state.zoomFilter?.type, "subsection");
    assert.strictEqual(state.zoomFilter?.sectionId, "section-work");
    assert.strictEqual(state.zoomFilter?.subsectionId, "subsection-1");
    assert.strictEqual(refs.modal.classList.contains("hidden"), true);
  });

  it("closes the modal immediately when starting subsection navigation", () => {
    const eventMeta = {
      taskId: "task-1",
      timeMapId: "tm-1",
      start: new Date(2026, 0, 6, 9, 0, 0),
      end: new Date(2026, 0, 6, 10, 30, 0)
    };

    openCalendarEventModal(eventMeta);
    const value = findHierarchyItem(refs.details, "Subsection");
    value?.listeners?.click?.({ currentTarget: value });

    assert.strictEqual(refs.modal.classList.contains("hidden"), true);
  });

  it("closes the modal when another view starts navigation", () => {
    const eventMeta = {
      taskId: "task-1",
      timeMapId: "tm-1",
      start: new Date(2026, 0, 6, 9, 0, 0),
      end: new Date(2026, 0, 6, 10, 30, 0)
    };

    initCalendarEventModal();
    openCalendarEventModal(eventMeta);
    refs.modal.hidden = false;
    refs.windowListeners[calendarEventModalNavigationEvent]?.();

    assert.strictEqual(refs.modal.classList.contains("hidden"), true);
    assert.strictEqual(refs.modal.hidden, true);
  });

  it("opens the Task Batches report when clicking the task batch detail", async () => {
    const tasksView = new FakeElement("section");
    tasksView.id = "tasks";
    const reportView = new FakeElement("section");
    reportView.id = "report";
    reportView.className = "hidden";
    const tasksNav = new FakeElement("button");
    tasksNav.dataset.view = "tasks";
    const reportNav = new FakeElement("button");
    reportNav.dataset.view = "report";
    domRefs.appShell = new FakeElement("div");
    domRefs.views = [tasksView, reportView];
    domRefs.navButtons = [tasksNav, reportNav];
    domRefs.reportList = new FakeElement("div");
    delete window.__skedpalZoomFromModal;
    const eventMeta = {
      taskId: "task-1",
      timeMapId: "tm-1",
      start: new Date(2026, 0, 6, 9, 0, 0),
      end: new Date(2026, 0, 6, 10, 30, 0)
    };

    openCalendarEventModal(eventMeta);
    const taskBatchRow = findDetailRow(refs.details, "Task batch");
    const taskBatchButton = taskBatchRow?.children?.[1];
    assert.strictEqual(taskBatchButton?.dataset?.detailActionType, "task-batch");
    await taskBatchButton?.listeners?.click?.({ currentTarget: taskBatchButton });

    assert.strictEqual(state.reportActiveSection, "task-batches");
    assert.strictEqual(domRefs.appShell.dataset.activeView, "report");
    assert.strictEqual(reportView.classList.contains("hidden"), false);
    assert.strictEqual(refs.modal.classList.contains("hidden"), true);
    assert.ok(findByTestId(domRefs.reportList, "report-task-batches-card").length);
  });

  it("uses the existing complete button when available", () => {
    let clicked = false;
    document.querySelector = (selector) => {
      if (selector === '[data-complete-task="task-1"]') {
        return { click: () => { clicked = true; } };
      }
      return null;
    };
    const eventMeta = {
      taskId: "task-1",
      timeMapId: "tm-1",
      start: new Date(2026, 0, 6, 9, 0, 0),
      end: new Date(2026, 0, 6, 10, 30, 0)
    };

    initCalendarEventModal();
    openCalendarEventModal(eventMeta);
    refs.actions[0].listeners.click({ currentTarget: refs.actions[0] });

    assert.strictEqual(clicked, true);
  });

  it("keeps the modal open when the task title is double-clicked", () => {
    document.querySelector = () => null;
    state.zoomFilter = null;
    initCalendarEventModal();
    openCalendarEventModal({
      taskId: "task-1",
      start: new Date(2026, 0, 6, 9),
      end: new Date(2026, 0, 6, 10)
    });

    let prevented = false;
    refs.title.dispatchEvent({ type: "dblclick", preventDefault() { prevented = true; } });
    assert.strictEqual(prevented, false);
    assert.strictEqual(state.zoomFilter, null);
    assert.strictEqual(refs.modal.classList.contains("hidden"), false);
  });

  it("falls back to modal zoom when task button is missing", () => {
    document.querySelector = () => null;
    state.tasksCache = [
      {
        id: "task-0",
        title: "Parent task",
        section: "section-work",
        subsection: "subsection-1",
        completed: false
      },
      {
        id: "task-1",
        title: "Prep for interview",
        durationMin: 90,
        priority: 3,
        deadline: new Date(2026, 0, 10).toISOString(),
        startFrom: new Date(2026, 0, 6).toISOString(),
        link: "https://example.com",
        section: "section-work",
        subsection: "subsection-1",
        subtaskParentId: "task-0",
        timeMapIds: ["tm-1"],
        completed: false
      }
    ];
    const eventMeta = {
      taskId: "task-1",
      timeMapId: "tm-1",
      start: new Date(2026, 0, 6, 9, 0, 0),
      end: new Date(2026, 0, 6, 10, 30, 0)
    };

    initCalendarEventModal();
    openCalendarEventModal(eventMeta);
    refs.actions[1].listeners.click({ currentTarget: refs.actions[1] });

    assert.strictEqual(state.zoomFilter?.type, "task");
    assert.strictEqual(state.zoomFilter?.taskId, "task-0");
    assert.strictEqual(state.zoomFilter?.sectionId, "section-work");
    assert.strictEqual(state.zoomFilter?.subsectionId, "subsection-1");
    assert.strictEqual(refs.modal.classList.contains("hidden"), true);
  });

  it("uses task zoom button when available", () => {
    let clicked = false;
    document.querySelector = (selector) => {
      if (selector === '[data-zoom-task="task-0"]') {
        return { click: () => { clicked = true; } };
      }
      return null;
    };
    state.tasksCache = [
      {
        id: "task-0",
        title: "Parent task",
        section: "section-work",
        subsection: "subsection-1",
        completed: false
      },
      {
        id: "task-1",
        title: "Prep for interview",
        durationMin: 90,
        priority: 3,
        deadline: new Date(2026, 0, 10).toISOString(),
        startFrom: new Date(2026, 0, 6).toISOString(),
        link: "https://example.com",
        section: "section-work",
        subsection: "subsection-1",
        subtaskParentId: "task-0",
        timeMapIds: ["tm-1"],
        completed: false
      }
    ];
    const eventMeta = {
      taskId: "task-1",
      timeMapId: "tm-1",
      start: new Date(2026, 0, 6, 9, 0, 0),
      end: new Date(2026, 0, 6, 10, 30, 0)
    };

    initCalendarEventModal();
    openCalendarEventModal(eventMeta);
    refs.actions[1].listeners.click({ currentTarget: refs.actions[1] });

    assert.strictEqual(clicked, true);
    assert.strictEqual(refs.modal.classList.contains("hidden"), true);
  });

  it("deletes the active task when no rendered task delete button exists", async () => {
    const deletedTaskIds = [];
    const task = {
      id: "calendar-modal-delete-task",
      title: "Delete from calendar modal",
      durationMin: 30,
      section: "section-work",
      subsection: "subsection-1",
      completed: false
    };
    state.tasksCache = [task];
    document.querySelector = () => null;
    globalThis.__skedpalTestCalendarModalDeleteTask = async (taskId) => {
      deletedTaskIds.push(taskId);
    };
    const eventMeta = {
      taskId: task.id,
      timeMapId: "tm-1",
      start: new Date(2026, 0, 6, 9, 0, 0),
      end: new Date(2026, 0, 6, 9, 30, 0)
    };

    initCalendarEventModal();
    openCalendarEventModal(eventMeta);
    await getActionButton(refs, "delete").listeners.click({
      currentTarget: getActionButton(refs, "delete")
    });

    assert.deepStrictEqual(deletedTaskIds, [task.id]);
    assert.strictEqual(refs.modal.classList.contains("hidden"), true);
  });

  it("blurs focused calendar controls before hiding the modal", () => {
    const eventMeta = {
      taskId: "task-1",
      timeMapId: "tm-1",
      start: new Date(2026, 0, 6, 9, 0, 0),
      end: new Date(2026, 0, 6, 10, 30, 0)
    };
    const editAction = getActionButton(refs, "edit");
    refs.modal.appendChild(editAction);
    document.activeElement = editAction;

    initCalendarEventModal();
    openCalendarEventModal(eventMeta);
    closeCalendarEventModal();

    assert.strictEqual(editAction._blurred, true);
    assert.strictEqual(refs.modal.classList.contains("hidden"), true);
  });

  it("opens the completion modal from the calendar event history action", async () => {
    state.tasksCache = [
      {
        id: "task-history",
        title: "Review metrics",
        repeat: { type: "custom", unit: "day", interval: 1 },
        completed: false,
        completedOccurrences: [
          new Date(2026, 0, 5, 23, 59, 59, 999).toISOString()
        ]
      }
    ];
    const eventMeta = {
      taskId: "task-history",
      timeMapId: "tm-1",
      start: new Date(2026, 0, 6, 9, 0, 0),
      end: new Date(2026, 0, 6, 9, 30, 0)
    };

    initCalendarEventModal();
    openCalendarEventModal(eventMeta);
    const historyAction = getActionButton(refs, "history");
    await historyAction.listeners.click({ currentTarget: historyAction });

    assert.strictEqual(refs.modal.classList.contains("hidden"), true);
    assert.strictEqual(refs.repeatCompleteModal.classList.contains("hidden"), false);
    assert.strictEqual(refs.repeatCompleteModal.dataset.repeatCompleteTaskId, "task-history");
    assert.strictEqual(refs.repeatCompleteModal.dataset.repeatCompleteSkipOpenAnimation, undefined);
    assert.strictEqual(refs.repeatCompleteModal.dataset.repeatCompleteSkipBodyScrollLock, "true");
    const completedWraps = findByTestId(
      refs.repeatCompleteList,
      "repeat-complete-completed-wrap"
    );
    assert.strictEqual(completedWraps.length, 1);
    assert.strictEqual(completedWraps[0].className.includes("hidden"), false);
  });

  it("focuses the root parent task when the parent detail row is clicked", () => {
    document.querySelector = () => null;
    state.tasksCache = [
      {
        id: "task-root",
        title: "Root task",
        section: "section-work",
        subsection: "subsection-1",
        completed: false
      },
      {
        id: "task-parent",
        title: "Parent task",
        section: "section-work",
        subsection: "subsection-1",
        subtaskParentId: "task-root",
        completed: false
      },
      {
        id: "task-child",
        title: "Child task",
        section: "section-work",
        subsection: "subsection-1",
        subtaskParentId: "task-parent",
        completed: false
      }
    ];
    const eventMeta = {
      taskId: "task-child",
      timeMapId: "tm-1",
      start: new Date(2026, 0, 6, 9, 0, 0),
      end: new Date(2026, 0, 6, 10, 30, 0)
    };

    initCalendarEventModal();
    openCalendarEventModal(eventMeta);
    const parentButton = findHierarchyItem(refs.details, "Parent task");
    parentButton.listeners.click({ currentTarget: parentButton });

    assert.strictEqual(state.zoomFilter?.type, "task");
    assert.strictEqual(state.zoomFilter?.taskId, "task-root");
    assert.strictEqual(state.zoomFilter?.sectionId, "section-work");
    assert.strictEqual(state.zoomFilter?.subsectionId, "subsection-1");
    assert.strictEqual(refs.modal.classList.contains("hidden"), true);
  });

  it("rebuilds modal button refs when missing", () => {
    const actionBtn = new FakeElement("button");
    actionBtn.dataset.calendarEventAction = "zoom";
    const closeBtn = new FakeElement("button");
    closeBtn.dataset.calendarEventClose = "true";
    refs.modal.querySelectorAll = (selector) => {
      if (selector === "[data-calendar-event-action]") {return [actionBtn];}
      if (selector === "[data-calendar-event-close]") {return [closeBtn];}
      return [];
    };
    domRefs.calendarEventModalActionButtons = [];
    domRefs.calendarEventModalCloseButtons = [];

    initCalendarEventModal();

    assert.strictEqual(domRefs.calendarEventModalActionButtons[0], actionBtn);
    assert.strictEqual(domRefs.calendarEventModalCloseButtons[0], closeBtn);
  });

  it("closes when zoom fallback lacks section info", () => {
    document.querySelector = () => null;
    state.tasksCache = [
      {
        id: "task-2",
        title: "Loose task",
        durationMin: 30,
        section: "",
        subsection: "",
        completed: false
      }
    ];
    const eventMeta = {
      taskId: "task-2",
      timeMapId: "",
      start: new Date(2026, 0, 6, 9, 0, 0),
      end: new Date(2026, 0, 6, 10, 30, 0)
    };

    initCalendarEventModal();
    openCalendarEventModal(eventMeta);
    refs.actions[1].listeners.click({ currentTarget: refs.actions[1] });

    assert.strictEqual(state.zoomFilter?.type, "task");
    assert.strictEqual(state.zoomFilter?.taskId, "task-2");
    assert.strictEqual(refs.modal.classList.contains("hidden"), true);
  });

  it("dispatches repeat occurrence completion from the calendar modal", () => {
    let dispatched = null;
    window.dispatchEvent = (event) => {
      dispatched = event;
    };
    state.tasksCache = [
      {
        id: "task-3",
        title: "Daily standup",
        durationMin: 15,
        notes: "[ ] Milk",
        checklistNotesByOccurrence: { "2026-01-06": "[x] Milk" },
        repeat: { type: "custom", unit: "day", interval: 1, dayMode: "completion" },
        completed: false
      }
    ];
    const eventMeta = {
      taskId: "task-3",
      timeMapId: "tm-1",
      start: new Date(2026, 0, 6, 9, 0, 0),
      end: new Date(2026, 0, 6, 9, 15, 0)
    };
    const expected = new Date(eventMeta.start);
    expected.setHours(23, 59, 59, 999);

    initCalendarEventModal();
    openCalendarEventModal(eventMeta);
    refs.actions[0].listeners.click({ currentTarget: refs.actions[0] });

    assert.ok(dispatched);
    assert.strictEqual(dispatched.type, "skedpal:repeat-occurrence-complete");
    assert.strictEqual(dispatched.detail.taskId, "task-3");
    assert.strictEqual(dispatched.detail.occurrenceIso, expected.toISOString());
  });

  it("closes the preview before opening the editor with standard animation and focus timing", () => {
    let dispatched = null;
    window.dispatchEvent = (event) => {
      if (event.type === "skedpal:task-edit") {
        assert.strictEqual(refs.modal.classList.contains("hidden"), true);
      }
      dispatched = event;
    };
    const eventMeta = {
      taskId: "task-1",
      timeMapId: "tm-1",
      start: new Date(2026, 0, 6, 9, 0, 0),
      end: new Date(2026, 0, 6, 10, 30, 0)
    };

    initCalendarEventModal();
    openCalendarEventModal(eventMeta);
    const editAction = getActionButton(refs, "edit");
    editAction.listeners.click({ currentTarget: editAction });

    assert.ok(dispatched);
    assert.strictEqual(dispatched.type, "skedpal:task-edit");
    assert.strictEqual(dispatched.detail.taskId, "task-1");
    assert.strictEqual(dispatched.detail.switchView, false);
    assert.strictEqual(dispatched.detail.skipOpenAnimation, undefined);
    assert.strictEqual(dispatched.detail.skipBodyScrollLock, true);
    assert.strictEqual(dispatched.detail.focusImmediately, undefined);
  });

  it("renders notes inline from the notes detail row", () => {
    let dispatched = null;
    window.dispatchEvent = (event) => {
      dispatched = event;
    };
    const eventMeta = {
      taskId: "task-1",
      timeMapId: "tm-1",
      start: new Date(2026, 0, 6, 9, 0, 0),
      end: new Date(2026, 0, 6, 10, 30, 0)
    };
    state.zoomFilter = null;

    openCalendarEventModal(eventMeta);
    const notesRow = findDetailRow(refs.details, "Notes");
    const editorHolder = findByTestId(notesRow, "task-notes-editorjs")?.[0];
    assert.strictEqual(dispatched, null);
    assert.ok(editorHolder);
    assert.strictEqual(findByTestId(notesRow, "calendar-event-modal-edit-notes")?.[0], undefined);
    assert.ok(findByTestId(notesRow, "task-notes-copy")?.[0]);
    assert.ok(findByTestId(notesRow, "task-notes-clear")?.[0]);
    assert.strictEqual(notesRow.children?.[1]?.dataset?.notesEditing, "true");
    assert.strictEqual(state.zoomFilter?.type, undefined);
    assert.strictEqual(state.expandedTaskDetails.has("task-1"), false);
    assert.strictEqual(refs.modal.classList.contains("hidden"), false);
  });

  it("dispatches delete through the matching task delete button", () => {
    let clicked = false;
    document.querySelector = (selector) => {
      if (selector === '[data-delete="task-1"]') {
        return {
          click: () => {
            clicked = true;
          }
        };
      }
      return null;
    };
    const eventMeta = {
      taskId: "task-1",
      timeMapId: "tm-1",
      start: new Date(2026, 0, 6, 9, 0, 0),
      end: new Date(2026, 0, 6, 10, 30, 0)
    };

    initCalendarEventModal();
    openCalendarEventModal(eventMeta);
    const deleteAction = getActionButton(refs, "delete");
    deleteAction.listeners.click({ currentTarget: deleteAction });

    assert.strictEqual(clicked, true);
    assert.strictEqual(refs.modal.classList.contains("hidden"), true);
  });

  it("persists defer changes and rerenders the calendar", async () => {
    let renderedTasks = null;
    window.__skedpalRenderCalendar = async (tasks) => {
      renderedTasks = tasks;
    };
    const eventMeta = {
      taskId: "task-1",
      timeMapId: "tm-1",
      start: new Date(2026, 0, 6, 9, 0, 0),
      end: new Date(2026, 0, 6, 10, 30, 0)
    };

    initCalendarEventModal();
    openCalendarEventModal(eventMeta);
    refs.defer.value = "2026-01-09";
    await refs.defer.listeners.change({ target: refs.defer });

    assert.ok(renderedTasks);
    assert.ok(state.tasksCache.find((task) => task.id === "task-1")?.startFrom?.includes("2026-01-09"));
    assert.strictEqual(refs.modal.classList.contains("hidden"), true);
  });

  it("hides the calendar modal before waiting for defer rerender", async () => {
    let resolveRender = null;
    const renderPending = new Promise((resolve) => {
      resolveRender = resolve;
    });
    window.__skedpalRenderCalendar = async () => renderPending;
    const eventMeta = {
      taskId: "task-1",
      timeMapId: "tm-1",
      start: new Date(2026, 0, 6, 9, 0, 0),
      end: new Date(2026, 0, 6, 10, 30, 0)
    };

    initCalendarEventModal();
    openCalendarEventModal(eventMeta);
    refs.defer.value = "2026-01-09";
    const changePromise = refs.defer.listeners.change({ target: refs.defer });

    assert.strictEqual(refs.modal.classList.contains("hidden"), true);

    resolveRender();
    await changePromise;
  });

  it("keeps the calendar task modal open while selecting a defer date", async () => {
    let renderedTasks = null;
    window.__skedpalRenderCalendar = async (tasks) => {
      renderedTasks = tasks;
    };
    const eventMeta = {
      taskId: "task-1",
      timeMapId: "tm-1",
      start: new Date(2026, 0, 6, 9, 0, 0),
      end: new Date(2026, 0, 6, 10, 30, 0)
    };
    initCalendarEventModal();
    openCalendarEventModal(eventMeta);
    const deferAction = getActionButton(refs, "defer");
    await deferAction.listeners.click({ currentTarget: deferAction });
    assert.strictEqual(refs.defer.lastDispatched?.type, "click");
    assert.strictEqual(refs.modal.classList.contains("hidden"), false);

    refs.defer.value = "2026-01-08";
    await refs.defer.listeners.change({ target: refs.defer });

    assert.ok(renderedTasks);
    assert.ok(state.tasksCache.find((task) => task.id === "task-1")?.startFrom?.includes("2026-01-08"));
    assert.strictEqual(refs.modal.classList.contains("hidden"), true);
  });

  it("returns early when the task is missing", () => {
    const eventMeta = {
      taskId: "missing-task",
      timeMapId: "tm-1",
      start: new Date(2026, 0, 6, 9, 0, 0),
      end: new Date(2026, 0, 6, 10, 30, 0)
    };

    openCalendarEventModal(eventMeta);

    assert.strictEqual(refs.title.textContent, "");
  });

  it("positions the modal when an anchor element is provided", () => {
    const panel = new FakeElement("div");
    panel.getBoundingClientRect = () => ({ width: 320, height: 240 });
    panel.style = {};
    refs.modal.querySelector = (selector) =>
      selector === ".calendar-event-modal__panel" ? panel : null;
    const anchorEl = {
      getBoundingClientRect: () => ({ top: 120, left: 160, right: 260 })
    };
    const eventMeta = {
      taskId: "task-1",
      timeMapId: "tm-1",
      start: new Date(2026, 0, 6, 9, 0, 0),
      end: new Date(2026, 0, 6, 10, 30, 0)
    };

    openCalendarEventModal(eventMeta, anchorEl);

    assert.strictEqual(panel.style.position, "fixed");
    assert.ok(panel.style.left);
    assert.ok(panel.style.top);
  });

  it("renders external calendar event details without task actions", () => {
    const externalEvent = {
      id: "ext-1",
      calendarId: "cal-1",
      title: "External meeting https://cisco.webex.com #UID:ext-1",
      link: "https://calendar.google.com/event?eid=ext-1",
      start: new Date(2026, 0, 8, 8, 0, 0),
      end: new Date(2026, 0, 8, 9, 0, 0)
    };

    openCalendarEventModal({ taskId: "task-1", start: externalEvent.start, end: externalEvent.end });
    openExternalEventModal(externalEvent);

    assert.strictEqual(findDetailRow(refs.details, "Notes"), undefined);
    assert.strictEqual(refs.toolbar.className.includes("hidden"), false);
    assert.strictEqual(refs.toolbar.hidden, false);
    ["complete", "zoom", "defer", "history"].forEach((action) => {
      const button = getActionButton(refs, action);
      assert.ok(button.className.includes("hidden"));
      assert.strictEqual(button.hidden, true);
    });
    assert.strictEqual(getActionButton(refs, "edit").className.includes("hidden"), false);
    assert.strictEqual(getActionButton(refs, "duplicate").className.includes("hidden"), false);
    assert.strictEqual(getActionButton(refs, "delete").className.includes("hidden"), false);
    assert.strictEqual(getActionButton(refs, "collapse").className.includes("hidden"), false);
    assert.strictEqual(getActionButton(refs, "collapse").attributes["data-skedpal-tooltip"], "Collapse on calendar");
    assert.strictEqual(refs.title.textContent, "External meeting");
    assert.strictEqual(findDetailRow(refs.details, "Priority"), undefined);
    assert.ok(refs.details.children.length > 0);
  });

  it("falls back to a generic modal title when cleanup removes the raw external title", () => {
    const externalEvent = {
      id: "ext-2",
      calendarId: "cal-1",
      title: "https://cisco.webex.com #UID:ext-2",
      link: "https://calendar.google.com/event?eid=ext-2",
      start: new Date(2026, 0, 8, 8, 0, 0),
      end: new Date(2026, 0, 8, 9, 0, 0)
    };

    openExternalEventModal(externalEvent);

    assert.strictEqual(refs.title.textContent, "Calendar event");
  });

  it("returns early when modal refs are missing", () => {
    const originalModal = domRefs.calendarEventModal;
    domRefs.calendarEventModal = null;
    assert.doesNotThrow(() => initCalendarEventModal());
    assert.doesNotThrow(() => closeCalendarEventModal());
    domRefs.calendarEventModal = originalModal;
  });

  it("closes the modal from its registered close button", () => {
    const eventMeta = {
      taskId: "task-1",
      timeMapId: "tm-1",
      start: new Date(2026, 0, 6, 9, 0, 0),
      end: new Date(2026, 0, 6, 10, 30, 0)
    };

    initCalendarEventModal();
    openCalendarEventModal(eventMeta);
    refs.close.listeners.click();

    assert.strictEqual(refs.modal.classList.contains("hidden"), true);
  });

  it("uses modal fallback refs when domRefs are empty", () => {
    const originalModal = domRefs.calendarEventModal;
    domRefs.calendarEventModal = null;
    const eventMeta = {
      taskId: "task-1",
      timeMapId: "tm-1",
      start: new Date(2026, 0, 6, 9, 0, 0),
      end: new Date(2026, 0, 6, 10, 30, 0)
    };

    openCalendarEventModal(eventMeta);

    assert.strictEqual(refs.modal.classList.contains("hidden"), false);
    domRefs.calendarEventModal = originalModal;
  });

  it("cleans up modal listeners", () => {
    initCalendarEventModal();
    cleanupCalendarEventModal();

    assert.strictEqual(refs.close.listeners.click, undefined);
    assert.strictEqual(refs.actions[0].listeners.click, undefined);
    assert.strictEqual(refs.complete.listeners.change, undefined);
    assert.strictEqual(refs.defer.listeners.change, undefined);
    assert.strictEqual(refs.documentListeners.click, undefined);
    assert.strictEqual(refs.documentListeners.keydown, undefined);
  });

  it("closes the modal on Escape and uses keyboard shortcuts for actions", async () => {
    const eventMeta = {
      taskId: "task-1",
      timeMapId: "tm-1",
      start: new Date(2026, 0, 6, 9, 0, 0),
      end: new Date(2026, 0, 6, 10, 30, 0)
    };

    initCalendarEventModal();
    openCalendarEventModal(eventMeta);

    let notesExpanded = true;
    const querySelector = document.querySelector?.bind(document);
    document.querySelector = (selector) => {
      if (selector === '[data-test-skedpal="notes-focus-dialog"]:not([hidden])') {return notesExpanded ? {} : null;}
      return querySelector?.(selector);
    };
    for (const key of ["e", "Escape"]) {
      await refs.documentListeners.keydown({ key, target: { tagName: "DIV" } });
    }
    assert.strictEqual(dispatchedWindowEvents.length, 0);
    assert.strictEqual(refs.modal.classList.contains("hidden"), false);
    notesExpanded = false;

    await refs.documentListeners.keydown({
      key: "e",
      target: { tagName: "DIV" },
      preventDefault: () => {},
      stopPropagation: () => {}
    });

    assert.strictEqual(dispatchedWindowEvents[0]?.type, "skedpal:task-edit");
    assert.strictEqual(refs.modal.classList.contains("hidden"), true);

    openCalendarEventModal(eventMeta);
    refs.documentListeners.keydown({
      key: "Escape",
      target: { tagName: "DIV" },
      preventDefault: () => {},
      stopPropagation: () => {}
    });

    assert.strictEqual(refs.modal.classList.contains("hidden"), true);
  });

  it("uses G to fix and undo a calendar task title with this occurrence's notes", async () => {
    const { getAllTasks, saveTask } = await import("../src/data/db.js");
    const task = { ...state.tasksCache[0], id: "calendar-grammar-shortcut", title: "Refil water",
      notes: "Base notes", checklistNotesByOccurrence: { "slot-1": "Water for the formula\n\n- [ ] Wash bottles\n- [ ] Refill diapers" } };
    const eventMeta = { taskId: task.id, occurrenceId: "slot-1", timeMapId: "tm-1",
      start: new Date(2026, 0, 6, 9), end: new Date(2026, 0, 6, 10) };
    const notificationNodes = new Map(["notification-banner", "notification-message", "notification-undo", "notification-close"]
      .map((id) => [id, new FakeElement()]));
    const originalGetElementById = document.getElementById;
    const originalFetch = globalThis.fetch;
    const requests = [];
    const input = { tagName: "DIV", isContentEditable: true };
    function pressG(options = {}) {
      let prevented = false;
      refs.documentListeners.keydown({ key: "g", target: { tagName: "DIV" }, preventDefault: () => { prevented = true; }, ...options });
      return prevented;
    }
    async function expectTitle(title) {
      for (let attempt = 0; attempt < 40 && refs.title.textContent !== title; attempt += 1) {
        await new Promise((resolve) => setTimeout(resolve, 5));
      }
      assert.equal(refs.title.textContent, title);
      assert.equal((await getAllTasks()).find(({ id }) => id === task.id)?.title, title);
    }
    document.getElementById = (id) => notificationNodes.get(id) || (id === "task-list" ? null : originalGetElementById(id));
    window.setTimeout = () => 0;
    globalThis.fetch = async (_url, options) => {
      requests.push(JSON.parse(JSON.parse(options.body).messages.at(-1).content));
      const content = requests.length === 1 ? "Refill formula water, wash bottles, and refill diapers" : "Refill formula water";
      return { ok: true, json: async () => ({ choices: [{ message: { content } }] }) };
    };
    try {
      state.tasksCache = [task];
      await saveTask(task);
      initCalendarEventModal();
      openCalendarEventModal(eventMeta);
      assert.equal(pressG(), false);
      state.settingsCache = { ...state.settingsCache, fixGrammarEnabled: true, groqApiKey: "test" };
      assert.equal(pressG({ target: input }), false);
      assert.equal(pressG({ repeat: true }), false);
      assert.equal(pressG(), true);
      const status = notificationNodes.get("notification-message");
      for (let attempt = 0; attempt < 40 && status.textContent !== "No grammar changes"; attempt += 1) {
        await new Promise((resolve) => setTimeout(resolve, 5));
      }
      assert.equal(status.textContent, "No grammar changes");
      await expectTitle("Refil water");
      assert.equal(pressG(), true);
      await expectTitle("Refill formula water");
      assert.deepEqual(requests, Array(2).fill({ title: "Refil water", notes: "Water for the formula" }));
      assert.equal(isCalendarEventModalOpen(), true);
      await notificationNodes.get("notification-undo").onclick();
      await expectTitle("Refil water");
    } finally {
      cleanupCalendarEventModal();
      closeCalendarEventModal();
      document.getElementById = originalGetElementById;
      globalThis.fetch = originalFetch;
    }
  });

  it("shows the scheduled custom title and applies G and Undo to its exact TimeMap rule", async () => {
    const { getAllTasks, saveTask } = await import("../src/data/db.js");
    const rule = { day: 2, startTime: "09:00", endTime: "10:00", titleOverride: "Go to Santanna Row", linkOverride: "https://example.com/row" };
    const otherRule = { ...rule, startTime: "13:00", endTime: "14:00" };
    const task = { ...state.tasksCache[0], id: "calendar-override-grammar", title: "Go to Alum Rock library",
      notes: "", scheduledStart: "2026-01-06T17:30:00.000Z", timeMapOverrides: { "tm-1": { contentOnly: true, rules: [rule, otherRule] } } };
    const occurrence = { taskId: task.id, timeMapId: "tm-1", start: new Date(2026, 0, 6, 9, 30), end: new Date(2026, 0, 6, 10) };
    const notificationNodes = new Map(["notification-banner", "notification-message", "notification-undo", "notification-close"]
      .map((id) => [id, new FakeElement()]));
    const originalGetElementById = document.getElementById;
    const originalFetch = globalThis.fetch;
    document.getElementById = (id) => notificationNodes.get(id) || (id === "task-list" ? null : originalGetElementById(id));
    window.setTimeout = () => 0;
    globalThis.fetch = async (_url, options) => {
      const { messages } = JSON.parse(options.body);
      assert.equal(messages.at(-1).content, rule.titleOverride);
      return { ok: true, json: async () => ({ choices: [{ message: { content: "Go to Santana Row" } }] }) };
    };

    async function expectRuleTitle(title) {
      for (let attempt = 0; attempt < 40 && refs.title.textContent !== title; attempt += 1) {
        await new Promise((resolve) => setTimeout(resolve, 5));
      }
      assert.equal(refs.title.textContent, title);
      const saved = (await getAllTasks()).find(({ id }) => id === task.id);
      assert.equal(saved.title, task.title);
      assert.equal(saved.scheduledStart, task.scheduledStart);
      assert.deepEqual(saved.timeMapOverrides["tm-1"], { contentOnly: true, rules: [{ ...rule, titleOverride: title }, otherRule] });
    }

    try {
      state.tasksCache = [task];
      state.settingsCache = { ...state.settingsCache, fixGrammarEnabled: true, groqApiKey: "test" };
      await saveTask(task);
      initCalendarEventModal();
      openCalendarEventModal(occurrence);
      assert.equal(refs.title.textContent, rule.titleOverride);
      assert.equal(findByTestId(refs.title, "calendar-event-title-override-icon")[0].attributes["data-skedpal-tooltip"], `Base task: ${task.title}`);
      refs.documentListeners.keydown({ key: "g", target: { tagName: "DIV" } });
      await expectRuleTitle("Go to Santana Row");
      await notificationNodes.get("notification-undo").onclick();
      await expectRuleTitle(rule.titleOverride);
    } finally {
      cleanupCalendarEventModal();
      closeCalendarEventModal();
      document.getElementById = originalGetElementById;
      globalThis.fetch = originalFetch;
    }
  });

  it("returns false when modal lacks a classList", () => {
    const originalModal = domRefs.calendarEventModal;
    domRefs.calendarEventModal = {};
    assert.strictEqual(isCalendarEventModalOpen(), false);
    domRefs.calendarEventModal = originalModal;
  });

  it("uses action handlers without an explicit event object", () => {
    domRefs.calendarEventModalActionButtons = refs.actions;
    initCalendarEventModal();
    assert.doesNotThrow(() => refs.actions[0].listeners.click.call(refs.actions[0]));
  });

  it("skips defer action when the input is unavailable", () => {
    const originalGetElementById = document.getElementById;
    const originalDeferInput = domRefs.calendarEventModalDeferInput;
    document.getElementById = (id) =>
      id === "calendar-event-modal-defer-date" ? null : originalGetElementById(id);
    domRefs.calendarEventModalDeferInput = null;
    const eventMeta = {
      taskId: "task-1",
      timeMapId: "tm-1",
      start: new Date(2026, 0, 6, 9, 0, 0),
      end: new Date(2026, 0, 6, 10, 30, 0)
    };

    initCalendarEventModal();
    openCalendarEventModal(eventMeta);
    refs.actions[2].listeners.click({ currentTarget: refs.actions[2] });

    assert.strictEqual(refs.defer.lastDispatched, undefined);
    document.getElementById = originalGetElementById;
    domRefs.calendarEventModalDeferInput = originalDeferInput;
  });

  it("does not register outside-click dismissal", () => {
    initCalendarEventModal();
    assert.strictEqual(refs.documentListeners.click, undefined);
  });

  it("keeps the modal open without an outside-click listener", () => {
    const panel = { className: "calendar-event-modal__panel", style: {} };
    refs.modal.querySelector = (selector) =>
      selector === ".calendar-event-modal__panel" ? panel : null;
    const eventMeta = {
      taskId: "task-1",
      timeMapId: "tm-1",
      start: new Date(2026, 0, 6, 9, 0, 0),
      end: new Date(2026, 0, 6, 10, 30, 0)
    };

    initCalendarEventModal();
    openCalendarEventModal(eventMeta);
    assert.strictEqual(refs.modal.classList.contains("hidden"), false);
  });

  it("returns early for external modal with missing references", () => {
    const originalModal = domRefs.calendarEventModal;
    domRefs.calendarEventModal = null;
    assert.doesNotThrow(() => openExternalEventModal(null));
    domRefs.calendarEventModal = originalModal;
  });

  it("returns early when opening an external modal without an event", () => {
    initCalendarEventModal();
    openExternalEventModal(null, { dataset: { eventExternalId: "ignored" } });

    assert.strictEqual(refs.modal.classList.contains("hidden"), true);
  });

  it("dispatches external delete through the anchor action button", () => {
    let clicked = false;
    const externalEvent = {
      id: "ext-1",
      title: "External delete",
      start: new Date(2026, 0, 8, 8, 0, 0),
      end: new Date(2026, 0, 8, 9, 0, 0)
    };
    const anchor = {
      querySelector: (selector) => (
        selector === "[data-calendar-event-delete]"
          ? { click: () => { clicked = true; } }
          : null
      )
    };

    initCalendarEventModal();
    openExternalEventModal(externalEvent, anchor);
    const deleteAction = getActionButton(refs, "delete");
    deleteAction.listeners.click({ currentTarget: deleteAction });

    assert.strictEqual(clicked, true);
    assert.strictEqual(refs.modal.classList.contains("hidden"), true);
  });

  it("initializes safely when modal fallback queries are unavailable", () => {
    domRefs.calendarEventModalActionButtons = [];
    domRefs.calendarEventModalCloseButtons = [];
    refs.modal.querySelectorAll = null;

    assert.doesNotThrow(() => initCalendarEventModal());
    assert.strictEqual(refs.documentListeners.click, undefined);
  });

  it("falls back to opening the external event link when inline edit is unavailable", async () => {
    let openedLink = null;
    window.open = (url) => {
      openedLink = url;
    };
    const externalEvent = {
      id: "ext-2",
      title: "External edit fallback",
      link: "https://calendar.google.com/event?eid=ext-2",
      start: new Date(2026, 0, 8, 8, 0, 0),
      end: new Date(2026, 0, 8, 9, 0, 0)
    };

    initCalendarEventModal();
    openExternalEventModal(externalEvent, { dataset: {} });
    const editAction = getActionButton(refs, "edit");
    await editAction.listeners.click({ currentTarget: editAction });

    assert.strictEqual(openedLink, externalEvent.link);
    assert.strictEqual(refs.modal.classList.contains("hidden"), true);
  });

  it("closes the external preview before a duplicate form can finish opening", async () => {
    const externalEvent = {
      id: "ext-duplicate",
      title: "External duplicate",
      start: new Date(2026, 0, 8, 8, 0, 0),
      end: new Date(2026, 0, 8, 9, 0, 0)
    };

    initCalendarEventModal();
    openExternalEventModal(externalEvent, { dataset: {} });
    const duplicateAction = getActionButton(refs, "duplicate");
    await duplicateAction.listeners.click({ currentTarget: duplicateAction });

    assert.strictEqual(refs.modal.classList.contains("hidden"), true);
  });

  it("keeps the modal open when clicking outside the panel", () => {
    const panel = new FakeElement("div");
    panel.className = "calendar-event-modal__panel";
    refs.modal.querySelector = (selector) =>
      selector === ".calendar-event-modal__panel" ? panel : null;
    refs.modal.appendChild(panel);
    const eventMeta = {
      taskId: "task-1",
      timeMapId: "tm-1",
      start: new Date(2026, 0, 6, 9, 0, 0),
      end: new Date(2026, 0, 6, 10, 30, 0)
    };

    initCalendarEventModal();
    openCalendarEventModal(eventMeta);
    assert.strictEqual(refs.modal.classList.contains("hidden"), false);

    assert.strictEqual(refs.documentListeners.click, undefined);
    assert.strictEqual(refs.modal.classList.contains("hidden"), false);
  });

  it("keeps the modal open when clicking on another calendar event", () => {
    const panel = new FakeElement("div");
    panel.className = "calendar-event-modal__panel";
    refs.modal.querySelector = (selector) =>
      selector === ".calendar-event-modal__panel" ? panel : null;
    refs.modal.appendChild(panel);
    const eventMeta = {
      taskId: "task-1",
      timeMapId: "tm-1",
      start: new Date(2026, 0, 6, 9, 0, 0),
      end: new Date(2026, 0, 6, 10, 30, 0)
    };

    initCalendarEventModal();
    openCalendarEventModal(eventMeta);
    assert.strictEqual(refs.modal.classList.contains("hidden"), false);

    assert.strictEqual(refs.modal.classList.contains("hidden"), false);
  });
});
