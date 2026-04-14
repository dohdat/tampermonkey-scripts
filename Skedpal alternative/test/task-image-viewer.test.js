import "fake-indexeddb/auto.js";
import assert from "assert";
import { beforeEach, describe, it } from "mocha";
import { getTaskImagesByTaskId, saveTaskImage } from "../src/data/db.js";

class FakeElement {
  constructor(tagName = "div") {
    this.tagName = tagName.toUpperCase();
    this.children = [];
    this.parentElement = null;
    this.attributes = {};
    this.dataset = {};
    this.className = "";
    this.style = {};
    this.textContent = "";
    this.innerHTML = "";
    this.listeners = {};
    this._classSet = new Set();
    this.classList = {
      add: (...names) => names.forEach((name) => this._classSet.add(name)),
      remove: (...names) => names.forEach((name) => this._classSet.delete(name)),
      toggle: (name, force) => {
        if (force === undefined) {
          if (this._classSet.has(name)) {this._classSet.delete(name);}
          else {this._classSet.add(name);}
          return;
        }
        if (force) {this._classSet.add(name);}
        else {this._classSet.delete(name);}
      },
      contains: (name) => this._classSet.has(name)
    };
  }

  appendChild(child) {
    child.parentElement = this;
    this.children.push(child);
    return child;
  }

  remove() {
    if (!this.parentElement) {return;}
    this.parentElement.children = this.parentElement.children.filter((child) => child !== this);
    this.parentElement = null;
  }

  setAttribute(name, value) {
    this.attributes[name] = String(value);
    if (name.startsWith("data-")) {
      const key = name
        .slice(5)
        .replace(/-([a-z])/g, (_match, letter) => letter.toUpperCase());
      this.dataset[key] = String(value);
    }
  }

  getAttribute(name) {
    return this.attributes[name] ?? null;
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
    this.listeners[event.type]?.(event);
    return true;
  }
}

function installDomStubs() {
  const body = new FakeElement("body");
  const windowListeners = {};
  global.document = {
    body,
    createElement: (tagName) => new FakeElement(tagName),
    querySelectorAll: () => [],
    querySelector: () => null,
    getElementById: () => null
  };
  global.window = {
    addEventListener: (type, handler) => {
      windowListeners[type] = handler;
    },
    removeEventListener: (type, handler) => {
      if (windowListeners[type] === handler) {
        delete windowListeners[type];
      }
    },
    setTimeout: () => 1,
    clearTimeout: () => {},
    listeners: windowListeners
  };
  return { body, windowListeners };
}

function findByTestAttr(root, value) {
  if (!root) {return null;}
  if (root.attributes?.["data-test-skedpal"] === value) {return root;}
  for (const child of root.children || []) {
    const found = findByTestAttr(child, value);
    if (found) {return found;}
  }
  return null;
}

installDomStubs();
const { domRefs } = await import("../src/ui/constants.js");

const {
  attachTaskImages,
  getClipboardImageFiles,
  getNavigatorClipboardImageFiles,
  removeAllTaskImageAttachments,
  removeTaskImageAttachment,
  readTaskImageFileAsDataUrl,
  restoreTaskImageAttachments,
  restoreTaskImageAttachment,
  sortTaskImages
} = await import("../src/ui/tasks/task-images.js");
const { createInlineTitleImagePasteController } = await import(
  "../src/ui/tasks/task-inline-edit-images.js"
);
const { openTaskImageViewer, closeTaskImageViewer, cleanupTaskImageViewer } = await import(
  "../src/ui/tasks/task-image-viewer.js"
);
const { state } = await import("../src/ui/state/page-state.js");

