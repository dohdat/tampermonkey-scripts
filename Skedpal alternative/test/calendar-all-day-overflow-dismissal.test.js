import assert from "assert";
import { describe, it } from "mocha";
import { setupAllDayOverflowDismissal } from "../src/ui/calendar-all-day-overflow-dismissal.js";

function buildOverflow(open = true) {
  return {
    open,
    contains(target) {
      return target === this.insideTarget;
    },
    insideTarget: {}
  };
}

describe("calendar all-day overflow dismissal", () => {
  it("closes open all-day overflow popovers when a pointer lands outside", () => {
    let listener = null;
    const documentRef = {
      addEventListener(type, handler, capture) {
        assert.strictEqual(type, "pointerdown");
        assert.strictEqual(capture, true);
        listener = handler;
      },
      removeEventListener() {}
    };
    const overflow = buildOverflow();
    const calendarGrid = {
      querySelectorAll() {
        return [overflow];
      }
    };

    setupAllDayOverflowDismissal(calendarGrid, documentRef);
    listener({ target: {} });

    assert.strictEqual(overflow.open, false);
  });

  it("keeps an all-day overflow popover open when a pointer lands inside it", () => {
    let listener = null;
    const documentRef = {
      addEventListener(type, handler) {
        assert.strictEqual(type, "pointerdown");
        listener = handler;
      },
      removeEventListener() {}
    };
    const overflow = buildOverflow();
    const calendarGrid = {
      querySelectorAll() {
        return [overflow];
      }
    };

    setupAllDayOverflowDismissal(calendarGrid, documentRef);
    listener({ target: overflow.insideTarget });

    assert.strictEqual(overflow.open, true);
  });

  it("removes the document listener during calendar cleanup", () => {
    let removedHandler = null;
    const documentRef = {
      addEventListener() {},
      removeEventListener(type, handler, capture) {
        assert.strictEqual(type, "pointerdown");
        assert.strictEqual(capture, true);
        removedHandler = handler;
      }
    };
    const cleanup = setupAllDayOverflowDismissal({ querySelectorAll: () => [] }, documentRef);

    cleanup();

    assert.strictEqual(typeof removedHandler, "function");
  });
});
