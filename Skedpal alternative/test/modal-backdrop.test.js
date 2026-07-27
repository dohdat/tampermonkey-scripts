import assert from "assert";
import { describe, it } from "mocha";
import {
  initModalBackdropClose,
  isModalBackdropClick
} from "../src/ui/modal-backdrop.js";

function createModal() {
  const listeners = new Map();
  const modal = {
    addEventListener: (type, handler) => {
      listeners.set(type, handler);
    },
    removeEventListener: (type, handler) => {
      if (listeners.get(type) === handler) {
        listeners.delete(type);
      }
    },
    dispatch: (type, event) => listeners.get(type)?.(event),
    getListener: (type) => listeners.get(type)
  };
  return modal;
}

describe("modal backdrop close", () => {
  it("detects direct modal backdrop clicks", () => {
    const modal = {};

    assert.strictEqual(isModalBackdropClick({ target: modal }, modal), true);
    assert.strictEqual(isModalBackdropClick({ target: {} }, modal), false);
    assert.strictEqual(isModalBackdropClick(null, modal), false);
  });

  it("closes only for direct backdrop clicks and cleans up the listener", () => {
    const modal = createModal();
    let closeCalls = 0;
    const cleanup = initModalBackdropClose(modal, () => {
      closeCalls += 1;
    });

    modal.dispatch("click", { target: {} });
    assert.strictEqual(closeCalls, 0);

    modal.dispatch("click", { target: modal });
    assert.strictEqual(closeCalls, 1);

    cleanup();
    assert.strictEqual(modal.getListener("click"), undefined);
  });

  it("returns a no-op cleanup when the modal is missing", () => {
    const cleanup = initModalBackdropClose(null, () => {});

    assert.doesNotThrow(() => cleanup());
  });
});
