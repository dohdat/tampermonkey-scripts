const assert = require("node:assert/strict");
const fs = require("node:fs");

const manifest = JSON.parse(fs.readFileSync("manifest.json", "utf8"));
const source = fs.readFileSync("src/content.js", "utf8");
const css = fs.readFileSync("styles/lean.css", "utf8");

assert.equal("declarative_net_request" in manifest, false);
assert.deepEqual(manifest.permissions, ["tabs"]);
assert.equal(manifest.host_permissions.some((host) => /googleads|googlesyndication/i.test(host)), false);
assert.doesNotMatch(source, /ad-showing|adSkip|playbackRate = 16|fastForwardAd/i);
assert.doesNotMatch(css, /ytp-ad-|ytd-(display-ad|ad-slot|promoted-sparkles)/i);

console.log("ad-blocking removal tests passed");
