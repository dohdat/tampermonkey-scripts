import assert from "assert";
import { afterEach, describe, it } from "mocha";

class FakeElement {
  constructor(tagName = "div") {
    this.tagName = tagName.toUpperCase();
    this.children = [];
    this.dataset = {};
    this.attributes = {};
    this.style = {};
    this.parentNode = null;
    this.innerHTML = "";
    this.textContent = "";
    this.className = "";
    this.value = "";
    this.disabled = false;
    this.selected = false;
    this.listeners = new Map();
  }

  appendChild(child) {
    child.parentNode = this;
    this.children.push(child);
    return child;
  }

  remove() {
    if (!this.parentNode) {return;}
    this.parentNode.children = this.parentNode.children.filter((child) => child !== this);
    this.parentNode = null;
  }

  setAttribute(name, value) {
    this.attributes[name] = String(value);
  }

  getAttribute(name) {
    return this.attributes[name];
  }

  removeAttribute(name) {
    delete this.attributes[name];
  }

  addEventListener(type, handler) {
    this.listeners.set(`${type}:${this.listeners.size}`, handler);
  }

  removeEventListener(type, handler) {
    Array.from(this.listeners.entries()).forEach(([key, value]) => {
      if (key.startsWith(`${type}:`) && value === handler) {
        this.listeners.delete(key);
      }
    });
  }

  querySelector(selector) {
    return this.querySelectorAll(selector)[0] || null;
  }

  querySelectorAll(selector) {
    const matches = [];
    const visit = (node) => {
      if (matchesSelector(node, selector)) {
        matches.push(node);
      }
      node.children.forEach(visit);
    };
    this.children.forEach(visit);
    return matches;
  }
}

class FakeDocument {
  constructor(cards) {
    this.cards = cards;
  }

  createElement(tagName) {
    return new FakeElement(tagName);
  }

  getElementById() {
    return null;
  }

  querySelector() {
    return null;
  }

  querySelectorAll(selector) {
    if (selector === "[data-test-skedpal='task-card'][data-task-id]") {
      return this.cards;
    }
    return [];
  }
}

function matchesSelector(node, selector) {
  if (selector === "[data-toggle-task-details]") {
    return Object.prototype.hasOwnProperty.call(node.dataset, "toggleTaskDetails");
  }
  const dataTestMatch = selector.match(/^\[data-test-skedpal=['"]([^'"]+)['"]\]$/);
  if (dataTestMatch) {
    return node.attributes["data-test-skedpal"] === dataTestMatch[1];
  }
  return false;
}

function buildTaskCard(taskId) {
  const card = new FakeElement("div");
  card.dataset.taskId = taskId;
  card.setAttribute("data-test-skedpal", "task-card");
  const surface = new FakeElement("div");
  surface.setAttribute("data-test-skedpal", "task-card-surface");
  const detailsButton = new FakeElement("button");
  detailsButton.dataset.toggleTaskDetails = taskId;
  detailsButton.setAttribute("data-test-skedpal", "task-details-toggle");
  const notesButton = new FakeElement("button");
  notesButton.dataset.toggleTaskDetails = taskId;
  notesButton.setAttribute("data-test-skedpal", "task-notes-btn");
  card.appendChild(surface);
  card.appendChild(detailsButton);
  card.appendChild(notesButton);
  return { card, surface, detailsButton, notesButton };
}

