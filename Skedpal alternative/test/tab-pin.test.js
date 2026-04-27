import assert from "node:assert/strict";
import {
  clearPinCurrentTabParam,
  pinCurrentExtensionTab,
  pinCurrentExtensionTabFromUrl,
  shouldPinCurrentTabFromUrl
} from "../src/ui/tab-pin.js";

function buildWindow(url) {
  return {
    location: { href: url },
    history: {
      replacement: null,
      replaceState(_state, _title, nextUrl) {
        this.replacement = nextUrl;
      }
    }
  };
}

describe("tab pin helper", () => {
  it("detects explicit pin tab URLs", () => {
    assert.equal(shouldPinCurrentTabFromUrl("chrome-extension://abc/pages/index.html?view=tasks&pinTab=1"), true);
    assert.equal(shouldPinCurrentTabFromUrl("chrome-extension://abc/pages/index.html?view=tasks"), false);
    assert.equal(shouldPinCurrentTabFromUrl("not a url"), false);
  });

  it("pins the current extension tab through chrome.tabs", () => {
    const calls = [];
    const chromeApi = {
      runtime: {},
      tabs: {
        getCurrent(callback) {
          callback({ id: 42 });
        },
        update(tabId, updateInfo, callback) {
          calls.push({ tabId, updateInfo });
          callback();
        }
      }
    };

    assert.equal(pinCurrentExtensionTab(chromeApi), true);
    assert.deepEqual(calls, [{ tabId: 42, updateInfo: { pinned: true } }]);
  });

  it("skips tab pinning when chrome tab APIs are unavailable", () => {
    assert.equal(pinCurrentExtensionTab(null), false);
    assert.equal(pinCurrentExtensionTab({}), false);
    assert.equal(pinCurrentExtensionTab({ tabs: {} }), false);
    assert.equal(pinCurrentExtensionTab({ tabs: { getCurrent() {} } }), false);
  });

  it("ignores chrome tab callbacks without a usable current tab", () => {
    const calls = [];
    const chromeApi = {
      runtime: {},
      tabs: {
        getCurrent(callback) {
          callback(null);
        },
        update(tabId, updateInfo) {
          calls.push({ tabId, updateInfo });
        }
      }
    };

    assert.equal(pinCurrentExtensionTab(chromeApi), true);
    assert.deepEqual(calls, []);
  });

  it("ignores chrome tab callbacks with a runtime error", () => {
    const calls = [];
    const chromeApi = {
      runtime: { lastError: { message: "No current tab." } },
      tabs: {
        getCurrent(callback) {
          callback({ id: 42 });
        },
        update(tabId, updateInfo) {
          calls.push({ tabId, updateInfo });
        }
      }
    };

    assert.equal(pinCurrentExtensionTab(chromeApi), true);
    assert.deepEqual(calls, []);
  });

  it("clears the pin query flag after requesting the tab pin", () => {
    const win = buildWindow("chrome-extension://abc/pages/index.html?view=tasks&pinTab=1");
    const calls = [];
    const chromeApi = {
      runtime: {},
      tabs: {
        getCurrent(callback) {
          callback({ id: 7 });
        },
        update(tabId, updateInfo, callback) {
          calls.push({ tabId, updateInfo });
          callback();
        }
      }
    };

    assert.equal(pinCurrentExtensionTabFromUrl(win, chromeApi), true);
    assert.deepEqual(calls, [{ tabId: 7, updateInfo: { pinned: true } }]);
    assert.equal(win.history.replacement, "chrome-extension://abc/pages/index.html?view=tasks");
  });

  it("can clear the pin query flag without tab access", () => {
    const win = buildWindow("chrome-extension://abc/pages/index.html?pinTab=1#details");

    assert.equal(clearPinCurrentTabParam(win), true);
    assert.equal(win.history.replacement, "chrome-extension://abc/pages/index.html#details");
  });

  it("returns false when there is no pin query flag to clear", () => {
    const win = buildWindow("chrome-extension://abc/pages/index.html?view=tasks");

    assert.equal(clearPinCurrentTabParam(win), false);
    assert.equal(win.history.replacement, null);
    assert.equal(pinCurrentExtensionTabFromUrl(win, {}), false);
  });
});
