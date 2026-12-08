import assert from "node:assert/strict";
import "fake-indexeddb/auto";
import { describe, it } from "mocha";
import { getAllTaskImages, getTaskImagesByTaskId, deleteTaskImage } from "../src/data/db.js";
import {
  createTaskNotesAttachmentSession, getTaskNotesAttachmentFiles, insertTaskNotesAttachments,
  setupTaskNotesAttachmentInput, TaskNotesAttachmentTool
} from "../src/ui/tasks/task-notes-attachments.js";
import { getTaskNotesEditorInitialValue, hasTaskNotesContent } from "../src/ui/tasks/task-notes-content.js";
import { ensureNotesAttachmentContinuation, withDefaultNotesBlock } from "../src/ui/tasks/task-notes-editorjs-actions.js";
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

  it("intercepts file paste only while an editor can accept it and removes listeners on teardown", () => {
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
    const dataTransfer = { types: ["Files"] };
    callbacks.get("dragover")({ ...event, dataTransfer, stopPropagation: () => captured.push("drag") });
    assert.equal(dataTransfer.dropEffect, "copy");
    cleanup();
    assert.equal(callbacks.size, 0);
  });

  it("keeps attachment references through save and remount and renders a safe filename in text views", () => {
    const block = { type: "attachment", data: { ...attachment, url: "javascript:alert(1)" } };
    const invalid = { type: "attachment", data: { id: "task-image", name: "invalid" } };
    const saved = serializeTaskNotesEditorJsData({ blocks: [paragraph, block, invalid] });
    const expected = [paragraph, { type: "attachment", data: attachment }];
    assert.deepEqual(JSON.parse(saved).blocks, expected);
    assert.deepEqual(getTaskNotesEditorInitialValue(saved).blocks, expected);
    assert.equal(renderTaskNotesEditorJsHtml(saved), "<p>Existing note</p><p>diagram &lt;1&gt;.png</p>");
    assert.equal(extractTaskNotesEditorJsText(saved), "Existing note\n\ndiagram <1>.png");
    assert.equal(hasTaskNotesContent(serializeTaskNotesEditorJsData({ blocks: [block] })), true);
    assert.equal(serializeTaskNotesEditorJsData({ blocks: [invalid] }), "");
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
          assert.equal(preview.tabIndex, 0);
          assert.equal(preview.attributes.role, "button");
          assert.equal(preview.listeners.has("keydown"), true);
          assert.equal(content.attributes["data-test-skedpal"], "task-notes-attachment-image-preview");
          assert.deepEqual(block.children, [content]);
          assert.equal(download.className, "task-notes-attachment__image-download");
          assert.equal(download.children[1].className, "sr-only");
        } else {
          assert.equal(download.children[1].textContent, attachment.name);
        }
        assert.equal(download.download, attachment.name);
        assert.equal(download.attributes["aria-label"], `Download ${attachment.name}`);
        assert.equal(download.attributes["data-test-skedpal"], "task-notes-attachment-download");
        assert.deepEqual(await tool.save(), attachment);
        assert.equal(tool.validate(await tool.save()), true);
        assert.equal(await (await fetch(download.href)).text(), "test");
        tool.removed();
        assert.equal(preview.listeners.size, 0);
        await assert.rejects(fetch(download.href));
      }
    } finally {
      if (originalDocument) {globalThis.document = originalDocument;}
      else {delete globalThis.document;}
    }
  });
});
