const assert = require("node:assert/strict");
const fs = require("node:fs");

const source = fs.readFileSync("src/content.js", "utf8");

assert.match(source, /function observeMastheadHeight\(masthead\)/);
assert.match(source, /if \(globalThis\.YouTubeLeanCore\.isWatchPath\(window\.location\.pathname\)\) \{\s+return;/);
assert.match(source, /new ResizeObserver\(onMastheadResize\)/);
assert.match(source, /function stopMastheadHeightObserver\(\)/);
assert.match(source, /removeProperty\(globalThis\.YouTubeLeanConstants\.mastheadHeightVariable\)/);

console.log("masthead-height observer tests passed");
