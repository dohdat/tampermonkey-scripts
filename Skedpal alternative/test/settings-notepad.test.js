import assert from "assert";
import { describe, it } from "mocha";

global.document = {
  querySelectorAll: () => [],
  getElementById: () => null,
  querySelector: () => null
};

const {
  initNotepadAutoOpenSetting,
  updateNotepadAutoOpenPatternsInputValue
} = await import("../src/ui/settings-notepad.js");

class FakeInput {
  constructor(value = "") {
    this.value = value;
    this.listeners = {};
    this.validityMessage = "";
    this.reportValidityCalls = 0;
  }

  addEventListener(type, handler) {
    this.listeners[type] = handler;
  }

  removeEventListener(type, handler) {
    if (this.listeners[type] === handler) {delete this.listeners[type];}
  }

  setCustomValidity(message) {
    this.validityMessage = message;
  }

  reportValidity() {
    this.reportValidityCalls += 1;
  }
}

describe("Notepad auto-open setting", () => {
  it("hydrates, validates, persists, and cleans up the regex field", () => {
    const input = new FakeInput();
    const saved = [];
    updateNotepadAutoOpenPatternsInputValue(input, {
      notepadAutoOpenUrlPatterns: ["^https://example\\.com/", "^https://example\\.com/"]
    });
    assert.strictEqual(input.value, "^https://example\\.com/");
    const cleanup = initNotepadAutoOpenSetting((partial) => saved.push(partial), input);
    input.value = "^https://example\\.com/\n^https://docs\\.example\\.com/";
    input.listeners.change();
    assert.deepStrictEqual(saved, [{
      notepadAutoOpenUrlPatterns: ["^https://example\\.com/", "^https://docs\\.example\\.com/"]
    }]);
    input.value = "[";
    input.listeners.change();
    assert.strictEqual(saved.length, 1);
    assert.strictEqual(input.validityMessage, "Invalid regular expression: [");
    assert.strictEqual(input.reportValidityCalls, 1);
    cleanup();
    assert.strictEqual(input.listeners.change, undefined);
  });

  it("allows settings pages without the optional field", () => {
    assert.doesNotThrow(() => updateNotepadAutoOpenPatternsInputValue(null));
    assert.doesNotThrow(() => initNotepadAutoOpenSetting(() => {}, null)());
  });
});
