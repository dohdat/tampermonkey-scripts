const assert = require("node:assert/strict");
const fs = require("node:fs");

const manifest = JSON.parse(fs.readFileSync("manifest.json", "utf8"));
const isolatedScripts = manifest.content_scripts[0].js;

assert.ok(isolatedScripts.indexOf("src/core/lean-core.js") > isolatedScripts.indexOf("src/core/constants.js"), "watch-page lean core loads after constants");
assert.ok(isolatedScripts.indexOf("src/content.js") > isolatedScripts.indexOf("src/core/lean-core.js"), "content script loads after lean core");
assert.equal(manifest.content_scripts.length, 1, "only the lean UI script is registered");
assert.equal(manifest.content_scripts[0].world, "ISOLATED", "the lean UI remains isolated from YouTube page scripts");
assert.deepEqual(manifest.permissions, ["tabs"], "the extension only requests tab management permission");
assert.equal(manifest.background.service_worker, "src/background.js", "tab focus runs in the MV3 service worker");
assert.equal(manifest.commands["focus-skedpal-tab"].suggested_key.default, "Ctrl+Shift+9", "SkedPal focus has the AutoHotkey trigger command");
assert.equal(manifest.commands["focus-skedpal-tab"].global, true, "SkedPal focus can be triggered while Chrome is unfocused");
assert.equal(manifest.commands["focus-other-skedpal-tab"].suggested_key.default, "Ctrl+Shift+8", "other-tab focus has the AutoHotkey trigger command");
assert.equal(manifest.commands["focus-other-skedpal-tab"].global, true, "other-tab focus can be triggered while Chrome is unfocused");
assert.equal(manifest.commands["focus-skedpal-window"].suggested_key.default, "Ctrl+Shift+7", "separate SkedPal-window focus has the AutoHotkey trigger command");
assert.equal(manifest.commands["focus-skedpal-window"].global, true, "separate SkedPal-window focus can be triggered while Chrome is unfocused");
assert.equal(manifest.commands["focus-other-skedpal-window"].suggested_key.default, "Ctrl+Shift+6", "separate other-window focus has the AutoHotkey trigger command");
assert.equal(manifest.commands["focus-other-skedpal-window"].global, true, "separate other-window focus can be triggered while Chrome is unfocused");
assert.equal("declarative_net_request" in manifest, false, "the extension declares no network filtering rules");

console.log("manifest content-script tests passed");
