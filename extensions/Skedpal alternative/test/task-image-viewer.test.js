import "fake-indexeddb/auto";
import assert from "assert";
import { beforeEach, describe, it } from "mocha";
import { getTaskImagesByTaskId, getTaskNotesAttachment, saveTaskImage, saveTaskNotesAttachments } from "../src/data/db.js";

const originalNavigatorDescriptor = Object.getOwnPropertyDescriptor(globalThis, "navigator");

function setTestNavigator(navigatorValue) {
  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    writable: true,
    value: navigatorValue
  });
}

function restoreTestNavigator() {
  if (originalNavigatorDescriptor) {
    Object.defineProperty(globalThis, "navigator", originalNavigatorDescriptor);
    return;
  }
  delete globalThis.navigator;
}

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

  insertBefore(child, referenceNode) {
    child.parentElement = this;
    const index = this.children.indexOf(referenceNode);
    if (index === -1) {
      this.children.push(child);
      return child;
    }

    this.children.splice(index, 0, child);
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
    this.listeners[event.type]?.(event);
    return true;
  }

  click() {
    return this.dispatchEvent({ type: "click", preventDefault() {} });
  }
}

function extractCaptionText(markup, testId) {
  const match = String(markup || "").match(
    new RegExp(`data-test-skedpal="${testId}">([^<]*)`, "i")
  );
  return match?.[1] || "";
}

function createLightGalleryButton(className, label, handler) {
  const button = new FakeElement("button");
  button.className = className;
  button.type = "button";
  button.setAttribute("aria-label", label);
  button.title = label;
  button.addEventListener("click", handler);
  return button;
}

function renderFakeLightGallery(instance, body) {
  instance.container?.remove?.();

  const currentItem = instance.galleryItems[instance.index] || {};
  const container = new FakeElement("div");
  container.className = "lg-container lg-show task-image-viewer-gallery";

  const backdrop = new FakeElement("div");
  backdrop.className = "lg-backdrop in";

  const outer = new FakeElement("div");
  outer.className = "lg-outer lg-visible";

  const toolbar = new FakeElement("div");
  toolbar.className = "lg-toolbar lg-group";

  const counter = new FakeElement("div");
  counter.className = "lg-counter";
  counter.textContent = `${instance.index + 1} / ${instance.galleryItems.length}`;
  const prevBtn = createLightGalleryButton("lg-prev lg-icon", "Previous attachment", () => {
    instance.goToPrevSlide();
  });
  const nextBtn = createLightGalleryButton("lg-next lg-icon", "Next attachment", () => {
    instance.goToNextSlide();
  });
  const closeBtn = createLightGalleryButton("lg-close lg-icon", "Close attachment viewer", () => {
    instance.closeGallery();
  });
  const fullscreenBtn = createLightGalleryButton("lg-fullscreen lg-icon", "Toggle fullscreen", () => {});
  const zoomInBtn = createLightGalleryButton("lg-zoom-in lg-icon", "Zoom in", () => {
    instance.zoomInCount += 1;
  });
  const zoomOutBtn = createLightGalleryButton("lg-zoom-out lg-icon", "Zoom out", () => {
    instance.zoomOutCount += 1;
  });

  toolbar.appendChild(counter);
  toolbar.appendChild(zoomInBtn);
  toolbar.appendChild(zoomOutBtn);
  toolbar.appendChild(fullscreenBtn);
  toolbar.appendChild(closeBtn);

  const content = new FakeElement("div");
  content.className = "lg-content";
  const inner = new FakeElement("div");
  inner.className = "lg-inner";
  const slide = new FakeElement("div");
  slide.className = "lg-item lg-current";
  const image = new FakeElement("img");
  image.className = "lg-object lg-image";
  image.src = currentItem.src || "";
  slide.appendChild(image);
  inner.appendChild(slide);
  content.appendChild(inner);
  content.appendChild(prevBtn);
  content.appendChild(nextBtn);

  const components = new FakeElement("div");
  components.className = "lg-components";
  const subHtml = new FakeElement("div");
  subHtml.className = "lg-sub-html";
  const caption = new FakeElement("div");
  caption.className = "task-image-viewer__caption";
  const title = new FakeElement("div");
  title.className = "task-image-viewer__caption-title";
  title.setAttribute("data-test-skedpal", "task-image-viewer-title");
  title.textContent = extractCaptionText(currentItem.subHtml, "task-image-viewer-title");
  const subtitle = new FakeElement("div");
  subtitle.className = "task-image-viewer__caption-subtitle";
  subtitle.setAttribute("data-test-skedpal", "task-image-viewer-subtitle");
  subtitle.textContent = extractCaptionText(currentItem.subHtml, "task-image-viewer-subtitle");
  caption.appendChild(title);
  caption.appendChild(subtitle);
  subHtml.appendChild(caption);
  components.appendChild(subHtml);

  const filmstrip = new FakeElement("div");
  filmstrip.className = "lg-thumb-outer";
  const thumbs = new FakeElement("div");
  thumbs.className = "lg-thumb";
  instance.galleryItems.forEach((item, index) => {
    const thumb = new FakeElement("button");
    thumb.className = index === instance.index ? "lg-thumb-item active" : "lg-thumb-item";
    function handleThumbClick() {
      instance.slide(index);
    }
    thumb.addEventListener("click", handleThumbClick);
    const thumbImage = new FakeElement("img");
    thumbImage.className = "lg-thumb-item-image";
    thumbImage.src = item.thumb || "";
    thumb.appendChild(thumbImage);
    thumbs.appendChild(thumb);
  });
  filmstrip.appendChild(thumbs);

  content.clientWidth = 800;
  content.clientHeight = 600;
  const zoomableImage = {
    naturalWidth: 2400,
    getBoundingClientRect() {
      const scale = instance.plugins[0].scale;
      return { width: 800 * scale, height: 360 * scale };
    }
  };
  content.querySelector = (selector) => selector === ".lg-current .lg-image" ? zoomableImage : null;
  outer.appendChild(content);
  outer.appendChild(toolbar);
  outer.appendChild(components);
  outer.appendChild(filmstrip);
  container.appendChild(backdrop);
  container.appendChild(outer);
  function handleContainerClick(event) {
    if (!instance.settings.closeOnTap) {return;}
    if (event.target === container || event.target === backdrop) {
      instance.closeGallery();
    }
  }
  container.addEventListener("click", handleContainerClick);
  body.appendChild(container);
  instance.container = container;
}

