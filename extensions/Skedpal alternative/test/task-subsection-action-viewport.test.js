import assert from "node:assert/strict";
import { it } from "mocha";

it("mounts subsection actions once and keeps them available for keyboard focus and reverse scrolling", async () => {
  const previousDocument = globalThis.document;
  const previousObserver = globalThis.IntersectionObserver;
  globalThis.document = { getElementById: () => null, querySelectorAll: () => [] };
  const { domRefs } = await import("../src/ui/constants.js");
  const { registerSubsectionActionViewport, destroySubsectionActionViewport } = await import("../src/ui/tasks/task-subsection-action-viewport.js");
  const previousTaskList = domRefs.taskList;
  const listeners = new Map();
  let update;
  let watched;
  let unwatched;
  let disconnected = false;
  globalThis.IntersectionObserver = class {
    constructor(callback) { update = callback; }
    observe(target) { watched = target; }
    unobserve(target) { unwatched = target; }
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
    createElement: (tag) => ({ tag, setAttribute() {} })
  };
  const title = { ownerDocument };
  const actions = { replaceChildren(...children) { this.children = children; } };
  let buildCount = 0;
  try {
    registerSubsectionActionViewport(title, actions, () => { buildCount += 1; return [button]; });
    assert.strictEqual(watched, title);
    assert.strictEqual(actions.children.length, 6);
    assert.ok(actions.children.every(({ tag }) => tag === "span"));
    assert.strictEqual(buildCount, 0);

    update([{ target: title, isIntersecting: false }]);
    assert.strictEqual(actions.children.length, 6);

    listeners.get("focusin")({ target: button });
    assert.deepStrictEqual(actions.children, [button]);
    assert.strictEqual(unwatched, title);
    update([{ target: title, isIntersecting: false }]);
    update([{ target: title, isIntersecting: true }]);
    assert.deepStrictEqual(actions.children, [button]);
    assert.strictEqual(buildCount, 1);
  } finally {
    destroySubsectionActionViewport();
    domRefs.taskList = previousTaskList;
    globalThis.IntersectionObserver = previousObserver;
    globalThis.document = previousDocument;
  }
  assert.strictEqual(disconnected, true);
  assert.strictEqual(listeners.size, 0);
});
