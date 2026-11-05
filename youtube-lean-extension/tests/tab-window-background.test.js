const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

function createHarness(windows, tabs) {
  const movedTabs = [];
  const updatedTabs = [];
  const updatedWindows = [];
  let commandListener;
  const context = vm.createContext({
    console,
    globalThis: {},
    chrome: {
      commands: {
        onCommand: {
          addListener(listener) {
            commandListener = listener;
          },
          removeListener() {}
        }
      },
      windows: {
        async getAll() {
          return windows;
        },
        async update(windowId, options) {
          updatedWindows.push({ windowId, options });
        }
      },
      tabs: {
        async query() {
          return tabs;
        },
        async move(tabId, options) {
          movedTabs.push({ tabId, options });
        },
        async update(tabId, options) {
          updatedTabs.push({ tabId, options });
        }
      }
    }
  });

  context.importScripts = (...files) => {
    for (const file of files) {
      vm.runInContext(fs.readFileSync(`src/${file}`, "utf8"), context, { filename: file });
    }
  };
  vm.runInContext(fs.readFileSync("src/background.js", "utf8"), context, { filename: "src/background.js" });

  return { movedTabs, updatedTabs, updatedWindows, commandListener };
}

async function run() {
  const separateWindows = createHarness(
    [{ id: 10 }, { id: 20 }],
    [
      { id: 1, windowId: 10, title: "Email", lastAccessed: 5 },
      { id: 2, windowId: 20, title: "SkedPal - Tasks", lastAccessed: 10 },
      { id: 3, windowId: 20, title: "YouTube", lastAccessed: 3 },
      { id: 4, windowId: 30, title: "DevTools", lastAccessed: 1 }
    ]
  );
  assert.equal(typeof separateWindows.commandListener, "function", "the service worker registers the tab focus commands");
  await separateWindows.commandListener("focus-skedpal-tab");
  assert.deepEqual(JSON.parse(JSON.stringify(separateWindows.movedTabs)), [{
    tabId: 1,
    options: { windowId: 20, index: -1 }
  }], "the other Chrome window merges into SkedPal's window");
  assert.deepEqual(JSON.parse(JSON.stringify(separateWindows.updatedWindows)), [{
    windowId: 20,
    options: { focused: true }
  }]);
  assert.deepEqual(JSON.parse(JSON.stringify(separateWindows.updatedTabs)), [{
    tabId: 2,
    options: { active: true }
  }]);

  const combined = createHarness(
    [{ id: 10 }],
    [
      { id: 1, windowId: 10, title: "SkedPal - Tasks", lastAccessed: 10 },
      { id: 2, windowId: 10, title: "Email", lastAccessed: 20 },
      { id: 3, windowId: 10, title: "YouTube", lastAccessed: 5 }
    ]
  );
  await combined.commandListener("focus-other-skedpal-tab");
  assert.deepEqual(JSON.parse(JSON.stringify(combined.movedTabs)), [], "a shared Chrome window remains intact");
  assert.deepEqual(JSON.parse(JSON.stringify(combined.updatedWindows)), [{
    windowId: 10,
    options: { focused: true }
  }]);
  assert.deepEqual(JSON.parse(JSON.stringify(combined.updatedTabs)), [{
    tabId: 2,
    options: { active: true }
  }], "the most recently accessed non-SkedPal tab is restored");

  console.log("tab window background tests passed");
}

run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
