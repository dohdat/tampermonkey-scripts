import "fake-indexeddb/auto";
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

  replaceChildren(...children) {
    this.children = children;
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
  "task-form-attachment-thumbnails",
  "task-form-attach-image",
  "task-form-attach-image-icon",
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

const { deleteTaskTemplate, getAllTaskTemplates, getTaskImagesByTaskId, saveTask, saveTaskImage, saveTaskTemplate } =
  await import("../src/data/db.js");
const { state } = await import("../src/ui/state/page-state.js");
const { domRefs } = await import("../src/ui/constants.js");

function syncDomRefs() {
  domRefs.taskFormAttachments = elementByTestId.get("task-form-attachments");
  domRefs.taskFormAttachmentThumbnails = elementByTestId.get("task-form-attachment-thumbnails");
  domRefs.taskFormAttachmentInput = elementById.get("task-form-attachment-input");
  domRefs.taskFormAttachImageBtn = elementByTestId.get("task-form-attach-image");
  domRefs.taskFormAttachImageIcon = elementByTestId.get("task-form-attach-image-icon");
  domRefs.taskFormAttachmentsCount = elementByTestId.get("task-form-attachments-count");
  domRefs.taskFormAttachmentsStatus = elementByTestId.get("task-form-attachments-status");
}

syncDomRefs();
const {
  clearTaskFormAttachmentThumbnails,
  getTaskFormAttachmentCount,
  handleTaskFormAttachImageClick,
  handleTaskFormAttachmentInputChange,
  renderTaskFormAttachments,
  setupTaskFormAttachments
} = await import("../src/ui/tasks/task-form-attachments.js");
const { cleanupTaskImageViewer } = await import("../src/ui/tasks/task-image-viewer.js");
const { handleTaskSubmit } = await import("../src/ui/tasks/tasks-actions.js");

describe("task form attachments", () => {
  beforeEach(() => {
    resetDom();
    state.tasksCache = [];
    state.taskFormMode = null;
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
    assert.strictEqual(elementByTestId.get("task-form-attach-image").classList.contains("hidden"), false);
    assert.strictEqual(elementByTestId.get("task-form-attach-image").disabled, false);
    assert.strictEqual(elementByTestId.get("task-form-attachments-count").textContent, "0");

    assert.strictEqual(document.getElementById("task-id").value, task.id);
    handleTaskFormAttachImageClick({ preventDefault() {} });
    const input = elementById.get("task-form-attachment-input");
    assert.strictEqual(input.clicked, true);
    input.files = [{ type: "image/png", name: "receipt.png", dataUrl: "data:image/png;base64,cmVjZWlwdA==" }];
    await handleTaskFormAttachmentInputChange({ currentTarget: input });

    assert.strictEqual(getTaskFormAttachmentCount(state.tasksCache[0]), 1);
    assert.strictEqual(elementByTestId.get("task-form-attachments-count").textContent, "1");
    assert.strictEqual(elementByTestId.get("task-form-attachments-status").textContent, "Attachment added.");
    cleanup();
    assert.strictEqual(elementByTestId.get("task-form-attach-image").listeners.click, undefined);
  });

  it("hides the edit-task image controls when no task is active", () => {
    renderTaskFormAttachments(null);

    assert.strictEqual(elementByTestId.get("task-form-attachments").classList.contains("hidden"), true);
    assert.strictEqual(elementByTestId.get("task-form-attach-image").disabled, true);
    assert.strictEqual(elementByTestId.get("task-form-attach-image").classList.contains("hidden"), true);
  });

  it("stores PDF and video files from the task picker alongside legacy images", async () => {
    const task = { id: "task-form-media", title: "Task files", imageIds: ["task-form-media-image"] };
    const dataUrl = "data:image/png;base64,dGVzdA==";
    await saveTask(task);
    await saveTaskImage({ id: task.imageIds[0], taskId: task.id, type: "image/png", dataUrl });
    state.tasksCache = [task];
    elementById.get("task-id").value = task.id;
    const cleanup = setupTaskFormAttachments();
    const input = domRefs.taskFormAttachmentInput;

    try {
      input.files = [
        new File(["pdf bytes"], "plan.PDF", { type: "application/octet-stream" }),
        new File(["video bytes"], "demo.webm", { type: "video/webm" }),
        new File(["unsupported"], "notes.txt", { type: "text/plain" })
      ];
      await handleTaskFormAttachmentInputChange({ currentTarget: input });
      const saved = state.tasksCache[0];
      const records = new Map((await getTaskImagesByTaskId(task.id)).map((record) => [record.id, record]));
      const [image, pdf, video] = saved.imageIds.map((id) => records.get(id));
      assert.strictEqual(image.dataUrl, dataUrl);
      assert.strictEqual(pdf.name, "plan.PDF");
      assert.strictEqual(pdf.blob.type, "application/pdf");
      assert.strictEqual(await pdf.blob.text(), "pdf bytes");
      assert.strictEqual(video.blob.type, "video/webm");
      assert.strictEqual(await video.blob.text(), "video bytes");
      await renderTaskFormAttachments(saved);
      const [, pdfButton, videoButton] = domRefs.taskFormAttachmentThumbnails.children;
      assert.strictEqual(pdfButton.children[0].textContent, "PDF");
      assert.strictEqual(videoButton.children[0].textContent, "Video");
      assert.strictEqual(domRefs.taskFormAttachmentsStatus.textContent, "Some files couldn't be attached.");
    } finally {
      cleanup();
    }
  });

  it("keeps file attachments when the task is saved during an upload", async () => {
    const task = { id: "task-form-save-during-upload", title: "Original", imageIds: [] };
    await saveTask(task);
    state.tasksCache = [task];
    elementById.get("task-id").value = task.id;
    const input = domRefs.taskFormAttachmentInput;
    let finishRead;
    global.FileReader = class {
      readAsDataURL() {
        finishRead = () => {
          this.result = "data:image/png;base64,dGVzdA==";
          this.onload();
        };
      }
    };
    input.files = [new File(["image"], "image.png", { type: "image/png" }), new File(["pdf"], "plan.pdf")];
    let savedTask = null;
    const upload = handleTaskFormAttachmentInputChange({ currentTarget: input });
    const submit = handleTaskSubmit({ preventDefault() {} }, {
      getTaskFormValuesFn: () => ({ id: task.id, title: "Updated" }),
      parseTitleLiteralListFn: () => [],
      pruneTitleLiteralListFn: () => [],
      parseTitleDatesFn: () => ({ title: "Updated" }),
      getTaskFormContextFn: () => ({ existingTask: state.tasksCache[0] }),
      resolveParsedRemindersFn: () => [],
      validateTaskFormFn: () => "",
      resolveTaskOrderFn: () => 0,
      buildTaskPayloadFn: (values, existingTask) => ({ ...existingTask, title: values.title }),
      saveTaskFn: async (record) => { savedTask = record; await saveTask(record); },
      applySelectedTemplateSubtasksFn: async () => {},
      applyTaskAiSuggestionsFn: async () => {},
      clearScheduleIssueNotificationsFn: () => {},
      closeTaskFormFn: async () => {},
      loadTasksFn: async () => {},
      requestCreateTaskOverlayCloseFn: () => {},
      alertFn: assert.fail
    });
    await Promise.resolve();
    assert.strictEqual(savedTask, null);
    finishRead();
    await Promise.all([upload, submit]);
    assert.strictEqual(savedTask.title, "Updated");
    assert.strictEqual(savedTask.imageIds.length, 2);
    assert.strictEqual((await getTaskImagesByTaskId(task.id)).length, 2);
  });

  it("attaches images to the saved template or template subtask open in the shared form", async () => {
    const template = { id: "form-template", subtasks: [{ id: "form-template-child" }] };
    await saveTaskTemplate(template);
    state.taskTemplatesCache = [template];
    const cleanup = setupTaskFormAttachments();
    const input = domRefs.taskFormAttachmentInput;

    try {
      for (const [type, subtaskId] of [["template-parent", ""], ["template-subtask", "form-template-child"]]) {
        state.taskFormMode = { type, templateId: template.id, subtaskId };
        elementById.get("task-id").value = subtaskId || template.id;
        await renderTaskFormAttachments();
        assert.strictEqual(domRefs.taskFormAttachImageBtn.disabled, false);
        handleTaskFormAttachImageClick({ preventDefault() {} });
        assert.strictEqual(input.dataset.taskId, subtaskId || template.id);
        input.files = subtaskId
          ? [new File(["template video"], "guide.mov")]
          : [new File(["template pdf"], "guide.pdf", { type: "application/pdf" })];
        await handleTaskFormAttachmentInputChange({ currentTarget: input });
        await renderTaskFormAttachments();

        const saved = (await getAllTaskTemplates()).find((entry) => entry.id === template.id);
        const owner = subtaskId ? saved.subtasks[0] : saved;
        assert.strictEqual(saved.imageIds.length, 1);
        assert.strictEqual(owner.imageIds.length, 1);
        const [attachment] = await getTaskImagesByTaskId(owner.id);
        assert.strictEqual(attachment.type, subtaskId ? "video/quicktime" : "application/pdf");
        assert.deepStrictEqual(
          domRefs.taskFormAttachmentThumbnails.children.map((button) => button.dataset.taskImageId),
          owner.imageIds
        );
        assert.strictEqual(domRefs.taskFormAttachmentsStatus.textContent, "Attachment added.");
      }
    } finally {
      cleanup();
      state.taskFormMode = null;
      state.taskTemplatesCache = [];
      await deleteTaskTemplate(template.id);
    }
  });

  it("reserves thumbnail slots before storage resolves and opens the selected image after loading", async () => {
    const task = { id: "task-form-preview", imageIds: ["form-preview-b", "form-preview-a"] };
    const dataUrl = "data:image/png;base64,dGVzdA==";
    await saveTaskImage({ id: "form-preview-a", taskId: task.id, name: "a.png", dataUrl });
    await saveTaskImage({ id: "form-preview-b", taskId: task.id, name: "b.png" });
    state.tasksCache = [task];
    elementById.get("task-id").value = task.id;
    let openedIndex = null;
    fakeWindow.lightGallery = () => ({ refresh() {}, openGallery(index) { openedIndex = index; } });
    const cleanup = setupTaskFormAttachments();

    try {
      const thumbnails = domRefs.taskFormAttachmentThumbnails;
      const loading = renderTaskFormAttachments(task);
      assert.strictEqual(thumbnails.children.length, task.imageIds.length);
      for (const slot of thumbnails.children) {
        assert.strictEqual(slot.tagName, "SPAN");
        assert.strictEqual(slot.className, "task-form-attachments__thumbnail");
        assert.strictEqual(slot.dataset.testSkedpal, "task-form-attachment-thumbnail-placeholder");
        assert.strictEqual(slot.attributes["aria-hidden"], "true");
      }
      await loading;
      const [first, second] = thumbnails.children;
      assert.deepStrictEqual(thumbnails.children.map((button) => button.dataset.taskImageId), task.imageIds);
      assert.match(first.children[0].src, /^data:image\/svg\+xml/);
      assert.strictEqual(second.children[0].src, dataUrl);
      assert.strictEqual(second.attributes["aria-label"], "Preview attachment: a.png");
      await thumbnails.listeners.click({ target: { closest: () => second } });
      assert.strictEqual(openedIndex, 1);
    } finally {
      cleanup();
      cleanupTaskImageViewer();
      delete fakeWindow.lightGallery;
    }
    assert.deepStrictEqual(domRefs.taskFormAttachmentThumbnails.children, []);
    assert.strictEqual(domRefs.taskFormAttachmentThumbnails.listeners.click, undefined);
  });

  it("discards an attachment read that finishes after the form closes", async () => {
    const task = { id: "task-form-preview-close", imageIds: ["form-preview-close"] };
    await saveTaskImage({ id: "form-preview-close", taskId: task.id, name: "close.png" });
    const pending = renderTaskFormAttachments(task);
    assert.strictEqual(domRefs.taskFormAttachmentThumbnails.children.length, 1);
    clearTaskFormAttachmentThumbnails();
    await pending;
    assert.deepStrictEqual(domRefs.taskFormAttachmentThumbnails.children, []);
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
    assert.strictEqual(elementByTestId.get("task-form-attachments-status").textContent, "Couldn't attach files.");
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

    assert.strictEqual(elementByTestId.get("task-form-attachments-status").textContent, "Couldn't attach files.");
    assert.strictEqual(elementByTestId.get("task-form-attach-image").disabled, false);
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
      taskFormAttachmentThumbnails: domRefs.taskFormAttachmentThumbnails,
      taskFormAttachmentsStatus: domRefs.taskFormAttachmentsStatus
    };
    domRefs.taskFormAttachments = null;
    domRefs.taskFormAttachmentInput = null;
    domRefs.taskFormAttachImageBtn = null;
    domRefs.taskFormAttachmentThumbnails = null;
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
