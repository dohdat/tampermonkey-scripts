import assert from "assert";
import { describe, it } from "mocha";
import { initModalBackdropClose } from "../src/ui/modal-backdrop.js";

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
  it("does not register a backdrop-dismiss listener", () => {
    const modal = createModal();
    let closeCalls = 0;
    const cleanup = initModalBackdropClose(modal, () => {
      closeCalls += 1;
    });

    modal.dispatch("click", { target: modal });
    assert.strictEqual(closeCalls, 0);

    cleanup();
    assert.strictEqual(modal.getListener("click"), undefined);
  });

  it("returns a no-op cleanup when the modal is missing", () => {
    const cleanup = initModalBackdropClose(null, () => {});

    assert.doesNotThrow(() => cleanup());
  });
});
