import assert from "assert";
import { describe, it } from "mocha";

import {
  RESCHEDULE_SHORTCUT_LABEL,
  RESCHEDULE_SHORTCUT_KEY
} from "../src/ui/constants.js";
import { initTaskRescheduleShortcut } from "../src/ui/tasks/task-reschedule-shortcut.js";

class FakeEventTarget {
  constructor() {
    this.listeners = new Map();
  }

  addEventListener(type, handler) {
    this.listeners.set(type, handler);
  }

  removeEventListener(type, handler) {
    if (this.listeners.get(type) === handler) {
      this.listeners.delete(type);
    }
  }
}

function createTaskFormWrap(hidden = true) {
  return {
    classList: {
      contains: (name) => name === "hidden" && hidden
    }
  };
}

function createShortcutEvent(overrides = {}) {
  return {
    altKey: false,
    ctrlKey: false,
    key: RESCHEDULE_SHORTCUT_KEY.toUpperCase(),
    metaKey: false,
    repeat: false,
    shiftKey: true,
    stopPropagationCalled: false,
    preventDefaultCalled: false,
    stopPropagation() {
      this.stopPropagationCalled = true;
    },
    preventDefault() {
      this.preventDefaultCalled = true;
    },
    target: { tagName: "DIV" },
    ...overrides
  };
}

describe("task reschedule shortcut", () => {
  it("triggers reschedule on Shift+R and cleans up listeners", async () => {
    const documentNode = new FakeEventTarget();
    const windowNode = new FakeEventTarget();
    let callCount = 0;

    const cleanup = initTaskRescheduleShortcut({
      documentNode,
      handleRescheduleFn: async () => {
        callCount += 1;
      },
      rescheduleButtons: [{ disabled: false, dataset: {} }],
      taskFormWrap: createTaskFormWrap(true),
      windowNode
    });
    const handler = documentNode.listeners.get("keydown");
    const pagehideHandler = windowNode.listeners.get("pagehide");

    assert.strictEqual(typeof handler, "function");
    assert.strictEqual(typeof pagehideHandler, "function");

    const event = createShortcutEvent();
    await handler(event);

    assert.strictEqual(callCount, 1);
    assert.strictEqual(event.preventDefaultCalled, true);
    assert.strictEqual(event.stopPropagationCalled, true);

    pagehideHandler();
    assert.strictEqual(documentNode.listeners.has("keydown"), false);
    assert.strictEqual(windowNode.listeners.has("pagehide"), false);

    cleanup();
    assert.strictEqual(documentNode.listeners.has("keydown"), false);
    assert.strictEqual(windowNode.listeners.has("pagehide"), false);
  });

  it("ignores editable targets and inactive buttons", async () => {
    const documentNode = new FakeEventTarget();
    const windowNode = new FakeEventTarget();
    let callCount = 0;

    initTaskRescheduleShortcut({
      documentNode,
      handleRescheduleFn: async () => {
        callCount += 1;
      },
      rescheduleButtons: [{ disabled: true, dataset: {} }],
      taskFormWrap: createTaskFormWrap(true),
      windowNode
    });
    const handler = documentNode.listeners.get("keydown");

    await handler(createShortcutEvent({ target: { tagName: "INPUT" } }));
    await handler(createShortcutEvent());

    assert.strictEqual(callCount, 0);
  });

  it("ignores non-matching shortcuts and open task forms", async () => {
    const documentNode = new FakeEventTarget();
    const windowNode = new FakeEventTarget();
    let callCount = 0;

    initTaskRescheduleShortcut({
      documentNode,
      handleRescheduleFn: async () => {
        callCount += 1;
      },
      rescheduleButtons: [{ disabled: false, dataset: {} }],
      taskFormWrap: createTaskFormWrap(false),
      windowNode
    });
    const handler = documentNode.listeners.get("keydown");

    await handler(createShortcutEvent({ shiftKey: false, key: RESCHEDULE_SHORTCUT_KEY }));
    await handler(createShortcutEvent({ repeat: true }));
    await handler(createShortcutEvent());

    assert.strictEqual(callCount, 0);
  });

  it("exports the visible shortcut label used by the button", () => {
    assert.strictEqual(RESCHEDULE_SHORTCUT_LABEL, "Shift+R");
  });
});
