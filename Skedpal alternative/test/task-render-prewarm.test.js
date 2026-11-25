import assert from "assert";
import { after, before, beforeEach, describe, it } from "mocha";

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
    this.innerHTML = "";
    this.className = "";
    this.hidden = false;
    this.tabIndex = 0;
    this.classList = {
      add: () => {},
      remove: () => {},
      contains: () => false,
      toggle: () => {}
    };
  }

  appendChild(child) {
    if (child?.tagName === "FRAGMENT") {
      (child.children || []).forEach((nested) => this.appendChild(nested));
      return child;
    }
    if (!child) {return child;}
    child.parentElement = this;
    child.ownerDocument = this.ownerDocument;
    this.children.push(child);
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

  setAttribute(name, value) {
    this.attributes[name] = String(value);
    if (name.startsWith("data-")) {
      const key = name
        .slice(5)
        .replace(/-([a-z])/g, (_, letter) => letter.toUpperCase());
      this.dataset[key] = String(value);
    }
  }

  querySelector() {
    return null;
  }

  addEventListener() {}

  removeEventListener() {}

  getBoundingClientRect() {
    return { top: 0, left: 0, width: 320, height: 40, right: 320, bottom: 40 };
  }
}

function installDom() {
  const documentStub = {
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
    getElementById: () => null,
    querySelector: () => null,
    querySelectorAll: () => [],
    addEventListener: () => {},
    removeEventListener: () => {}
  };
  documentStub.body.ownerDocument = documentStub;
  documentStub.head.ownerDocument = documentStub;
  documentStub.documentElement.ownerDocument = documentStub;
  global.document = documentStub;
  global.window = {
    innerWidth: 1280,
    getComputedStyle: () => ({ rowGap: "8px", gap: "8px" })
  };
  return documentStub;
}

function createTask(id) {
  return {
    id,
    title: `Task ${id}`,
    section: "section-1",
    subsection: "subsection-1",
    order: Number(id.split("-").pop()) || 0,
    timeMapIds: [],
    durationMin: 30,
    completed: false
  };
}

function createModel(tasks) {
  return {
    allSections: [{ id: "section-1", name: "Work" }],
    sectionTaskIndex: {
      sectionTasks: new Map([["section-1", tasks]]),
      subsectionIds: new Map([["section-1", new Set(["subsection-1"])]])
    },
    context: {
      tasks,
      timeMapById: new Map(),
      collapsedTasks: new Set(),
      expandedTaskDetails: new Set(),
      computeTotalDuration: (task) => task.durationMin || 0,
      getTaskDepthById: () => 0,
      firstOccurrenceOutOfRangeByTaskId: new Map(),
      firstOccurrenceUnscheduledByTaskId: new Map(),
      sequentialFutureBlockedReasonByTaskId: new Map(),
      getSubsectionName: () => "Focus"
    }
  };
}

describe("task render prewarm", () => {
  const originalDocument = global.document;
  const originalWindow = global.window;
  let documentStub;
  let domRefs;
  let state;
  let prewarmTaskRenderMeasurements;

  before(async () => {
    documentStub = installDom();
    ({ domRefs } = await import("../src/ui/constants.js"));
    ({ state } = await import("../src/ui/state/page-state.js"));
    ({ prewarmTaskRenderMeasurements } = await import("../src/ui/tasks/task-render-prewarm.js"));
  });

  after(() => {
    global.document = originalDocument;
    global.window = originalWindow;
  });

  beforeEach(() => {
    documentStub = installDom();
    domRefs.tasksView = new FakeElement("section");
    domRefs.appMainContent = new FakeElement("main");
    state.settingsCache = {
      ...state.settingsCache,
      sections: [{ id: "section-1", name: "Work" }],
      subsections: {
        "section-1": [{ id: "subsection-1", name: "Focus", parentId: "" }]
      }
    };
    state.zoomFilter = null;
    state.collapsedSections = new Set();
    state.collapsedSubsections = new Set();
    state.collapsedTasks = new Set();
    state.expandedTaskDetails = new Set();
  });

  it("prewarms virtualized subsection height measurements", () => {
    const tasks = Array.from({ length: 14 }, (_, index) => createTask(`prewarm-${index + 1}`));
    const measured = prewarmTaskRenderMeasurements(createModel(tasks), new FakeElement("div"));

    assert.strictEqual(measured, 14);
    assert.strictEqual(documentStub.body.children.length, 0);
  });

  it("skips layout work when the task view uses viewport rows", () => {
    const originalObserver = global.IntersectionObserver;
    global.IntersectionObserver = class {};
    const tasks = Array.from({ length: 14 }, (_, index) => createTask(`viewport-prewarm-${index + 1}`));
    const model = createModel(tasks);
    model.context.viewportTaskCount = tasks.length;
    const taskList = new FakeElement("div");
    taskList.getBoundingClientRect = () => {assert.fail("Layout is not needed to prewarm viewport rows");};
    try {
      assert.strictEqual(prewarmTaskRenderMeasurements(model, taskList), 0);
      assert.strictEqual(documentStub.body.children.length, 0);
    } finally {
      global.IntersectionObserver = originalObserver;
    }
  });

  it("skips collapsed subsection prewarm work", () => {
    state.collapsedSubsections = new Set(["subsection-1"]);
    const tasks = Array.from({ length: 14 }, (_, index) => createTask(`collapsed-${index + 1}`));

    assert.strictEqual(prewarmTaskRenderMeasurements(createModel(tasks), new FakeElement("div")), 0);
  });

  it("skips task groups that cannot be virtualized", () => {
    const tasks = Array.from({ length: 4 }, (_, index) => createTask(`small-${index + 1}`));

    assert.strictEqual(prewarmTaskRenderMeasurements(createModel(tasks), new FakeElement("div")), 0);
  });
});
