import assert from "node:assert/strict";
import "fake-indexeddb/auto";
import { describe, it } from "mocha";
import { deleteTask, deleteTaskImage, getAllTaskImages, getAllTasks, getTaskImagesByTaskId, getTaskNotesAttachment, saveTask, saveTaskNotesAttachments } from "../src/data/db.js";
import { state } from "../src/ui/state/page-state.js";
import {
  appendMountedNotesAttachmentBlocks, createTaskNotesAttachmentSession, getTaskNotesAttachmentFiles, insertTaskNotesAttachments,
  setupTaskNotesAttachmentInput, TaskNotesAttachmentTool
} from "../src/ui/tasks/task-notes-attachments.js";
import { getTaskNotesEditorInitialValue, hasTaskNotesContent } from "../src/ui/tasks/task-notes-content.js";
import { ensureNotesAttachmentContinuation, withDefaultNotesBlock } from "../src/ui/tasks/task-notes-editorjs-actions.js";
import { appendPastedTaskNotesFiles } from "../src/ui/tasks/task-notes-file-paste.js";
import { setupTaskNotesImageResize } from "../src/ui/tasks/task-notes-image-resize.js";
import { TASK_NOTES_IMAGE_PREVIEW_ID_PREFIX } from "../src/core/constants.js";
import { buildTaskNotesImagePreview, loadTaskNotesAttachmentPreview } from "../src/ui/tasks/task-notes-image-preview.js";
import {
  extractTaskNotesEditorJsText, renderTaskNotesEditorJsHtml, serializeTaskNotesEditorJsData
} from "../src/ui/tasks/task-notes-editorjs-data.js";

const attachment = { id: "notes-attachment:sample", name: "diagram <1>.png" };
const paragraph = { type: "paragraph", data: { text: "Existing note" } };

function makeEditor(blocks, currentIndex) {
  const focus = [];
  const editor = {
    blocks: {
      getCurrentBlockIndex: () => currentIndex,
      getBlockIndex: (id) => blocks.findIndex((block) => block.id === id),
      getBlocksCount: () => blocks.length,
      getBlockByIndex: (index) => blocks[index],
      insert(name, data, _config, index, _focus, replace) {
        const block = { name, data };
        blocks.splice(index, Number(Boolean(replace)), block);
        return block;
      }
    },
    caret: { setToBlock: (block, position) => focus.push({ block, position }) }
  };
  return { editor, focus };
}

function createMockDocument() {
  const document = {
    createElement(tag) {
      return {
        tag, children: [], ownerDocument: document, attributes: {}, listeners: new Map(), textContent: "",
        setAttribute(name, value) {this.attributes[name] = value;},
        addEventListener(type, listener) {this.listeners.set(type, listener);},
        removeEventListener(type, listener) {assert.equal(this.listeners.get(type), listener); this.listeners.delete(type);},
        appendChild(child) {this.children.push(child);},
        append(...children) {this.children.push(...children);},
        replaceChildren(...children) {this.children = children;}
      };
    }
  };
  return document;
}

