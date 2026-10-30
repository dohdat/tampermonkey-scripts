const assert = require("node:assert/strict");
const fs = require("node:fs");

const source = fs.readFileSync("src/content.js", "utf8");

assert.match(source, /let adSkipPlayerObserver = null;/);
assert.match(source, /function onAdPlayerRootMutations\(\) \{\s+setupAdSkipObserver\(\);\s+\}/);
assert.match(source, /adSkipPlayerObserver\.observe\(document\.documentElement, \{\s+childList: true,\s+subtree: true\s+\}\);/);
assert.match(source, /adSkipPlayerObserver\.disconnect\(\);/);
assert.match(source, /function teardown\(\) \{[\s\S]*?stopAdSkipObserver\(\);/);

console.log("ad skip observer tests passed");
