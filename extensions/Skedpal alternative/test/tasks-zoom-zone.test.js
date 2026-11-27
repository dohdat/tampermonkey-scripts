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
    this.innerHTML = "";
    this.style = {};
    this._classSet = new Set();
    this.classList = {
      add: (...names) => names.forEach((name) => this._classSet.add(name)),
      remove: (...names) => names.forEach((name) => this._classSet.delete(name)),
      contains: (name) => this._classSet.has(name)
    };
  }

  appendChild(child) {
    if (child?.tagName === "FRAGMENT") {
      (child.children || []).forEach((nested) => this.appendChild(nested));
      return child;
    }
    this.children.push(child);
    return child;
  }

  querySelector() {
    return null;
  }

  setAttribute(name, value) {
    this.attributes[name] = value;
    if (name.startsWith("data-")) {
      const key = name
        .slice(5)
        .replace(/-([a-z])/g, (_, letter) => letter.toUpperCase());
      this.dataset[key] = value;
    }
  }
}

function installDomStubs() {
  global.document = {
    createElement: (tag) => new FakeElement(tag),
    createDocumentFragment: () => new FakeElement("fragment"),
    querySelectorAll: () => [],
    getElementById: () => null
  };
}

installDomStubs();

function findByTestAttr(node, value) {
  if (!node) {return null;}
  if (node.dataset?.testSkedpal === value || node.attributes?.["data-test-skedpal"] === value) {
    return node;
  }
  for (const child of node.children || []) {
    const match = findByTestAttr(child, value);
    if (match) {return match;}
  }
  return null;
}

const { buildZoomTaskZone } = await import("../src/ui/tasks/tasks-zoom-zone.js");
const { TASK_ZONE_CLASS } = await import("../src/ui/constants.js");
const { state } = await import("../src/ui/state/page-state.js");

describe("tasks zoom zone", () => {
  let originalZoomFilter = null;

  beforeEach(() => {
    installDomStubs();
    originalZoomFilter = state.zoomFilter;
    state.zoomFilter = null;
  });

  afterEach(() => {
    state.zoomFilter = originalZoomFilter;
  });

  it("builds a zoom zone with fallback metadata", () => {
    const zone = buildZoomTaskZone([], {}, "token", null, "not-a-fn");
    assert.ok(zone.classList.contains(TASK_ZONE_CLASS));
    assert.strictEqual(zone.dataset.dropSection, "");
    assert.strictEqual(zone.dataset.dropSubsection, "");
    assert.strictEqual(zone.dataset.testSkedpal, "task-zoom-zone");
    assert.strictEqual(zone.children.length, 0);
  });

  it("adds the quick add row when zoom filter is active", () => {
    state.zoomFilter = true;
    const zone = buildZoomTaskZone(
      [],
      {},
      "token",
      { sectionId: "section-1", subsectionId: "sub-1", parentId: "task-1" },
      () => false
    );
    assert.strictEqual(zone.dataset.dropSection, "section-1");
    assert.strictEqual(zone.dataset.dropSubsection, "sub-1");
    assert.strictEqual(zone.children.length, 1);
    assert.strictEqual(zone.children[0].dataset.addTaskRow, "true");
    assert.strictEqual(zone.children[0].dataset.sectionId, "section-1");
    assert.strictEqual(zone.children[0].dataset.subsectionId, "sub-1");
  });

  it("keeps the zoom parent outside the sortable child zone", () => {
    state.zoomFilter = true;
    const parent = {
      id: "parent",
      title: "Parent",
      section: "section-1",
      subsection: "sub-1",
      durationMin: 30
    };
    const child = {
      id: "child",
      title: "Child",
      section: "section-1",
      subsection: "sub-1",
      subtaskParentId: "parent",
      durationMin: 30
    };
    const context = {
      tasks: [parent, child],
      timeMapById: new Map(),
      collapsedTasks: new Set(),
      expandedTaskDetails: new Set(),
      computeTotalDuration: () => 60,
      getTaskDepthById: (id) => (id === "child" ? 1 : 0),
      missedTaskRowById: new Map(),
      sequentialFutureBlockedReasonByTaskId: new Map()
    };

    const container = buildZoomTaskZone(
      [parent, child],
      context,
      "token",
      { sectionId: "section-1", subsectionId: "sub-1", parentId: "parent" },
      () => false
    );
    const parentAnchor = container.children[0];
    const zone = container.children[1];

    assert.strictEqual(container.dataset.testSkedpal, "task-zoom-container");
    assert.strictEqual(parentAnchor.dataset.zoomParentAnchor, "true");
    assert.ok(!parentAnchor.classList.contains(TASK_ZONE_CLASS));
    assert.ok(zone.classList.contains(TASK_ZONE_CLASS));
    assert.strictEqual(zone.children[0].dataset.taskId, "child");
    assert.strictEqual(zone.children.some((childNode) => childNode.dataset.taskId === "parent"), false);
    assert.strictEqual(findByTestAttr(parentAnchor, "task-drag-handle-dot"), null);
    assert.ok(findByTestAttr(zone, "task-drag-handle-dot"));
  });
});
