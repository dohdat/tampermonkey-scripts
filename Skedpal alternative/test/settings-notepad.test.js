import assert from "assert";
import { describe, it } from "mocha";

global.document = {
  querySelectorAll: () => [],
  getElementById: () => null,
  querySelector: () => null
};

const {
  initNotepadAutoOpenSetting,
  updateNotepadAutoOpenPageUrlInputValue,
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
  it("hydrates, validates, persists, and cleans up Notepad auto-open fields", () => {
    const input = new FakeInput();
    const pageUrlInput = new FakeInput();
    const saved = [];
    updateNotepadAutoOpenPatternsInputValue(input, {
      notepadAutoOpenUrlPatterns: ["^https://example\\.com/", "^https://example\\.com/"]
    });
    assert.strictEqual(input.value, "^https://example\\.com/");
    updateNotepadAutoOpenPageUrlInputValue(pageUrlInput, {
      notepadAutoOpenPageUrl: "https://notepad.is/"
    });
    assert.strictEqual(pageUrlInput.value, "https://notepad.is/");
    const cleanup = initNotepadAutoOpenSetting(
      (partial) => saved.push(partial),
      input,
      pageUrlInput
    );
    input.value = "^https://example\\.com/\n^https://docs\\.example\\.com/";
    input.listeners.change();
    assert.deepStrictEqual(saved, [{
      notepadAutoOpenUrlPatterns: ["^https://example\\.com/", "^https://docs\\.example\\.com/"]
    }]);
    pageUrlInput.value = "https://notepad.is/";
    pageUrlInput.listeners.change();
    assert.deepStrictEqual(saved[1], {
      notepadAutoOpenPageUrl: "https://notepad.is/"
    });
    pageUrlInput.value = "ftp://notepad.is/";
    pageUrlInput.listeners.change();
    assert.strictEqual(saved.length, 2);
    assert.strictEqual(pageUrlInput.validityMessage, "Use an HTTP or HTTPS Notepad page URL.");
    assert.strictEqual(pageUrlInput.reportValidityCalls, 1);
    input.value = "[";
    input.listeners.change();
    assert.strictEqual(saved.length, 2);
    assert.strictEqual(input.validityMessage, "Invalid regular expression: [");
    assert.strictEqual(input.reportValidityCalls, 1);
    cleanup();
    assert.strictEqual(input.listeners.change, undefined);
    assert.strictEqual(pageUrlInput.listeners.change, undefined);
  });

  it("allows settings pages without the optional field", () => {
    assert.doesNotThrow(() => updateNotepadAutoOpenPatternsInputValue(null));
    assert.doesNotThrow(() => updateNotepadAutoOpenPageUrlInputValue(null));
    assert.doesNotThrow(() => initNotepadAutoOpenSetting(() => {}, null)());
  });
});