describe("Notes attachments", () => {
  it("offers a continuation paragraph after a saved attachment without persisting blank text", () => {
    const saved = { blocks: [paragraph, { type: "attachment", data: attachment }] };
    const editable = withDefaultNotesBlock(saved);
    assert.deepEqual(editable.blocks.at(-1), { type: "paragraph", data: { text: "" } });
    assert.strictEqual(withDefaultNotesBlock(editable), editable);
    assert.deepEqual(JSON.parse(serializeTaskNotesEditorJsData(editable)).blocks, saved.blocks);
  });

  it("restores the continuation after rearranging or deleting blocks without moving focus", () => {
    const blocks = [{ name: "attachment", data: attachment }];
    const { editor, focus } = makeEditor(blocks, 0);
    ensureNotesAttachmentContinuation(editor.blocks);
    ensureNotesAttachmentContinuation(editor.blocks);
    assert.deepEqual(blocks.map(({ name }) => name), ["attachment", "paragraph"]);
    assert.deepEqual(focus, []);
  });

  it("reads pasted files and leaves text clipboard items alone", () => {
    const file = new File(["picture"], "image.png", { type: "image/png" });
    const text = { kind: "string", getAsFile: () => assert.fail("Tried to read text as a file") };
    const item = { kind: "file", getAsFile: () => file };
    assert.deepEqual(getTaskNotesAttachmentFiles({ files: [file], items: [item] }), [file]);
    assert.deepEqual(getTaskNotesAttachmentFiles({ items: [text, item, { kind: "file", getAsFile: () => null }] }), [file]);
    assert.deepEqual(getTaskNotesAttachmentFiles({ items: [text] }), []);
    assert.deepEqual(getTaskNotesAttachmentFiles(), []);
  });

  it("replaces a blank block and restores a typing position after multiple attachments", () => {
    const blocks = [{ id: "blank", name: "list", isEmpty: true }];
    const { editor, focus } = makeEditor(blocks, 0);
    insertTaskNotesAttachments(editor, [attachment, { ...attachment, name: "page.pdf" }], "blank");
    assert.deepEqual(blocks.map(({ name }) => name), ["attachment", "attachment", "paragraph"]);
    assert.deepEqual(blocks.slice(0, 2).map(({ data }) => data.name), ["diagram <1>.png", "page.pdf"]);
    assert.deepEqual(focus, [{ block: blocks[2], position: "start" }]);
  });

  it("inserts after the event's block without overwriting text", () => {
    const first = { id: "first", name: "paragraph", data: { text: "First" } };
    const second = { id: "second", name: "paragraph", data: { text: "Second" } };
    const blocks = [first, second];
    const { editor, focus } = makeEditor(blocks, 1);
    insertTaskNotesAttachments(editor, [attachment], "first");
    assert.deepEqual(blocks, [first, { name: "attachment", data: attachment }, second]);
    assert.deepEqual(focus, [{ block: second, position: "start" }]);
  });

  it("appends files after a mounted Notes draft without moving focus", async () => {
    const first = { name: "paragraph", data: { text: "First" } };
    const draft = { name: "paragraph", data: { text: "Unsaved draft" } };
    const blocks = [first, draft];
    const { editor, focus } = makeEditor(blocks, 0);
    const steps = [];
    assert.equal(await appendMountedNotesAttachmentBlocks([attachment], {
      holder: { dataset: { editorState: "saved" } }, getEditor: () => editor,
      getPendingMutation: () => null, getQueuedSave: () => null, isDestroyed: () => false,
      canInsert: () => true, beforeInsert: () => steps.push("history"), onInsert: () => steps.push("save")
    }), true);
    assert.deepEqual(blocks.slice(0, 3), [first, draft, { name: "attachment", data: attachment }]);
    assert.deepEqual(focus, []);
    assert.deepEqual(steps, ["history", "save"]);
  });

  it("accepts pasted and dropped files while the editor is ready and removes listeners on teardown", () => {
    const callbacks = new Map();
    const holder = {
      addEventListener(type, callback, capture) {assert.equal(capture, true); callbacks.set(type, callback);},
      removeEventListener(type, callback, capture) {
        assert.equal(capture, true); assert.equal(callbacks.get(type), callback); callbacks.delete(type);
      }
    };
    const file = new File(["pdf"], "file.pdf");
    const blocks = [{ id: "a", name: "paragraph" }];
    const { editor } = makeEditor(blocks, 0);
    const captured = [];
    let ready = false;
    const cleanup = setupTaskNotesAttachmentInput(holder, {
      getEditor: () => editor,
      session: { storeFiles: (files) => {assert.deepEqual(files, [file]); return [attachment];} },
      canInsert: () => ready,
      beforeInsert: () => captured.push("history"),
      onInsert: () => captured.push("save")
    });
    const target = { closest: () => ({ dataset: { id: "a" } }) };
    const event = {
      target,
      preventDefault: () => captured.push("prevent"),
      stopImmediatePropagation: () => captured.push("stop")
    };
    callbacks.get("paste")({ ...event, clipboardData: { files: [file] } });
    ready = true;
    callbacks.get("paste")({ ...event, clipboardData: { files: [] } });
    assert.deepEqual(captured, []);
    callbacks.get("paste")({ ...event, clipboardData: { files: [file] } });
    assert.deepEqual(captured, ["prevent", "stop", "history", "save"]);
    assert.deepEqual(blocks.map(({ name }) => name), ["paragraph", "attachment", "paragraph"]);
    const dataTransfer = { types: ["Files"], files: [file] };
    callbacks.get("dragover")({ ...event, dataTransfer, stopPropagation: () => captured.push("drag") });
    assert.equal(dataTransfer.dropEffect, "copy");
    callbacks.get("drop")({ ...event, dataTransfer });
    assert.deepEqual(blocks.map(({ name }) => name), ["paragraph", "attachment", "paragraph", "attachment", "paragraph"]);
    cleanup();
    assert.equal(callbacks.size, 0);
  });

  it("keeps attachment references through save and remount and renders a safe filename in text views", () => {
    const block = { type: "attachment", data: { ...attachment, width: 320, url: "javascript:alert(1)" } };
    const invalid = { type: "attachment", data: { id: "task-image", name: "invalid" } };
    const saved = serializeTaskNotesEditorJsData({ blocks: [paragraph, block, invalid] });
    const expected = [paragraph, { type: "attachment", data: { ...attachment, width: 320 } }];
    assert.deepEqual(JSON.parse(saved).blocks, expected);
    assert.deepEqual(getTaskNotesEditorInitialValue(saved).blocks, expected);
    assert.equal(renderTaskNotesEditorJsHtml(saved), "<p>Existing note</p><p>diagram &lt;1&gt;.png</p>");
    assert.equal(extractTaskNotesEditorJsText(saved), "Existing note\n\ndiagram <1>.png");
    assert.equal(hasTaskNotesContent(serializeTaskNotesEditorJsData({ blocks: [block] })), true);
    assert.equal(serializeTaskNotesEditorJsData({ blocks: [invalid] }), "");
  });

  it("resizes from both edges and only saves a completed resize", () => {
    const document = createMockDocument();
    const frame = document.createElement("div");
    const props = new Map();
    const widthProperty = "--task-notes-image-width";
    frame.style = { setProperty: (name, value) => props.set(name, value), getPropertyValue: (name) => props.get(name) };
    frame.getBoundingClientRect = () => ({ width: Math.min(700, parseFloat(props.get(widthProperty))) });
    const createElement = document.createElement;
    document.createElement = (tag) => Object.assign(createElement(tag), {
      dataset: {}, setPointerCapture() {}, remove() { frame.children.splice(frame.children.indexOf(this), 1); }
    });
    const widths = [];
    const clean = setupTaskNotesImageResize({ parentElement: frame, naturalWidth: 900, naturalHeight: 450 }, 480,
      (width) => widths.push(width));
    const [left, right] = frame.children;
    const fire = (el, type, options) => el.listeners.get(type)({
      pointerId: 1, button: 0, clientX: 0, preventDefault() {}, stopPropagation() {}, ...options
    });
    fire(right, "pointerdown");
    fire(right, "pointermove", { clientX: 40 });
    assert.deepEqual(widths, []);
    fire(right, "pointerup");
    fire(left, "pointerdown");
    fire(left, "pointermove", { clientX: 50 });
    fire(left, "pointercancel");
    assert.equal(props.get(widthProperty), "560px");
    fire(left, "keydown", { key: "ArrowRight" });
    assert.deepEqual(widths, [560, 544]);
    clean();
    assert.equal(frame.children.length, 0);
    assert.equal(right.listeners.size, 0);
  });

  it("persists Blobs separately from notes and reopens them from the backup store", async () => {
    const files = [new File(["video"], "clip.webm"), new File(["PDF"], "report.pdf"), new File(["some text"], "notes.txt")];
    const session = createTaskNotesAttachmentSession();
    const refs = session.storeFiles(files);
    try {
      assert.ok(await session.getPendingWrite(refs[0].id));
      const newSession = createTaskNotesAttachmentSession();
      const records = await Promise.all(refs.map(({ id }) => newSession.getAttachment(id)));
      assert.deepEqual(records.map(({ blob }) => blob.type), ["video/webm", "application/pdf", "application/octet-stream"]);
      assert.deepEqual(await Promise.all(records.map(({ blob }) => blob.text())), ["video", "PDF", "some text"]);
      const backup = await getAllTaskImages();
      assert.ok(refs.every(({ id }) => backup.some((entry) => entry.id === id)));
      assert.deepEqual(await getTaskImagesByTaskId("task"), []);
    } finally {
      await Promise.all(refs.map(({ id }) => deleteTaskImage(id)));
    }
  });

  it("persists repeated task pastes as Notes blocks without changing task attachment IDs", async () => {
    const task = { id: "paste-files-notes-task", imageIds: ["existing-task-attachment"],
      notes: serializeTaskNotesEditorJsData({ blocks: [paragraph, { type: "attachment", data: attachment }] }) };
    const previousCache = state.tasksCache;
    state.tasksCache = [task];
    await saveTask(task);
    try {
      await Promise.all([
        appendPastedTaskNotesFiles(task.id, [new File(["video"], "clip.webm")]),
        appendPastedTaskNotesFiles(task.id, [new File(["pdf"], "report.pdf")])
      ]);
      const saved = (await getAllTasks()).find(({ id }) => id === task.id);
      const blocks = JSON.parse(saved.notes).blocks;
      assert.deepEqual(blocks.slice(0, 2), [paragraph, { type: "attachment", data: attachment }]);
      const appended = blocks.slice(2);
      assert.deepEqual(appended.map(({ type, data }) => [type, data.name]), [["attachment", "clip.webm"], ["attachment", "report.pdf"]]);
      assert.deepEqual(saved.imageIds, ["existing-task-attachment"]);
      assert.deepEqual(await getTaskImagesByTaskId(task.id), []);
      const stored = await Promise.all(appended.map(({ data }) => getTaskNotesAttachment(data.id)));
      assert.deepEqual(stored.map(({ blob }) => blob.type), ["video/webm", "application/pdf"]);
    } finally {
      state.tasksCache = previousCache;
      const saved = (await getAllTasks()).find(({ id }) => id === task.id);
      const appended = JSON.parse(saved.notes).blocks.slice(2);
      await Promise.all(appended.map(({ data }) => deleteTaskImage(data.id)));
      await deleteTask(task.id);
    }
  });

  it("hands pasted files to the open Notes editor instead of writing over its draft", async () => {
    const taskId = "paste-files-open-notes-task";
    let items;
    state.taskDetailCleanup.set(taskId, { appendNotesAttachmentBlocks: async (blocks) => {items = blocks; return true;} });
    try {
      await appendPastedTaskNotesFiles(taskId, [new File(["image"], "open.png", { type: "image/png" })]);
      assert.equal(items.length, 1);
      assert.equal(items[0].name, "open.png");
      const record = await getTaskNotesAttachment(items[0].id);
      assert.equal(await record.blob.text(), "image");
    } finally {
      state.taskDetailCleanup.delete(taskId);
      if (items) {await Promise.all(items.map(({ id }) => deleteTaskImage(id)));}
    }
  });

  it("renders inline media and downloads, then revokes preview URLs when a block is removed", async () => {
    const originalDocument = globalThis.document;
    globalThis.document = createMockDocument();
    try {
      for (const [type, tag] of [["image/png", "img"], ["video/mp4", "video"], ["audio/mpeg", "audio"], ["application/pdf", "iframe"], ["text/plain", "a"]]) {
        const record = { blob: new Blob(["test"], { type }) };
        const tool = new TaskNotesAttachmentTool({
          data: attachment, config: { getAttachment: () => record, getPendingWrite: () => undefined }
        });
        const block = tool.render();
        await Promise.resolve();
        const isImage = tag === "img";
        const content = isImage ? block.children[0] : block;
        const preview = content.children[0];
        assert.equal(preview.tag, tag);
        assert.equal(preview.listeners.has("dblclick"), isImage);
        const download = content.children.at(-1);
        if (isImage) {
          assert.equal(preview.draggable, false);
          assert.equal(preview.tabIndex, 0);
          assert.equal(preview.attributes.role, "button");
          assert.equal(preview.listeners.has("keydown"), true);
          assert.equal(content.attributes["data-test-skedpal"], "task-notes-attachment-image-preview");
          assert.deepEqual(block.children, [content]);
          assert.equal(download.className, "task-notes-attachment__image-download");
          assert.equal(download.children[1].className, "sr-only");
          assert.equal(download.tag, "button");
          assert.equal(download.listeners.has("click"), true);
          assert.equal(await (await fetch(preview.src)).text(), "test");
        } else {
          assert.equal(download.children[1].textContent, attachment.name);
          assert.equal(download.download, attachment.name);
          assert.equal(await (await fetch(download.href)).text(), "test");
        }
        assert.equal(download.attributes["aria-label"], `Download ${attachment.name}`);
        assert.equal(download.attributes["data-test-skedpal"], "task-notes-attachment-download");
        assert.deepEqual(await tool.save(), attachment);
        assert.equal(tool.validate(await tool.save()), true);
        tool.removed();
        assert.equal(preview.listeners.size, 0);
        assert.equal(download.listeners.size, 0);
        await assert.rejects(fetch(isImage ? preview.src : download.href));
      }
    } finally {
      if (originalDocument) {globalThis.document = originalDocument;}
      else {delete globalThis.document;}
    }
  });

  it("waits for a cached image to decode before reporting its preview ready", async () => {
    const originalDocument = globalThis.document;
    const preview = createMockDocument();
    const createElement = preview.createElement;
    let finishDecode;
    const decode = new Promise((resolve) => { finishDecode = resolve; });
    preview.createElement = (tag) => Object.assign(createElement(tag), { decode: () => decode });
    globalThis.document = preview;
    const session = createTaskNotesAttachmentSession();
    const record = { originalWidth: 640, originalHeight: 160, blob: new Blob(["image"], { type: "image/webp" }) };
    const tool = new TaskNotesAttachmentTool({ data: attachment, config: { ...session, getPreview: () => record } });
    try {
      tool.render();
      let ready = false;
      const loaded = session.waitForPreviews().then(() => { ready = true; });
      await Promise.resolve();
      assert.equal(ready, false);
      finishDecode();
      await loaded;
      assert.equal(ready, true);
    } finally {
      tool.destroy();
      globalThis.document = originalDocument;
    }
  });
});

