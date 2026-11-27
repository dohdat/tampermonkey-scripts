const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const context = vm.createContext({ globalThis: {} });
for (const file of ["src/core/constants.js", "src/core/tab-window-core.js"]) {
  vm.runInContext(fs.readFileSync(file, "utf8"), context, { filename: file });
}

const core = context.globalThis.YouTubeLeanTabWindowCore;
assert.equal(core.isSkedPalTab({ title: "SkedPal - Tasks" }), true);
assert.equal(core.isSkedPalTab({ title: "YouTube" }), false);
assert.equal(core.isSkedPalTab({}), false);
assert.deepEqual(
  JSON.parse(JSON.stringify(core.buildSkedPalTabDeduplicationPlan([
    { id: 4, windowId: 20, title: "SkedPal - Tasks", lastAccessed: 30 },
    { id: 16, windowId: 30, title: "SkedPal - TimeMaps", lastAccessed: 20 },
    { id: 18, windowId: 30, title: "Calendar", lastAccessed: 5 }
  ]))),
  {
    skedPalTabId: 4,
    duplicateSkedPalTabIds: [16]
  },
  "the most recently accessed SkedPal page is retained"
);
assert.equal(core.buildSkedPalTabDeduplicationPlan([{ id: 18, windowId: 30, title: "Calendar" }]), null);
assert.deepEqual(
  JSON.parse(JSON.stringify(core.buildSkedPalTabMergePlan([
    { id: 12, windowId: 10, title: "YouTube", lastAccessed: 10 },
    { id: 4, windowId: 20, title: "SkedPal - Tasks", lastAccessed: 30 },
    { id: 8, windowId: 10, title: "Email", lastAccessed: 40 },
    { id: 16, windowId: 30, title: "SkedPal - TimeMaps", lastAccessed: 20 },
    { id: 18, windowId: 30, title: "Calendar", lastAccessed: 5 },
    { id: 22, windowId: 50, title: "Unrelated Chrome", lastAccessed: 50 }
  ]))),
  {
    skedPalTabId: 4,
    otherTabId: 22,
    targetWindowId: 20,
    tabIdsToMove: [12, 8, 16, 18, 22]
  },
  "all normal Chrome tabs merge into the selected SkedPal window"
);
assert.deepEqual(
  JSON.parse(JSON.stringify(core.buildSkedPalTabSeparationPlan([
    { id: 12, windowId: 10, title: "YouTube", lastAccessed: 10 },
    { id: 4, windowId: 20, title: "SkedPal - Tasks", lastAccessed: 30 },
    { id: 8, windowId: 10, title: "Email", lastAccessed: 40 },
    { id: 16, windowId: 30, title: "SkedPal - TimeMaps", lastAccessed: 20 },
    { id: 18, windowId: 30, title: "Calendar", lastAccessed: 5 },
    { id: 22, windowId: 50, title: "Unrelated Chrome", lastAccessed: 50 }
  ]))),
  {
    skedPalTabId: 4,
    otherTabId: 22,
    skedPalWindowId: 20,
    otherWindowId: 50,
    skedPalTabs: [
      { id: 4, windowId: 20, title: "SkedPal - Tasks", lastAccessed: 30 },
      { id: 16, windowId: 30, title: "SkedPal - TimeMaps", lastAccessed: 20 }
    ],
    otherTabs: [
      { id: 12, windowId: 10, title: "YouTube", lastAccessed: 10 },
      { id: 8, windowId: 10, title: "Email", lastAccessed: 40 },
      { id: 18, windowId: 30, title: "Calendar", lastAccessed: 5 },
      { id: 22, windowId: 50, title: "Unrelated Chrome", lastAccessed: 50 }
    ]
  },
  "SkedPal and other tabs retain separate destination windows"
);
assert.equal(
  core.buildSkedPalTabSeparationPlan([{ id: 4, windowId: 20, title: "SkedPal - Tasks" }]),
  null
);
assert.equal(
  core.buildSkedPalTabMergePlan([{ id: 4, windowId: 20, title: "SkedPal - Tasks" }]),
  null
);
assert.equal(
  core.buildSkedPalTabMergePlan([{ id: 12, windowId: 10, title: "YouTube" }]), null);

console.log("tab window core tests passed");
