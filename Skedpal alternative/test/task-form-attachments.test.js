import "fake-indexeddb/auto.js";
import assert from "assert";
import { after, beforeEach, describe, it } from "mocha";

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
    const shouldAdd = force === undefined ? !this.values.has(name) : Boolean(force);
    if (shouldAdd) {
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
    this.attributes = {};
    this.children = [];
    this.classList = new FakeClassList();
    this.dataset = {};
    this.disabled = false;
    this.files = [];
    this.innerHTML = "";
    this.listeners = {};
    this.textContent = "";
    this.value = "";
  }

  addEventListener(type, handler) {
    this.listeners[type] = handler;
  }

  removeEventListener(type, handler) {
    if (this.listeners[type] === handler) {
      delete this.listeners[type];
    }
  }

  appendChild(child) {
    this.children.push(child);
    return child;
  }

  click() {
    this.clicked = true;
  }

  setAttribute(name, value) {
    this.attributes[name] = String(value);
    if (name.startsWith("data-")) {
      const key = name
        .slice(5)
        .split("-")
        .map((part, index) => (index === 0 ? part : part.charAt(0).toUpperCase() + part.slice(1)))
        .join("");
      this.dataset[key] = String(value);
    }
  }

  reset() {
    this.attributes = {};
    this.children = [];
    this.classList = new FakeClassList();
    this.dataset = {};
    this.disabled = false;
    this.files = [];
    this.innerHTML = "";
    this.clicked = false;
    this.listeners = {};
    this.textContent = "";
    this.value = "";
  }
}

const originalDocument = global.document;
const originalWindow = global.window;
const originalEvent = global.Event;
const originalFileReader = global.FileReader;

const elementById = new Map();
const elementByTestId = new Map();
const windowListeners = new Map();
let fakeDocument = null;
let fakeWindow = null;
const testIds = [
  "task-form-attachments",
  "task-form-attach-image",
  "task-form-attach-image-icon",
  "task-form-view-attachments",
  "task-form-view-attachments-icon",
  "task-form-view-attachments-count",
  "task-form-attachments-count",
  "task-form-attachments-status"
];

function registerTestElement(testId, element = new FakeElement()) {
  element.setAttribute("data-test-skedpal", testId);
  elementByTestId.set(testId, element);
  return element;
}

function installDom() {
  elementById.clear();
  elementByTestId.clear();
  const taskIdInput = new FakeElement("input");
  const attachmentInput = registerTestElement("task-form-attachment-input", new FakeElement("input"));
  elementById.set("task-id", taskIdInput);
  elementById.set("task-form-attachment-input", attachmentInput);
  testIds.forEach((testId) => registerTestElement(testId));

  fakeDocument = {
    body: new FakeElement("body"),
    createElement: (tagName) => new FakeElement(tagName),
    getElementById: (id) => elementById.get(id) || null,
    querySelector: (selector) => {
      const testId = selector.match(/\[data-test-skedpal='([^']+)'\]/)?.[1];
      return testId ? elementByTestId.get(testId) || null : null;
    },
    querySelectorAll: () => []
  };
  fakeWindow = {
    addEventListener: (type, handler) => windowListeners.set(type, handler),
    removeEventListener: (type, handler) => {
      if (windowListeners.get(type) === handler) {
        windowListeners.delete(type);
      }
    },
    dispatchEvent: (event) => {
      windowListeners.get(event.type)?.(event);
      return true;
    }
  };
  global.document = fakeDocument;
  global.window = fakeWindow;
  global.Event = class Event {
    constructor(type) {
      this.type = type;
    }
  };
  global.FileReader = class FileReader {
    readAsDataURL(file) {
      this.result = file.dataUrl || "data:image/png;base64,dGVzdA==";
      this.onload?.();
    }
  };
}

installDom();
function resetDom() {
  global.document = fakeDocument;
  global.window = fakeWindow;
  global.Event = class Event {
    constructor(type) {
      this.type = type;
    }
  };
  global.FileReader = class FileReader {
    readAsDataURL(file) {
      this.result = file.dataUrl || "data:image/png;base64,dGVzdA==";
      this.onload?.();
    }
  };
  windowListeners.clear();
  elementById.get("task-id")?.reset();
  const attachmentInput = elementById.get("task-form-attachment-input");
  attachmentInput?.reset();
  if (attachmentInput) {
    registerTestElement("task-form-attachment-input", attachmentInput);
  }
  testIds.forEach((testId) => {
    const element = elementByTestId.get(testId);
    element?.reset();
    if (element) {
      registerTestElement(testId, element);
    }
  });
  syncDomRefs();
}

