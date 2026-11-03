const assert = require("node:assert/strict");
const fs = require("node:fs");

const manifest = JSON.parse(fs.readFileSync("manifest.json", "utf8"));
const isolatedScripts = manifest.content_scripts[0].js;

assert.ok(isolatedScripts.indexOf("src/core/lean-core.js") > isolatedScripts.indexOf("src/core/constants.js"), "watch-page lean core loads after constants");
assert.ok(isolatedScripts.indexOf("src/content.js") > isolatedScripts.indexOf("src/core/lean-core.js"), "content script loads after lean core");
assert.equal(manifest.content_scripts.length, 1, "only the lean UI script is registered");
assert.equal(manifest.content_scripts[0].world, "ISOLATED", "the lean UI remains isolated from YouTube page scripts");
assert.deepEqual(manifest.permissions, ["tabs"], "the extension only requests tab management permission");
assert.equal(manifest.background.service_worker, "src/background.js", "tab separation runs in the MV3 service worker");
assert.equal(manifest.commands["separate-skedpal-tabs"].suggested_key.default, "Ctrl+Shift+9", "tab separation has the AutoHotkey trigger command");
assert.equal(manifest.commands["separate-skedpal-tabs"].global, true, "tab separation can be triggered while Chrome is unfocused");
assert.equal("declarative_net_request" in manifest, false, "the extension declares no network filtering rules");

console.log("manifest content-script tests passed");
