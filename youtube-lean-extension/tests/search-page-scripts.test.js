const assert = require("node:assert/strict");
const fs = require("node:fs");

const html = fs.readFileSync("search.html", "utf8");
const source = fs.readFileSync("src/search.js", "utf8");
const styles = fs.readFileSync("styles/search.css", "utf8");
const constantsIndex = html.indexOf('src/core/constants.js');
const leanCoreIndex = html.indexOf('src/core/lean-core.js');
const searchIndex = html.indexOf('src/search.js');

assert.ok(constantsIndex >= 0, "search page loads shared constants");
assert.ok(leanCoreIndex > constantsIndex, "search page loads lean core after constants");
assert.ok(searchIndex > leanCoreIndex, "search page loads search UI after its core dependencies");
assert.match(source, /function appendResults\(items\) \{\s+let appendedCount = 0;\s+const fragment = document\.createDocumentFragment\(\);/);
assert.match(source, /fragment\.append\(link\);/);
assert.match(source, /results\.append\(fragment\);/);
assert.match(styles, /\.result \{[\s\S]*?contain-intrinsic-size: auto 172px;[\s\S]*?content-visibility: auto;/);
assert.match(styles, /body\[data-youtube-lean-page="home"\] \.result \{[\s\S]*?contain-intrinsic-size: auto 280px;/);

console.log("search-page script-order tests passed");
