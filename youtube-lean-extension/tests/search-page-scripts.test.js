const assert = require("node:assert/strict");
const fs = require("node:fs");

const html = fs.readFileSync("search.html", "utf8");
const constantsIndex = html.indexOf('src/core/constants.js');
const leanCoreIndex = html.indexOf('src/core/lean-core.js');
const searchIndex = html.indexOf('src/search.js');

assert.ok(constantsIndex >= 0, "search page loads shared constants");
assert.ok(leanCoreIndex > constantsIndex, "search page loads lean core after constants");
assert.ok(searchIndex > leanCoreIndex, "search page loads search UI after its core dependencies");

console.log("search-page script-order tests passed");
