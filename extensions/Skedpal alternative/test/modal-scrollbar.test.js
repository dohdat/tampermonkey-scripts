import assert from "node:assert/strict";
import { describe, it } from "mocha";
import { initModalScrollbar } from "../src/ui/modal-scrollbar.js";

describe("modal scrollbar", () => {
  it("mirrors the locked viewport position with a noninteractive native scrollbar", () => {
    const listeners = new Map();
    const attrs = new Map();
    const properties = new Map();
    const rootProperties = new Map();
    const scrollbar = {
      clientWidth: 1385,
      setAttribute: (name, value) => attrs.set(name, value),
      style: { setProperty: (name, value) => properties.set(name, value) },
      remove() { this.removed = true; }
    };
    const body = {
      appendChild(node) { this.appended = node; }
    };
    const root = {
      scrollHeight: 3000,
      scrollTop: 900,
      style: {
        setProperty: (name, value) => rootProperties.set(name, value),
        removeProperty: (name) => rootProperties.delete(name)
      }
    };
    let overflowY = "scroll";
    let resizeObserver;
    const view = {
      innerWidth: 1400,
      getComputedStyle: () => ({ overflowY }),
      addEventListener: (type, listener) => listeners.set(type, listener),
      removeEventListener: (type, listener) => {
        assert.equal(listeners.get(type), listener);
        listeners.delete(type);
      },
      ResizeObserver: class {
        constructor(update) { this.update = update; resizeObserver = this; }
        observe(node) { this.observed = node; }
        disconnect() { this.observed = null; }
      }
    };
    const modal = {};
    const controller = initModalScrollbar({ body, documentElement: root, defaultView: view, createElement: () => scrollbar });
    controller.sync(modal);
    assert.equal(body.appended, undefined);

    overflowY = "hidden";
    controller.sync(modal);
    assert.equal(body.appended, scrollbar);
    assert.equal(attrs.get("data-test-skedpal"), "modal-scrollbar");
    assert.equal(attrs.has("inert"), true);
    assert.equal(scrollbar.style.inlineSize, "1400px");
    assert.equal(rootProperties.get("--modal-scrollbar-gutter"), "15px");
    assert.equal(properties.get("--modal-scroll-height"), "3000px");
    assert.equal(scrollbar.scrollTop, 900);
    assert.equal(resizeObserver.observed, body);

    view.innerWidth = 1500;
    scrollbar.clientWidth = 1485;
    listeners.get("resize")();
    assert.equal(scrollbar.style.inlineSize, "1500px");
    root.scrollTop = 700;
    listeners.get("scroll")();
    assert.equal(scrollbar.scrollTop, 700);
    root.scrollHeight = 3200;
    resizeObserver.update();
    assert.equal(properties.get("--modal-scroll-height"), "3200px");

    controller.sync(null);
    assert.equal(scrollbar.removed, true);
    assert.equal(rootProperties.has("--modal-scrollbar-gutter"), false);
    assert.equal(resizeObserver.observed, null);
    assert.equal(listeners.size, 0);
    controller.cleanup();
  });
});
