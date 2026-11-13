const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

function createHarness(windows, tabs) {
  const movedTabs = [];
  const removedTabs = [];
  const updatedTabs = [];
  const updatedWindows = [];
  const createdWindows = [];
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
        },
        async create(options) {
          createdWindows.push(options);
          return { id: 40 };
        }
      },
      tabs: {
        async query() {
          return tabs;
        },
        async move(tabId, options) {
          movedTabs.push({ tabId, options });
        },
        async remove(tabIds) {
          removedTabs.push(tabIds);
          const ids = new Set(Array.isArray(tabIds) ? tabIds : [tabIds]);
          for (let index = tabs.length - 1; index >= 0; index -= 1) {
            if (ids.has(tabs[index].id)) tabs.splice(index, 1);
          }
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

  return { movedTabs, removedTabs, updatedTabs, updatedWindows, createdWindows, commandListener };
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

  const multiMonitor = createHarness(
    [{ id: 10 }, { id: 20 }],
    [
      { id: 1, windowId: 10, title: "Email", lastAccessed: 5 },
      { id: 2, windowId: 20, title: "SkedPal - Tasks", lastAccessed: 10 },
      { id: 3, windowId: 20, title: "YouTube", lastAccessed: 3 }
    ]
  );
  await multiMonitor.commandListener("focus-skedpal-window");
  assert.deepEqual(JSON.parse(JSON.stringify(multiMonitor.movedTabs)), [{
    tabId: 3,
    options: { windowId: 10, index: -1 }
  }], "multi-monitor focus keeps non-SkedPal tabs out of SkedPal's window");
  assert.deepEqual(JSON.parse(JSON.stringify(multiMonitor.createdWindows)), []);
  assert.deepEqual(JSON.parse(JSON.stringify(multiMonitor.updatedWindows)), [{
    windowId: 20,
    options: { focused: true }
  }]);
  assert.deepEqual(JSON.parse(JSON.stringify(multiMonitor.updatedTabs)), [{
    tabId: 2,
    options: { active: true }
  }]);

  const combinedMultiMonitor = createHarness(
    [{ id: 10 }],
    [
      { id: 1, windowId: 10, title: "SkedPal - Tasks", lastAccessed: 10 },
      { id: 2, windowId: 10, title: "Email", lastAccessed: 20 }
    ]
  );
  await combinedMultiMonitor.commandListener("focus-other-skedpal-window");
  assert.deepEqual(JSON.parse(JSON.stringify(combinedMultiMonitor.createdWindows)), [{
    tabId: 2,
    focused: false
  }], "a shared Chrome window is split when multiple monitors are available");
  assert.deepEqual(JSON.parse(JSON.stringify(combinedMultiMonitor.movedTabs)), []);
  assert.deepEqual(JSON.parse(JSON.stringify(combinedMultiMonitor.updatedWindows)), [{
    windowId: 40,
    options: { focused: true }
  }]);
  assert.deepEqual(JSON.parse(JSON.stringify(combinedMultiMonitor.updatedTabs)), [{
    tabId: 2,
    options: { active: true }
  }]);

  const duplicateSkedPalPages = createHarness(
    [{ id: 10 }, { id: 20 }],
    [
      { id: 1, windowId: 10, title: "Email", lastAccessed: 5 },
      { id: 2, windowId: 20, title: "SkedPal - Tasks", lastAccessed: 10 },
      { id: 3, windowId: 10, title: "SkedPal - Calendar", lastAccessed: 30 }
    ]
  );
  await duplicateSkedPalPages.commandListener("focus-skedpal-window");
  assert.deepEqual(JSON.parse(JSON.stringify(duplicateSkedPalPages.removedTabs)), [[2]], "F6 removes older duplicate SkedPal pages");
  assert.deepEqual(JSON.parse(JSON.stringify(duplicateSkedPalPages.updatedTabs)), [{
    tabId: 3,
    options: { active: true }
  }], "F6 focuses the retained SkedPal page");

  console.log("tab window background tests passed");
}

run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
