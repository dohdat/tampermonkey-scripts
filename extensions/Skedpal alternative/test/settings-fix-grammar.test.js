import assert from "node:assert/strict";
import FDBFactory from "fake-indexeddb/lib/FDBFactory.js";
import { describe, it } from "mocha";

const emptyDocument = { getElementById: () => null, querySelector: () => null, querySelectorAll: () => [] };
const originalDocument = globalThis.document;
globalThis.document ??= emptyDocument;
const { getSettings, saveSettings } = await import("../src/data/db.js");
const { DEFAULT_FIX_GRAMMAR_PROMPT, domRefs } = await import("../src/ui/constants.js");
const { initCodexFeatureSettings } = await import("../src/ui/settings-codex-features.js");
const { state } = await import("../src/ui/state/page-state.js");
globalThis.document = originalDocument;

function createControl() {
  const listeners = new Map();
  return {
    listeners,
    dataset: {},
    className: "",
    textContent: "",
    appendChild() {},
    setAttribute() {},
    addEventListener(type, handler) {listeners.set(type, handler);},
    removeEventListener(type, handler) {
      if (listeners.get(type) === handler) {listeners.delete(type);}
    }
  };
}

describe("Fix grammar prompt settings", () => {
  it("opens saved prompts in a dialog and persists edits only after Save", async () => {
    const previous = {
      document: globalThis.document,
      indexedDB: globalThis.indexedDB,
      settings: state.settingsCache,
      input: domRefs.fixGrammarPromptInput,
      dialog: domRefs.fixGrammarPromptDialog,
      edit: domRefs.fixGrammarPromptEditButton
    };
    const edit = createControl();
    edit.className = "settings-list-action";
    const saveButton = createControl();
    const cancel = createControl();
    const status = createControl();
    const input = { value: "" };
    const form = {
      ...createControl(),
      querySelector: () => status
    };
    const dialog = {
      ...createControl(),
      open: false,
      querySelector: (selector) => selector === "form" ? form : saveButton,
      querySelectorAll: () => [cancel],
      showModal() {this.open = true;},
      close() {this.open = false;}
    };
    const customPrompt = "Use sentence case.\nKeep technical abbreviations.";
    let cleanup = () => {};
    let saves = 0;
    let shouldFail = false;
    try {
      globalThis.document = { ...emptyDocument, createElement: createControl };
      globalThis.indexedDB = new FDBFactory();
      domRefs.fixGrammarPromptInput = input;
      domRefs.fixGrammarPromptDialog = dialog;
      domRefs.fixGrammarPromptEditButton = edit;
      await saveSettings({ fixGrammarEnabled: true });
      state.settingsCache = await getSettings();
      assert.strictEqual(state.settingsCache.fixGrammarPrompt, "");
      cleanup = initCodexFeatureSettings(() => {}, async (partial) => {
        state.settingsCache = { ...state.settingsCache, ...partial };
        if (shouldFail) {throw new Error("storage unavailable");}
        await saveSettings(state.settingsCache);
        saves += 1;
      });
      assert.strictEqual(edit.className, "settings-list-action");

      const open = edit.listeners.get("click");
      const submit = () => form.listeners.get("submit")({ preventDefault() {} });
      open();
      assert.strictEqual(dialog.open, true);
      assert.strictEqual(input.value, DEFAULT_FIX_GRAMMAR_PROMPT);
      input.value = "Draft to discard";
      cancel.listeners.get("click")();
      assert.strictEqual(dialog.open, false);
      assert.strictEqual(saves, 0);

      open();
      assert.strictEqual(input.value, DEFAULT_FIX_GRAMMAR_PROMPT);
      input.value = ` ${customPrompt} `;
      await submit();
      assert.strictEqual(dialog.open, false);
      assert.strictEqual((await getSettings()).fixGrammarPrompt, customPrompt);
      assert.strictEqual(state.settingsCache.fixGrammarEnabled, true);

      open();
      assert.strictEqual(input.value, customPrompt);
      input.value = " \n ";
      shouldFail = true;
      const originalWarn = console.warn;
      try {
        console.warn = () => {};
        await submit();
      } finally {
        console.warn = originalWarn;
      }
      assert.strictEqual(dialog.open, true);
      assert.strictEqual(input.value, " \n ");
      assert.match(status.textContent, /Could not save/);
      assert.strictEqual(state.settingsCache.fixGrammarPrompt, customPrompt);

      shouldFail = false;
      await submit();
      assert.strictEqual(dialog.open, false);
      assert.strictEqual((await getSettings()).fixGrammarPrompt, "");
      open();
      assert.strictEqual(input.value, DEFAULT_FIX_GRAMMAR_PROMPT);
      cleanup();
      assert.strictEqual(dialog.open, false);
      assert.strictEqual(edit.listeners.has("click"), false);
      assert.strictEqual(form.listeners.has("submit"), false);
      assert.strictEqual(dialog.listeners.has("cancel"), false);
      assert.strictEqual(saves, 2);
    } finally {
      cleanup();
      globalThis.document = previous.document;
      globalThis.indexedDB = previous.indexedDB;
      state.settingsCache = previous.settings;
      domRefs.fixGrammarPromptInput = previous.input;
      domRefs.fixGrammarPromptDialog = previous.dialog;
      domRefs.fixGrammarPromptEditButton = previous.edit;
    }
  });
});
