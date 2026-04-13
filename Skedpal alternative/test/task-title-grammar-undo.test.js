import assert from "assert";
import { afterEach, beforeEach, describe, it } from "mocha";

import { domRefs } from "../src/ui/constants.js";

class FakeElement {
  constructor() {
    this.dataset = {};
    this.value = "";
    this.selectionStart = 0;
    this.selectionEnd = 0;
    this.focused = false;
    this.disabled = false;
    this.onclick = null;
    this.textContent = "";
    this._classSet = new Set();
    this.classList = {
      add: (...names) => names.forEach((name) => this._classSet.add(name)),
      remove: (...names) => names.forEach((name) => this._classSet.delete(name)),
      contains: (name) => this._classSet.has(name)
    };
  }

  focus() {
    this.focused = true;
  }
}

describe("task title grammar undo helpers", () => {
  const originalWindow = global.window;
  const originalDocument = global.document;

  beforeEach(() => {
    global.document = {
      getElementById: () => null
    };
    global.window = {
      setTimeout: () => 1,
      clearTimeout: () => {}
    };
    domRefs.notificationBanner = new FakeElement();
    domRefs.notificationMessage = new FakeElement();
    domRefs.notificationUndoButton = new FakeElement();
    domRefs.notificationCloseButton = new FakeElement();
  });

  afterEach(() => {
    global.window = originalWindow;
    global.document = originalDocument;
  });

  it("captures and restores title input snapshots with literal metadata", async () => {
    const {
      captureTitleInputSnapshot,
      restoreTitleInputSnapshot
    } = await import("../src/ui/tasks/task-title-grammar-undo.js");
    const input = new FakeElement();
    input.value = "fix grammar quickly";
    input.selectionStart = 2;
    input.selectionEnd = 6;
    input.dataset.titleLiterals = "[\"quickly\"]";
    input.dataset.titleParsingActive = "true";
    let restoredParsingState = null;
    let previewUpdated = 0;

    const snapshot = captureTitleInputSnapshot(input, { includeParsingActive: true });
    input.value = "Fix grammar quickly.";
    input.dataset.titleLiterals = "";
    input.setSelectionRange = (start, end) => {
      input.selectionStart = start;
      input.selectionEnd = end;
    };

    restoreTitleInputSnapshot({
      input,
      snapshot,
      restoreParsingState: (_input, isActive) => {
        restoredParsingState = isActive;
      },
      updatePreview: () => {
        previewUpdated += 1;
      }
    });

    assert.strictEqual(input.value, "fix grammar quickly");
    assert.strictEqual(input.dataset.titleLiterals, "[\"quickly\"]");
    assert.strictEqual(input.selectionStart, 2);
    assert.strictEqual(input.selectionEnd, 6);
    assert.strictEqual(input.focused, true);
    assert.strictEqual(restoredParsingState, true);
    assert.strictEqual(previewUpdated, 1);
  });

  it("handles missing inputs and snapshots without throwing", async () => {
    const {
      captureTitleInputSnapshot,
      restoreTitleInputSnapshot
    } = await import("../src/ui/tasks/task-title-grammar-undo.js");
    const snapshot = captureTitleInputSnapshot(null, { includeParsingActive: true });
    assert.deepStrictEqual(snapshot, {
      value: "",
      selectionStart: null,
      selectionEnd: null,
      titleLiterals: "",
      parsingActive: false
    });
    assert.doesNotThrow(() => restoreTitleInputSnapshot());
    assert.doesNotThrow(() => restoreTitleInputSnapshot({ input: null, snapshot: null }));
  });

  it("restores selection fields directly when setSelectionRange is unavailable", async () => {
    const { restoreTitleInputSnapshot } = await import(
      "../src/ui/tasks/task-title-grammar-undo.js"
    );
    const input = new FakeElement();
    input.dataset.titleLiterals = "[\"before\"]";
    restoreTitleInputSnapshot({
      input,
      snapshot: {
        value: "fix grammar",
        selectionStart: 1,
        selectionEnd: 4,
        titleLiterals: "",
        parsingActive: null
      },
      focus: false
    });

    assert.strictEqual(input.value, "fix grammar");
    assert.strictEqual(input.dataset.titleLiterals, undefined);
    assert.strictEqual(input.selectionStart, 1);
    assert.strictEqual(input.selectionEnd, 4);
    assert.strictEqual(input.focused, false);
  });

  it("shows grammar undo banner only for callable undo handlers", async () => {
    const { showTaskTitleGrammarUndoBanner } = await import(
      "../src/ui/tasks/task-title-grammar-undo.js"
    );
    showTaskTitleGrammarUndoBanner(null);
    assert.strictEqual(domRefs.notificationUndoButton.onclick, null);

    let undoCalled = 0;
    showTaskTitleGrammarUndoBanner(async () => {
      undoCalled += 1;
    });
    assert.strictEqual(domRefs.notificationMessage.textContent, "Grammar fixed.");
    assert.strictEqual(
      domRefs.notificationBanner.classList.contains("notification-banner--top"),
      false
    );
    assert.ok(typeof domRefs.notificationUndoButton.onclick === "function");

    await domRefs.notificationUndoButton.onclick();
    assert.strictEqual(undoCalled, 1);
  });
});
