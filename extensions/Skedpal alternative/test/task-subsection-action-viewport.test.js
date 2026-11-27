import assert from "node:assert/strict";
import { it } from "mocha";

it("keeps offscreen subsection actions lightweight and preserves keyboard focus", async () => {
  const previousDocument = globalThis.document;
  const previousObserver = globalThis.IntersectionObserver;
  globalThis.document = { getElementById: () => null, querySelectorAll: () => [] };
  const { domRefs } = await import("../src/ui/constants.js");
  const { registerSubsectionActionViewport, destroySubsectionActionViewport } = await import("../src/ui/tasks/task-subsection-action-viewport.js");
  const previousTaskList = domRefs.taskList;
  const listeners = new Map();
  let update;
  let watched;
  let disconnected = false;
  globalThis.IntersectionObserver = class {
    constructor(callback) { update = callback; }
    observe(target) { watched = target; }
    disconnect() { disconnected = true; }
  };
  domRefs.taskList = {
    addEventListener: (type, handler) => listeners.set(type, handler),
    removeEventListener: (type, handler) => {
      assert.strictEqual(handler, listeners.get(type));
      listeners.delete(type);
    }
  };
  const button = { closest: () => title };
  const ownerDocument = {
    activeElement: null,
    createElement: (tag) => ({ tag, setAttribute() {} })
  };
  const title = { ownerDocument, contains: (node) => node === button };
  const actions = { replaceChildren(...children) { this.children = children; } };
  let buildCount = 0;
  try {
    registerSubsectionActionViewport(title, actions, () => { buildCount += 1; return [button]; });
    assert.strictEqual(watched, title);
    assert.strictEqual(actions.children.length, 6);
    assert.ok(actions.children.every(({ tag }) => tag === "span"));
    assert.strictEqual(buildCount, 0);

    update([{ target: title, isIntersecting: true }]);
    assert.deepStrictEqual(actions.children, [button]);
    ownerDocument.activeElement = button;
    update([{ target: title, isIntersecting: false }]);
    assert.deepStrictEqual(actions.children, [button]);
    ownerDocument.activeElement = null;
    listeners.get("focusout")({ target: button, relatedTarget: null });
    assert.strictEqual(actions.children.length, 6);

    listeners.get("focusin")({ target: button });
    assert.deepStrictEqual(actions.children, [button]);
    assert.strictEqual(buildCount, 2);
    listeners.get("focusout")({ target: button, relatedTarget: button });
    assert.deepStrictEqual(actions.children, [button]);
  } finally {
    destroySubsectionActionViewport();
    domRefs.taskList = previousTaskList;
    globalThis.IntersectionObserver = previousObserver;
    globalThis.document = previousDocument;
  }
  assert.strictEqual(disconnected, true);
  assert.strictEqual(listeners.size, 0);
});
