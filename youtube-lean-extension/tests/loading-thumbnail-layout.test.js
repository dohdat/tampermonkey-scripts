const assert = require("node:assert/strict");
const fs = require("node:fs");

const css = fs.readFileSync("styles/search.css", "utf8");

assert.match(css, /\.video-loading-skeleton \{\s+display: grid;\s+gap: 16px;\s+opacity: 0;\s+transform: translateY\(12px\);\s+width: min\(100vw, calc\(\(100dvh - 3\.5rem\) \* 1\.7777778\)\);/);
assert.match(css, /\.video-loading-player \{\s+aspect-ratio: 16 \/ 9;[\s\S]*?transform: none;/);

console.log("loading-thumbnail layout tests passed");
