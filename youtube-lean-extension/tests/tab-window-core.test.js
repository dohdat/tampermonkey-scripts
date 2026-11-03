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
  JSON.parse(JSON.stringify(core.buildTabSeparationPlan([
    { id: 12, title: "YouTube" },
    { id: 4, title: "SkedPal - Tasks" },
    { id: 8, title: "Email" },
    { id: 16, title: "SkedPal - TimeMaps" }
  ]))),
  { skedPalTabIds: [4, 16], otherTabIds: [12, 8] }
);
assert.equal(core.buildTabSeparationPlan([{ id: 4, title: "SkedPal - Tasks" }]), null);
assert.equal(core.buildTabSeparationPlan([{ id: 12, title: "YouTube" }]), null);

console.log("tab window core tests passed");
