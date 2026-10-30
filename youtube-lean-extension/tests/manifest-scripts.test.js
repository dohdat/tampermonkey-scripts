const assert = require("node:assert/strict");
const fs = require("node:fs");

const manifest = JSON.parse(fs.readFileSync("manifest.json", "utf8"));
const scripts = manifest.content_scripts[0].js;

assert.ok(scripts.indexOf("src/core/lean-core.js") >= 0, "watch-page lean core is injected");
assert.ok(scripts.indexOf("src/content.js") > scripts.indexOf("src/core/lean-core.js"), "content script loads after lean core");
assert.ok(scripts.indexOf("src/content.js") > scripts.indexOf("src/core/constants.js"), "content script loads after shared constants");
assert.equal(manifest.content_scripts.length, 1, "only the isolated content script is registered");

console.log("manifest content-script tests passed");
