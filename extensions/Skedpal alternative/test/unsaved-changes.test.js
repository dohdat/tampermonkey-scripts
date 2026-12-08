import assert from "node:assert/strict";
import { cleanupUnsavedChanges, stopWatchingEditorDraft, watchEditorDraft } from "../src/ui/unsaved-changes.js";

describe("unsaved changes warning", () => {
  let originalWindow;
  let beforeUnload;

  function shouldWarn() {
    const event = { defaultPrevented: false, preventDefault() {this.defaultPrevented = true;} };
    beforeUnload?.(event);
    return event.defaultPrevented;
  }

  beforeEach(() => {
    originalWindow = globalThis.window;
    beforeUnload = undefined;
    globalThis.window = {
      addEventListener(type, listener) {
        assert.equal(type, "beforeunload");
        beforeUnload = listener;
      },
      removeEventListener(type, listener) {
        assert.equal(type, "beforeunload");
        if (beforeUnload === listener) {beforeUnload = undefined;}
      }
    };
  });

  afterEach(() => {
    cleanupUnsavedChanges();
    if (originalWindow === undefined) {delete globalThis.window;}
    else {globalThis.window = originalWindow;}
  });

  it("warns about changes, including programmatic edits, until they are reverted", () => {
    const editor = {};
    const draft = { title: "Existing title", notes: "Existing notes" };
    watchEditorDraft(editor, () => draft);
    assert.equal(shouldWarn(), false);

    draft.notes = "Edited notes";
    assert.equal(shouldWarn(), true);
    assert.equal(shouldWarn(), true, "Canceling a leave attempt keeps protecting the draft");

    draft.notes = "Existing notes";
    assert.equal(shouldWarn(), false);
  });

  it("clears the completed draft while continuing to protect another editor", () => {
    const taskEditor = { value: "Old task" };
    const eventEditor = { value: "Old event" };
    watchEditorDraft(taskEditor, () => taskEditor.value);
    watchEditorDraft(eventEditor, () => eventEditor.value);
    taskEditor.value = "Edited task";
    eventEditor.value = "Edited event";

    stopWatchingEditorDraft(taskEditor);
    assert.equal(shouldWarn(), true);
    stopWatchingEditorDraft(eventEditor);
    assert.equal(shouldWarn(), false);
  });

  it("starts a fresh baseline when an editor is reopened", () => {
    const editor = { value: "Old task" };
    watchEditorDraft(editor, () => editor.value);
    editor.value = "Edited task";
    assert.equal(shouldWarn(), true);
    editor.value = "Different task";
    watchEditorDraft(editor, () => editor.value);
    assert.equal(shouldWarn(), false);
  });

  it("protects pending work and removes the guard automatically when the editor is detached", () => {
    const editor = { isConnected: true };
    let pending = false;
    let onMutation;
    let disconnected = false;
    window.document = { body: {} };
    window.MutationObserver = class {
      constructor(callback) {onMutation = callback;}
      observe() {}
      disconnect() {disconnected = true;}
    };
    watchEditorDraft(editor, () => "unchanged", () => pending);
    assert.equal(shouldWarn(), false);
    pending = true;
    assert.equal(shouldWarn(), true);
    editor.isConnected = false;
    assert.equal(shouldWarn(), false);
    onMutation();
    assert.equal(disconnected, true);
  });

  it("ignores hidden editors and removes all guards during page cleanup", () => {
    const editor = { hidden: true, value: "Old task" };
    watchEditorDraft(editor, () => editor.value);
    editor.value = "Edited task";
    assert.equal(shouldWarn(), false);
    editor.hidden = false;
    assert.equal(shouldWarn(), true);
    cleanupUnsavedChanges();
    assert.equal(shouldWarn(), false);
  });
});
