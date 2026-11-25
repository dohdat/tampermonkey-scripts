import assert from "node:assert/strict";
import FDBFactory from "fake-indexeddb/lib/FDBFactory.js";
import { describe, it } from "mocha";

const emptyDocument = { getElementById: () => null, querySelector: () => null, querySelectorAll: () => [] };
const originalDocument = globalThis.document;
globalThis.document ??= emptyDocument;
const { getSettings, saveSettings } = await import("../src/data/db.js");
const { DEFAULT_FIX_GRAMMAR_PROMPT, domRefs } = await import("../src/ui/constants.js");
const { initCodexFeatureSettings, updateCodexFeatureToggles } = await import("../src/ui/settings-codex-features.js");
const { state } = await import("../src/ui/state/page-state.js");
globalThis.document = originalDocument;

describe("Fix grammar prompt settings", () => {
  it("hydrates older settings, saves a multiline prompt, and clears the override", async () => {
    const previous = {
      document: globalThis.document,
      indexedDB: globalThis.indexedDB,
      settings: state.settingsCache,
      input: domRefs.fixGrammarPromptInput
    };
    const listeners = new Map();
    const input = {
      value: "",
      addEventListener(type, handler) {listeners.set(type, handler);},
      removeEventListener(type, handler) {
        if (listeners.get(type) === handler) {listeners.delete(type);}
      }
    };
    const customPrompt = "Use sentence case.\nKeep technical abbreviations.";
    let cleanup = () => {};
    let pendingSave;
    let saves = 0;
    try {
      globalThis.document = emptyDocument;
      globalThis.indexedDB = new FDBFactory();
      domRefs.fixGrammarPromptInput = input;
      await saveSettings({ fixGrammarEnabled: true });
      state.settingsCache = await getSettings();
      assert.strictEqual(state.settingsCache.fixGrammarPrompt, "");
      cleanup = initCodexFeatureSettings((partial) => {
        state.settingsCache = { ...state.settingsCache, ...partial };
        pendingSave = saveSettings(state.settingsCache);
        saves += 1;
      });
      assert.strictEqual(input.value, DEFAULT_FIX_GRAMMAR_PROMPT);

      input.value = ` ${customPrompt} `;
      listeners.get("change")();
      await pendingSave;
      state.settingsCache = await getSettings();
      assert.strictEqual(state.settingsCache.fixGrammarPrompt, customPrompt);
      assert.strictEqual(state.settingsCache.fixGrammarEnabled, true);
      input.value = "";
      updateCodexFeatureToggles();
      assert.strictEqual(input.value, customPrompt);

      input.value = " \n ";
      listeners.get("change")();
      await pendingSave;
      assert.strictEqual(input.value, DEFAULT_FIX_GRAMMAR_PROMPT);
      assert.strictEqual((await getSettings()).fixGrammarPrompt, "");
      cleanup();
      assert.strictEqual(listeners.has("change"), false);
      assert.strictEqual(saves, 2);
    } finally {
      cleanup();
      globalThis.document = previous.document;
      globalThis.indexedDB = previous.indexedDB;
      state.settingsCache = previous.settings;
      domRefs.fixGrammarPromptInput = previous.input;
    }
  });
});
