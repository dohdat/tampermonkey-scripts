import assert from "node:assert/strict";
import { describe, it } from "mocha";
import { createTaskNotesHistory, setupTaskNotesHistoryShortcuts } from "../src/ui/tasks/task-notes-history.js";
import { TASK_NOTES_HISTORY_LIMIT } from "../src/ui/tasks/task-notes-constants.js";
import { buildMountedTaskNotesEditorActions } from "../src/ui/tasks/task-notes-editorjs-actions.js";

function paragraph(text, id = "paragraph") {
  return { id, type: "paragraph", data: { text } };
}

function note(...blocks) {
  return { blocks };
}

describe("Task Notes history", () => {
  it("restores the last edit even before the editor change callback, and supports redo", async () => {
    const history = createTaskNotesHistory();
    const original = note(paragraph("Original"));
    const deleted = note();
    const applied = [];
    await history.record(original);
    await history.step(Promise.resolve(deleted), false, (data) => applied.push(data));
    await history.step(Promise.resolve(original), true, (data) => applied.push(data));
    assert.deepEqual(applied, [original, deleted]);
  });

  it("records asynchronous saves in order and clears redo when editing after undo", async () => {
    const history = createTaskNotesHistory();
    const initial = note(paragraph("Initial")), edit = note(paragraph("First edit"));
    const last = note(paragraph("Second edit")), replacement = note(paragraph("Replacement"));
    let resolveFirst;
    void history.record(initial);
    void history.record(new Promise((resolve) => { resolveFirst = resolve; }));
    void history.record(last);
    resolveFirst(edit);
    const applied = [];
    const apply = (data) => applied.push(data);
    await history.step(last, false, apply);
    await history.step(replacement, true, apply);
    await history.step(replacement, false, apply);
    await history.step(edit, false, apply);
    assert.deepEqual(applied, [edit, edit, initial]);
  });

  it("ignores regenerated block IDs and retains a bounded undo history", async () => {
    const history = createTaskNotesHistory();
    for (let index = 0; index <= TASK_NOTES_HISTORY_LIMIT; index += 1) {
      await history.record(note(paragraph(String(index))));
    }
    let current = note(paragraph(String(TASK_NOTES_HISTORY_LIMIT), "regenerated"));
    const apply = (data) => { current = data; };
    for (let index = 1; index <= TASK_NOTES_HISTORY_LIMIT; index += 1) {
      await history.step(current, false, apply);
    }
    assert.deepEqual(current, note(paragraph("1")));
  });

  it("keeps a scheduled save when redo has no entry and persists a restored edit", async () => {
    const history = createTaskNotesHistory();
    const original = note(paragraph("Original"));
    let data = note(paragraph("Edit"));
    const saved = [];
    let saveCancelled = false;
    const document = { activeElement: null };
    const holder = { dataset: {}, ownerDocument: document, contains: () => false };
    const task = {};
    const editor = { save: async () => data, render: async (next) => { data = next; } };
    const actions = buildMountedTaskNotesEditorActions({
      holder, keyboardScope: holder, task, history, onSave: async (notes) => saved.push(notes),
      getEditor: () => editor, isDestroyed: () => false,
      clearPendingSaveTimer: () => { saveCancelled = true; },
      getQueuedSave: () => null, setClearing() {}, clearSelection() {}
    });
    await history.record(original);
    await actions.stepHistory(true);
    assert.equal(saveCancelled, false);
    assert.deepEqual(saved, []);

    await actions.stepHistory(false);
    assert.equal(saveCancelled, true);
    assert.deepEqual(data, original);
    assert.deepEqual(JSON.parse(saved[0]).blocks, [{ type: "paragraph", data: { text: "Original" } }]);
    assert.equal(task.notes, saved[0]);
    assert.equal(holder.dataset.editorState, "saved");
  });

  it("intercepts undo and redo in Notes and leaves popover inputs and other keys alone", () => {
    const listeners = new Map();
    const scope = {
      addEventListener(type, handler, capture) { listeners.set(`${type}:${capture}`, handler); },
      removeEventListener(type, handler, capture) {
        assert.equal(listeners.get(`${type}:${capture}`), handler);
        listeners.delete(`${type}:${capture}`);
      }
    };
    const commands = [];
    const cleanup = setupTaskNotesHistoryShortcuts(scope, (redo) => commands.push(redo));
    function dispatch(overrides = {}) {
      const event = {
        key: "z", ctrlKey: true,
        preventDefault() { this.defaultPrevented = true; },
        stopImmediatePropagation() { this.stopped = true; },
        ...overrides
      };
      listeners.get("keydown:true")(event);
      return event;
    }
    assert.equal(dispatch().stopped, true);
    assert.equal(dispatch({ key: "Z", ctrlKey: false, metaKey: true, shiftKey: true }).defaultPrevented, true);
    assert.equal(dispatch({ repeat: true }).defaultPrevented, true);
    assert.equal(dispatch({ target: { matches: (selector) => selector === "input" } }).stopped, undefined);
    assert.equal(dispatch({ ctrlKey: false }).stopped, undefined);
    assert.equal(dispatch({ isComposing: true }).stopped, undefined);
    assert.deepEqual(commands, [false, true]);
    cleanup();
    assert.equal(listeners.size, 0);
  });
});
