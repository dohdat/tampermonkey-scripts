import assert from "assert";
import { describe, it } from "mocha";
import {
  getNotepadAutoOpenUrlPatternError,
  matchesNotepadAutoOpenUrl,
  normalizeNotepadAutoOpenUrlPatterns
} from "../src/core/notepad-auto-open.js";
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
    assert.strictEqual(shouldAutoOpenNotepadForUrl("https://example.com/docs", settings), false);
    assert.strictEqual(
      shouldAutoOpenNotepadForUrl("https://example.com/docs", {
        notepadAutoOpenUrlPatterns: ["example\\.com"]
      }),
      true
    );
  });

  it("opens Notepad next to a tab only after a matching URL update", async () => {
    const openedTabs = [];
    const handler = createNotepadAutoOpenTabUpdatedHandler({
      getSettingsFn: async () => ({ notepadAutoOpenUrlPatterns: ["^https://example\\.com/"] }),
      openNotepadFn: async (tab) => openedTabs.push(tab)
    });
    const tab = { id: 42, windowId: 7 };
    assert.strictEqual(await handler(42, {}, tab), false);
    assert.strictEqual(await handler(42, { url: "https://other.example/" }, tab), false);
    assert.strictEqual(await handler(42, { url: "https://example.com/docs" }, tab), true);
    assert.deepStrictEqual(openedTabs, [tab]);
  });

  it("contains settings and open failures", async () => {
    const handler = createNotepadAutoOpenTabUpdatedHandler({
      getSettingsFn: async () => { throw new Error("settings unavailable"); }
    });
    assert.strictEqual(await handler(1, { url: "https://example.com" }, { id: 1 }), false);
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
