const assert = require("node:assert/strict");
const fs = require("node:fs");

const source = fs.readFileSync("src/content.js", "utf8");

assert.doesNotMatch(source, /mastheadResizeObserver/);
assert.doesNotMatch(source, /observeMastheadHeight/);
assert.doesNotMatch(source, /mastheadHeightVariable/);

console.log("native player sizing tests passed");