const { saveTask } = await import("../src/data/db.js");
const { state } = await import("../src/ui/state/page-state.js");
const { domRefs } = await import("../src/ui/constants.js");

function syncDomRefs() {
  domRefs.taskFormAttachments = elementByTestId.get("task-form-attachments");
  domRefs.taskFormAttachmentInput = elementById.get("task-form-attachment-input");
  domRefs.taskFormAttachImageBtn = elementByTestId.get("task-form-attach-image");
  domRefs.taskFormAttachImageIcon = elementByTestId.get("task-form-attach-image-icon");
  domRefs.taskFormViewAttachmentsBtn = elementByTestId.get("task-form-view-attachments");
  domRefs.taskFormViewAttachmentsIcon = elementByTestId.get("task-form-view-attachments-icon");
  domRefs.taskFormViewAttachmentsCount = elementByTestId.get("task-form-view-attachments-count");
  domRefs.taskFormAttachmentsCount = elementByTestId.get("task-form-attachments-count");
  domRefs.taskFormAttachmentsStatus = elementByTestId.get("task-form-attachments-status");
}

syncDomRefs();
const {
  getTaskFormAttachmentCount,
  handleTaskFormAttachImageClick,
  handleTaskFormAttachmentInputChange,
  handleTaskFormViewAttachmentsClick,
  renderTaskFormAttachments,
  setupTaskFormAttachments
} = await import("../src/ui/tasks/task-form-attachments.js?test=1");

