import assert from "assert";
import { beforeEach, describe, it } from "mocha";

describe("modal keyboard", () => {
  let initModalKeyboardShortcuts = null;
  let triggerModalFormSubmit = null;
  let documentListeners = null;

  beforeEach(async () => {
    documentListeners = {};
    global.document = {
      addEventListener: (type, handler) => {
        documentListeners[type] = handler;
      },
      removeEventListener: (type, handler) => {
        if (documentListeners[type] === handler) {
          delete documentListeners[type];
        }
      }
    };
    ({ initModalKeyboardShortcuts, triggerModalFormSubmit } = await import("../src/ui/modal-keyboard.js"));
  });

  it("closes the open modal on Escape", () => {
    let closed = 0;
    const cleanup = initModalKeyboardShortcuts([
      {
        getModal: () => ({
          classList: { contains: () => false }
        }),
        onClose: () => {
          closed += 1;
        }
      }
    ]);

    documentListeners.keydown({
      key: "Escape",
      preventDefault: () => {},
      stopPropagation: () => {}
    });

    assert.strictEqual(closed, 1);
    cleanup();
    assert.strictEqual(documentListeners.keydown, undefined);
  });

  it("uses the last open modal config as the active top modal", () => {
    const closed = [];
    initModalKeyboardShortcuts([
      {
        getModal: () => ({
          classList: { contains: () => false }
        }),
        onClose: () => {
          closed.push("task");
        }
      },
      {
        getModal: () => ({
          classList: { contains: () => false }
        }),
        onClose: () => {
          closed.push("repeat");
        }
      }
    ]);

    documentListeners.keydown({
      key: "Escape",
      preventDefault: () => {},
      stopPropagation: () => {}
    });

    assert.deepStrictEqual(closed, ["repeat"]);
  });

  it("ignores plain character shortcuts while typing into inputs", () => {
    let triggered = 0;
    initModalKeyboardShortcuts([
      {
        getModal: () => ({
          classList: { contains: () => false }
        }),
        onClose: () => {},
        shortcuts: [
          {
            key: "e",
            run: () => {
              triggered += 1;
            }
          }
        ]
      }
    ]);

    documentListeners.keydown({
      key: "e",
      target: { tagName: "INPUT" },
      preventDefault: () => {},
      stopPropagation: () => {}
    });

    assert.strictEqual(triggered, 0);
  });

  it("allows Escape to close only the visible dialog regardless of shortcut registration order", () => {
    const closed = [];
    const modal = (suspended) => ({
      classList: { contains: () => false },
      hasAttribute: (name) => name === "data-skedpal-modal-suspended" && suspended
    });
    initModalKeyboardShortcuts([
      { getModal: () => modal(false), onClose: () => closed.push("override") },
      { getModal: () => modal(true), onClose: () => closed.push("task") }
    ]);
    documentListeners.keydown({ key: "Escape" });
    assert.deepStrictEqual(closed, ["override"]);
  });

  it("supports command-enter shortcuts from inputs", () => {
    let submitted = 0;
    initModalKeyboardShortcuts([
      {
        getModal: () => ({
          classList: { contains: () => false }
        }),
        onClose: () => {},
        shortcuts: [
          {
            key: "Enter",
            commandKey: true,
            allowInInput: true,
            run: () => {
              submitted += 1;
            }
          }
        ]
      }
    ]);

    documentListeners.keydown({
      key: "Enter",
      ctrlKey: true,
      metaKey: false,
      altKey: false,
      shiftKey: false,
      target: { tagName: "TEXTAREA" },
      preventDefault: () => {},
      stopPropagation: () => {}
    });

    assert.strictEqual(submitted, 1);
  });

  it("ignores handled events and closed modals", () => {
    let triggered = 0;
    initModalKeyboardShortcuts([
      {
        getModal: () => ({
          classList: { contains: () => true }
        }),
        onClose: () => {
          triggered += 1;
        },
        shortcuts: [
          {
            key: "e",
            run: () => {
              triggered += 10;
            }
          }
        ]
      }
    ]);

    documentListeners.keydown({
      key: "Escape",
      defaultPrevented: true,
      preventDefault: () => {},
      stopPropagation: () => {}
    });
    documentListeners.keydown({
      key: "e",
      defaultPrevented: false,
      target: { tagName: "DIV" },
      preventDefault: () => {},
      stopPropagation: () => {}
    });

    assert.strictEqual(triggered, 0);
  });

  it("matches editable content and exact modifier states", () => {
    let triggered = 0;
    initModalKeyboardShortcuts([
      {
        getModal: () => ({
          classList: { contains: () => false }
        }),
        onClose: () => {},
        shortcuts: [
          {
            key: "K",
            altKey: true,
            shiftKey: true,
            allowInInput: true,
            run: () => {
              triggered += 1;
            }
          }
        ]
      }
    ]);

    documentListeners.keydown({
      key: "k",
      altKey: true,
      shiftKey: false,
      ctrlKey: false,
      metaKey: false,
      target: { isContentEditable: true },
      preventDefault: () => {},
      stopPropagation: () => {}
    });
    documentListeners.keydown({
      key: "K",
      altKey: true,
      shiftKey: true,
      ctrlKey: false,
      metaKey: false,
      target: { isContentEditable: true },
      preventDefault: () => {},
      stopPropagation: () => {}
    });

    assert.strictEqual(triggered, 1);
  });

  it("returns a no-op cleanup when document listeners are unavailable", () => {
    global.document = undefined;
    const cleanup = initModalKeyboardShortcuts([
      {
        getModal: () => null,
        onClose: () => {}
      }
    ]);

    assert.doesNotThrow(() => cleanup());
  });

  it("submits forms through requestSubmit before using fallbacks", () => {
    let requestSubmitCalls = 0;
    let fallbackClicks = 0;
    let dispatchCalls = 0;
    const form = {
      requestSubmit: () => {
        requestSubmitCalls += 1;
      },
      dispatchEvent: () => {
        dispatchCalls += 1;
      }
    };
    const fallbackButton = {
      disabled: false,
      click: () => {
        fallbackClicks += 1;
      }
    };

    triggerModalFormSubmit(form, fallbackButton);

    assert.strictEqual(requestSubmitCalls, 1);
    assert.strictEqual(fallbackClicks, 0);
    assert.strictEqual(dispatchCalls, 0);
  });

  it("falls back to button click and synthetic submit dispatch", () => {
    let fallbackClicks = 0;
    let dispatchCalls = 0;
    const form = {
      dispatchEvent: (event) => {
        dispatchCalls += 1;
        assert.strictEqual(event.type, "submit");
        return true;
      }
    };
    const fallbackButton = {
      disabled: false,
      click: () => {
        fallbackClicks += 1;
      }
    };

    triggerModalFormSubmit(null, fallbackButton);
    triggerModalFormSubmit(form, { disabled: true, click: () => {
      fallbackClicks += 10;
    } });

    assert.strictEqual(fallbackClicks, 1);
    assert.strictEqual(dispatchCalls, 1);
  });
});
