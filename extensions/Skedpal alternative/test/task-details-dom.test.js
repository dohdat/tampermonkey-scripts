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
      showTaskNotesLoading(body, holder, { whenLayoutReady: () => layout, whenEditorReady: () => layout });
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

  it("shows a ready preview immediately while the editor is still starting", async () => {
    const { showTaskNotesLoading } = await import("../src/ui/tasks/task-notes-loading.js");
    const section = new FakeElement("section");
    section.isConnected = true;
    const animations = [];
    section.animate = (...args) => animations.push(args);
    const body = section.appendChild(new FakeElement());
    body.parentElement = section;
    body.ownerDocument = new FakeDocument([]);
    const holder = body.appendChild(new FakeElement());
    let enable, showPreview;
    const editorReady = new Promise((resolve) => {enable = resolve;});
    const layout = new Promise((resolve) => {showPreview = resolve;});
    const cleanup = showTaskNotesLoading(body, holder, {
      whenLayoutReady: () => layout,
      whenEditorReady: () => editorReady
    });
    assert.equal(holder.getAttribute("data-notes-media-loading"), "");
    showPreview();
    await layout;
    assert.equal(holder.getAttribute("data-notes-media-loading"), undefined);
    assert.equal(holder.inert, true);
    enable();
    await editorReady;
    assert.equal(holder.inert, false);
    cleanup();
    assert.deepEqual(animations, []);
  });

  it("ignores late preview and editor readiness after the task closes", async () => {
    const { showTaskNotesLoading } = await import("../src/ui/tasks/task-notes-loading.js");
    const body = new FakeElement();
    body.ownerDocument = new FakeDocument([]);
    const holder = body.appendChild(new FakeElement());
    const ready = () => Promise.resolve();
    const cleanup = showTaskNotesLoading(body, holder, { whenLayoutReady: ready, whenEditorReady: ready });
    cleanup();
    await Promise.resolve();
    assert.equal(holder.getAttribute("data-notes-media-loading"), undefined);
    assert.equal(holder.inert, true);
    assert.deepEqual(body.children, [holder]);
  });

  it("reveals the media panel once, using its fully laid out height", async () => {
    const { revealTaskDetailsWhenReady } = await import("../src/ui/tasks/task-details-reveal.js");
    const details = new FakeElement();
    details.isConnected = true;
    const image = details.appendChild(new FakeElement("img"));
    image.setAttribute("data-test-skedpal", "task-notes-attachment-image");
    const dimensions = { marginTop: "5px", paddingTop: "8px", paddingBottom: "8px", borderTopWidth: "1px", borderBottomWidth: "1px" };
    details.ownerDocument = { defaultView: { getComputedStyle: () => dimensions } };
    details.getBoundingClientRect = () => {
      assert.equal(details.dataset.taskDetailsLayoutPending, undefined);
      return { height: 480 };
    };
    let ready, finishAnimation;
    const animationCalls = [];
    details.animate = (frames, options) => {
      animationCalls.push({ frames, options });
      return { finished: new Promise((resolve) => { finishAnimation = resolve; }) };
    };
    const layout = new Promise((resolve) => { ready = resolve; });

    revealTaskDetailsWhenReady(details, layout, true);
    assert.equal(details.dataset.taskDetailsLayoutPending, "");
    assert.equal(details.inert, true);
    assert.equal(animationCalls.length, 0);
    ready();
    await layout;
    assert.equal(details.inert, false);
    assert.equal(details.dataset.taskDetailsRevealing, "");
    assert.equal(animationCalls.length, 1);
    assert.equal(animationCalls[0].frames[0].height, "0px");
    assert.deepEqual(animationCalls[0].frames[1], { height: "480px", ...dimensions });
    finishAnimation();
    await Promise.resolve();
    assert.equal(details.dataset.taskDetailsRevealing, undefined);
  });

  it("opens file-only details without animation and ignores a detached panel", async () => {
    const { revealTaskDetailsWhenReady } = await import("../src/ui/tasks/task-details-reveal.js");
    const layout = Promise.resolve();
    const fileDetails = new FakeElement();
    fileDetails.isConnected = true;
    fileDetails.animate = () => assert.fail("File-only details should not animate");
    const detached = new FakeElement();
    detached.animate = () => assert.fail("Detached details should not animate");

    revealTaskDetailsWhenReady(fileDetails, layout, true);
    revealTaskDetailsWhenReady(detached, layout, true);
    const textDetails = new FakeElement();
    revealTaskDetailsWhenReady(textDetails, undefined, true);
    assert.equal(textDetails.dataset.taskDetailsLayoutPending, undefined);
    await layout;
    assert.equal(fileDetails.dataset.taskDetailsLayoutPending, undefined);
    assert.equal(fileDetails.inert, false);
    assert.equal(detached.dataset.taskDetailsLayoutPending, "");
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