function createFakeLightGalleryFactory(body) {
  return (host, settings) => {
    const instance = {
      settings,
      galleryItems: settings.dynamicEl || [],
      index: 0,
      isOpen: false,
      container: null,
      zoomInCount: 0,
      zoomOutCount: 0,
      plugins: [{
        containerRect: {},
        scale: 1,
        left: 0,
        top: 0,
        beginZoom(scale) {
          if (scale > 1) {return true;}
          this.scale = 1;
          this.left = 0;
          this.top = 0;
          return false;
        },
        setZoomStyles({ scale }) {this.scale = scale;}
      }],
      refresh(items) {
        this.galleryItems = items || this.galleryItems;
        if (this.isOpen) {
          renderFakeLightGallery(this, body);
        }
      },
      updateSlides(items, index) {
        this.galleryItems = items || this.galleryItems;
        this.index = index ?? this.index;
        if (this.isOpen) {
          renderFakeLightGallery(this, body);
        }
      },
      openGallery(index = 0) {
        this.index = index;
        this.isOpen = true;
        renderFakeLightGallery(this, body);
        host.dispatchEvent({ type: "lgAfterOpen" });
      },
      closeGallery() {
        if (!this.isOpen) {return 0;}
        this.container?.remove?.();
        this.container = null;
        this.isOpen = false;
        host.dispatchEvent({ type: "lgAfterClose", detail: { instance: this } });
        return 0;
      },
      destroyGallery() {
        this.container?.remove?.();
        this.container = null;
      },
      destroy() {
        this.closeGallery();
      },
      slide(index) {
        const prevIndex = this.index;
        this.index = index;
        host.dispatchEvent({ type: "lgBeforeSlide", detail: { index, prevIndex } });
        renderFakeLightGallery(this, body);
        host.dispatchEvent({ type: "lgAfterSlide", detail: { index, prevIndex } });
      },
      goToNextSlide() {
        if (!this.galleryItems.length) {return;}
        this.slide((this.index + 1) % this.galleryItems.length);
      },
      goToPrevSlide() {
        if (!this.galleryItems.length) {return;}
        this.slide((this.index - 1 + this.galleryItems.length) % this.galleryItems.length);
      }
    };

    host.dispatchEvent({ type: "lgInit", detail: { instance } });
    global.window.__lastLightGalleryInstance = instance;
    return instance;
  };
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
  global.window.lightGallery = createFakeLightGalleryFactory(body);
  global.window.lgThumbnail = class {};
  global.window.lgZoom = class {};
  global.window.lgFullscreen = class {};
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

function countByTestAttr(root, value) {
  if (!root) {return 0;}

  let count = root.attributes?.["data-test-skedpal"] === value ? 1 : 0;
  for (const child of root.children || []) {
    count += countByTestAttr(child, value);
  }

  return count;
}

installDomStubs();
const { domRefs, TASK_IMAGE_VIEWER_SLIDE_MOTION_MS } = await import("../src/ui/constants.js");
const { buildTaskImageViewerSettings } = await import("../src/ui/tasks/task-image-viewer-helpers.js");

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
const { openTaskImageViewer, openTaskImageViewerForRecord, openTaskNotesImageViewer, closeTaskImageViewer, cleanupTaskImageViewer } = await import(
  "../src/ui/tasks/task-image-viewer.js"
);
const {
  buildTaskImageViewerCaptionHtml,
  buildTaskImageViewerGalleryItems,
  buildTaskImageViewerPlaceholderDataUrl,
  buildTaskImageViewerSubtitle
} = await import("../src/ui/tasks/task-image-viewer-render.js");
const { findTaskImageViewerNodesByTestAttr } = await import(
  "../src/ui/tasks/task-image-viewer-dom.js"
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
    setTestNavigator({});
    try {
      assert.deepStrictEqual(await getNavigatorClipboardImageFiles(), []);
    } finally {
      restoreTestNavigator();
    }
  });

  it("reads image blobs from navigator clipboard when available", async () => {
    setTestNavigator({
      clipboard: {
        read: async () => [{
          types: ["image/png"],
          getType: async () => ({ type: "image/png", size: 10 })
        }]
      }
    });
    try {
      const files = await getNavigatorClipboardImageFiles();
      assert.strictEqual(files.length, 1);
      assert.strictEqual(files[0].type, "image/png");
      assert.ok(String(files[0].name || "").includes("clipboard-image-"));
    } finally {
      restoreTestNavigator();
    }
  });

  it("uses the File constructor for navigator clipboard images when available", async () => {
    const originalFile = global.File;
    global.File = class {
      constructor(parts, name, options) {
        this.parts = parts;
        this.name = name;
        this.type = options.type;
        this.lastModified = options.lastModified;
      }
    };
    setTestNavigator({
      clipboard: {
        read: async () => [{
          types: ["image/jpeg"],
          getType: async () => ({ type: "image/jpeg", size: 5 })
        }]
      }
    });
    try {
      const files = await getNavigatorClipboardImageFiles();
      assert.strictEqual(files.length, 1);
      assert.ok(files[0] instanceof global.File);
      assert.strictEqual(files[0].type, "image/jpeg");
    } finally {
      restoreTestNavigator();
      global.File = originalFile;
    }
  });

  it("returns no navigator clipboard files when clipboard read fails", async () => {
    setTestNavigator({
      clipboard: {
        read: async () => {
          throw new Error("Clipboard denied");
        }
      }
    });
    try {
      assert.deepStrictEqual(await getNavigatorClipboardImageFiles({ logWarn: () => {} }), []);
    } finally {
      restoreTestNavigator();
    }
  });

  it("returns no navigator clipboard files when the clipboard is empty", async () => {
    setTestNavigator({
      clipboard: {
        read: async () => []
      }
    });
    try {
      assert.deepStrictEqual(await getNavigatorClipboardImageFiles(), []);
    } finally {
      restoreTestNavigator();
    }
  });

  it("skips navigator clipboard items without usable image blobs", async () => {
    setTestNavigator({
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
    });
    try {
      assert.deepStrictEqual(await getNavigatorClipboardImageFiles(), []);
    } finally {
      restoreTestNavigator();
    }
  });

  it("skips navigator clipboard items without image metadata", async () => {
    setTestNavigator({
      clipboard: {
        read: async () => [{}]
      }
    });
    try {
      assert.deepStrictEqual(await getNavigatorClipboardImageFiles(), []);
    } finally {
      restoreTestNavigator();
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
    const { body } = installDomStubs();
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
    assert.ok(overlay);
    assert.ok(findByTestAttr(body, "task-image-viewer-title"));
    assert.ok(findByTestAttr(body, "task-image-viewer-image"));
    assert.ok(findByTestAttr(body, "task-image-viewer-subtitle"));
    assert.ok(filmstrip);
    assert.ok(thumbs);
    assert.ok(actionWrap);
    assert.ok(actionSeparator);
    assert.ok(zoomInBtn);
    assert.ok(zoomOutBtn);
    assert.ok(downloadBtn);
    assert.ok(deleteBtn);
    assert.ok(deleteAllBtn);
    assert.ok(deleteBtn.className.includes("task-image-viewer__custom-btn--danger"));
    assert.ok(deleteAllBtn.className.includes("task-image-viewer__custom-btn--danger"));
    assert.ok(!downloadBtn.className.includes("task-image-viewer__custom-btn--danger"));
    assert.ok(downloadIcon);
    assert.ok(deleteIcon);
    assert.ok(deleteAllIcon);
    assert.notStrictEqual(deleteIcon.innerHTML, deleteAllIcon.innerHTML);
    assert.ok(deleteAllIcon.innerHTML.includes('d="M3.5 5.5h9"'));
    assert.strictEqual(downloadBtn.children.length, 2);
    assert.strictEqual(deleteBtn.children.length, 2);
    assert.strictEqual(deleteAllBtn.children.length, 2);
    assert.strictEqual(actionWrap.children[1], zoomInBtn);
    assert.strictEqual(actionWrap.children[2], zoomOutBtn);
    assert.strictEqual(actionWrap.children[4], actionSeparator);
    assert.strictEqual(findByTestAttr(body, "task-image-viewer-title").textContent, "first.png");
    assert.strictEqual(findByTestAttr(body, "task-image-viewer-image").src, "data:image/png;base64,first");
    assert.ok(findByTestAttr(body, "task-image-viewer-subtitle"));
    assert.strictEqual(thumbs.children.length, 2);

    nextBtn.dispatchEvent({ type: "click" });
    assert.strictEqual(findByTestAttr(body, "task-image-viewer-title").textContent, "second.png");
    assert.strictEqual(findByTestAttr(body, "task-image-viewer-image").src, "data:image/png;base64,second");
    assert.doesNotMatch(findByTestAttr(body, "task-image-viewer-subtitle").textContent, /2 of 2/);
    assert.strictEqual(countByTestAttr(body, "task-image-viewer-download"), 1);
    assert.strictEqual(countByTestAttr(body, "task-image-viewer-delete"), 1);
    assert.strictEqual(countByTestAttr(body, "task-image-viewer-delete-all"), 1);
    assert.strictEqual(countByTestAttr(body, "task-image-viewer-action-separator"), 1);

    const prevBtn = findByTestAttr(body, "task-image-viewer-prev");
    prevBtn.dispatchEvent({ type: "click" });
    assert.strictEqual(findByTestAttr(body, "task-image-viewer-image").src, "data:image/png;base64,first");

    findByTestAttr(body, "task-image-viewer-thumb-1").dispatchEvent({ type: "click" });
    assert.strictEqual(findByTestAttr(body, "task-image-viewer-title").textContent, "second.png");
    assert.strictEqual(findByTestAttr(body, "task-image-viewer-image").src, "data:image/png;base64,second");

    closeTaskImageViewer();
    assert.strictEqual(findByTestAttr(body, "task-image-viewer"), null);
  });

  it("renders lightGallery zoom and fullscreen controls in the attachment viewer", async () => {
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
    const { settings } = global.window.__lastLightGalleryInstance;
    assert.strictEqual(settings.mode, "lg-fade");
    assert.strictEqual(settings.easing, "ease-out");
    assert.strictEqual(settings.backdropDuration, 0);
    assert.strictEqual(settings.speed, TASK_IMAGE_VIEWER_SLIDE_MOTION_MS);
    assert.strictEqual(global.window.__lastLightGalleryInstance.settings.slideDelay, 0);
    assert.strictEqual(global.window.__lastLightGalleryInstance.settings.zoomFromOrigin, false);
    assert.strictEqual(global.window.__lastLightGalleryInstance.settings.scale, 1.3);
    assert.strictEqual(global.window.__lastLightGalleryInstance.settings.closeOnTap, false);
    assert.strictEqual(global.window.__lastLightGalleryInstance.settings.closable, true);

    const zoomOutBtn = findByTestAttr(body, "task-image-viewer-zoom-out");
    const zoomInBtn = findByTestAttr(body, "task-image-viewer-zoom-in");
    const fullPageBtn = findByTestAttr(body, "task-image-viewer-full-page");
    const nextBtn = findByTestAttr(body, "task-image-viewer-next");
    assert.ok(zoomInBtn);
    assert.ok(zoomOutBtn);
    assert.ok(fullPageBtn);
    assert.strictEqual(zoomInBtn.disabled, false);
    assert.strictEqual(zoomOutBtn.disabled, false);
    assert.strictEqual(fullPageBtn.disabled, false);

    nextBtn.dispatchEvent({ type: "click" });
    assert.strictEqual(findByTestAttr(body, "task-image-viewer-title").textContent, "zoom-second.png");
  });

  it("respects the animation setting and system reduced motion when switching attachments", () => {
    const previousMedia = globalThis.matchMedia;
    const previousDocumentElement = global.document.documentElement;
    try {
      global.document.documentElement = { dataset: { animationsEnabled: "false" } };
      assert.strictEqual(buildTaskImageViewerSettings({}).speed, 0);
      global.document.documentElement.dataset.animationsEnabled = "true";
      globalThis.matchMedia = () => ({ matches: true });
      assert.strictEqual(buildTaskImageViewerSettings({}).speed, 0);
      globalThis.matchMedia = () => ({ matches: false });
      assert.strictEqual(buildTaskImageViewerSettings({}).speed, TASK_IMAGE_VIEWER_SLIDE_MOTION_MS);
    } finally {
      globalThis.matchMedia = previousMedia;
      global.document.documentElement = previousDocumentElement;
    }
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

  it("offers PDF downloads and mounts video controls only for the active attachment", async () => {
    const { body } = installDomStubs();
    const task = { id: "viewer-media", title: "Media", imageIds: ["viewer-media-pdf", "viewer-media-video"] };
    const [pdfId, videoId] = task.imageIds;
    const originalCreateElement = global.document.createElement;
    let link;
    global.document.createElement = (tagName) => {
      const element = originalCreateElement(tagName);
      if (tagName === "a") {link = element;}
      return element;
    };
    const pdf = { id: pdfId, taskId: task.id, type: "application/pdf", name: "plan.pdf" };
    const video = { id: videoId, taskId: task.id, type: "video/mp4", name: "demo.mp4" };
    await saveTaskImage({ ...pdf, blob: new Blob(["pdf contents"], { type: pdf.type }) });
    await saveTaskImage({ ...video, blob: new Blob(["video contents"], { type: video.type }) });

    try {
      assert.strictEqual(await openTaskImageViewerForRecord(task, { imageId: pdfId }), true);
      const download = findByTestAttr(body, "task-image-viewer-download");
      const image = findByTestAttr(body, "task-image-viewer-image");
      assert.match(decodeURIComponent(image.src), /Download to open PDF/);
      assert.strictEqual(download.disabled, false);
      download.click();
      assert.strictEqual(link.download, pdf.name);
      assert.strictEqual(await (await fetch(link.href)).text(), "pdf contents");

      global.window.__lastLightGalleryInstance.goToNextSlide();
      const player = findByTestAttr(body, "task-image-viewer-video");
      assert.strictEqual(player.controls, true);
      assert.strictEqual(player.attributes["aria-label"], video.name);
      assert.strictEqual(await (await fetch(player.src)).text(), "video contents");
      const host = findByTestAttr(body, "task-image-viewer-host");
      host.dispatchEvent({ type: "lgBeforeSlide", detail: { index: 1 } });
      host.dispatchEvent({ type: "lgAfterSlide", detail: { index: 1 } });
      assert.strictEqual(findByTestAttr(body, "task-image-viewer-video"), player);
      player.dispatchEvent({ type: "error" });
      assert.strictEqual(player.hidden, true);
      assert.strictEqual(findByTestAttr(body, "task-image-viewer-download").disabled, false);

      global.window.__lastLightGalleryInstance.goToPrevSlide();
      assert.strictEqual(findByTestAttr(body, "task-image-viewer-video"), null);
      assert.strictEqual(player.listeners.error, undefined);
      await assert.rejects(fetch(player.src));
      global.window.__lastLightGalleryInstance.goToNextSlide();
      const reopened = findByTestAttr(body, "task-image-viewer-video");
      closeTaskImageViewer();
      assert.strictEqual(reopened.listeners.error, undefined);
      await assert.rejects(fetch(reopened.src));
    } finally {
      cleanupTaskImageViewer();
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

    const deleteBtn = findByTestAttr(body, "task-image-viewer-delete");
    assert.strictEqual(findByTestAttr(body, "task-image-viewer-image").src, "data:image/png;base64,first");

    await deleteBtn.listeners.click();

    assert.strictEqual(findByTestAttr(body, "task-image-viewer-title").textContent, "second.png");
    assert.strictEqual(findByTestAttr(body, "task-image-viewer-image").src, "data:image/png;base64,second");
    assert.doesNotMatch(findByTestAttr(body, "task-image-viewer-subtitle").textContent, /1 of 1/);
    assert.ok(findByTestAttr(body, "task-image-viewer-subtitle").textContent.includes("Delete attachment"));
    assert.deepStrictEqual(state.tasksCache[0].imageIds, ["img-delete-2"]);
    assert.strictEqual(domRefs.notificationMessage.textContent, "Attachment deleted.");
    assert.strictEqual(typeof domRefs.notificationUndoButton.onclick, "function");
  });

  it("deletes an attachment through a custom record handler", async () => {
    const { body } = installDomStubs();
    const owner = {
      id: "template-image-delete-record",
      title: "Template attachment",
      imageIds: ["img-record-delete-1", "img-record-delete-2"]
    };
    const remainingImage = {
      id: "img-record-delete-2",
      taskId: owner.id,
      name: "second.png",
      type: "image/png",
      dataUrl: "data:image/png;base64,record-second",
      createdAt: "2026-01-01T00:00:01.000Z"
    };
    const deleteCalls = [];
    const afterDeleteResults = [];

    await saveTaskImage({
      id: "img-record-delete-1",
      taskId: owner.id,
      name: "first.png",
      type: "image/png",
      dataUrl: "data:image/png;base64,record-first",
      createdAt: "2026-01-01T00:00:00.000Z"
    });
    await saveTaskImage(remainingImage);

    assert.strictEqual(await openTaskImageViewerForRecord(owner, {
      deleteSingleAttachmentFn: async (taskImageId) => {
        deleteCalls.push(taskImageId);
        return {
          updatedOwner: { ...owner, title: "Updated template attachment", imageIds: ["img-record-delete-2"] },
          taskImages: [remainingImage]
        };
      },
      afterDeleteFn: (result) => {
        afterDeleteResults.push(result);
      }
    }), true);

    const deleteBtn = findByTestAttr(body, "task-image-viewer-delete");
    await deleteBtn.listeners.click();

    assert.deepStrictEqual(deleteCalls, ["img-record-delete-1"]);
    assert.strictEqual(afterDeleteResults.length, 1);
    assert.strictEqual(findByTestAttr(body, "task-image-viewer-title").textContent, "second.png");
    assert.ok(findByTestAttr(body, "task-image-viewer-subtitle").textContent.includes("Updated template attachment"));
  });

  it("deletes all attachments through a custom record handler", async () => {
    const { body } = installDomStubs();
    const owner = {
      id: "template-image-delete-all-record",
      title: "Template delete all",
      imageIds: ["img-record-delete-all-1", "img-record-delete-all-2"]
    };
    const deleteCalls = [];
    const afterDeleteResults = [];

    await saveTaskImage({
      id: "img-record-delete-all-1",
      taskId: owner.id,
      name: "first.png",
      type: "image/png",
      dataUrl: "data:image/png;base64,record-all-first",
      createdAt: "2026-01-01T00:00:00.000Z"
    });
    await saveTaskImage({
      id: "img-record-delete-all-2",
      taskId: owner.id,
      name: "second.png",
      type: "image/png",
      dataUrl: "data:image/png;base64,record-all-second",
      createdAt: "2026-01-01T00:00:01.000Z"
    });

    assert.strictEqual(await openTaskImageViewerForRecord(owner, {
      deleteAllAttachmentsFn: async () => {
        deleteCalls.push("all");
        return {
          updatedOwner: { ...owner, imageIds: [] },
          taskImages: []
        };
      },
      afterDeleteFn: (result) => {
        afterDeleteResults.push(result);
      }
    }), true);

    const deleteAllBtn = findByTestAttr(body, "task-image-viewer-delete-all");
    await deleteAllBtn.listeners.click();

    assert.deepStrictEqual(deleteCalls, ["all"]);
    assert.strictEqual(afterDeleteResults.length, 1);
    assert.strictEqual(findByTestAttr(body, "task-image-viewer"), null);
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

    const deleteBtn = findByTestAttr(body, "task-image-viewer-delete");

    await deleteBtn.listeners.click();
    await domRefs.notificationUndoButton.onclick();

    assert.deepStrictEqual(state.tasksCache[0].imageIds, ["img-delete-undo-1", "img-delete-undo-2"]);
    assert.strictEqual((await getTaskImagesByTaskId(task.id)).length, 2);
    assert.strictEqual(findByTestAttr(body, "task-image-viewer-title").textContent, "first.png");
    assert.strictEqual(findByTestAttr(body, "task-image-viewer-image").src, "data:image/png;base64,first");
    assert.strictEqual(findByTestAttr(body, "task-image-viewer-thumbs").children.length, 2);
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

    const deleteAllBtn = findByTestAttr(body, "task-image-viewer-delete-all");

    await deleteAllBtn.listeners.click();

    assert.strictEqual(findByTestAttr(body, "task-image-viewer"), null);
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

    const deleteBtn = findByTestAttr(body, "task-image-viewer-delete");
    const deleteLabel = findByTestAttr(body, "task-image-viewer-delete-label");
    const firstDelete = deleteBtn.listeners.click();

    assert.strictEqual(deleteBtn.disabled, true);
    assert.strictEqual(deleteBtn.attributes["aria-label"], "Deleting attachment...");
    assert.strictEqual(deleteLabel.textContent, "Deleting attachment...");

    await deleteBtn.listeners.click();
    await firstDelete;

    assert.strictEqual(findByTestAttr(body, "task-image-viewer-title").textContent, "second.png");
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

  it("returns false when lightGallery is unavailable", async () => {
    const task = {
      id: "task-no-lightgallery",
      title: "No lightGallery",
      imageIds: ["img-no-lightgallery"]
    };
    state.tasksCache = [task];

    await attachTaskImages(task, [{ type: "image/png", name: "missing-lib.png" }], {
      createIdFn: () => "img-no-lightgallery",
      readImageFn: async () => "data:image/png;base64,missing-lib"
    });

    delete global.window.lightGallery;
    assert.strictEqual(await openTaskImageViewer(task.id), false);
  });

  it("keeps single-image viewers open on the overlay and closes from the close button", async () => {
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
    const prevBtn = findByTestAttr(body, "task-image-viewer-prev");
    const nextBtn = findByTestAttr(body, "task-image-viewer-next");
    const thumbs = findByTestAttr(body, "task-image-viewer-thumbs");
    assert.strictEqual(prevBtn.disabled, true);
    assert.strictEqual(nextBtn.disabled, true);
    assert.strictEqual(thumbs.children.length, 1);

    overlay.dispatchEvent({ type: "click", target: panel });
    assert.ok(findByTestAttr(body, "task-image-viewer"));
    overlay.dispatchEvent({ type: "click", target: overlay });
    assert.ok(findByTestAttr(body, "task-image-viewer"));
    findByTestAttr(body, "task-image-viewer-close").dispatchEvent({ type: "click" });
    assert.strictEqual(findByTestAttr(body, "task-image-viewer"), null);
  });

  it("opens a Notes image from its Blob and releases the separate viewer URL on close", async () => {
    const { body } = installDomStubs();
    const focusCalls = [];
    const notes = new FakeElement("div");
    notes.matches = () => false;
    notes.inert = false;
    const trigger = { isConnected: true, closest: () => notes, focus: (options) => focusCalls.push(options) };
    const image = { id: "notes-attachment:diagram", name: "diagram.png", blob: new Blob(["preview"], { type: "image/png" }) };
    assert.strictEqual(openTaskNotesImageViewer(image, trigger), true);
    const viewerImage = findByTestAttr(body, "task-image-viewer-image");
    assert.strictEqual(await (await fetch(viewerImage.src)).text(), "preview");
    assert.strictEqual(findByTestAttr(body, "task-image-viewer-title").textContent, "diagram.png");
    assert.strictEqual(findByTestAttr(body, "task-image-viewer-download").disabled, false);
    assert.strictEqual(findByTestAttr(body, "task-image-viewer-delete").disabled, true);
    assert.strictEqual(findByTestAttr(body, "task-image-viewer-delete-all").disabled, true);
    assert.strictEqual(notes.inert, true);
    assert.strictEqual(notes.attributes["data-notes-image-viewer-underlay"], "");
    assert.strictEqual(findByTestAttr(body, "task-image-viewer").attributes["data-notes-image-viewer"], "");
    closeTaskImageViewer();
    assert.strictEqual(notes.inert, false);
    assert.strictEqual(notes.attributes["data-notes-image-viewer-underlay"], undefined);
    assert.deepStrictEqual(focusCalls, [{ preventScroll: true }]);
    await assert.rejects(fetch(viewerImage.src));
    assert.strictEqual(openTaskNotesImageViewer({ blob: new Blob(["file"], { type: "text/plain" }) }), false);
  });

  it("opens Notes images from the task paperclip and revokes their viewer URLs", async () => {
    const { body } = installDomStubs();
    const image = { id: "notes-attachment:row-diagram", name: "diagram.png", blob: new Blob(["embedded"], { type: "image/png" }) };
    await saveTaskNotesAttachments([image]);
    const notes = JSON.stringify({ blocks: [{ type: "attachment", data: { id: image.id, name: image.name } }] });
    const task = { id: "task-notes-only-viewer", title: "Notes only", notes, imageIds: [] };
    state.tasksCache = [task];
    assert.equal(await openTaskImageViewer(task.id), true);
    const viewerImage = findByTestAttr(body, "task-image-viewer-image");
    assert.equal(await (await fetch(viewerImage.src)).text(), "embedded");
    assert.equal(findByTestAttr(body, "task-image-viewer-delete").disabled, true);
    assert.equal(findByTestAttr(body, "task-image-viewer-delete-all").disabled, true);
    closeTaskImageViewer();
    await assert.rejects(fetch(viewerImage.src));
  });

  it("keeps embedded Notes files when deleting task-level attachments from a mixed gallery", async () => {
    const { body } = installDomStubs();
    const image = { id: "notes-attachment:mixed-diagram", name: "notes.png", blob: new Blob(["note"], { type: "image/png" }) };
    const pdf = { id: "notes-attachment:pdf", name: "brief.pdf", blob: new Blob(["pdf"], { type: "application/pdf" }) };
    const task = { id: "task-mixed-gallery", title: "Mixed gallery", imageIds: ["legacy-mixed"],
      notes: JSON.stringify({ blocks: [image, pdf, { id: "notes-attachment:missing" }].map(({ id, name }) =>
        ({ type: "attachment", data: { id, name } })) }) };
    state.tasksCache = [task];
    await saveTaskNotesAttachments([image, pdf]);
    await saveTaskImage({ id: "legacy-mixed", taskId: task.id, name: "legacy.png", dataUrl: "data:image/png;base64,bGVnYWN5" });
    assert.equal(await openTaskImageViewer(task.id), true);
    assert.equal(findByTestAttr(body, "task-image-viewer-thumbs").children.length, 3);
    const bulk = findByTestAttr(body, "task-image-viewer-delete-all");
    assert.equal(bulk.attributes["aria-label"], "Delete task-level attachments");
    await bulk.listeners.click();
    assert.equal(findByTestAttr(body, "task-image-viewer-thumbs").children.length, 2);
    assert.equal(findByTestAttr(body, "task-image-viewer-title").textContent, "notes.png");
    assert.equal(findByTestAttr(body, "task-image-viewer-delete").disabled, true);
    assert.equal(await (await getTaskNotesAttachment(image.id)).blob.text(), "note");
    findByTestAttr(body, "task-image-viewer-next").click();
    assert.equal(findByTestAttr(body, "task-image-viewer-title").textContent, "brief.pdf");
    assert.equal(findByTestAttr(body, "task-image-viewer-download").disabled, false);
    await domRefs.notificationUndoButton.onclick();
    assert.equal(findByTestAttr(body, "task-image-viewer-thumbs").children.length, 3);
    assert.equal(findByTestAttr(body, "task-image-viewer-title").textContent, "brief.pdf");
    closeTaskImageViewer();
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

    const deleteBtn = findByTestAttr(body, "task-image-viewer-delete");

    await deleteBtn.listeners.click();

    assert.strictEqual(findByTestAttr(body, "task-image-viewer"), null);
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

    const deleteBtn = findByTestAttr(body, "task-image-viewer-delete");

    await deleteBtn.listeners.click();
    assert.strictEqual(findByTestAttr(body, "task-image-viewer"), null);

    await domRefs.notificationUndoButton.onclick();

    assert.deepStrictEqual(state.tasksCache[0].imageIds, ["img-last-undo"]);
    assert.strictEqual((await getTaskImagesByTaskId(task.id)).length, 1);
    assert.strictEqual(findByTestAttr(body, "task-image-viewer"), null);
  });

  it("deletes with a fallback task snapshot and dispatches a task refresh event", async () => {
    const { body } = installDomStubs();
    const dispatchedEvents = [];
    const originalEvent = global.Event;
    global.Event = class {
      constructor(type) {
        this.type = type;
      }
    };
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

    try {
      const deleteBtn = findByTestAttr(body, "task-image-viewer-delete");
      await deleteBtn.listeners.click();

      assert.strictEqual(findByTestAttr(body, "task-image-viewer"), null);
      assert.deepStrictEqual(dispatchedEvents, ["skedpal:tasks-updated"]);
    } finally {
      global.Event = originalEvent;
    }
  });

  it("keeps the viewer open when Event is unavailable during delete refresh", async () => {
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
      const deleteBtn = findByTestAttr(body, "task-image-viewer-delete");

      await deleteBtn.listeners.click();

      assert.ok(findByTestAttr(body, "task-image-viewer"));
      assert.strictEqual(findByTestAttr(body, "task-image-viewer-image").src, "data:image/png;base64,error-2");
      assert.strictEqual(errors.length, 0);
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
        task: { id: "task-inline-error", title: "Error image" },
        logError: () => {}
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
      logError: () => {},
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

  it("reopens the viewer cleanly after closing it", async () => {
    const { body } = installDomStubs();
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
    closeTaskImageViewer();
    assert.strictEqual(findByTestAttr(body, "task-image-viewer"), null);
    assert.strictEqual(await openTaskImageViewer(task.id), true);
    assert.ok(findByTestAttr(body, "task-image-viewer"));
    assert.strictEqual(countByTestAttr(body, "task-image-viewer-download"), 1);
    assert.strictEqual(countByTestAttr(body, "task-image-viewer-delete"), 1);
    assert.strictEqual(countByTestAttr(body, "task-image-viewer-delete-all"), 1);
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

    const subtitle = findByTestAttr(body, "task-image-viewer-subtitle");
    const prevBtn = findByTestAttr(body, "task-image-viewer-prev");
    const nextBtn = findByTestAttr(body, "task-image-viewer-next");

    assert.doesNotMatch(subtitle.textContent, /1 of 1/);
    assert.ok(subtitle.textContent.includes("Single step"));
    prevBtn.dispatchEvent({ type: "click" });
    nextBtn.dispatchEvent({ type: "click" });
    assert.strictEqual(findByTestAttr(body, "task-image-viewer-image").src, "data:image/png;base64,single-step");
  });

  it("zooms the current attachment with vertical wheel input", async () => {
    const { body } = installDomStubs();
    const task = {
      id: "task-wheel-zoom",
      title: "Wheel zoom",
      imageIds: ["img-wheel-1", "img-wheel-2"]
    };
    state.tasksCache = [task];

    await attachTaskImages(task, [
      { type: "image/png", name: "first.png" },
      { type: "image/png", name: "second.png" }
    ], {
      createIdFn: (() => {
        const ids = ["img-wheel-1", "img-wheel-2"];
        return () => ids.shift();
      })(),
      readImageFn: async (file) =>
        file.name === "first.png"
          ? "data:image/png;base64,wheel-1"
          : "data:image/png;base64,wheel-2"
    });

    assert.strictEqual(await openTaskImageViewer(task.id), true);

    const stage = findByTestAttr(body, "task-image-viewer-stage");
    const instance = global.window.__lastLightGalleryInstance;
    const [zoom] = instance.plugins;
    let pendingFrame = null;
    global.window.requestAnimationFrame = (callback) => {
      pendingFrame = callback;
      return 1;
    };
    global.window.cancelAnimationFrame = () => {pendingFrame = null;};
    function advanceFrame() {
      const callback = pendingFrame;
      pendingFrame = null;
      callback?.();
    }
    function finishZoom() {
      for (let frame = 0; pendingFrame && frame < 40; frame += 1) {advanceFrame();}
      assert.strictEqual(pendingFrame, null);
    }

    let prevented = 0;
    function scroll(overrides) {
      stage.dispatchEvent({
        type: "wheel", deltaX: 0, deltaY: -120,
        preventDefault() {prevented += 1;},
        ...overrides
      });
    }

    assert.strictEqual(instance.settings.mousewheel, false);
    scroll({ deltaX: 120, deltaY: 0 });
    scroll({ ctrlKey: true });
    assert.strictEqual(pendingFrame, null);
    scroll({});
    scroll({});
    assert.strictEqual(zoom.scale, 1);
    advanceFrame();
    assert.ok(zoom.scale > 1 && zoom.scale < 1.2);
    finishZoom();
    assert.ok(zoom.scale > 1.3 && zoom.scale < 1.4);
    assert.strictEqual(zoom.left, 0);
    assert.strictEqual(zoom.top, 0);

    scroll({ deltaY: 240 });
    finishZoom();
    assert.strictEqual(zoom.scale, 1);
    assert.strictEqual(instance.index, 0);
    assert.strictEqual(prevented, 3);
    assert.strictEqual(findByTestAttr(body, "task-image-viewer-image").src, "data:image/png;base64,wheel-1");

    scroll({ deltaMode: 1, deltaY: -3 });
    assert.strictEqual(typeof pendingFrame, "function");
    instance.slide(1);
    assert.strictEqual(pendingFrame, null);
    assert.strictEqual(stage.listeners.wheel, undefined);
    const nextStage = findByTestAttr(body, "task-image-viewer-stage");
    assert.strictEqual(typeof nextStage.listeners.wheel, "function");
    instance.closeGallery();
    assert.strictEqual(nextStage.listeners.wheel, undefined);
  });

  it("leaves zoomed image mouse drag to the gallery", async () => {
    const { body } = installDomStubs();
    const task = {
      id: "task-zoom-drag",
      title: "Zoom drag",
      imageIds: ["img-zoom-drag"]
    };
    state.tasksCache = [task];

    await saveTaskImage({
      id: "img-zoom-drag",
      taskId: task.id,
      type: "image/png",
      name: "zoom-drag.png",
      dataUrl: "data:image/png;base64,zoom-drag",
      createdAt: "2026-04-13T00:00:00.000Z"
    });

    assert.strictEqual(await openTaskImageViewer(task.id), true);

    const panel = findByTestAttr(body, "task-image-viewer-panel");
    assert.strictEqual(panel.listeners.mousedown, undefined);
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
    const placeholderThumb = findByTestAttr(body, "task-image-viewer-thumb-0");
    assert.ok(image.src.startsWith("data:image/svg+xml"));
    assert.strictEqual(zoomOutBtn.disabled, true);
    assert.strictEqual(zoomInBtn.disabled, true);
    assert.strictEqual(fullPageBtn.disabled, true);
    assert.strictEqual(downloadBtn.disabled, true);
    assert.strictEqual(placeholderThumb.attributes["data-task-image-viewer-placeholder"], "true");
    findByTestAttr(body, "task-image-viewer-stage").dispatchEvent({
      type: "wheel",
      deltaX: 0,
      deltaY: -120,
      timeStamp: 100,
      preventDefault() {
        throw new Error("wheel should not zoom placeholder previews");
      }
    });
    assert.strictEqual(global.window.__lastLightGalleryInstance.zoomInCount, 0);
    assert.strictEqual(global.window.__lastLightGalleryInstance.zoomOutCount, 0);
    await downloadBtn.listeners.click();
    assert.strictEqual(findByTestAttr(body, "task-image-viewer-download-link"), null);
  });

  it("builds viewer subtitles with fallback labels and optional timestamps", () => {
    const viewer = {
      activeIndex: 0,
      taskTitle: "",
      taskImages: [{ id: "img-1" }, { id: "img-2" }]
    };

    assert.strictEqual(buildTaskImageViewerSubtitle(null, viewer), "No attachments");
    assert.strictEqual(
      buildTaskImageViewerSubtitle({ createdAt: "invalid-date" }, viewer),
      "Task attachment"
    );

    const subtitleWithTimestamp = buildTaskImageViewerSubtitle(
      { createdAt: "2026-04-13T08:45:00.000Z" },
      { ...viewer, taskTitle: "Caption task" }
    );

    assert.ok(subtitleWithTimestamp.startsWith("Caption task · "));
  });

  it("builds escaped caption markup and placeholder gallery items", () => {
    const viewer = {
      activeIndex: 0,
      taskTitle: "Render viewer",
      taskImages: [{ id: "img-1" }, { id: "img-2" }]
    };
    const captionHtml = buildTaskImageViewerCaptionHtml(
      {
        name: '<draft & "quoted".png>',
        createdAt: ""
      },
      viewer
    );
    const galleryItems = buildTaskImageViewerGalleryItems(
      [
        {
          id: "",
          name: "",
          dataUrl: "",
          createdAt: ""
        },
        {
          id: "img-2",
          name: "ready.png",
          dataUrl: "data:image/png;base64,ready",
          createdAt: "2026-04-13T08:45:00.000Z"
        }
      ],
      viewer
    );

    assert.ok(captionHtml.includes("&lt;draft &amp; &quot;quoted&quot;.png&gt;"));
    assert.ok(captionHtml.includes(">Render viewer</div>"));
    assert.ok(galleryItems[0].src.startsWith("data:image/svg+xml"));
    assert.ok(galleryItems[0].thumb.startsWith("data:image/svg+xml"));
    assert.strictEqual(galleryItems[0].download, false);
    assert.strictEqual(galleryItems[0].downloadUrl, false);
    assert.strictEqual(galleryItems[0].taskImageId, "");
    assert.strictEqual(galleryItems[0].hasPreview, false);
    assert.strictEqual(galleryItems[1].taskImageId, "img-2");
    assert.strictEqual(galleryItems[1].download, "ready.png");
    assert.strictEqual(galleryItems[1].downloadUrl, "data:image/png;base64,ready");
    assert.strictEqual(galleryItems[1].hasPreview, true);
  });

  it("builds placeholder previews with default labels in the app font", () => {
    const placeholder = buildTaskImageViewerPlaceholderDataUrl({});
    const decodedPlaceholder = decodeURIComponent(
      placeholder.replace("data:image/svg+xml;charset=UTF-8,", "")
    );

    assert.match(decodedPlaceholder, /<svg [^>]*font-family="ui-sans-serif,[^"]+&quot;Segoe UI Variable Display&quot;/);
    assert.ok(decodedPlaceholder.includes(">Attachment<"));
    assert.ok(decodedPlaceholder.includes(">No preview available<"));
  });

  it("finds all matching viewer nodes by data-test attribute", () => {
    const root = new FakeElement("div");
    const first = new FakeElement("button");
    const second = new FakeElement("button");
    const third = new FakeElement("button");

    first.setAttribute("data-test-skedpal", "task-image-viewer-download");
    second.setAttribute("data-test-skedpal", "task-image-viewer-download");
    third.setAttribute("data-test-skedpal", "task-image-viewer-delete");

    root.appendChild(first);
    root.appendChild(new FakeElement("div")).appendChild(second);
    root.appendChild(third);

    const matches = findTaskImageViewerNodesByTestAttr(root, "task-image-viewer-download");

    assert.strictEqual(matches.length, 2);
    assert.strictEqual(matches[0], first);
    assert.strictEqual(matches[1], second);
    assert.deepStrictEqual(findTaskImageViewerNodesByTestAttr(null, "task-image-viewer-download"), []);
  });
});


