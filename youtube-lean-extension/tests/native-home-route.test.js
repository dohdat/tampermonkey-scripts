const assert = require("node:assert/strict");
const fs = require("node:fs");

const source = fs.readFileSync("src/content.js", "utf8");

assert.match(source, /if \(globalThis\.YouTubeLeanCore\.isHomePath\(pathname\)\) \{[\s\S]*?scheduleShortsCleanups\(\);\s+return;/);
assert.doesNotMatch(source, /isHomePath\(pathname\)[\s\S]{0,350}window\.location\.replace\(localSearchPageUrl\)/);
assert.doesNotMatch(source, /function onTopbarLogoClick\(/);
assert.match(source, /document\.documentElement\.setAttribute\("data-youtube-lean-watch", "false"\);/);
assert.doesNotMatch(source, /youtube-lean-header-search/);
assert.doesNotMatch(source, /function setupLeanHeader\(/);

console.log("native Home route tests passed");