describe("task details DOM sync", () => {
  const originalDocument = global.document;
  let importedState = null;

  afterEach(() => {
    global.document = originalDocument;
    if (importedState) {
      importedState.expandedTaskDetails = new Set();
      importedState.tasksCache = [];
      importedState.tasksTimeMapsCache = [];
      importedState.taskDetailCleanup = new Map();
    }
  });

  it("toggles details in place without replacing the task card", async () => {
    const { card, surface, detailsButton, notesButton } = buildTaskCard("task-1");
    global.document = new FakeDocument([card]);
    const [
      { state },
      { applyTaskDetailsDomState },
      { caretDownIconSvg, caretRightIconSvg }
    ] = await Promise.all([
      import("../src/ui/state/page-state.js"),
      import("../src/ui/tasks/task-details-dom.js"),
      import("../src/ui/constants.js")
    ]);
    importedState = state;
    state.tasksCache = [{
      id: "task-1",
      title: "Task",
      durationMin: 30,
      minBlockMin: 15,
      timeMapIds: ["tm-1", "external-calendar:cal-1", "missing-map"],
      priority: 3,
      completed: false,
      scheduledStart: "2026-05-02T08:00:00.000Z",
      scheduledEnd: "2026-05-02T08:30:00.000Z"
    }];
    state.tasksTimeMapsCache = [{ id: "tm-1", name: "Focus" }];
    state.googleCalendarListCache = [{ id: "cal-1", summary: "Calendar" }];
    state.expandedTaskDetails = new Set(["task-1"]);

    applyTaskDetailsDomState(state);

    assert.strictEqual(surface.querySelector("[data-test-skedpal='task-details']").parentNode, surface);
    assert.strictEqual(detailsButton.attributes["aria-pressed"], "true");
    assert.strictEqual(detailsButton.attributes["aria-label"], "Hide details");
    assert.strictEqual(detailsButton.innerHTML, caretDownIconSvg);
    assert.strictEqual(notesButton.attributes["aria-label"], "Hide notes");
    assert.strictEqual(state.taskDetailCleanup.has("task-1"), true);

    state.expandedTaskDetails = new Set();
    applyTaskDetailsDomState(state);

    assert.strictEqual(surface.querySelector("[data-test-skedpal='task-details']"), null);
    assert.strictEqual(detailsButton.attributes["aria-pressed"], "false");
    assert.strictEqual(detailsButton.attributes["aria-label"], "Show details");
    assert.strictEqual(detailsButton.innerHTML, caretRightIconSvg);
    assert.strictEqual(notesButton.attributes["aria-label"], "Show notes");
    assert.strictEqual(state.taskDetailCleanup.has("task-1"), false);
  });

  it("keeps attachment loading in the Notes editor while task fields stay available", async () => {
    const { showTaskNotesLoading } = await import("../src/ui/tasks/task-notes-loading.js");
    const pendingAttr = "data-notes-media-loading";
    for (const previewFailed of [false, true]) {
      const details = new FakeElement();
      const taskField = details.appendChild(new FakeElement("button"));
      const body = details.appendChild(new FakeElement());
      body.ownerDocument = new FakeDocument([]);
      const holder = body.appendChild(new FakeElement());
      let finish;
      const layout = new Promise((resolve, reject) => { finish = previewFailed ? reject : resolve; });
      showTaskNotesLoading(body, holder, () => layout);
      const status = body.querySelector("[data-test-skedpal='task-notes-media-status']");
      assert.equal(status.getAttribute("role"), "status");
      assert.equal(holder.getAttribute(pendingAttr), "");
      assert.equal(details.getAttribute(pendingAttr), undefined);
      assert.equal(details.inert, undefined);
      assert.equal(taskField.disabled, false);
      finish();
      await layout.catch(() => {});
      assert.equal(holder.getAttribute(pendingAttr), undefined);
      assert.equal(status.parentNode, null);
    }
  });

  it("skips missing surfaces and existing panels during in-place sync", async () => {
    const existing = buildTaskCard("task-2");
    const existingPanel = new FakeElement("div");
    existingPanel.setAttribute("data-test-skedpal", "task-details");
    existing.surface.appendChild(existingPanel);
    const missingTask = buildTaskCard("missing-task");
    const noSurface = new FakeElement("div");
    noSurface.dataset.taskId = "no-surface";
    noSurface.setAttribute("data-test-skedpal", "task-card");
    global.document = new FakeDocument([existing.card, missingTask.card, noSurface]);
    const [
      { state },
      { applyTaskDetailsDomState }
    ] = await Promise.all([
      import("../src/ui/state/page-state.js"),
      import("../src/ui/tasks/task-details-dom.js")
    ]);
    importedState = state;
    state.tasksCache = [{
      id: "task-2",
      title: "Existing panel",
      durationMin: 30,
      timeMapIds: [],
      priority: 3,
      completed: false
    }];
    state.tasksTimeMapsCache = [];
    state.expandedTaskDetails = new Set(["task-2", "missing-task", "no-surface"]);

    applyTaskDetailsDomState(state);

    assert.strictEqual(existing.surface.querySelectorAll("[data-test-skedpal='task-details']").length, 1);
    assert.strictEqual(missingTask.surface.querySelector("[data-test-skedpal='task-details']"), null);
    assert.strictEqual(existing.detailsButton.attributes["aria-pressed"], "true");
  });

  it("keeps the search editor mounted when toggling the same task in Tasks", async () => {
    const background = buildTaskCard("task-1");
    const search = buildTaskCard("task-1");
    search.card.dataset.globalSearchTaskCard = "true";
    global.document = new FakeDocument([background.card, search.card]);
    const { state } = await import("../src/ui/state/page-state.js");
    const { applyTaskDetailsDomState, syncTaskDetailsForCards } = await import("../src/ui/tasks/task-details-dom.js");
    importedState = state;
    state.tasksCache = [{ id: "task-1", title: "Task", notes: "<p>Notes</p>" }];
    const searchDetails = {
      expandedTaskDetails: new Set(["task-1"]),
      taskDetailCleanup: new Map()
    };
    const panelSelector = "[data-test-skedpal='task-details']";

    syncTaskDetailsForCards([search.card], state, searchDetails);
    const searchPanel = search.surface.querySelector(panelSelector);
    const searchCleanup = searchDetails.taskDetailCleanup.get("task-1");
    assert.ok(searchPanel);
    assert.strictEqual(background.surface.querySelector(panelSelector), null);
    assert.strictEqual(state.taskDetailCleanup.has("task-1"), false);

    state.expandedTaskDetails.add("task-1");
    applyTaskDetailsDomState(state);
    assert.ok(background.surface.querySelector(panelSelector));
    assert.strictEqual(searchDetails.taskDetailCleanup.get("task-1"), searchCleanup);

    state.expandedTaskDetails.clear();
    applyTaskDetailsDomState(state);
    assert.strictEqual(background.surface.querySelector(panelSelector), null);
    assert.strictEqual(search.surface.querySelector(panelSelector), searchPanel);
    assert.strictEqual(search.notesButton.attributes["aria-pressed"], "true");

    searchDetails.expandedTaskDetails.clear();
    syncTaskDetailsForCards([search.card], state, searchDetails);
    assert.strictEqual(searchDetails.taskDetailCleanup.size, 0);
    assert.strictEqual(search.surface.querySelector(panelSelector), null);
  });

  it("handles missing task card DOM during in-place sync", async () => {
    global.document = undefined;
    const [
      { state },
      { applyTaskDetailsDomState }
    ] = await Promise.all([
      import("../src/ui/state/page-state.js"),
      import("../src/ui/tasks/task-details-dom.js")
    ]);
    importedState = state;
    state.tasksCache = [];
    state.tasksTimeMapsCache = [];
    state.expandedTaskDetails = new Set();

    assert.doesNotThrow(() => applyTaskDetailsDomState(state));
  });

  it("skips malformed task cards during in-place sync", async () => {
    const cardWithoutDataset = {
      querySelector() {
        return null;
      },
      querySelectorAll() {
        return [];
      }
    };
    const cardWithoutButtonList = {
      dataset: { taskId: "task-without-buttons" },
      querySelector() {
        return null;
      }
    };
    const cardWithMissingButton = {
      dataset: { taskId: "task-with-missing-button" },
      querySelector() {
        return null;
      },
      querySelectorAll() {
        return [null];
      }
    };
    global.document = new FakeDocument([
      cardWithoutDataset,
      cardWithoutButtonList,
      cardWithMissingButton
    ]);
    const [
      { state },
      { applyTaskDetailsDomState }
    ] = await Promise.all([
      import("../src/ui/state/page-state.js"),
      import("../src/ui/tasks/task-details-dom.js")
    ]);
    importedState = state;
    state.tasksCache = null;
    state.tasksTimeMapsCache = null;
    state.expandedTaskDetails = new Set(["task-without-buttons", "task-with-missing-button"]);

    assert.doesNotThrow(() => applyTaskDetailsDomState(state));
  });
});
