const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

function createHarness(windows, tabs) {
  const createdWindows = [];
  const movedTabs = [];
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
        async create(options) {
          createdWindows.push(options);
          return { id: 100 + createdWindows.length };
        }
      },
      tabs: {
        async query() {
          return tabs;
        },
        async move(tabId, options) {
          movedTabs.push({ tabId, options });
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

  return { createdWindows, movedTabs, commandListener };
}

async function run() {
  const separated = createHarness(
    [{ id: 10 }, { id: 20 }],
    [
      { id: 1, windowId: 10, title: "Email" },
      { id: 2, windowId: 20, title: "SkedPal - Tasks" },
      { id: 3, windowId: 20, title: "YouTube" },
      { id: 4, windowId: 30, title: "DevTools" }
    ]
  );
  assert.equal(typeof separated.commandListener, "function", "the service worker registers the tab separation command");
  await separated.commandListener("separate-skedpal-tabs");
  assert.deepEqual(JSON.parse(JSON.stringify(separated.createdWindows)), [], "already-separated windows are reused");
  assert.deepEqual(JSON.parse(JSON.stringify(separated.movedTabs)), [{
    tabId: 3,
    options: { windowId: 10, index: -1 }
  }]);

  const combined = createHarness(
    [{ id: 10 }],
    [
      { id: 1, windowId: 10, title: "SkedPal - Tasks" },
      { id: 2, windowId: 10, title: "Email" },
      { id: 3, windowId: 10, title: "YouTube" }
    ]
  );
  await combined.commandListener("separate-skedpal-tabs");
  assert.deepEqual(JSON.parse(JSON.stringify(combined.createdWindows)), [{ tabId: 2, focused: false }]);
  assert.deepEqual(JSON.parse(JSON.stringify(combined.movedTabs)), [{
    tabId: 3,
    options: { windowId: 101, index: -1 }
  }]);

  console.log("tab window background tests passed");
}

run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