describe("Notes image previews", () => {
  it("encodes a bounded WebP without modifying the original and caches previews for old files", async () => {
    const originalBitmap = globalThis.createImageBitmap;
    const originalCanvas = globalThis.OffscreenCanvas;
    const original = { id: "notes-attachment:old-preview-fixture", type: "image/png", blob: new Blob(["original"], { type: "image/png" }) };
    const cacheId = `${TASK_NOTES_IMAGE_PREVIEW_ID_PREFIX}${original.id}`;
    const closed = [];
    const draws = [];
    let width = 2400;
    globalThis.createImageBitmap = async () => ({ width, height: 1200, close: () => closed.push(width) });
    globalThis.OffscreenCanvas = class {
      constructor(canvasWidth, canvasHeight) {
        this.width = canvasWidth;
        this.height = canvasHeight;
      }
      getContext() {return { drawImage: (...args) => draws.push(args.slice(1)) };}
      async convertToBlob({ type }) {return new Blob(["small"], { type });}
    };
    try {
      await saveTaskNotesAttachments([original]);
      const first = await loadTaskNotesAttachmentPreview(original.id);
      assert.equal(await first.blob.text(), "small");
      assert.deepEqual(draws, [[0, 0, 800, 400]]);
      assert.deepEqual([first.originalWidth, first.originalHeight, first.type], [2400, 1200, "image/webp"]);
      assert.equal(await (await loadTaskNotesAttachmentPreview(original.id)).blob.text(), "small");
      assert.equal(await (await getTaskNotesAttachment(original.id)).blob.text(), "original");
      const session = createTaskNotesAttachmentSession();
      width = 600;
      const [ref] = session.storeFiles([new File(["next original"], "portrait.png", { type: "image/png" })]);
      try {
        assert.equal(await (await session.getPreview(ref.id)).blob.text(), "small");
        assert.equal(await (await session.getAttachment(ref.id)).blob.text(), "next original");
        assert.equal(await session.getPendingWrite(ref.id), true);
        assert.equal(await (await createTaskNotesAttachmentSession().getPreview(ref.id)).blob.text(), "small");
        assert.deepEqual(draws[1], [0, 0, 400, 800]);
        assert.deepEqual(closed, [2400, 600]);
      } finally {
        await deleteTaskImage(ref.id);
        await deleteTaskImage(`${TASK_NOTES_IMAGE_PREVIEW_ID_PREFIX}${ref.id}`);
      }
      globalThis.createImageBitmap = async () => {throw new Error("Invalid");};
      assert.equal(await buildTaskNotesImagePreview(original), null);
    } finally {
      globalThis.createImageBitmap = originalBitmap;
      globalThis.OffscreenCanvas = originalCanvas;
      await deleteTaskImage(original.id);
      await deleteTaskImage(cacheId);
    }
  });

  it("renders only the preview and loads the original when its viewer or download is requested", async () => {
    const originalDocument = globalThis.document;
    const document = createMockDocument();
    const createElement = document.createElement;
    let downloaded;
    let decodes = 0;
    document.body = { appendChild() {} };
    document.createElement = (tag) => Object.assign(createElement(tag), {
      decode() {decodes += 1; return Promise.resolve();},
      click() {downloaded = fetch(this.href).then((response) => response.text());},
      remove() {}
    });
    globalThis.document = document;
    const previewBlob = new Blob(["preview"], { type: "image/webp" });
    const original = new Blob(["original"], { type: "image/png" });
    let originalReads = 0;
    const tool = new TaskNotesAttachmentTool({
      data: attachment,
      config: {
        getPreview: () => ({ blob: previewBlob, originalWidth: 1920, originalHeight: 1080 }),
        getAttachment: () => {originalReads += 1; return { blob: original };},
        getPendingWrite: () => undefined
      }
    });
    const event = { preventDefault() {}, stopPropagation() {} };
    try {
      const block = tool.render();
      await Promise.resolve();
      const [image, download] = block.children[0].children;
      assert.deepEqual([image.width, image.height], [1920, 1080]);
      assert.equal(decodes, 1);
      assert.equal(await (await fetch(image.src)).text(), "preview");
      assert.equal(originalReads, 0);
      await download.listeners.get("click")(event);
      assert.equal(await downloaded, "original");
      assert.equal(originalReads, 1);
      await image.listeners.get("dblclick")(event);
      assert.equal(originalReads, 2);
      await image.listeners.get("dblclick")({ ...event, repeat: true });
      assert.equal(originalReads, 2);
    } finally {
      tool.destroy();
      globalThis.document = originalDocument;
    }
  });
});