describe("task image viewer", () => {
  beforeEach(() => {
    installDomStubs();
    state.tasksCache = [];
    domRefs.notificationBanner = new FakeElement("div");
    domRefs.notificationMessage = new FakeElement("div");
    domRefs.notificationUndoButton = new FakeElement("button");
    domRefs.notificationCloseButton = new FakeElement("button");
    cleanupTaskImageViewer();
  });

  it("stores task images separately and updates task image ids", async () => {
    const task = { id: "task-image-attach", title: "Attach image" };
    const result = await attachTaskImages(task, [{ type: "image/png", name: "clip.png" }], {
      createIdFn: () => "img-attach-1",
      readImageFn: async () => "data:image/png;base64,attach",
      saveTaskFn: async () => {},
      saveTaskImageFn: async () => {}
    });

    assert.strictEqual(result.updatedTask.imageIds.length, 1);
    assert.strictEqual(result.updatedTask.imageIds[0], "img-attach-1");
    assert.strictEqual(result.taskImages[0].taskId, task.id);
    assert.strictEqual(result.taskImages[0].dataUrl, "data:image/png;base64,attach");
  });

  it("builds fallback image names and skips empty image reads", async () => {
    const task = { id: "task-image-fallback", title: "Fallback image" };
    const withFallbackName = await attachTaskImages(task, [{ type: "image/png" }], {
      createIdFn: () => "img-fallback-name",
      readImageFn: async () => "data:image/png;base64,fallback",
      saveTaskFn: async () => {},
      saveTaskImageFn: async () => {}
    });
    assert.ok(withFallbackName.taskImages[0].name.startsWith("Clipboard image"));

    const skipped = await attachTaskImages(task, [{ type: "image/png" }], {
      readImageFn: async () => "",
      saveTaskFn: async () => {},
      saveTaskImageFn: async () => {}
    });
    assert.deepStrictEqual(skipped.taskImages, []);
  });

  it("rejects attachment reads when FileReader is unavailable", async () => {
    const originalFileReader = global.FileReader;
    delete global.FileReader;
    try {
      await assert.rejects(
        () => attachTaskImages(
          { id: "task-image-reader", title: "Needs reader" },
          [{ type: "image/png" }],
          {
            saveTaskFn: async () => {},
            saveTaskImageFn: async () => {}
          }
        ),
        /FileReader unavailable/
      );
    } finally {
      global.FileReader = originalFileReader;
    }
  });

  it("returns clipboard image files from items or direct file lists", () => {
    const fromItems = getClipboardImageFiles({
      items: [
        { type: "text/plain", getAsFile: () => null },
        {
          type: "image/png",
          getAsFile: () => ({ type: "image/png", name: "item.png" })
        }
      ]
    });
    assert.strictEqual(fromItems.length, 1);
    assert.strictEqual(fromItems[0].name, "item.png");

    const fromFiles = getClipboardImageFiles({
      files: [
        { type: "image/jpeg", name: "file.jpg" },
        { type: "text/plain", name: "skip.txt" }
      ]
    });
    assert.strictEqual(fromFiles.length, 1);
    assert.strictEqual(fromFiles[0].name, "file.jpg");
  });

  it("returns an empty data url for non-image files", async () => {
    assert.strictEqual(
      await readTaskImageFileAsDataUrl({ type: "text/plain", name: "notes.txt" }),
      ""
    );
  });

  it("rejects image reads when file reading fails", async () => {
    const originalFileReader = global.FileReader;
    global.FileReader = class {
      constructor() {
        this.error = new Error("Image read failed");
      }

      readAsDataURL() {
        this.onerror?.();
      }
    };

    try {
      await assert.rejects(
        () => readTaskImageFileAsDataUrl({ type: "image/png", name: "broken.png" }),
        /Image read failed/
      );
    } finally {
      global.FileReader = originalFileReader;
    }
  });

  it("returns no clipboard files when image items cannot produce files", () => {
    const files = getClipboardImageFiles({
      items: [{
        type: "image/png"
      }]
    });
    assert.deepStrictEqual(files, []);
  });

  it("returns no navigator clipboard files when clipboard read is unavailable", async () => {
    const originalNavigator = global.navigator;
    global.navigator = {};
    try {
      assert.deepStrictEqual(await getNavigatorClipboardImageFiles(), []);
    } finally {
      global.navigator = originalNavigator;
    }
  });

  it("reads image blobs from navigator clipboard when available", async () => {
    const originalNavigator = global.navigator;
    global.navigator = {
      clipboard: {
        read: async () => [{
          types: ["image/png"],
          getType: async () => ({ type: "image/png", size: 10 })
        }]
      }
    };
    try {
      const files = await getNavigatorClipboardImageFiles();
      assert.strictEqual(files.length, 1);
      assert.strictEqual(files[0].type, "image/png");
      assert.ok(String(files[0].name || "").includes("clipboard-image-"));
    } finally {
      global.navigator = originalNavigator;
    }
  });

  it("uses the File constructor for navigator clipboard images when available", async () => {
    const originalNavigator = global.navigator;
    const originalFile = global.File;
    global.File = class {
      constructor(parts, name, options) {
        this.parts = parts;
        this.name = name;
        this.type = options.type;
        this.lastModified = options.lastModified;
      }
    };
    global.navigator = {
      clipboard: {
        read: async () => [{
          types: ["image/jpeg"],
          getType: async () => ({ type: "image/jpeg", size: 5 })
        }]
      }
    };
    try {
      const files = await getNavigatorClipboardImageFiles();
      assert.strictEqual(files.length, 1);
      assert.ok(files[0] instanceof global.File);
      assert.strictEqual(files[0].type, "image/jpeg");
    } finally {
      global.navigator = originalNavigator;
      global.File = originalFile;
    }
  });

  it("returns no navigator clipboard files when clipboard read fails", async () => {
    const originalNavigator = global.navigator;
    global.navigator = {
      clipboard: {
        read: async () => {
          throw new Error("Clipboard denied");
        }
      }
    };
    try {
      assert.deepStrictEqual(await getNavigatorClipboardImageFiles(), []);
    } finally {
      global.navigator = originalNavigator;
    }
  });

  it("returns no navigator clipboard files when the clipboard is empty", async () => {
    const originalNavigator = global.navigator;
    global.navigator = {
      clipboard: {
        read: async () => []
      }
    };
    try {
      assert.deepStrictEqual(await getNavigatorClipboardImageFiles(), []);
    } finally {
      global.navigator = originalNavigator;
    }
  });

  it("skips navigator clipboard items without usable image blobs", async () => {
    const originalNavigator = global.navigator;
    global.navigator = {
      clipboard: {
        read: async () => [
          {
            types: ["text/plain"],
            getType: async () => ({ type: "text/plain" })
          },
          {
            types: ["image/png"]
          },
          {
            types: ["image/png"],
            getType: async () => null
          }
        ]
      }
    };
    try {
      assert.deepStrictEqual(await getNavigatorClipboardImageFiles(), []);
    } finally {
      global.navigator = originalNavigator;
    }
  });

  it("skips navigator clipboard items without image metadata", async () => {
    const originalNavigator = global.navigator;
    global.navigator = {
      clipboard: {
        read: async () => [{}]
      }
    };
    try {
      assert.deepStrictEqual(await getNavigatorClipboardImageFiles(), []);
    } finally {
      global.navigator = originalNavigator;
    }
  });

  it("sorts task images by task image ids before created time", () => {
    const task = { imageIds: ["img-2", "img-1"] };
    const sorted = sortTaskImages(task, [
      { id: "img-1", createdAt: "2026-04-13T11:00:00.000Z" },
      { id: "img-2", createdAt: "2026-04-13T12:00:00.000Z" },
      { id: "img-3", createdAt: "2026-04-13T10:00:00.000Z" }
    ]);
    assert.deepStrictEqual(sorted.map((entry) => entry.id), ["img-2", "img-1", "img-3"]);
  });

  it("sorts safely when task image inputs are missing", () => {
    assert.deepStrictEqual(sortTaskImages(null, null), []);
  });

  it("no-ops when attachments are missing or not images", async () => {
    const noTask = await attachTaskImages(null, [{ type: "image/png" }], {});
    assert.strictEqual(noTask.updatedTask, null);
    assert.deepStrictEqual(noTask.taskImages, []);

    const task = { id: "task-no-image", title: "No image" };
    const noImages = await attachTaskImages(task, [{ type: "text/plain" }], {});
    assert.strictEqual(noImages.updatedTask, task);
    assert.deepStrictEqual(noImages.taskImages, []);

    const noFileList = await attachTaskImages(task, null, {});
    assert.strictEqual(noFileList.updatedTask, task);
    assert.deepStrictEqual(noFileList.taskImages, []);
  });

  it("returns the original task when removing attachments without enough context", async () => {
    assert.deepStrictEqual(
      await removeTaskImageAttachment(null, "img-missing"),
      { updatedTask: null, removedTaskImageId: "" }
    );
    const task = { id: "task-remove-no-id", title: "Remove skip", imageIds: ["img-1"] };
    assert.deepStrictEqual(
      await removeTaskImageAttachment(task, ""),
      { updatedTask: task, removedTaskImageId: "" }
    );
  });

  it("returns the original task when removing all attachments without enough context", async () => {
    assert.deepStrictEqual(
      await removeAllTaskImageAttachments(null),
      { updatedTask: null, removedTaskImageIds: [] }
    );
    const task = { id: "task-remove-all-no-images", title: "Remove all skip", imageIds: [] };
    assert.deepStrictEqual(
      await removeAllTaskImageAttachments(task),
      { updatedTask: task, removedTaskImageIds: [] }
    );
  });

  it("returns early when restoring attachments without enough context", async () => {
    assert.deepStrictEqual(
      await restoreTaskImageAttachment(null, { id: "img-missing" }),
      { updatedTask: null, restoredTaskImage: null }
    );
    const task = { id: "task-restore-no-image", title: "Restore skip", imageIds: ["img-1"] };
    assert.deepStrictEqual(
      await restoreTaskImageAttachment(task, null),
      { updatedTask: task, restoredTaskImage: null }
    );
  });

  it("returns early when restoring multiple attachments without enough context", async () => {
    assert.deepStrictEqual(
      await restoreTaskImageAttachments(null, [{ id: "img-missing" }]),
      { updatedTask: null, restoredTaskImages: [] }
    );
    const task = { id: "task-restore-all-no-images", title: "Restore all skip", imageIds: ["img-1"] };
    assert.deepStrictEqual(
      await restoreTaskImageAttachments(task, []),
      { updatedTask: task, restoredTaskImages: [] }
    );
    assert.deepStrictEqual(
      await restoreTaskImageAttachments(task, null),
      { updatedTask: task, restoredTaskImages: [] }
    );
  });

  it("restores attachment ids using snapshot order and appends missing current ids", async () => {
    state.tasksCache = [{
      id: "task-restore-order",
      title: "Restore order",
      imageIds: ["img-current-only"]
    }];

    const restored = await restoreTaskImageAttachment(
      {
        id: "task-restore-order",
        title: "Restore order snapshot",
        imageIds: ["img-snapshot-1", "img-snapshot-2"]
      },
      {
        id: "img-restored",
        taskId: "task-restore-order",
        type: "image/png",
        name: "restored.png",
        dataUrl: "data:image/png;base64,restored",
        createdAt: "2026-04-14T00:00:00.000Z"
      },
      {
        saveTaskFn: async () => {},
        saveTaskImageFn: async () => {}
      }
    );

    assert.deepStrictEqual(
      restored.updatedTask.imageIds,
      ["img-snapshot-1", "img-snapshot-2", "img-current-only", "img-restored"]
    );
    assert.deepStrictEqual(
      state.tasksCache[0].imageIds,
      ["img-snapshot-1", "img-snapshot-2", "img-current-only", "img-restored"]
    );
  });

  it("restores attachments when the task cache is unavailable", async () => {
    state.tasksCache = null;

    const restored = await restoreTaskImageAttachment(
      {
        id: "task-restore-no-cache",
        title: "Restore no cache",
        imageIds: ["img-restore-no-cache"]
      },
      {
        id: "img-restore-no-cache",
        taskId: "task-restore-no-cache",
        type: "image/png",
        name: "restore-no-cache.png",
        dataUrl: "data:image/png;base64,restore-no-cache",
        createdAt: "2026-04-14T00:00:00.000Z"
      },
      {
        saveTaskFn: async () => {},
        saveTaskImageFn: async () => {}
      }
    );

    assert.deepStrictEqual(restored.updatedTask.imageIds, ["img-restore-no-cache"]);
    assert.strictEqual(Array.isArray(state.tasksCache), true);
    assert.strictEqual(state.tasksCache[0].id, "task-restore-no-cache");
  });

  it("restores multiple attachments using snapshot order and keeps current ids", async () => {
    state.tasksCache = [{
      id: "task-restore-all-order",
      title: "Restore all order",
      imageIds: ["img-current-only"]
    }];

    const restored = await restoreTaskImageAttachments(
      {
        id: "task-restore-all-order",
        title: "Restore all snapshot",
        imageIds: ["img-snapshot-1", "img-snapshot-2", "img-snapshot-3"]
      },
      [
        {
          id: "img-snapshot-2",
          taskId: "task-restore-all-order",
          type: "image/png",
          name: "two.png",
          dataUrl: "data:image/png;base64,two",
          createdAt: "2026-04-14T00:00:00.000Z"
        },
        {
          id: "img-restored-new",
          taskId: "task-restore-all-order",
          type: "image/png",
          name: "new.png",
          dataUrl: "data:image/png;base64,new",
          createdAt: "2026-04-14T00:01:00.000Z"
        }
      ],
      {
        saveTaskFn: async () => {},
        saveTaskImageFn: async () => {}
      }
    );

    assert.deepStrictEqual(
      restored.updatedTask.imageIds,
      ["img-snapshot-1", "img-snapshot-2", "img-snapshot-3", "img-current-only", "img-restored-new"]
    );
    assert.deepStrictEqual(
      state.tasksCache[0].imageIds,
      ["img-snapshot-1", "img-snapshot-2", "img-snapshot-3", "img-current-only", "img-restored-new"]
    );
    assert.strictEqual(restored.restoredTaskImages.length, 2);
  });

  it("restores multiple attachments when the task cache is unavailable", async () => {
    state.tasksCache = null;

    const restored = await restoreTaskImageAttachments(
      {
        id: "task-restore-all-no-cache",
        title: "Restore all no cache",
        imageIds: ["img-restore-all-no-cache-1", "img-restore-all-no-cache-2"]
      },
      [
        {
          id: "img-restore-all-no-cache-1",
          taskId: "task-restore-all-no-cache",
          type: "image/png",
          name: "one.png",
          dataUrl: "data:image/png;base64,one",
          createdAt: "2026-04-14T00:00:00.000Z"
        },
        {
          id: "img-restore-all-no-cache-2",
          taskId: "task-restore-all-no-cache",
          type: "image/png",
          name: "two.png",
          dataUrl: "data:image/png;base64,two",
          createdAt: "2026-04-14T00:01:00.000Z"
        }
      ],
      {
        saveTaskFn: async () => {},
        saveTaskImageFn: async () => {}
      }
    );

    assert.deepStrictEqual(
      restored.updatedTask.imageIds,
      ["img-restore-all-no-cache-1", "img-restore-all-no-cache-2"]
    );
    assert.strictEqual(Array.isArray(state.tasksCache), true);
    assert.strictEqual(state.tasksCache[0].id, "task-restore-all-no-cache");
  });

  it("restores multiple attachments when the current cached task omits image ids", async () => {
    state.tasksCache = [{
      id: "task-restore-all-current-no-images",
      title: "Restore current without image ids"
    }];

    const restored = await restoreTaskImageAttachments(
      {
        id: "task-restore-all-current-no-images",
        title: "Restore snapshot",
        imageIds: ["img-restore-current-1"]
      },
      [{
        id: "img-restore-current-2",
        taskId: "task-restore-all-current-no-images",
        type: "image/png",
        name: "two.png",
        dataUrl: "data:image/png;base64,two",
        createdAt: "2026-04-14T00:02:00.000Z"
      }],
      {
        saveTaskFn: async () => {},
        saveTaskImageFn: async () => {}
      }
    );

    assert.deepStrictEqual(restored.updatedTask.imageIds, ["img-restore-current-1", "img-restore-current-2"]);
  });

  it("restores multiple attachments from the snapshot when the task cache misses the task", async () => {
    state.tasksCache = [{ id: "different-task", title: "Different task", imageIds: ["img-other"] }];

    const restored = await restoreTaskImageAttachments(
      {
        id: "task-restore-all-cache-miss",
        title: "Restore cache miss",
        imageIds: ["img-cache-miss-1"]
      },
      [{
        id: "img-cache-miss-2",
        taskId: "task-restore-all-cache-miss",
        type: "image/png",
        name: "two.png",
        dataUrl: "data:image/png;base64,two",
        createdAt: "2026-04-14T00:03:00.000Z"
      }],
      {
        saveTaskFn: async () => {},
        saveTaskImageFn: async () => {}
      }
    );

    assert.deepStrictEqual(restored.updatedTask.imageIds, ["img-cache-miss-1", "img-cache-miss-2"]);
  });

  it("adds attached tasks into an empty tasks cache", async () => {
    state.tasksCache = null;
    const task = { id: "task-cache-append", title: "Cache append" };
    const result = await attachTaskImages(task, [{ type: "image/png", name: "cache.png" }], {
      createIdFn: () => "img-cache-append",
      readImageFn: async () => "data:image/png;base64,cache",
      saveTaskFn: async () => {},
      saveTaskImageFn: async () => {}
    });

    assert.strictEqual(result.updatedTask.imageIds[0], "img-cache-append");
    assert.strictEqual(Array.isArray(state.tasksCache), true);
    assert.strictEqual(state.tasksCache.length, 1);
    assert.strictEqual(state.tasksCache[0].id, task.id);
  });

  it("opens a task attachment viewer and navigates between images", async () => {
    const { body, windowListeners } = installDomStubs();
    const task = {
      id: "task-image-viewer",
      title: "Viewer task",
      imageIds: ["img-view-1", "img-view-2"]
    };
    state.tasksCache = [task];

    await attachTaskImages(task, [
      { type: "image/png", name: "first.png" },
      { type: "image/png", name: "second.png" }
    ], {
      createIdFn: (() => {
        const ids = ["img-view-1", "img-view-2"];
        return () => ids.shift();
      })(),
      readImageFn: async (file) =>
        file.name === "first.png"
          ? "data:image/png;base64,first"
          : "data:image/png;base64,second"
    });

    const opened = await openTaskImageViewer(task.id);
    assert.strictEqual(opened, true);

    const overlay = findByTestAttr(body, "task-image-viewer");
    const title = findByTestAttr(body, "task-image-viewer-title");
    const image = findByTestAttr(body, "task-image-viewer-image");
    const subtitle = findByTestAttr(body, "task-image-viewer-subtitle");
    const filmstrip = findByTestAttr(body, "task-image-viewer-filmstrip");
    const thumbs = findByTestAttr(body, "task-image-viewer-thumbs");
    const actionWrap = findByTestAttr(body, "task-image-viewer-actions");
    const actionSeparator = findByTestAttr(body, "task-image-viewer-action-separator");
    const zoomInBtn = findByTestAttr(body, "task-image-viewer-zoom-in");
    const zoomOutBtn = findByTestAttr(body, "task-image-viewer-zoom-out");
    const downloadBtn = findByTestAttr(body, "task-image-viewer-download");
    const deleteBtn = findByTestAttr(body, "task-image-viewer-delete");
    const deleteAllBtn = findByTestAttr(body, "task-image-viewer-delete-all");
    const downloadIcon = findByTestAttr(body, "task-image-viewer-download-icon");
    const deleteIcon = findByTestAttr(body, "task-image-viewer-delete-icon");
    const deleteAllIcon = findByTestAttr(body, "task-image-viewer-delete-all-icon");
    const nextBtn = findByTestAttr(body, "task-image-viewer-next");
    const nextIcon = findByTestAttr(body, "task-image-viewer-next-icon");
    assert.ok(overlay);
    assert.ok(title);
    assert.ok(image);
    assert.ok(subtitle);
    assert.ok(filmstrip);
    assert.ok(thumbs);
    assert.ok(actionWrap);
    assert.ok(actionSeparator);
    assert.ok(zoomInBtn);
    assert.ok(zoomOutBtn);
    assert.ok(downloadBtn);
    assert.ok(deleteBtn);
    assert.ok(deleteAllBtn);
    assert.ok(downloadIcon);
    assert.ok(deleteIcon);
    assert.ok(deleteAllIcon);
    assert.ok(nextIcon);
    assert.notStrictEqual(deleteIcon.innerHTML, deleteAllIcon.innerHTML);
    assert.strictEqual(downloadBtn.children.length, 2);
    assert.strictEqual(deleteBtn.children.length, 2);
    assert.strictEqual(deleteAllBtn.children.length, 2);
    assert.strictEqual(nextBtn.children.length, 2);
    assert.strictEqual(actionWrap.children[0], zoomInBtn);
    assert.strictEqual(actionWrap.children[1], zoomOutBtn);
    assert.strictEqual(actionWrap.children[3], actionSeparator);
    assert.strictEqual(overlay.classList.contains("hidden"), false);
    assert.strictEqual(title.textContent, "first.png");
    assert.strictEqual(image.src, "data:image/png;base64,first");
    assert.ok(subtitle.textContent.includes("1 of 2"));
    assert.ok(subtitle.textContent.includes("Viewer task"));
    assert.strictEqual(thumbs.children.length, 2);

    nextBtn.dispatchEvent({ type: "click" });
    assert.strictEqual(title.textContent, "second.png");
    assert.strictEqual(image.src, "data:image/png;base64,second");
    assert.ok(subtitle.textContent.includes("2 of 2"));

    const prevBtn = findByTestAttr(body, "task-image-viewer-prev");
    const prevIcon = findByTestAttr(body, "task-image-viewer-prev-icon");
    assert.ok(prevIcon);
    assert.strictEqual(prevBtn.children.length, 2);
    prevBtn.dispatchEvent({ type: "click" });
    assert.strictEqual(image.src, "data:image/png;base64,first");

    await thumbs.listeners.click({ target: findByTestAttr(body, "task-image-viewer-thumb-1") });
    assert.strictEqual(title.textContent, "second.png");
    assert.strictEqual(image.src, "data:image/png;base64,second");

    await thumbs.listeners.click({ target: thumbs });
    assert.strictEqual(title.textContent, "second.png");
    assert.strictEqual(image.src, "data:image/png;base64,second");

    windowListeners.keydown({
      key: "ArrowRight",
      preventDefault: () => {}
    });
    assert.strictEqual(image.src, "data:image/png;base64,first");
    windowListeners.keydown({
      key: "ArrowLeft",
      preventDefault: () => {}
    });
    assert.strictEqual(image.src, "data:image/png;base64,second");

    windowListeners.keydown({
      key: "Escape",
      preventDefault: () => {}
    });
    assert.strictEqual(overlay.classList.contains("hidden"), true);
    closeTaskImageViewer();
  });

  it("supports zoom controls and full page mode in the attachment viewer", async () => {
    const { body } = installDomStubs();
    const task = {
      id: "task-image-viewer-zoom",
      title: "Viewer zoom task",
      imageIds: ["img-view-zoom-1", "img-view-zoom-2"]
    };
    state.tasksCache = [task];

    await attachTaskImages(task, [
      { type: "image/png", name: "zoom-first.png" },
      { type: "image/png", name: "zoom-second.png" }
    ], {
      createIdFn: (() => {
        const ids = ["img-view-zoom-1", "img-view-zoom-2"];
        return () => ids.shift();
      })(),
      readImageFn: async (file) =>
        file.name === "zoom-first.png"
          ? "data:image/png;base64,zoom-first"
          : "data:image/png;base64,zoom-second"
    });

    assert.strictEqual(await openTaskImageViewer(task.id), true);

    const panel = findByTestAttr(body, "task-image-viewer-panel");
    const image = findByTestAttr(body, "task-image-viewer-image");
    const zoomOutBtn = findByTestAttr(body, "task-image-viewer-zoom-out");
    const zoomInBtn = findByTestAttr(body, "task-image-viewer-zoom-in");
    const fullPageBtn = findByTestAttr(body, "task-image-viewer-full-page");
    const fullPageIcon = findByTestAttr(body, "task-image-viewer-full-page-icon");
    const nextBtn = findByTestAttr(body, "task-image-viewer-next");
    const enterFullPageIcon = fullPageIcon.innerHTML;

    assert.strictEqual(zoomOutBtn.disabled, false);
    zoomInBtn.dispatchEvent({ type: "click" });
    assert.strictEqual(image.style.width, "125%");
    assert.strictEqual(zoomOutBtn.disabled, false);

    zoomInBtn.dispatchEvent({ type: "click" });
    assert.strictEqual(image.style.width, "150%");
    assert.strictEqual(image.style.width, "150%");
    assert.strictEqual(zoomInBtn.disabled, true);

    fullPageBtn.dispatchEvent({ type: "click" });
    assert.strictEqual(panel.classList.contains("task-image-viewer__panel--full-page"), true);
    assert.strictEqual(fullPageBtn.title, "Exit full page view");
    assert.notStrictEqual(fullPageIcon.innerHTML, enterFullPageIcon);

    nextBtn.dispatchEvent({ type: "click" });
    assert.strictEqual(image.style.width, "");
    assert.strictEqual(panel.classList.contains("task-image-viewer__panel--full-page"), false);
    assert.strictEqual(fullPageBtn.title, "Open full page view");
    assert.strictEqual(zoomInBtn.disabled, false);

    zoomOutBtn.dispatchEvent({ type: "click" });
    assert.strictEqual(image.style.width, "75%");
    assert.strictEqual(zoomOutBtn.disabled, false);
  });

  it("downloads the active attachment from the viewer", async () => {
    const { body } = installDomStubs();
    const originalCreateElement = global.document.createElement;
    const createdLinks = [];
    global.document.createElement = (tagName) => {
      const element = originalCreateElement(tagName);
      if (String(tagName).toLowerCase() === "a") {
        element.click = () => {
          element.clicked = true;
        };
        createdLinks.push(element);
      }
      return element;
    };
    const task = {
      id: "task-image-download",
      title: "Download attachment",
      imageIds: ["img-download"]
    };
    state.tasksCache = [task];

    try {
      await attachTaskImages(task, [{ type: "image/png", name: "receipt.png" }], {
        createIdFn: () => "img-download",
        readImageFn: async () => "data:image/png;base64,download"
      });

      assert.strictEqual(await openTaskImageViewer(task.id), true);

      const downloadBtn = findByTestAttr(body, "task-image-viewer-download");
      await downloadBtn.listeners.click();

      assert.strictEqual(createdLinks.length, 1);
      assert.strictEqual(createdLinks[0].href, "data:image/png;base64,download");
      assert.strictEqual(createdLinks[0].download, "receipt.png");
      assert.strictEqual(createdLinks[0].clicked, true);
      assert.strictEqual(body.children.includes(createdLinks[0]), false);
    } finally {
      global.document.createElement = originalCreateElement;
    }
  });

  it("downloads without link.click and sanitizes fallback filenames", async () => {
    const { body } = installDomStubs();
    const originalCreateElement = global.document.createElement;
    const createdLinks = [];
    global.document.createElement = (tagName) => {
      const element = originalCreateElement(tagName);
      if (String(tagName).toLowerCase() === "a") {
        createdLinks.push(element);
      }
      return element;
    };
    const task = {
      id: "task-image-download-sanitize",
      title: "Download sanitize",
      imageIds: ["img-download-sanitize"]
    };
    state.tasksCache = [task];

    try {
      await attachTaskImages(task, [{ type: "image/png", name: "bad:/name?.png" }], {
        createIdFn: () => "img-download-sanitize",
        readImageFn: async () => "data:image/png;base64,sanitize"
      });

      assert.strictEqual(await openTaskImageViewer(task.id), true);

      const downloadBtn = findByTestAttr(body, "task-image-viewer-download");
      await downloadBtn.listeners.click();

      assert.strictEqual(createdLinks.length, 1);
      assert.strictEqual(createdLinks[0].download, "bad-name-.png");
      assert.strictEqual(body.children.includes(createdLinks[0]), false);
    } finally {
      global.document.createElement = originalCreateElement;
    }
  });

  it("downloads with a default filename when the attachment name is blank", async () => {
    const { body } = installDomStubs();
    const originalCreateElement = global.document.createElement;
    const createdLinks = [];
    global.document.createElement = (tagName) => {
      const element = originalCreateElement(tagName);
      if (String(tagName).toLowerCase() === "a") {
        createdLinks.push(element);
      }
      return element;
    };
    const task = {
      id: "task-image-download-default-name",
      title: "Default download name",
      imageIds: ["img-download-default-name"]
    };
    state.tasksCache = [task];

    try {
      await attachTaskImages(task, [{ type: "image/png", name: "   " }], {
        createIdFn: () => "img-download-default-name",
        readImageFn: async () => "data:image/png;base64,default-name"
      });

      assert.strictEqual(await openTaskImageViewer(task.id), true);

      const downloadBtn = findByTestAttr(body, "task-image-viewer-download");
      await downloadBtn.listeners.click();

      assert.strictEqual(createdLinks.length, 1);
      assert.ok(createdLinks[0].download.startsWith("Clipboard image"));
    } finally {
      global.document.createElement = originalCreateElement;
    }
  });

  it("deletes the active attachment from the viewer and updates task image ids", async () => {
    const { body } = installDomStubs();
    const task = {
      id: "task-image-delete",
      title: "Delete attachment",
      imageIds: ["img-delete-1", "img-delete-2"]
    };
    state.tasksCache = [task];

    await attachTaskImages(task, [
      { type: "image/png", name: "first.png" },
      { type: "image/png", name: "second.png" }
    ], {
      createIdFn: (() => {
        const ids = ["img-delete-1", "img-delete-2"];
        return () => ids.shift();
      })(),
      readImageFn: async (file) =>
        file.name === "first.png"
          ? "data:image/png;base64,first"
          : "data:image/png;base64,second"
    });

    assert.strictEqual(await openTaskImageViewer(task.id), true);

    const title = findByTestAttr(body, "task-image-viewer-title");
    const image = findByTestAttr(body, "task-image-viewer-image");
    const subtitle = findByTestAttr(body, "task-image-viewer-subtitle");
    const deleteBtn = findByTestAttr(body, "task-image-viewer-delete");
    assert.strictEqual(image.src, "data:image/png;base64,first");

    await deleteBtn.listeners.click();

    assert.strictEqual(title.textContent, "second.png");
    assert.strictEqual(image.src, "data:image/png;base64,second");
    assert.ok(subtitle.textContent.includes("1 of 1"));
    assert.ok(subtitle.textContent.includes("Delete attachment"));
    assert.deepStrictEqual(state.tasksCache[0].imageIds, ["img-delete-2"]);
    assert.strictEqual(domRefs.notificationMessage.textContent, "Attachment deleted.");
    assert.strictEqual(typeof domRefs.notificationUndoButton.onclick, "function");
  });

  it("restores a deleted attachment from the undo banner and refreshes the viewer", async () => {
    const { body } = installDomStubs();
    const task = {
      id: "task-image-delete-undo",
      title: "Delete attachment undo",
      imageIds: ["img-delete-undo-1", "img-delete-undo-2"]
    };
    state.tasksCache = [task];

    await attachTaskImages(task, [
      { type: "image/png", name: "first.png" },
      { type: "image/png", name: "second.png" }
    ], {
      createIdFn: (() => {
        const ids = ["img-delete-undo-1", "img-delete-undo-2"];
        return () => ids.shift();
      })(),
      readImageFn: async (file) =>
        file.name === "first.png"
          ? "data:image/png;base64,first"
          : "data:image/png;base64,second"
    });

    assert.strictEqual(await openTaskImageViewer(task.id), true);

    const title = findByTestAttr(body, "task-image-viewer-title");
    const image = findByTestAttr(body, "task-image-viewer-image");
    const thumbs = findByTestAttr(body, "task-image-viewer-thumbs");
    const deleteBtn = findByTestAttr(body, "task-image-viewer-delete");

    await deleteBtn.listeners.click();
    await domRefs.notificationUndoButton.onclick();

    assert.deepStrictEqual(state.tasksCache[0].imageIds, ["img-delete-undo-1", "img-delete-undo-2"]);
    assert.strictEqual((await getTaskImagesByTaskId(task.id)).length, 2);
    assert.strictEqual(title.textContent, "first.png");
    assert.strictEqual(image.src, "data:image/png;base64,first");
    assert.strictEqual(thumbs.children.length, 2);
  });

  it("deletes all attachments from the viewer and restores them from undo", async () => {
    const { body } = installDomStubs();
    const task = {
      id: "task-image-delete-all",
      title: "Delete all attachments",
      imageIds: ["img-delete-all-1", "img-delete-all-2", "img-delete-all-3"]
    };
    state.tasksCache = [task];

    await attachTaskImages(task, [
      { type: "image/png", name: "first.png" },
      { type: "image/png", name: "second.png" },
      { type: "image/png", name: "third.png" }
    ], {
      createIdFn: (() => {
        const ids = ["img-delete-all-1", "img-delete-all-2", "img-delete-all-3"];
        return () => ids.shift();
      })(),
      readImageFn: async (file) => `data:image/png;base64,${file.name}`
    });

    assert.strictEqual(await openTaskImageViewer(task.id), true);

    const overlay = findByTestAttr(body, "task-image-viewer");
    const deleteAllBtn = findByTestAttr(body, "task-image-viewer-delete-all");

    await deleteAllBtn.listeners.click();

    assert.strictEqual(overlay.classList.contains("hidden"), true);
    assert.deepStrictEqual(state.tasksCache[0].imageIds, []);
    assert.strictEqual((await getTaskImagesByTaskId(task.id)).length, 0);
    assert.strictEqual(domRefs.notificationMessage.textContent, "Attachments deleted.");
    assert.strictEqual(typeof domRefs.notificationUndoButton.onclick, "function");

    await domRefs.notificationUndoButton.onclick();

    assert.deepStrictEqual(
      state.tasksCache[0].imageIds,
      ["img-delete-all-1", "img-delete-all-2", "img-delete-all-3"]
    );
    assert.strictEqual((await getTaskImagesByTaskId(task.id)).length, 3);
  });

  it("ignores repeat delete clicks while deleting and keeps the fallback title for empty tasks", async () => {
    const { body } = installDomStubs();
    const task = {
      id: "task-image-delete-inflight",
      title: "",
      imageIds: ["img-delete-inflight-1", "img-delete-inflight-2"]
    };
    state.tasksCache = [task];

    await attachTaskImages(task, [
      { type: "image/png", name: "first.png" },
      { type: "image/png", name: "second.png" }
    ], {
      createIdFn: (() => {
        const ids = ["img-delete-inflight-1", "img-delete-inflight-2"];
        return () => ids.shift();
      })(),
      readImageFn: async (file) =>
        file.name === "first.png"
          ? "data:image/png;base64,inflight-first"
          : "data:image/png;base64,inflight-second"
    });

    assert.strictEqual(await openTaskImageViewer(task.id), true);

    const title = findByTestAttr(body, "task-image-viewer-title");
    const deleteBtn = findByTestAttr(body, "task-image-viewer-delete");
    const deleteLabel = findByTestAttr(body, "task-image-viewer-delete-label");
    const firstDelete = deleteBtn.listeners.click();

    assert.strictEqual(deleteBtn.disabled, true);
    assert.strictEqual(deleteBtn.attributes["aria-label"], "Deleting attachment...");
    assert.strictEqual(deleteLabel.textContent, "Deleting attachment...");

    await deleteBtn.listeners.click();
    await firstDelete;

    assert.strictEqual(title.textContent, "second.png");
    assert.deepStrictEqual(state.tasksCache[0].imageIds, ["img-delete-inflight-2"]);
  });

  it("ignores repeat delete-all clicks while deleting attachments", async () => {
    const { body } = installDomStubs();
    const task = {
      id: "task-image-delete-all-inflight",
      title: "Delete all inflight",
      imageIds: ["img-delete-all-inflight-1", "img-delete-all-inflight-2"]
    };
    state.tasksCache = [task];

    await attachTaskImages(task, [
      { type: "image/png", name: "first.png" },
      { type: "image/png", name: "second.png" }
    ], {
      createIdFn: (() => {
        const ids = ["img-delete-all-inflight-1", "img-delete-all-inflight-2"];
        return () => ids.shift();
      })(),
      readImageFn: async (file) => `data:image/png;base64,${file.name}`
    });

    assert.strictEqual(await openTaskImageViewer(task.id), true);

    const deleteAllBtn = findByTestAttr(body, "task-image-viewer-delete-all");
    const deleteAllLabel = findByTestAttr(body, "task-image-viewer-delete-all-label");
    const firstDelete = deleteAllBtn.listeners.click();

    assert.strictEqual(deleteAllBtn.disabled, true);
    assert.strictEqual(deleteAllBtn.attributes["aria-label"], "Deleting attachments...");
    assert.strictEqual(deleteAllLabel.textContent, "Deleting attachments...");

    await deleteAllBtn.listeners.click();
    await firstDelete;

    assert.deepStrictEqual(state.tasksCache[0].imageIds, []);
    assert.strictEqual(domRefs.notificationMessage.textContent, "Attachments deleted.");
  });

  it("returns false when opening the viewer without a matching task or attachments", async () => {
    assert.strictEqual(await openTaskImageViewer(""), false);
    state.tasksCache = [];
    assert.strictEqual(await openTaskImageViewer("missing-task"), false);

    state.tasksCache = [{ id: "task-no-attachments", title: "No attachments", imageIds: [] }];
    assert.strictEqual(await openTaskImageViewer("task-no-attachments"), false);
  });

  it("handles single-image viewers and closes from overlay or close button", async () => {
    const { body } = installDomStubs();
    const task = { id: "task-single-image", title: "Single attachment", imageIds: ["img-single"] };
    state.tasksCache = [task];

    await attachTaskImages(task, [{ type: "image/png", name: "single.png" }], {
      createIdFn: () => "img-single",
      readImageFn: async () => "data:image/png;base64,single"
    });

    assert.strictEqual(await openTaskImageViewer(task.id), true);

    const overlay = findByTestAttr(body, "task-image-viewer");
    const panel = findByTestAttr(body, "task-image-viewer-panel");
    const closeBtn = findByTestAttr(body, "task-image-viewer-close");
    const prevBtn = findByTestAttr(body, "task-image-viewer-prev");
    const nextBtn = findByTestAttr(body, "task-image-viewer-next");
    const thumbs = findByTestAttr(body, "task-image-viewer-thumbs");
    assert.strictEqual(prevBtn.disabled, true);
    assert.strictEqual(nextBtn.disabled, true);
    assert.strictEqual(thumbs.children.length, 1);

    overlay.dispatchEvent({ type: "click", target: panel });
    assert.strictEqual(overlay.classList.contains("hidden"), false);
    overlay.dispatchEvent({ type: "click", target: overlay });
    assert.strictEqual(overlay.classList.contains("hidden"), true);

    assert.strictEqual(await openTaskImageViewer(task.id), true);
    closeBtn.dispatchEvent({ type: "click" });
    assert.strictEqual(overlay.classList.contains("hidden"), true);
  });

  it("closes the viewer after deleting the last attachment", async () => {
    const { body } = installDomStubs();
    const task = { id: "task-delete-last", title: "Last attachment", imageIds: ["img-last"] };
    state.tasksCache = [task];

    await attachTaskImages(task, [{ type: "image/png", name: "last.png" }], {
      createIdFn: () => "img-last",
      readImageFn: async () => "data:image/png;base64,last"
    });

    assert.strictEqual(await openTaskImageViewer(task.id), true);

    const overlay = findByTestAttr(body, "task-image-viewer");
    const deleteBtn = findByTestAttr(body, "task-image-viewer-delete");

    await deleteBtn.listeners.click();

    assert.strictEqual(overlay.classList.contains("hidden"), true);
    assert.deepStrictEqual(state.tasksCache[0].imageIds, []);
  });

  it("restores the last deleted attachment from undo after the viewer closes", async () => {
    const { body } = installDomStubs();
    const task = {
      id: "task-delete-last-undo",
      title: "Last attachment undo",
      imageIds: ["img-last-undo"]
    };
    state.tasksCache = [task];

    await attachTaskImages(task, [{ type: "image/png", name: "last.png" }], {
      createIdFn: () => "img-last-undo",
      readImageFn: async () => "data:image/png;base64,last-undo"
    });

    assert.strictEqual(await openTaskImageViewer(task.id), true);

    const overlay = findByTestAttr(body, "task-image-viewer");
    const deleteBtn = findByTestAttr(body, "task-image-viewer-delete");

    await deleteBtn.listeners.click();
    assert.strictEqual(overlay.classList.contains("hidden"), true);

    await domRefs.notificationUndoButton.onclick();

    assert.deepStrictEqual(state.tasksCache[0].imageIds, ["img-last-undo"]);
    assert.strictEqual((await getTaskImagesByTaskId(task.id)).length, 1);
    assert.strictEqual(overlay.classList.contains("hidden"), true);
  });

  it("deletes with a fallback task snapshot and dispatches a task refresh event", async () => {
    const { body } = installDomStubs();
    const dispatchedEvents = [];
    global.window.dispatchEvent = (event) => {
      dispatchedEvents.push(event.type);
      return true;
    };
    const task = { id: "task-delete-fallback", title: "Fallback delete", imageIds: ["img-fallback-delete"] };
    state.tasksCache = [task];

    await attachTaskImages(task, [{ type: "image/png", name: "fallback.png" }], {
      createIdFn: () => "img-fallback-delete",
      readImageFn: async () => "data:image/png;base64,fallback"
    });

    assert.strictEqual(await openTaskImageViewer(task.id), true);
    state.tasksCache = [];

    const overlay = findByTestAttr(body, "task-image-viewer");
    const deleteBtn = findByTestAttr(body, "task-image-viewer-delete");
    await deleteBtn.listeners.click();

    assert.strictEqual(overlay.classList.contains("hidden"), true);
    assert.deepStrictEqual(dispatchedEvents, ["skedpal:tasks-updated"]);
  });

  it("keeps the viewer open when deleting an attachment throws", async () => {
    const { body } = installDomStubs();
    const originalConsoleError = console.error;
    const originalEvent = global.Event;
    global.window.dispatchEvent = () => true;
    const task = {
      id: "task-delete-error",
      title: "Delete error",
      imageIds: ["img-delete-error-1", "img-delete-error-2"]
    };
    state.tasksCache = [task];

    await attachTaskImages(task, [
      { type: "image/png", name: "error-1.png" },
      { type: "image/png", name: "error-2.png" }
    ], {
      createIdFn: (() => {
        const ids = ["img-delete-error-1", "img-delete-error-2"];
        return () => ids.shift();
      })(),
      readImageFn: async (file) =>
        file.name === "error-1.png"
          ? "data:image/png;base64,error-1"
          : "data:image/png;base64,error-2"
    });

    const errors = [];
    console.error = (...args) => {
      errors.push(args);
    };
    delete global.Event;

    try {
      assert.strictEqual(await openTaskImageViewer(task.id), true);
      const overlay = findByTestAttr(body, "task-image-viewer");
      const image = findByTestAttr(body, "task-image-viewer-image");
      const deleteBtn = findByTestAttr(body, "task-image-viewer-delete");

      await deleteBtn.listeners.click();

      assert.strictEqual(overlay.classList.contains("hidden"), false);
      assert.strictEqual(image.src, "data:image/png;base64,error-2");
      assert.strictEqual(errors.length > 0, true);
      assert.deepStrictEqual(state.tasksCache[0].imageIds, ["img-delete-error-2"]);
    } finally {
      console.error = originalConsoleError;
      global.Event = originalEvent;
    }
  });

  it("uses a fallback viewer title when the task title is empty", async () => {
    const { body } = installDomStubs();
    const task = { id: "task-empty-viewer-title", title: "", imageIds: ["img-empty-title"] };
    state.tasksCache = [task];

    await attachTaskImages(task, [{ type: "image/png", name: "viewer.png" }], {
      createIdFn: () => "img-empty-title",
      readImageFn: async () => "data:image/png;base64,viewer"
    });

    assert.strictEqual(await openTaskImageViewer(task.id), true);
    const title = findByTestAttr(body, "task-image-viewer-title");
    const subtitle = findByTestAttr(body, "task-image-viewer-subtitle");
    assert.strictEqual(title.textContent, "viewer.png");
    assert.ok(subtitle.textContent.includes("Task attachment"));
  });

  it("shows attachment errors when inline paste saves no images or throws", async () => {
    const originalFileReader = global.FileReader;
    const titleEl = document.createElement("div");
    titleEl.setAttribute("data-test-skedpal", "task-title");

    global.FileReader = class {
      readAsDataURL() {
        this.result = "";
        this.onload?.();
      }
    };

    try {
      const emptyController = createInlineTitleImagePasteController({
        titleEl,
        task: { id: "task-inline-empty", title: "Empty image" }
      });
      await emptyController.handlePaste({
        clipboardData: {
          items: [{
            type: "image/png",
            getAsFile: () => ({ type: "image/png", name: "empty.png" })
          }]
        },
        preventDefault: () => {}
      });
      const status = findByTestAttr(titleEl, "task-title-inline-paste-status");
      assert.strictEqual(status.textContent, "Couldn't attach image.");
      emptyController.handleInput();
      assert.strictEqual(status.textContent, "");

      delete global.FileReader;
      const errorTitleEl = document.createElement("div");
      errorTitleEl.setAttribute("data-test-skedpal", "task-title");
      const errorController = createInlineTitleImagePasteController({
        titleEl: errorTitleEl,
        task: { id: "task-inline-error", title: "Error image" }
      });
      await errorController.handlePaste({
        clipboardData: {
          items: [{
            type: "image/png",
            getAsFile: () => ({ type: "image/png", name: "error.png" })
          }]
        },
        preventDefault: () => {}
      });
      const errorStatus = findByTestAttr(errorTitleEl, "task-title-inline-paste-status");
      assert.strictEqual(errorStatus.textContent, "Couldn't attach image.");
    } finally {
      global.FileReader = originalFileReader;
    }
  });

  it("ignores non-image clipboard pastes and updates inline edit state after a successful paste", async () => {
    const originalFileReader = global.FileReader;
    const titleEl = document.createElement("div");
    titleEl.setAttribute("data-test-skedpal", "task-title");
    const task = { id: "task-inline-success", title: "Paste success" };
    state.tasksCache = [task];

    let finishRead = null;
    global.FileReader = class {
      readAsDataURL() {
        finishRead = () => {
          this.result = "data:image/png;base64,success";
          this.onload?.();
        };
      }
    };

    try {
      const updatedTasks = [];
      const controller = createInlineTitleImagePasteController({
        titleEl,
        task,
        onTaskUpdate: (updatedTask) => updatedTasks.push(updatedTask)
      });
      const status = findByTestAttr(titleEl, "task-title-inline-paste-status");
      let prevented = false;

      await controller.handlePaste({
        clipboardData: {
          items: [{ type: "text/plain", getAsFile: () => null }]
        },
        preventDefault: () => {
          prevented = true;
        }
      });

      assert.strictEqual(prevented, false);
      assert.strictEqual(status.textContent, "");
      assert.strictEqual(controller.hasChanges(), false);
      assert.strictEqual(controller.getTask().id, task.id);

      const pastePromise = controller.handlePaste({
        clipboardData: {
          items: [{
            type: "image/png",
            getAsFile: () => ({ type: "image/png", name: "success.png" })
          }]
        },
        preventDefault: () => {
          prevented = true;
        }
      });

      await Promise.resolve();
      assert.strictEqual(controller.isPending(), true);
      controller.handleInput();
      assert.strictEqual(status.textContent, "Attaching image...");

      finishRead?.();
      await pastePromise;

      assert.strictEqual(prevented, true);
      assert.strictEqual(status.textContent, "Attachment added.");
      assert.strictEqual(controller.hasChanges(), true);
      assert.strictEqual(updatedTasks.length, 1);
      assert.strictEqual(controller.getTask().imageIds.length, 1);

      controller.cleanup();
      assert.strictEqual(findByTestAttr(titleEl, "task-title-inline-paste-status"), null);
    } finally {
      global.FileReader = originalFileReader;
    }
  });

  it("shows an inline paste error when attachment results omit stored images", async () => {
    const titleEl = document.createElement("div");
    titleEl.setAttribute("data-test-skedpal", "task-title");
    const task = { id: "task-inline-missing-images", title: "Missing images" };
    let updatedTask = null;

    const controller = createInlineTitleImagePasteController({
      titleEl,
      task,
      onTaskUpdate: (nextTask) => {
        updatedTask = nextTask;
      },
      attachTaskImagesFn: async (activeTask) => ({
        updatedTask: { ...activeTask, imageIds: ["img-missing"] }
      })
    });

    await controller.handlePaste({
      clipboardData: {
        items: [{
          type: "image/png",
          getAsFile: () => ({ type: "image/png", name: "missing.png" })
        }]
      },
      preventDefault: () => {}
    });

    const status = findByTestAttr(titleEl, "task-title-inline-paste-status");
    assert.strictEqual(status.textContent, "Couldn't attach image.");
    assert.deepStrictEqual(updatedTask?.imageIds, ["img-missing"]);
    assert.strictEqual(controller.hasChanges(), false);
  });

  it("falls back to navigator clipboard images when the paste payload cannot be attached", async () => {
    const titleEl = document.createElement("div");
    titleEl.setAttribute("data-test-skedpal", "task-title");
    const task = { id: "task-inline-fallback", title: "Fallback attach" };
    const attachedFiles = [];

    const controller = createInlineTitleImagePasteController({
      titleEl,
      task,
      getClipboardImageFilesFn: () => [{ type: "image/png", name: "broken.png" }],
      getNavigatorClipboardImageFilesFn: async () => [{ type: "image/png", name: "fallback.png" }],
      attachTaskImagesFn: async (_task, imageFiles) => {
        attachedFiles.push(imageFiles.map((file) => file.name));
        if (imageFiles[0]?.name === "broken.png") {
          throw new Error("Image read failed");
        }
        return {
          updatedTask: { ...task, imageIds: ["img-fallback"] },
          taskImages: [{ id: "img-fallback" }]
        };
      }
    });

    await controller.handlePaste({
      clipboardData: {
        items: [{
          type: "image/png",
          getAsFile: () => ({ type: "image/png", name: "broken.png" })
        }]
      },
      preventDefault: () => {}
    });

    const status = findByTestAttr(titleEl, "task-title-inline-paste-status");
    assert.deepStrictEqual(attachedFiles, [["broken.png"], ["fallback.png"]]);
    assert.strictEqual(status.textContent, "Attachment added.");
    assert.strictEqual(controller.hasChanges(), true);
  });

  it("uses navigator fallback when clipboard files hint at an image but no direct file is available", async () => {
    const titleEl = document.createElement("div");
    titleEl.setAttribute("data-test-skedpal", "task-title");
    const task = { id: "task-inline-file-hint", title: "File hint" };
    let attachedCount = 0;

    const controller = createInlineTitleImagePasteController({
      titleEl,
      task,
      getClipboardImageFilesFn: () => [],
      getNavigatorClipboardImageFilesFn: async () => [{ type: "image/png", name: "hint.png" }],
      attachTaskImagesFn: async (activeTask, imageFiles) => {
        attachedCount += imageFiles.length;
        return {
          updatedTask: { ...activeTask, imageIds: ["img-file-hint"] },
          taskImages: [{ id: "img-file-hint" }]
        };
      }
    });

    await controller.handlePaste({
      clipboardData: {
        files: [{ type: "image/png", name: "clipboard.png" }]
      },
      preventDefault: () => {}
    });

    assert.strictEqual(attachedCount, 1);
    assert.strictEqual(controller.hasChanges(), true);
  });

  it("uses navigator fallback when clipboard items hint at an image but expose no file", async () => {
    const titleEl = document.createElement("div");
    titleEl.setAttribute("data-test-skedpal", "task-title");
    const task = { id: "task-inline-item-hint", title: "Item hint" };
    let attachedCount = 0;

    const controller = createInlineTitleImagePasteController({
      titleEl,
      task,
      getClipboardImageFilesFn: () => [],
      getNavigatorClipboardImageFilesFn: async () => [{ type: "image/png", name: "item-hint.png" }],
      attachTaskImagesFn: async (activeTask, imageFiles) => {
        attachedCount += imageFiles.length;
        return {
          updatedTask: { ...activeTask, imageIds: ["img-item-hint"] },
          taskImages: [{ id: "img-item-hint" }]
        };
      }
    });

    await controller.handlePaste({
      clipboardData: {
        items: [{ type: "image/png" }]
      },
      preventDefault: () => {}
    });

    assert.strictEqual(attachedCount, 1);
    assert.strictEqual(controller.hasChanges(), true);
  });

  it("does not retry navigator fallback for non-reader attachment errors", async () => {
    const titleEl = document.createElement("div");
    titleEl.setAttribute("data-test-skedpal", "task-title");
    const task = { id: "task-inline-no-retry", title: "No retry" };
    let attempts = 0;

    const controller = createInlineTitleImagePasteController({
      titleEl,
      task,
      getClipboardImageFilesFn: () => [{ type: "image/png", name: "broken.png" }],
      getNavigatorClipboardImageFilesFn: async () => [{ type: "image/png", name: "fallback.png" }],
      attachTaskImagesFn: async () => {
        attempts += 1;
        throw new Error("QuotaExceededError");
      }
    });

    await controller.handlePaste({
      clipboardData: {
        items: [{ type: "image/png" }]
      },
      preventDefault: () => {}
    });

    const status = findByTestAttr(titleEl, "task-title-inline-paste-status");
    assert.strictEqual(attempts, 1);
    assert.strictEqual(status.textContent, "Couldn't attach image.");
  });

  it("reuses the viewer keydown listener and ignores hidden-viewer key presses", async () => {
    const { body, windowListeners } = installDomStubs();
    const task = {
      id: "task-viewer-reopen",
      title: "Viewer reopen",
      imageIds: ["img-reopen-1", "img-reopen-2"]
    };
    state.tasksCache = [task];

    await attachTaskImages(task, [
      { type: "image/png", name: "first.png" },
      { type: "image/png", name: "second.png" }
    ], {
      createIdFn: (() => {
        const ids = ["img-reopen-1", "img-reopen-2"];
        return () => ids.shift();
      })(),
      readImageFn: async (file) =>
        file.name === "first.png"
          ? "data:image/png;base64,first"
          : "data:image/png;base64,second"
    });

    assert.strictEqual(await openTaskImageViewer(task.id), true);
    const firstKeydownHandler = windowListeners.keydown;
    assert.ok(firstKeydownHandler);

    assert.strictEqual(await openTaskImageViewer(task.id), true);
    assert.strictEqual(windowListeners.keydown, firstKeydownHandler);

    const overlay = findByTestAttr(body, "task-image-viewer");
    closeTaskImageViewer();
    assert.strictEqual(overlay.classList.contains("hidden"), true);

    let prevented = false;
    firstKeydownHandler({
      key: "ArrowRight",
      preventDefault: () => {
        prevented = true;
      }
    });
    assert.strictEqual(prevented, false);
  });

  it("keeps single-image viewers on the same attachment when stepping", async () => {
    const { body } = installDomStubs();
    const task = {
      id: "task-single-step",
      title: "Single step",
      imageIds: ["img-single-step"]
    };
    state.tasksCache = [task];

    await saveTaskImage({
      id: "img-single-step",
      taskId: task.id,
      type: "image/png",
      name: "",
      dataUrl: "data:image/png;base64,single-step",
      createdAt: "2026-04-13T00:00:00.000Z"
    });

    assert.strictEqual(await openTaskImageViewer(task.id), true);

    const image = findByTestAttr(body, "task-image-viewer-image");
    const subtitle = findByTestAttr(body, "task-image-viewer-subtitle");
    const prevBtn = findByTestAttr(body, "task-image-viewer-prev");
    const nextBtn = findByTestAttr(body, "task-image-viewer-next");

    assert.ok(subtitle.textContent.includes("1 of 1"));
    assert.ok(subtitle.textContent.includes("Single step"));
    prevBtn.dispatchEvent({ type: "click" });
    nextBtn.dispatchEvent({ type: "click" });
    assert.strictEqual(image.src, "data:image/png;base64,single-step");
  });

  it("renders stored attachments even when the image payload is blank", async () => {
    const { body } = installDomStubs();
    const task = {
      id: "task-blank-image",
      title: "Blank image",
      imageIds: ["img-blank-image"]
    };
    state.tasksCache = [task];

    await saveTaskImage({
      id: "img-blank-image",
      taskId: task.id,
      type: "image/png",
      name: "blank.png",
      dataUrl: "",
      createdAt: "2026-04-13T00:00:00.000Z"
    });

    assert.strictEqual(await openTaskImageViewer(task.id), true);

    const image = findByTestAttr(body, "task-image-viewer-image");
    const zoomOutBtn = findByTestAttr(body, "task-image-viewer-zoom-out");
    const zoomInBtn = findByTestAttr(body, "task-image-viewer-zoom-in");
    const fullPageBtn = findByTestAttr(body, "task-image-viewer-full-page");
    const downloadBtn = findByTestAttr(body, "task-image-viewer-download");
    const placeholder = findByTestAttr(body, "task-image-viewer-thumb-placeholder-0");
    assert.strictEqual(image.src, "");
    assert.strictEqual(zoomOutBtn.disabled, true);
    assert.strictEqual(zoomInBtn.disabled, true);
    assert.strictEqual(fullPageBtn.disabled, true);
    assert.strictEqual(downloadBtn.disabled, true);
    assert.ok(placeholder);
    await downloadBtn.listeners.click();
    assert.strictEqual(body.children.length > 1, false);
  });
});


