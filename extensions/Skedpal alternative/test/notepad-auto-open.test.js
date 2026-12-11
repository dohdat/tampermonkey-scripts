import assert from "assert";
import { describe, it } from "mocha";
import {
  getNotepadAutoOpenPageUrl,
  getNotepadAutoOpenPageUrlError,
  getNotepadAutoOpenUrlPatternError,
  matchesNotepadAutoOpenUrl,
  normalizeNotepadAutoOpenPageUrl,
  normalizeNotepadAutoOpenUrlPatterns
} from "../src/core/notepad-auto-open.js";
import { ONLINE_NOTEPAD_URL } from "../src/constants.js";
import {
  createNotepadAutoOpenTabUpdatedHandler,
  registerNotepadAutoOpenTabUpdated,
  shouldAutoOpenNotepadForUrl
} from "../src/background/notepad-auto-open.js";

describe("Notepad auto-open", () => {
  it("normalizes and matches URL regular expressions while ignoring invalid entries", () => {
    assert.deepStrictEqual(
      normalizeNotepadAutoOpenUrlPatterns(" ^https://example\\.com/\n\n^https://example\\.com/ "),
      ["^https://example\\.com/"]
    );
    assert.strictEqual(
      matchesNotepadAutoOpenUrl("https://example.com/docs", ["[", "example\\.com"]),
      true
    );
    assert.strictEqual(matchesNotepadAutoOpenUrl("", ["example\\.com"]), false);
    assert.strictEqual(getNotepadAutoOpenUrlPatternError("["), "Invalid regular expression: [");
    assert.strictEqual(getNotepadAutoOpenUrlPatternError("example\\.com"), "");
  });

  it("does not match the Notepad tab itself", () => {
    const settings = { notepadAutoOpenUrlPatterns: ["onlinenotepad"] };
    assert.strictEqual(shouldAutoOpenNotepadForUrl("https://onlinenotepad.org/notepad", settings), false);
    assert.strictEqual(shouldAutoOpenNotepadForUrl("https://onlinenotepad.org/notepad?note=project-plan", settings), false);
    assert.strictEqual(shouldAutoOpenNotepadForUrl("https://example.com/docs", settings), false);
    assert.strictEqual(
      shouldAutoOpenNotepadForUrl("https://example.com/docs", {
        notepadAutoOpenUrlPatterns: ["example\\.com"]
      }),
      true
    );
    assert.strictEqual(
      shouldAutoOpenNotepadForUrl("https://notepad.is/", {
        notepadAutoOpenPageUrl: "https://notepad.is/",
        notepadAutoOpenUrlPatterns: ["notepad\\.is"]
      }),
      false
    );
  });

  it("uses a selected Notepad page and falls back safely", () => {
    const selectedPageUrl = "https://notepad.is/";
    assert.strictEqual(normalizeNotepadAutoOpenPageUrl("  "), ONLINE_NOTEPAD_URL);
    assert.strictEqual(getNotepadAutoOpenPageUrlError(selectedPageUrl), "");
    assert.strictEqual(
      getNotepadAutoOpenPageUrl({ notepadAutoOpenPageUrl: selectedPageUrl }),
      selectedPageUrl
    );
    assert.strictEqual(getNotepadAutoOpenPageUrlError("ftp://notepad.is/"), "Use an HTTP or HTTPS Notepad page URL.");
    assert.strictEqual(
      getNotepadAutoOpenPageUrl({ notepadAutoOpenPageUrl: "ftp://notepad.is/" }),
      ONLINE_NOTEPAD_URL
    );
  });

  it("opens Notepad next to a tab only after a matching URL update", async () => {
    const openedTabs = [];
    const handler = createNotepadAutoOpenTabUpdatedHandler({
      getSettingsFn: async () => ({
        notepadAutoOpenPageUrl: "https://notepad.is/",
        notepadAutoOpenUrlPatterns: ["^https://example\\.com/"]
      }),
      openNotepadFn: async (tab, pageUrl) => openedTabs.push({ tab, pageUrl })
    });
    const tab = { id: 42, windowId: 7 };
    assert.strictEqual(await handler(42, {}, tab), false);
    assert.strictEqual(await handler(42, { url: "https://other.example/" }, tab), false);
    assert.strictEqual(await handler(42, { url: "https://example.com/docs" }, tab), true);
    assert.deepStrictEqual(openedTabs, [{
      tab,
      pageUrl: "https://notepad.is/"
    }]);
  });

  it("logs a settings failure and skips opening Notepad", async () => {
    const settingsError = new Error("settings unavailable");
    const handler = createNotepadAutoOpenTabUpdatedHandler({
      getSettingsFn: async () => { throw settingsError; }
    });
    const warnings = [];
    const originalWarn = console.warn;
    console.warn = (...args) => { warnings.push(args); };
    try {
      assert.strictEqual(await handler(1, { url: "https://example.com" }, { id: 1 }), false);
    } finally {
      console.warn = originalWarn;
    }
    assert.deepStrictEqual(warnings, [["Failed to auto-open Online Notepad.", settingsError]]);
  });

  it("registers a removable tab update listener", () => {
    let listener = null;
    const tabsApi = {
      onUpdated: {
        addListener: (value) => { listener = value; },
        removeListener: (value) => {
          if (listener === value) {listener = null;}
        }
      }
    };
    const handler = () => {};
    const cleanup = registerNotepadAutoOpenTabUpdated({ tabsApi, handler });
    assert.strictEqual(listener, handler);
    cleanup();
    assert.strictEqual(listener, null);
    assert.doesNotThrow(() => registerNotepadAutoOpenTabUpdated({ tabsApi: null }));
  });
});
