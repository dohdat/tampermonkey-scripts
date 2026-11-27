const assert = require("node:assert/strict");
const fs = require("node:fs");

const source = fs.readFileSync("src/search.js", "utf8");

assert.match(source, /function reconcileHomeVideos\(items\) \{/);
assert.match(source, /cardsByVideoId\.set\(card\.dataset\.youtubeLeanVideoId, card\)/);
assert.match(source, /updateHomeResultCard\(card, item\)/);
assert.match(source, /results\.insertBefore\(card, referenceNode\);/);
assert.match(source, /function requestHomeReconciliation\(items\) \{/);
assert.match(source, /if \(isHomeResultInteractionActive\(\)\) \{\s+pendingHomeItems = items;/);
assert.match(source, /results\.addEventListener\("pointerout", onResultsPointerOut\);/);
assert.match(source, /results\.removeEventListener\("pointerout", onResultsPointerOut\);/);

console.log("home card reconciliation tests passed");
