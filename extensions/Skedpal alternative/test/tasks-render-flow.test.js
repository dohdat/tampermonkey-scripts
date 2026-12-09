import assert from "assert";
import { beforeEach, describe, it } from "mocha";
import { SUBSECTION_HOLD_UNTIL_RELEASE } from "../src/constants.js";

class FakeElement {
  constructor(tagName = "div") {
    this.tagName = String(tagName || "div").toUpperCase();
    this.children = [];
    this.parentElement = null;
    this.ownerDocument = null;
    this.dataset = {};
    this.attributes = {};
    this.style = {};
    this.textContent = "";
    this._className = "";
    this._classSet = new Set();
    this._innerHTML = "";
    this.offsetWidth = 100;
    Object.defineProperty(this, "className", {
      enumerable: true,
      get: () => this._className,
      set: (value) => {
        this._className = String(value || "");
        this._classSet = new Set(this._className.split(/\s+/).filter(Boolean));
      }
    });
    Object.defineProperty(this, "innerHTML", {
      enumerable: true,
      get: () => this._innerHTML,
      set: (value) => {
        this._innerHTML = String(value || "");
        if (this._innerHTML === "") {
          const doc = this.ownerDocument;
          if (doc?.activeElement !== this && this.contains(doc?.activeElement)) {doc.activeElement = doc.body;}
          this.children = [];
        }
      }
    });
    this.classList = {
      add: (...names) => {
        names.forEach((name) => this._classSet.add(name));
        this._className = Array.from(this._classSet).join(" ");
      },
      remove: (...names) => {
        names.forEach((name) => this._classSet.delete(name));
        this._className = Array.from(this._classSet).join(" ");
      },
      contains: (name) => this._classSet.has(name),
      toggle: (name, force) => {
        const shouldAdd = force === undefined ? !this._classSet.has(name) : Boolean(force);
        if (shouldAdd) {
          this._classSet.add(name);
        } else {
          this._classSet.delete(name);
        }
        this._className = Array.from(this._classSet).join(" ");
        return shouldAdd;
      }
    };
  }

  appendChild(child) {
    if (!child) {return child;}
    if (child.tagName === "FRAGMENT") {
      (child.children || []).forEach((nested) => this.appendChild(nested));
      return child;
    }
    if (child.parentElement) {
      child.parentElement.removeChild(child);
    }
    child.parentElement = this;
    child.ownerDocument = this.ownerDocument;
    this.children.push(child);
    return child;
  }

  insertBefore(child, reference) {
    const index = this.children.indexOf(reference);
    if (index < 0) {return this.appendChild(child);}
    child.parentElement = this;
    child.ownerDocument = this.ownerDocument;
    this.children.splice(index, 0, child);
    return child;
  }

  removeChild(child) {
    this.children = this.children.filter((node) => node !== child);
    if (child?.parentElement === this) {
      child.parentElement = null;
    }
    return child;
  }

  remove() {
    this.parentElement?.removeChild(this);
  }

  replaceChildren(...children) {
    this.children = [];
    children.forEach((child) => this.appendChild(child));
  }

  setAttribute(name, value) {
    const normalized = String(value);
    this.attributes[name] = normalized;
    if (name.startsWith("data-")) {
      const key = name
        .slice(5)
        .replace(/-([a-z])/g, (_, letter) => letter.toUpperCase());
      this.dataset[key] = normalized;
    }
  }

  removeAttribute(name) {
    delete this.attributes[name];
  }

  getAttribute(name) {
    return this.attributes[name];
  }

  addEventListener() {}

  removeEventListener() {}

  contains(node) {
    return this === node || this.children.some((child) => child.contains(node));
  }

  focus() {
    this.ownerDocument.activeElement = this;
  }

  querySelector(selector) {
    return this.querySelectorAll(selector)[0] || null;
  }

