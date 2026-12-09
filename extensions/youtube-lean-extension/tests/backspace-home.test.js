const assert = require("node:assert/strict");
const fs = require("node:fs");
const { resolve } = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

function loadContent(pathname = "/watch") {
  const navigations = [];
  const listeners = new Map();
  const window = {
    location: {
      pathname,
      replace(url) { navigations.push(url); }
    },
    setTimeout() {},
    clearTimeout() {},
    addEventListener(type, listener, capture) {
      listeners.set(type, { listener, capture });
    },
    removeEventListener(type, listener, capture) {
      assert.deepEqual(listeners.get(type), { listener, capture });
      listeners.delete(type);
    }
  };
  const document = {
    documentElement: { setAttribute() {} },
    addEventListener() {},
    removeEventListener() {}
  };
  const context = vm.createContext({ window, document });
  for (const path of ["src/core/constants.js", "src/core/lean-core.js", "src/content.js"]) {
    const filename = resolve(__dirname, "..", path);
    vm.runInContext(fs.readFileSync(filename, "utf8"), context, { filename });
  }
  return { listeners, navigations, window };
}

function pressKey(listeners, options = {}) {
  const event = {
    key: "Backspace",
    defaultPrevented: false,
    propagationStopped: false,
    composedPath: () => [],
    preventDefault() { this.defaultPrevented = true; },
    stopImmediatePropagation() { this.propagationStopped = true; },
    ...options
  };
  const keydown = listeners.get("keydown");
  assert.equal(keydown.capture, true);
  keydown.listener(event);
  return event;
}

test("Backspace navigates directly to YouTube Home without waiting for another event", () => {
  const { listeners, navigations } = loadContent();
  const event = pressKey(listeners);
  assert.equal(event.defaultPrevented, true);
  assert.equal(event.propagationStopped, true);
  assert.deepEqual(navigations, ["https://www.youtube.com/"]);

  const repeat = pressKey(listeners, { repeat: true });
  assert.equal(repeat.defaultPrevented, true);
  assert.deepEqual(navigations, ["https://www.youtube.com/"]);
});

test("Backspace leaves text entry, IME composition and other shortcuts alone", () => {
  const { listeners, navigations } = loadContent();
  const input = { matches: (selector) => selector.includes("input") };
  const editor = { isContentEditable: true };
  const ignoredEvents = [
    { composedPath: () => [input, {}] },
    { composedPath: () => [{}, editor, {}] },
    { isComposing: true },
    { defaultPrevented: true },
    { altKey: true },
    { ctrlKey: true },
    { metaKey: true },
    { shiftKey: true },
    { key: "Delete" }
  ];
  for (const options of ignoredEvents) {
    const event = pressKey(listeners, options);
    assert.equal(event.defaultPrevented, options.defaultPrevented ?? false);
    assert.equal(event.propagationStopped, false);
  }
  assert.deepEqual(navigations, []);
});

test("Backspace follows the current route after same-document navigation", () => {
  const { listeners, navigations, window } = loadContent("/");
  assert.equal(pressKey(listeners).defaultPrevented, false);
  assert.deepEqual(navigations, []);

  window.location.pathname = "/results";
  assert.equal(pressKey(listeners).defaultPrevented, true);
  assert.deepEqual(navigations, ["https://www.youtube.com/"]);
});

test("the Backspace listener survives a cached document and is removed on teardown", () => {
  const { listeners, navigations } = loadContent();
  listeners.get("pagehide").listener({ persisted: true });
  pressKey(listeners);
  assert.deepEqual(navigations, ["https://www.youtube.com/"]);

  listeners.get("pagehide").listener({ persisted: false });
  assert.equal(listeners.has("keydown"), false);
});