describe("task form attachments", () => {
  beforeEach(() => {
    resetDom();
    state.tasksCache = [];
  });

  after(() => {
    global.document = originalDocument;
    global.window = originalWindow;
    global.Event = originalEvent;
    global.FileReader = originalFileReader;
  });

  it("renders edit-task image controls and attaches picker-selected images", async () => {
    const task = { id: "task-form-attach-1", title: "Attach receipt", imageIds: [] };
    state.tasksCache = [task];
    await saveTask(task);
    elementById.get("task-id").value = task.id;
    const cleanup = setupTaskFormAttachments();

    renderTaskFormAttachments(task);
    assert.strictEqual(elementByTestId.get("task-form-attachments").classList.contains("hidden"), false);
    assert.strictEqual(elementByTestId.get("task-form-attachments-count").textContent, "0");
    assert.strictEqual(elementByTestId.get("task-form-view-attachments").classList.contains("hidden"), true);

    assert.strictEqual(document.getElementById("task-id").value, task.id);
    handleTaskFormAttachImageClick({ preventDefault() {} });
    const input = elementById.get("task-form-attachment-input");
    assert.strictEqual(input.clicked, true);
    input.files = [{ type: "image/png", name: "receipt.png", dataUrl: "data:image/png;base64,cmVjZWlwdA==" }];
    await handleTaskFormAttachmentInputChange({ currentTarget: input });

    assert.strictEqual(getTaskFormAttachmentCount(state.tasksCache[0]), 1);
    assert.strictEqual(elementByTestId.get("task-form-attachments-count").textContent, "1");
    assert.strictEqual(elementByTestId.get("task-form-view-attachments-count").textContent, "1");
    assert.strictEqual(elementByTestId.get("task-form-view-attachments").classList.contains("hidden"), false);
    assert.strictEqual(elementByTestId.get("task-form-attachments-status").textContent, "Attachment added.");
    cleanup();
    assert.strictEqual(elementByTestId.get("task-form-attach-image").listeners.click, undefined);
  });

  it("hides the edit-task image controls when no task is active", () => {
    renderTaskFormAttachments(null);

    assert.strictEqual(elementByTestId.get("task-form-attachments").classList.contains("hidden"), true);
    assert.strictEqual(elementByTestId.get("task-form-attach-image").disabled, true);
  });

  it("shows an error when the picker selection has no readable images", async () => {
    const task = { id: "task-form-attach-empty", title: "Attach empty", imageIds: [] };
    state.tasksCache = [task];
    await saveTask(task);
    elementById.get("task-id").value = task.id;
    const input = elementById.get("task-form-attachment-input");
    input.dataset.taskId = task.id;
    input.files = [{ type: "text/plain", name: "notes.txt" }];

    await handleTaskFormAttachmentInputChange({ currentTarget: input });

    assert.strictEqual(getTaskFormAttachmentCount(state.tasksCache[0]), 0);
    assert.strictEqual(elementByTestId.get("task-form-attachments-status").textContent, "Couldn't attach image.");
  });

  it("shows an error when image reading fails", async () => {
    const task = { id: "task-form-attach-read-error", title: "Attach read error", imageIds: [] };
    state.tasksCache = [task];
    await saveTask(task);
    elementById.get("task-id").value = task.id;
    const input = elementById.get("task-form-attachment-input");
    input.dataset.taskId = task.id;
    input.files = [{ type: "image/png", name: "broken.png" }];
    const originalConsoleError = console.error;
    console.error = () => {};
    global.FileReader = class FileReader {
      readAsDataURL() {
        this.error = new Error("read failed");
        this.onerror?.();
      }
    };

    try {
      await handleTaskFormAttachmentInputChange({ currentTarget: input });
    } finally {
      console.error = originalConsoleError;
    }

    assert.strictEqual(elementByTestId.get("task-form-attachments-status").textContent, "Couldn't attach image.");
    assert.strictEqual(elementByTestId.get("task-form-attach-image").disabled, false);
  });

  it("updates plural viewer labels and ignores missing view targets", async () => {
    const task = { id: "task-form-attach-many", title: "Many images", imageIds: ["img-1", "img-2"] };
    state.tasksCache = [task];
    renderTaskFormAttachments(task);

    assert.strictEqual(elementByTestId.get("task-form-view-attachments-count").textContent, "2");
    assert.strictEqual(
      elementByTestId.get("task-form-view-attachments").attributes["aria-label"],
      "View 2 attachments"
    );
    elementById.get("task-id").value = task.id;
    await handleTaskFormViewAttachmentsClick({ preventDefault() {} });
    elementById.get("task-id").value = "";
    await handleTaskFormViewAttachmentsClick({ preventDefault() {} });
  });

  it("dispatches task updates without the Event constructor", async () => {
    const task = { id: "task-form-attach-event-fallback", title: "Event fallback", imageIds: [] };
    state.tasksCache = [task];
    await saveTask(task);
    elementById.get("task-id").value = task.id;
    const input = elementById.get("task-form-attachment-input");
    const dispatchedEvents = [];
    global.Event = undefined;
    global.window.dispatchEvent = (event) => {
      dispatchedEvents.push(event);
      return true;
    };
    input.dataset.taskId = task.id;
    input.files = [{ type: "image/png", name: "fallback.png", dataUrl: "data:image/png;base64,ZmFsbGJhY2s=" }];

    await handleTaskFormAttachmentInputChange({ currentTarget: input });

    assert.deepStrictEqual(dispatchedEvents, [{ type: "skedpal:tasks-updated" }]);
  });

  it("tolerates missing attachment modal refs", async () => {
    const task = { id: "task-form-attach-missing-refs", title: "Missing refs", imageIds: [] };
    state.tasksCache = [task];
    elementById.get("task-id").value = task.id;
    const savedRefs = {
      taskFormAttachments: domRefs.taskFormAttachments,
      taskFormAttachmentInput: domRefs.taskFormAttachmentInput,
      taskFormAttachImageBtn: domRefs.taskFormAttachImageBtn,
      taskFormViewAttachmentsBtn: domRefs.taskFormViewAttachmentsBtn,
      taskFormAttachmentsStatus: domRefs.taskFormAttachmentsStatus
    };
    domRefs.taskFormAttachments = null;
    domRefs.taskFormAttachmentInput = null;
    domRefs.taskFormAttachImageBtn = null;
    domRefs.taskFormViewAttachmentsBtn = null;
    domRefs.taskFormAttachmentsStatus = null;

    try {
      renderTaskFormAttachments(task);
      handleTaskFormAttachImageClick({ preventDefault() {} });
      await handleTaskFormAttachmentInputChange({});
    } finally {
      Object.assign(domRefs, savedRefs);
    }
  });
});
