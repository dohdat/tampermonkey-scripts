import assert from "assert";
import { after, describe, it } from "mocha";

import {
  positionCalendarEventModal,
  resetCalendarModalPosition,
  scheduleCalendarEventModalPosition
} from "../src/ui/calendar-event-modal-layout.js";

class FakePanel {
  constructor() {
    this.style = {};
  }

  getBoundingClientRect() {
    return { width: 200, height: 120 };
  }
}

function buildModal(panel) {
  return {
    querySelector: (selector) => (selector === ".calendar-event-modal__panel" ? panel : null)
  };
}

describe("calendar event modal layout", () => {
  const previousWindow = global.window;
  const previousDocument = global.document;
  const previousRaf = global.requestAnimationFrame;

  function installViewport(width, height) {
    global.window = { innerWidth: width, innerHeight: height };
    global.document = { documentElement: { clientWidth: 0, clientHeight: 0 } };
  }

  it("positions the modal within the viewport", () => {
    const panel = new FakePanel();
    const modal = buildModal(panel);
    installViewport(220, 160);

    positionCalendarEventModal(modal, {
      left: 10,
      right: 20,
      top: 5
    });

    assert.strictEqual(panel.style.position, "fixed");
    assert.ok(Number(panel.style.left.replace("px", "")) <= 8);
    assert.strictEqual(panel.style.top, "12px");
    assert.strictEqual(panel.style.maxHeight, "calc(100dvh - 24px)");
  });

  it("repositions the modal when it would overflow on the right", () => {
    const panel = new FakePanel();
    const modal = buildModal(panel);
    installViewport(300, 200);

    positionCalendarEventModal(modal, {
      left: 280,
      right: 290,
      top: 90
    });

    assert.strictEqual(panel.style.position, "fixed");
    assert.strictEqual(panel.style.left, "68px");
    assert.strictEqual(panel.style.top, "68px");
    assert.strictEqual(panel.style.maxHeight, "calc(100dvh - 24px)");
  });

  it("uses documentElement viewport fallbacks when window size is zero", () => {
    const panel = new FakePanel();
    const modal = buildModal(panel);
    global.window = { innerWidth: 0, innerHeight: 0 };
    global.document = { documentElement: { clientWidth: 240, clientHeight: 180 } };

    positionCalendarEventModal(modal, {
      left: 100,
      right: 130,
      top: 20
    });

    assert.strictEqual(panel.style.position, "fixed");
    assert.ok(Number(panel.style.left.replace("px", "")) >= 12);
    assert.strictEqual(panel.style.maxHeight, "calc(100dvh - 24px)");
  });

  it("uses the full available viewport height even when the anchor is low", () => {
    const panel = new FakePanel();
    installViewport(900, 800);
    positionCalendarEventModal(buildModal(panel), { left: 40, right: 80, top: 560 });

    assert.strictEqual(panel.style.top, "560px");
    assert.strictEqual(panel.style.maxHeight, "calc(100dvh - 24px)");
  });

  it("moves a growing modal upward before letting its body scroll and disconnects on close", () => {
    const previousObserver = global.ResizeObserver;
    let notifyResize;
    let disconnected = false;
    const observed = [];
    global.ResizeObserver = class {
      constructor(callback) { notifyResize = callback; }
      observe(element) { observed.push(element); }
      disconnect() { disconnected = true; }
    };
    try {
      installViewport(900, 800);
      global.requestAnimationFrame = (callback) => callback();
      const panel = new FakePanel();
      panel.offsetHeight = 120;
      const modal = buildModal(panel);
      scheduleCalendarEventModalPosition(modal, {
        getBoundingClientRect: () => ({ left: 40, right: 80, top: 560 })
      });
      assert.deepStrictEqual(observed, [panel]);
      assert.strictEqual(panel.style.top, "560px");

      panel.offsetHeight = 340;
      notifyResize();
      assert.strictEqual(panel.style.top, "448px");
      assert.strictEqual(panel.style.maxHeight, "calc(100dvh - 24px)");

      panel.offsetHeight = 776;
      notifyResize();
      assert.strictEqual(panel.style.top, "12px");
      assert.strictEqual(panel.style.maxHeight, "calc(100dvh - 24px)");
      resetCalendarModalPosition(modal);
      assert.strictEqual(disconnected, true);
      notifyResize();
      assert.strictEqual(panel.style.top, "");
    } finally {
      global.ResizeObserver = previousObserver;
    }
  });

  it("resets position when no anchor is provided", () => {
    const panel = new FakePanel();
    const modal = buildModal(panel);
    panel.style.position = "fixed";
    panel.style.top = "10px";
    panel.style.left = "10px";
    panel.style.maxHeight = "120px";

    resetCalendarModalPosition(modal);
    assert.strictEqual(panel.style.position, "");
    assert.strictEqual(panel.style.top, "");
    assert.strictEqual(panel.style.left, "");
    assert.strictEqual(panel.style.maxHeight, "");
  });

  it("returns early when modal or panel is missing", () => {
    const modalWithoutPanel = { querySelector: () => null };
    installViewport(220, 160);

    assert.doesNotThrow(() => positionCalendarEventModal(null, { left: 0, right: 0, top: 0 }));
    assert.doesNotThrow(() => positionCalendarEventModal(modalWithoutPanel, { left: 0, right: 0, top: 0 }));

    assert.doesNotThrow(() => resetCalendarModalPosition(modalWithoutPanel));
  });

  it("schedules positioning and falls back to reset without anchor", () => {
    const panel = new FakePanel();
    const modal = buildModal(panel);
    installViewport(300, 200);
    global.requestAnimationFrame = (cb) => cb();

    scheduleCalendarEventModalPosition(modal, {
      getBoundingClientRect: () => ({
        left: 50,
        right: 80,
        top: 30
      })
    });

    assert.strictEqual(panel.style.position, "fixed");

    scheduleCalendarEventModalPosition(modal, null);
    assert.strictEqual(panel.style.position, "");
  });

  it("uses a synchronous fallback when requestAnimationFrame is unavailable", () => {
    const panel = new FakePanel();
    const modal = buildModal(panel);
    installViewport(260, 200);
    global.requestAnimationFrame = undefined;

    scheduleCalendarEventModalPosition(modal, {
      getBoundingClientRect: () => ({
        left: 40,
        right: 80,
        top: 20
      })
    });

    assert.strictEqual(panel.style.position, "fixed");
  });

  after(() => {
    global.window = previousWindow;
    global.document = previousDocument;
    global.requestAnimationFrame = previousRaf;
  });
});
