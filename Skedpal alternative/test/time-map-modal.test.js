import assert from "assert";
import { beforeEach, describe, it } from "mocha";

describe("time map modal", () => {
  let initTimeMapModalInteractions = null;
  let showTimeMapModal = null;
  let hideTimeMapModal = null;
  let documentListeners = null;

  function createClassList(initial = []) {
    const values = new Set(initial);
    return {
      add: (...names) => names.forEach((name) => values.add(name)),
      remove: (...names) => names.forEach((name) => values.delete(name)),
      contains: (name) => values.has(name)
    };
  }

  function createModal() {
    const listeners = new Map();
    const modal = {
      classList: createClassList(["hidden"]),
      attributes: {},
      addEventListener: (type, handler) => {
        listeners.set(type, handler);
      },
      removeEventListener: (type, handler) => {
        if (listeners.get(type) === handler) {
          listeners.delete(type);
        }
      },
      setAttribute: (name, value) => {
        modal.attributes[name] = value;
      },
      dispatch: (type, event) => listeners.get(type)?.(event),
      getListener: (type) => listeners.get(type)
    };
    return modal;
  }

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
      },
      body: {
        classList: createClassList()
      }
    };
    ({ initTimeMapModalInteractions, showTimeMapModal, hideTimeMapModal } = await import("../src/ui/time-map-modal.js"));
  });

  it("shows and hides the modal with the shared body state", () => {
    const modal = createModal();
    const panel = {
      classList: createClassList(["hidden"])
    };

    showTimeMapModal(modal, panel);
    assert.strictEqual(modal.classList.contains("hidden"), false);
    assert.strictEqual(panel.classList.contains("hidden"), false);
    assert.strictEqual(global.document.body.classList.contains("modal-open"), true);

    hideTimeMapModal(modal, panel);
    assert.strictEqual(modal.classList.contains("hidden"), true);
    assert.strictEqual(panel.classList.contains("hidden"), true);
    assert.strictEqual(global.document.body.classList.contains("modal-open"), false);
  });

  it("ignores overlay clicks while retaining keyboard dismissal", () => {
    const modal = createModal();
    modal.classList.remove("hidden");
    let dismissCalls = 0;
    let primaryCalls = 0;
    const cleanup = initTimeMapModalInteractions({
      getModal: () => modal,
      onDismiss: () => {
        dismissCalls += 1;
      },
      onPrimaryAction: () => {
        primaryCalls += 1;
      }
    });

    modal.dispatch("click", { target: {} });
    assert.strictEqual(dismissCalls, 0);

    modal.dispatch("click", { target: modal });
    assert.strictEqual(dismissCalls, 0);

    documentListeners.keydown({
      key: "Escape",
      preventDefault: () => {},
      stopPropagation: () => {}
    });
    documentListeners.keydown({
      key: "Enter",
      ctrlKey: true,
      metaKey: false,
      altKey: false,
      shiftKey: false,
      target: { tagName: "INPUT" },
      preventDefault: () => {},
      stopPropagation: () => {}
    });

    assert.strictEqual(dismissCalls, 1);
    assert.strictEqual(primaryCalls, 1);

    cleanup();
    assert.strictEqual(modal.getListener("click"), undefined);
    assert.strictEqual(documentListeners.keydown, undefined);
  });

  it("handles missing modal listeners and no-document environments", () => {
    const cleanupWithoutModal = initTimeMapModalInteractions({
      getModal: () => null,
      onDismiss: () => {},
      onPrimaryAction: null
    });
    assert.doesNotThrow(() => cleanupWithoutModal());

    global.document = undefined;
    const cleanupWithoutDocument = initTimeMapModalInteractions({
      getModal: () => null,
      onDismiss: () => {}
    });
    assert.doesNotThrow(() => cleanupWithoutDocument());
  });
});
