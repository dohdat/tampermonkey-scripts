const assert = require("node:assert/strict");
const fs = require("node:fs");

const html = fs.readFileSync("search.html", "utf8");
const source = fs.readFileSync("src/search.js", "utf8");
const styles = fs.readFileSync("styles/search.css", "utf8");

assert.match(html, /id="youtube-home-refresh"[^>]*data-test-skedpal="youtube-lean-home-refresh"/);
assert.match(html, /youtube-lean-home-status-row[\s\S]*youtube-lean-search-status[\s\S]*youtube-lean-home-refresh/);
assert.match(html, /youtube-lean-home-refresh-icon/);
assert.match(source, /function onHomeRefreshClick\(\) \{\s+if \(resultsRequest\) \{\s+resultsRequest\.abort\(\);\s+\}\s+refreshHomeVideos\(false, true\);/);
assert.match(source, /homeRefreshButton\.addEventListener\("click", onHomeRefreshClick\);/);
assert.match(source, /homeRefreshButton\.removeEventListener\("click", onHomeRefreshClick\);/);
assert.match(source, /Could not refresh your Home videos\. Showing the last loaded videos\./);
assert.match(source, /if \(cachedHome\) \{\s+renderHomeVideos\(cachedHome\.items\);\s+if \(globalThis\.YouTubeLeanHomeCacheCore\.shouldRefreshHomeCache\(cachedHome\)\) \{\s+refreshHomeVideos\(false\);\s+\}\s+return;/);
assert.match(styles, /body\[data-youtube-lean-page="home"\] \.home-refresh \{\s+display: inline-flex;/);
assert.match(styles, /\.home-status-row \{\s+align-items: center;\s+display: flex;/);
assert.match(styles, /\.home-refresh-icon \{\s+height: 17px;/);

console.log("home refresh tests passed");