  querySelectorAll(selector) {
    const results = [];
    const testAttrMatch = selector.match(/^\[data-test-skedpal=['"](.+)['"]\]$/);
    const visit = (node) => {
      (node.children || []).forEach((child) => {
        if (testAttrMatch && child.attributes["data-test-skedpal"] === testAttrMatch[1]) {
          results.push(child);
        }
        visit(child);
      });
    };
    visit(this);
    return results;
  }

  getBoundingClientRect() {
    return {
      top: 0,
      left: 0,
      width: 320,
      height: 120,
      right: 320,
      bottom: 120
    };
  }
}

const elementsById = new Map();
let documentStub;

function registerElement(id, element) {
  elementsById.set(id, element);
  element.ownerDocument = documentStub;
  return element;
}

function findByTestAttr(root, testId) {
  return root.querySelectorAll(`[data-test-skedpal='${testId}']`)[0] || null;
}

function getDirectChildrenByTestAttr(root, testId) {
  return (root?.children || []).filter(
    (child) => child.attributes?.["data-test-skedpal"] === testId
  );
}

function installDomStubs() {
  documentStub = {
    body: new FakeElement("body"),
    head: new FakeElement("head"),
    documentElement: new FakeElement("html"),
    createElement(tagName) {
      const element = new FakeElement(tagName);
      element.ownerDocument = documentStub;
      return element;
    },
    createDocumentFragment() {
      const fragment = new FakeElement("fragment");
      fragment.ownerDocument = documentStub;
      return fragment;
    },
    querySelector() {
      return null;
    },
    querySelectorAll() {
      return [];
    },
    getElementById(id) {
      return elementsById.get(id) || null;
    },
    addEventListener() {},
    removeEventListener() {}
  };
  documentStub.body.ownerDocument = documentStub;
  documentStub.head.ownerDocument = documentStub;
  documentStub.documentElement.ownerDocument = documentStub;
  global.document = documentStub;
  global.window = {
    addEventListener() {},
    removeEventListener() {},
    requestAnimationFrame(callback) {
      callback();
      return 1;
    },
    cancelAnimationFrame() {},
    getComputedStyle() {
      return { rowGap: "8px", gap: "8px" };
    },
    innerWidth: 1280
  };
  global.requestAnimationFrame = global.window.requestAnimationFrame;
  global.cancelAnimationFrame = global.window.cancelAnimationFrame;
}

installDomStubs();

const { domRefs, TASK_ZONE_CLASS, TASK_ZOOM_ENTER_CLASS } = await import("../src/ui/constants.js");
const { state } = await import("../src/ui/state/page-state.js");
const { cancelTaskZoomPrewarm, prewarmTaskZoomFilter, releaseTaskList, renderTasks } =
  await import("../src/ui/tasks/tasks-render.js");

describe("tasks render flow", () => {
  let taskList;

  beforeEach(() => {
    elementsById.clear();
    installDomStubs();
    taskList = registerElement("task-list", new FakeElement("div"));
    domRefs.taskList = taskList;
    domRefs.tasksView = new FakeElement("section");
    domRefs.taskFloatingPanels = new FakeElement("div");
    domRefs.tasksCalendarSplitWrap = new FakeElement("div");
    state.settingsCache = {
      ...state.settingsCache,
      sections: [],
      subsections: {}
    };
    state.zoomFilter = null;
    state.collapsedSections = new Set();
    state.collapsedSubsections = new Set();
    state.collapsedFutureTaskZones = new Set();
    state.collapsedTasks = new Set();
    state.expandedTaskDetails = new Set();
    cancelTaskZoomPrewarm();
  });

  it("renders the empty state when there are no visible sections", () => {
    state.zoomFilter = { type: "section", sectionId: "missing" };

    renderTasks([], []);

    assert.ok(taskList.innerHTML.includes("No sections yet"));
  });

  it("puts the Later count beside the zoomed subsection title and keeps Add task last", () => {
    state.settingsCache.sections = [{ id: "personal", name: "Personal" }];
    state.settingsCache.subsections = { personal: [{ id: "fixing", name: "Fixing/Cleaning" }] };
    state.zoomFilter = { type: "subsection", sectionId: "personal", subsectionId: "fixing" };
    const tasks = [
      { id: "active", title: "Active task", order: 1 },
      { id: "future-a", title: "Future task A", order: 2, startFrom: "2999-01-01" },
      { id: "future-b", title: "Future task B", order: 3, startFrom: "2999-01-02" }
    ].map((task) => ({ ...task, section: "personal", subsection: "fixing", timeMapIds: [] }));

    renderTasks(tasks, []);

    const heading = findByTestAttr(taskList, "subsection-title");
    const title = findByTestAttr(heading, "subsection-title-text");
    const toggle = heading.children[heading.children.indexOf(title) + 1];
    const taskZone = findByTestAttr(taskList, "subsection-task-zone");
    assert.strictEqual(title.textContent, "Fixing/Cleaning");
    assert.strictEqual(toggle.getAttribute("data-test-skedpal"), "task-future-start-toggle");
    assert.strictEqual(toggle.getAttribute("aria-label"), "Later, 2 tasks");
    assert.strictEqual(toggle.getAttribute("aria-controls"), taskZone.id);
    assert.deepStrictEqual(taskZone.children.map((node) => node.dataset.taskId || node.dataset.testSkedpal), [
      "active", "future-a", "future-b", "task-add-row"
    ]);
  });

  it("keeps the open Notes editor through another task's completion and undo", () => {
    state.settingsCache.sections = Array.from({ length: 4 }, (_, index) => ({ id: `section-${index}`, name: `Section ${index}` }));
    const task = { id: "with-notes", title: "Notes", section: "section-3", timeMapIds: [], durationMin: 30, notes: "Keep this editor" };
    const other = { id: "to-complete", title: "Complete this", section: "section-3", timeMapIds: [], durationMin: 30 };
    const frames = [];
    global.requestAnimationFrame = (callback) => frames.push(callback);
    state.expandedTaskDetails.add(task.id);
    try {
      renderTasks([task, other], []);
      while (frames.length) {frames.shift()();}
      const holder = findByTestAttr(taskList, "task-notes-editorjs");
      assert.ok(holder);
      holder.scrollTop = 84;

      renderTasks([{ ...task }, { ...other, completed: true }], [], { preserveNotes: true });
      assert.strictEqual(findByTestAttr(taskList, "task-notes-editorjs"), holder);
      assert.strictEqual(holder.scrollTop, 84);
      assert.deepStrictEqual(taskList.querySelectorAll("[data-test-skedpal='task-card']").map((card) => card.dataset.taskId), [task.id]);
      assert.strictEqual(frames.length, 0);

      renderTasks([{ ...task }, { ...other, completed: false }], [], { preserveNotes: true });
      assert.strictEqual(findByTestAttr(taskList, "task-notes-editorjs"), holder);
      assert.strictEqual(taskList.querySelectorAll("[data-test-skedpal='task-card']").length, 2);
    } finally {
      releaseTaskList();
      global.requestAnimationFrame = global.window.requestAnimationFrame;
    }
  });

  it("remounts Notes when the stored note was changed elsewhere", () => {
    state.settingsCache.sections = [{ id: "work", name: "Work" }];
    const task = { id: "with-updated-notes", title: "Notes", section: "work", timeMapIds: [], durationMin: 30, notes: "Before" };
    state.expandedTaskDetails.add(task.id);
    try {
      renderTasks([task], []);
      const first = findByTestAttr(taskList, "task-notes-editorjs");
      renderTasks([{ ...task, notes: "Changed elsewhere" }], [], { preserveNotes: true });
      const refreshed = findByTestAttr(taskList, "task-notes-editorjs");
      assert.ok(first && refreshed);
      assert.notStrictEqual(refreshed, first);
    } finally {
      releaseTaskList();
    }
  });

  [null, { type: "task", taskId: "task-1", sectionId: "section-1" }].forEach((zoomFilter) => {
    it(`restores the focused task card after rendering the ${zoomFilter ? "zoomed task" : "task list"}`, () => {
      state.zoomFilter = zoomFilter;
      state.settingsCache.sections = [{ id: "section-1", name: "Work" }];
      const tasks = [{ id: "task-1", title: "Draft roadmap", section: "section-1", timeMapIds: [] }];
      renderTasks(tasks, []);
      const previousCard = findByTestAttr(taskList, "task-card");
      previousCard.focus();

      renderTasks(tasks, []);

      const newCard = findByTestAttr(taskList, "task-card");
      assert.ok(newCard !== previousCard, "The refresh should replace the old card");
      assert.ok(document.activeElement === newCard, "The replacement card should receive focus");
    });
  });

  it("keeps focus on a navigation control focused during a batched task refresh", () => {
    state.settingsCache.sections = Array.from({ length: 4 }, (_, index) => ({ id: `section-${index}`, name: `Section ${index}` }));
    const tasks = [{ id: "task-1", title: "Draft roadmap", section: "section-3", timeMapIds: [] }];
    renderTasks(tasks, []);
    findByTestAttr(taskList, "task-card").focus();

    const frames = [];
    global.requestAnimationFrame = (callback) => frames.push(callback);
    try {
      renderTasks(tasks, []);
      assert.ok(frames.length);
      const navigation = document.createElement("button");
      navigation.focus();
      while (frames.length) {frames.shift()();}
      assert.ok(document.activeElement === navigation, "The refresh should leave the navigation control focused");
    } finally {
      global.requestAnimationFrame = global.window.requestAnimationFrame;
    }
  });

  it("mounts visible rows immediately during a large refresh and when opening a subsection", () => {
    const previousObserver = global.IntersectionObserver;
    const previousTasks = state.tasksCache;
    const frames = [];
    global.requestAnimationFrame = (callback) => frames.push(callback);
    document.documentElement.clientHeight = 500;
    document.scrollingElement = { scrollTop: 0 };
    global.IntersectionObserver = class {
      observe(card) {
        const index = Number(card.dataset.taskId);
        card.isConnected = true;
        card.getBoundingClientRect = () => {
          const top = index * 34 - document.scrollingElement.scrollTop;
          return { top, bottom: top + 30, height: 30 };
        };
      }
      disconnect() {}
    };
    state.settingsCache.sections = Array.from({ length: 5 }, (_, index) => ({ id: `section-${index}`, name: `Section ${index}` }));
    const tasks = Array.from({ length: 65 }, (_, index) => ({
      id: String(index), title: `Task ${index}`, section: "section-4", order: index, timeMapIds: [], durationMin: 30
    }));
    try {
      state.tasksCache = tasks;
      renderTasks(tasks, []);
      assert.ok(frames.length, "initial navigation still batches rendering");
      while (frames.length) {frames.shift()();}
      document.scrollingElement.scrollTop = 1600;

      const editedTasks = tasks.map((task) => task.id === "52" ? { ...task, title: "Edited title" } : task);
      state.tasksCache = editedTasks;
      renderTasks(editedTasks, []);

      const cards = taskList.querySelectorAll("[data-test-skedpal='task-card']");
      assert.strictEqual(cards.length, tasks.length);
      assert.strictEqual(document.scrollingElement.scrollTop, 1600);
      assert.strictEqual(frames.length, 0);
      assert.ok(findByTestAttr(cards[52], "task-title-row"));
      assert.ok(findByTestAttr(cards[52], "task-title").innerHTML.includes("Edited title"));
      assert.strictEqual(cards[0].dataset.taskViewportPlaceholder, "true");
      assert.strictEqual(findByTestAttr(cards[0], "task-title-row"), null);

      state.settingsCache.subsections = {
        "section-4": [{ id: "sub-1", name: "Favorite", parentId: "" }]
      };
      state.zoomFilter = { type: "subsection", sectionId: "section-4", subsectionId: "sub-1" };
      state.tasksCache = editedTasks.map((task) => ({ ...task, subsection: "sub-1" }));
      document.documentElement.clientHeight = 220;
      document.scrollingElement.scrollTop = 0;
      renderTasks(state.tasksCache, []);

      const favoriteCards = taskList.querySelectorAll("[data-test-skedpal='task-card']");
      assert.ok(findByTestAttr(favoriteCards[0], "task-title-row"));
      assert.strictEqual(favoriteCards.at(-1).dataset.taskViewportPlaceholder, "true");
    } finally {
      releaseTaskList();
      global.IntersectionObserver = previousObserver;
      global.requestAnimationFrame = global.window.requestAnimationFrame;
      state.tasksCache = previousTasks;
    }
  });

  it("renders section and subsection containers for visible tasks", () => {
    state.settingsCache = {
      ...state.settingsCache,
      sections: [{ id: "section-1", name: "Work" }],
      subsections: {
        "section-1": [{ id: "sub-1", name: "Planning", parentId: "" }]
      }
    };

    renderTasks(
      [
        {
          id: "task-1",
          title: "Draft roadmap",
          section: "section-1",
          subsection: "sub-1",
          order: 1,
          timeMapIds: [],
          priority: 3,
          durationMin: 30,
          minBlockMin: 30,
          completed: false
        }
      ],
      []
    );

    assert.strictEqual(taskList.querySelectorAll("[data-test-skedpal='section-title-row']").length, 1);
    assert.strictEqual(taskList.querySelectorAll("[data-test-skedpal='subsection-card']").length, 1);
    assert.strictEqual(taskList.querySelectorAll("[data-test-skedpal='task-add-row']").length, 1);
  });

  it("renders fallback labels instead of uuid-like section and subsection names", () => {
    const sectionUuid = "0a0bb949-8d32-46a1-9459-e173eaaeb809";
    const subsectionUuid = "63dd8b80-9cf4-45e2-bbce-cbd6a5577403";
    state.settingsCache = {
      ...state.settingsCache,
      sections: [{ id: "section-uuid", name: sectionUuid }],
      subsections: {
        "section-uuid": [{ id: "sub-uuid", name: subsectionUuid, parentId: "" }]
      }
    };

    renderTasks(
      [
        {
          id: "task-1",
          title: "Change battery for keypad",
          section: "section-uuid",
          subsection: "sub-uuid",
          order: 1,
          timeMapIds: [],
          priority: 3,
          durationMin: 30,
          minBlockMin: 30,
          completed: false
        }
      ],
      []
    );

    const sectionTitle = taskList.querySelector("[data-test-skedpal='section-title-text']");
    const subsectionTitle = taskList.querySelector("[data-test-skedpal='subsection-title-text']");

    assert.strictEqual(sectionTitle.textContent, "Untitled section");
    assert.strictEqual(subsectionTitle.textContent, "Unnamed subsection");
  });

  it("prewarms a section zoom render without changing the current zoom", () => {
    const tasks = [
      {
        id: "task-1",
        title: "Current favorite",
        section: "section-1",
        subsection: "",
        order: 1,
        timeMapIds: [],
        completed: false
      },
      {
        id: "task-2",
        title: "Next favorite",
        section: "section-2",
        subsection: "",
        order: 1,
        timeMapIds: [],
        completed: false
      }
    ];
    state.settingsCache = {
      ...state.settingsCache,
      sections: [
        { id: "section-1", name: "Work" },
        { id: "section-2", name: "Home" }
      ],
      subsections: {}
    };
    state.zoomFilter = { type: "section", sectionId: "section-1" };

    const didPrewarm = prewarmTaskZoomFilter({ type: "section", sectionId: "section-2" }, tasks, []);

    assert.strictEqual(didPrewarm, true);
    assert.deepStrictEqual(state.zoomFilter, { type: "section", sectionId: "section-1" });
    state.zoomFilter = { type: "section", sectionId: "section-2" };
    renderTasks(tasks, []);
    const titleTexts = taskList.querySelectorAll("[data-test-skedpal='section-title-text']");
    assert.strictEqual(titleTexts.length, 1);
    assert.strictEqual(titleTexts[0].textContent, "Home");
  });

  it("marks scheduling-disabled subsections in the header", () => {
    state.settingsCache = {
      ...state.settingsCache,
      sections: [{ id: "section-1", name: "Work" }],
      subsections: {
        "section-1": [{ id: "sub-1", name: "Planning", parentId: "", schedulingDisabled: true }]
      }
    };

    renderTasks([], []);

    const badge = taskList.querySelector("[data-test-skedpal='subsection-scheduling-disabled-badge']");
    assert.ok(badge);
    assert.strictEqual(
      badge.attributes["data-skedpal-tooltip"],
      "Do not schedule tasks in this subsection"
    );
    assert.strictEqual(badge.textContent, "");
  });

  it("makes subsection drag handles zoomable", () => {
    state.settingsCache = {
      ...state.settingsCache,
      sections: [{ id: "section-1", name: "Work" }],
      subsections: {
        "section-1": [{ id: "sub-1", name: "Planning", parentId: "" }]
      }
    };

    renderTasks([], []);

    const dragHandle = findByTestAttr(taskList, "subsection-drag-handle");
    assert.ok(dragHandle);
    assert.strictEqual(dragHandle.dataset.subsectionDragHandle, "sub-1");
    assert.strictEqual(dragHandle.dataset.zoomSection, "section-1");
    assert.strictEqual(dragHandle.dataset.zoomSubsection, "sub-1");
    assert.strictEqual(
      dragHandle.attributes["data-skedpal-tooltip"],
      "Click to zoom; drag to move"
    );
    assert.strictEqual(
      dragHandle.attributes["aria-label"],
      "Zoom into subsection or drag subsection"
    );
  });

  it("renders subsection hold controls, on-hold badges, and faded held tasks", () => {
    state.settingsCache = {
      ...state.settingsCache,
      sections: [{ id: "section-1", name: "Work" }],
      subsections: {
        "section-1": [{
          id: "sub-1",
          name: "Planning",
          parentId: "",
          schedulingHoldUntil: SUBSECTION_HOLD_UNTIL_RELEASE
        }, {
          id: "sub-2",
          name: "Later",
          parentId: "sub-1"
        }]
      }
    };

    renderTasks([
      {
        id: "task-1",
        title: "Held task",
        section: "section-1",
        subsection: "sub-1",
        durationMin: 30,
        priority: 3
      },
      {
        id: "task-2",
        title: "Date-time held task",
        section: "section-1",
        subsection: "sub-2",
        durationMin: 30,
        priority: 3
      }
    ], []);

    const holdButtons = taskList.querySelectorAll("[data-test-skedpal='subsection-hold-btn']");
    const holdBtn = holdButtons[0];
    const childHoldBtn = holdButtons[1];
    const taskCards = taskList.querySelectorAll("[data-test-skedpal='task-card']");
    const taskHoldIcons = taskList.querySelectorAll("[data-test-skedpal='task-summary-on-hold']");

    assert.ok(holdBtn);
    assert.ok(childHoldBtn);
    assert.strictEqual(holdButtons.length, 2);
    assert.strictEqual(holdBtn.dataset.holdSubsection, "sub-1");
    assert.strictEqual(holdBtn.dataset.holdSourceSubsection, "sub-1");
    assert.strictEqual(holdBtn.dataset.holdInherited, "false");
    assert.strictEqual(holdBtn.dataset.parentSection, "section-1");
    assert.strictEqual(holdBtn.dataset.holdActive, "true");
    assert.strictEqual(holdBtn.dataset.holdUntil, SUBSECTION_HOLD_UNTIL_RELEASE);
    assert.strictEqual(childHoldBtn.dataset.holdSubsection, "sub-2");
    assert.strictEqual(childHoldBtn.dataset.holdSourceSubsection, "sub-1");
    assert.strictEqual(childHoldBtn.dataset.holdInherited, "true");
    assert.strictEqual(childHoldBtn.dataset.holdActive, "true");
    assert.strictEqual(childHoldBtn.dataset.holdUntil, SUBSECTION_HOLD_UNTIL_RELEASE);
    assert.ok(holdBtn.className.includes("subsection-hold-active"));
    assert.ok(childHoldBtn.className.includes("subsection-hold-active"));
    assert.strictEqual(taskList.querySelectorAll("[data-test-skedpal='subsection-scheduling-on-hold-badge']").length, 0);
    assert.strictEqual(holdBtn.attributes["data-skedpal-tooltip"], "Release hold");
    assert.strictEqual(childHoldBtn.attributes["data-skedpal-tooltip"], "Release hold");
    const taskCard = taskCards.find((card) => card.dataset.taskId === "task-1");
    const childTaskCard = taskCards.find((card) => card.dataset.taskId === "task-2");
    assert.ok(taskCard.className.includes("task-card--on-hold"));
    assert.ok(childTaskCard.className.includes("task-card--on-hold"));
    assert.strictEqual(taskCard.dataset.schedulingOnHold, "true");
    assert.strictEqual(childTaskCard.dataset.schedulingOnHold, "true");
    taskHoldIcons.forEach((icon) => {
      assert.strictEqual(icon.tagName, "BUTTON");
      assert.strictEqual(icon.dataset.parentSection, "section-1");
      assert.strictEqual(icon.dataset.holdSubsection, "sub-1");
      assert.strictEqual(icon.dataset.holdActive, "true");
      assert.ok(icon.className.includes("task-summary-status-icon--action"));
      assert.strictEqual(icon.attributes["data-skedpal-tooltip"], "On hold until release");
    });
  });

  it("omits the section quick add row when the section has subsections", () => {
    state.settingsCache = {
      ...state.settingsCache,
      sections: [{ id: "section-1", name: "Work" }],
      subsections: {
        "section-1": [{ id: "sub-1", name: "Planning", parentId: "" }]
      }
    };

    renderTasks([], []);

    const sectionBody = findByTestAttr(taskList, "section-body");

    assert.ok(sectionBody);
    assert.strictEqual(getDirectChildrenByTestAttr(sectionBody, "task-add-row").length, 0);
    assert.strictEqual(taskList.querySelectorAll("[data-test-skedpal='task-add-row']").length, 1);
  });

  it("keeps the section quick add row when the section has no subsections", () => {
    state.settingsCache = {
      ...state.settingsCache,
      sections: [{ id: "section-1", name: "Work" }],
      subsections: {}
    };

    renderTasks([], []);

    const sectionBody = findByTestAttr(taskList, "section-body");
    const sectionTaskZone = getDirectChildrenByTestAttr(sectionBody, "section-task-zone")[0];
    const sectionAddRows = getDirectChildrenByTestAttr(sectionTaskZone, "task-add-row");

    assert.ok(sectionTaskZone);
    assert.ok(sectionTaskZone.classList.contains(TASK_ZONE_CLASS));
    assert.strictEqual(sectionTaskZone.dataset.dropSection, "section-1");
    assert.strictEqual(sectionTaskZone.dataset.dropSubsection, "");
    assert.strictEqual(sectionAddRows.length, 1);
    assert.strictEqual(sectionAddRows[0].dataset.sectionId, "section-1");
    assert.strictEqual(sectionAddRows[0].dataset.subsectionId, "");
  });

  it("wraps ungrouped section tasks in a sortable drop zone", () => {
    state.settingsCache = {
      ...state.settingsCache,
      sections: [{ id: "section-1", name: "Work" }],
      subsections: {
        "section-1": [{ id: "sub-1", name: "Planning", parentId: "" }]
      }
    };

    renderTasks(
      [
        {
          id: "task-root",
          title: "Root task",
          section: "section-1",
          subsection: "",
          order: 1,
          timeMapIds: [],
          priority: 3,
          durationMin: 30,
          minBlockMin: 30,
          completed: false
        }
      ],
      []
    );

    const sectionBody = findByTestAttr(taskList, "section-body");
    const sectionTaskZone = getDirectChildrenByTestAttr(sectionBody, "section-task-zone")[0];

    assert.ok(sectionTaskZone);
    assert.ok(sectionTaskZone.classList.contains(TASK_ZONE_CLASS));
    assert.strictEqual(sectionTaskZone.dataset.dropSection, "section-1");
    assert.strictEqual(sectionTaskZone.dataset.dropSubsection, "");
    assert.strictEqual(sectionTaskZone.children[0].dataset.taskId, "task-root");
  });

  it("omits a subsection quick add row when the subsection has child subsections", () => {
    state.settingsCache = {
      ...state.settingsCache,
      sections: [{ id: "section-1", name: "Work" }],
      subsections: {
        "section-1": [
          { id: "sub-parent", name: "Parent", parentId: "" },
          { id: "sub-child", name: "Child", parentId: "sub-parent" }
        ]
      }
    };

    renderTasks([], []);

    const addRows = taskList.querySelectorAll("[data-test-skedpal='task-add-row']");

    assert.strictEqual(addRows.length, 1);
    assert.strictEqual(addRows[0].dataset.sectionId, "section-1");
    assert.strictEqual(addRows[0].dataset.subsectionId, "sub-child");
    assert.strictEqual(
      taskList.querySelectorAll("[data-test-skedpal='subsection-task-zone-wrap']").length,
      1
    );
  });

  it("shows a hidden task count when a subsection is collapsed", () => {
    state.settingsCache = {
      ...state.settingsCache,
      sections: [{ id: "section-1", name: "Work" }],
      subsections: {
        "section-1": [
          { id: "sub-parent", name: "Parent", parentId: "" },
          { id: "sub-child", name: "Child", parentId: "sub-parent" }
        ]
      }
    };
    state.collapsedSubsections = new Set(["sub-parent"]);

    renderTasks(
      [
        {
          id: "task-1",
          title: "Parent task",
          section: "section-1",
          subsection: "sub-parent",
          order: 1,
          timeMapIds: [],
          priority: 3,
          durationMin: 30,
          minBlockMin: 30,
          completed: false
        },
        {
          id: "task-2",
          title: "Child subsection parent task",
          section: "section-1",
          subsection: "sub-child",
          order: 2,
          timeMapIds: [],
          priority: 3,
          durationMin: 30,
          minBlockMin: 30,
          completed: false
        },
        {
          id: "task-3",
          title: "Child subtask",
          section: "section-1",
          subsection: "sub-child",
          subtaskParentId: "task-1",
          order: 3,
          timeMapIds: [],
          priority: 3,
          durationMin: 30,
          minBlockMin: 30,
          completed: false
        },
        {
          id: "task-4",
          title: "Completed child task",
          section: "section-1",
          subsection: "sub-child",
          order: 4,
          timeMapIds: [],
          priority: 3,
          durationMin: 30,
          minBlockMin: 30,
          completed: true
        }
      ],
      []
    );

    const counts = taskList.querySelectorAll("[data-test-skedpal='subsection-collapsed-task-count']");

    assert.strictEqual(counts.length, 1);
    assert.strictEqual(counts[0].textContent, "(2)");
    assert.strictEqual(counts[0].attributes["aria-label"], "2 tasks");
    assert.strictEqual(
      counts[0].attributes["data-skedpal-tooltip"],
      "2 tasks hidden in this collapsed subsection"
    );
  });

  it("omits the hidden task count when a collapsed subsection is empty", () => {
    state.settingsCache = {
      ...state.settingsCache,
      sections: [{ id: "section-1", name: "Work" }],
      subsections: {
        "section-1": [{ id: "sub-empty", name: "Empty", parentId: "" }]
      }
    };
    state.collapsedSubsections = new Set(["sub-empty"]);

    renderTasks([], []);

    assert.strictEqual(
      taskList.querySelectorAll("[data-test-skedpal='subsection-collapsed-task-count']").length,
      0
    );
  });

  it("renders the task zoom zone when a task filter is active", () => {
    state.zoomFilter = {
      type: "task",
      taskId: "task-1",
      sectionId: "section-1",
      subsectionId: "sub-1"
    };

    renderTasks(
      [
        {
          id: "task-1",
          title: "Draft roadmap",
          section: "section-1",
          subsection: "sub-1",
          order: 1,
          timeMapIds: [],
          priority: 3,
          durationMin: 30,
          minBlockMin: 30,
          completed: false
        }
      ],
      []
    );

    assert.strictEqual(taskList.querySelectorAll("[data-test-skedpal='task-zoom-zone']").length, 1);
    assert.strictEqual(taskList.querySelectorAll("[data-test-skedpal='task-add-row']").length, 1);
  });

  it("keeps subsection zoom sort roots tied to the zoomed subsection parent", () => {
    state.settingsCache = {
      ...state.settingsCache,
      sections: [{ id: "section-1", name: "Personal" }],
      subsections: {
        "section-1": [
          { id: "sub-parent", name: "Non-recurring", parentId: "" },
          { id: "sub-child", name: "Fixing/Cleaning", parentId: "sub-parent" },
          { id: "sub-grandchild", name: "Test", parentId: "sub-child" }
        ]
      }
    };
    state.zoomFilter = {
      type: "subsection",
      sectionId: "section-1",
      subsectionId: "sub-child"
    };

    renderTasks([], []);

    const container = findByTestAttr(taskList, "subsection-container");
    const renderedSubsections = taskList.querySelectorAll("[data-test-skedpal='subsection-card']");
    assert.strictEqual(container.dataset.parentSubsectionId, "sub-parent");
    assert.strictEqual(container.dataset.subsectionSortRoot, "true");
    assert.deepStrictEqual(
      renderedSubsections.map((node) => node.dataset.subsectionCard),
      ["sub-child", "sub-grandchild"]
    );
  });

  it("animates only when entering a new task zoom", () => {
    const tasks = [
      {
        id: "task-1",
        title: "Draft roadmap",
        section: "section-1",
        subsection: "sub-1",
        order: 1,
        timeMapIds: [],
        priority: 3,
        durationMin: 30,
        minBlockMin: 30,
        completed: false
      },
      {
        id: "task-2",
        title: "Second task",
        section: "section-1",
        subsection: "sub-1",
        order: 2,
        timeMapIds: [],
        priority: 3,
        durationMin: 30,
        minBlockMin: 30,
        completed: false
      }
    ];
    state.zoomFilter = {
      type: "task",
      taskId: "task-1",
      sectionId: "section-1",
      subsectionId: "sub-1"
    };

    renderTasks(tasks, []);

    let zoomContainer = taskList.querySelector("[data-test-skedpal='task-zoom-container']");
    assert.ok(zoomContainer.classList.contains(TASK_ZOOM_ENTER_CLASS));
    assert.strictEqual(zoomContainer.dataset.zoomEnter, "true");

    renderTasks(tasks, []);

    zoomContainer = taskList.querySelector("[data-test-skedpal='task-zoom-container']");
    assert.ok(!zoomContainer.classList.contains(TASK_ZOOM_ENTER_CLASS));
    assert.strictEqual(zoomContainer.dataset.zoomEnter, undefined);

    state.zoomFilter = {
      type: "task",
      taskId: "task-2",
      sectionId: "section-1",
      subsectionId: "sub-1"
    };
    renderTasks(tasks, []);

    zoomContainer = taskList.querySelector("[data-test-skedpal='task-zoom-container']");
    assert.ok(zoomContainer.classList.contains(TASK_ZOOM_ENTER_CLASS));
    assert.strictEqual(zoomContainer.dataset.zoomEnter, "true");
  });

  it("falls back to empty section caches when settings collections are null", () => {
    state.settingsCache = {
      ...state.settingsCache,
      sections: null,
      subsections: null
    };
    state.zoomFilter = {
      type: "task",
      taskId: "task-1",
      sectionId: "",
      subsectionId: ""
    };

    renderTasks(
      [
        {
          id: "task-1",
          title: "Inbox task",
          section: "",
          subsection: "",
          order: 1,
          timeMapIds: [],
          priority: 2,
          durationMin: 15,
          minBlockMin: 15,
          completed: false
        }
      ],
      []
    );

    assert.strictEqual(taskList.querySelectorAll("[data-test-skedpal='task-zoom-zone']").length, 1);
  });
});
