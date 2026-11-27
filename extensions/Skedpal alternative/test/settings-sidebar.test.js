import assert from "assert";
import { afterEach, describe, it } from "mocha";

global.document = {
  getElementById: () => null,
  querySelector: () => null,
  querySelectorAll: () => []
};

const { state } = await import("../src/ui/state/page-state.js");
const {
  initSidebarAlwaysOpenSetting,
  updateSidebarAlwaysOpenToggle
} = await import("../src/ui/settings-sidebar.js");

class FakeCheckbox {
  constructor() {
    this.checked = false;
    this.listeners = {};
  }

  addEventListener(type, handler) {
    this.listeners[type] = handler;
  }

  removeEventListener(type, handler) {
    if (this.listeners[type] === handler) {
      delete this.listeners[type];
    }
  }
}

describe("side panel settings", () => {
  const originalSettings = state.settingsCache;

  afterEach(() => {
    state.settingsCache = originalSettings;
  });

  it("syncs and persists the always-open preference", () => {
    const checkbox = new FakeCheckbox();
    const saved = [];
    state.settingsCache = { sidebarAlwaysOpen: true };

    updateSidebarAlwaysOpenToggle(checkbox);
    assert.strictEqual(checkbox.checked, true);

    const cleanup = initSidebarAlwaysOpenSetting((partial) => saved.push(partial), checkbox);
    checkbox.checked = false;
    checkbox.listeners.change();

    assert.deepStrictEqual(saved, [{ sidebarAlwaysOpen: false }]);
    cleanup();
    assert.strictEqual(checkbox.listeners.change, undefined);
  });

  it("handles a missing settings checkbox", () => {
    assert.doesNotThrow(() => updateSidebarAlwaysOpenToggle(null));
    const cleanup = initSidebarAlwaysOpenSetting(() => {}, null);
    assert.doesNotThrow(() => cleanup());
  });
});
