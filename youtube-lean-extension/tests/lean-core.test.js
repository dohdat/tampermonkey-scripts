const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const context = vm.createContext({ URLSearchParams, globalThis: {} });
for (const file of ["src/core/constants.js", "src/core/lean-core.js"]) {
  vm.runInContext(fs.readFileSync(file, "utf8"), context, { filename: file });
}

const core = context.globalThis.YouTubeLeanCore;
assert.equal(core.isHomePath("/"), true);
assert.equal(core.isHomePath("/results"), false);
assert.equal(core.isShortsPath("/shorts/abc123"), true);
assert.equal(core.isShortsPath("/watch"), false);
assert.equal(core.isWatchPath("/watch"), true);
assert.equal(core.isWatchPath("/results"), false);
assert.equal(core.isVideoTile({ closest: (selector) => selector.includes("ytd-rich-grid-media") ? {} : null }), true);
assert.equal(core.isVideoTile({ closest: () => null }), false);
assert.equal(core.isShortsLabel(" Shorts "), true);
assert.equal(core.isShortsLabel("Shorts feed"), false);
assert.equal(core.isTopbarLogo({ closest: (selector) => selector.includes("ytd-topbar-logo-renderer") ? {} : null }), true);
assert.equal(core.isTopbarLogo({ closest: () => null }), false);
assert.equal(context.globalThis.YouTubeLeanConstants.adSkipSelector.includes("ytp-ad-skip-button-modern"), true);
assert.equal(core.buildLocalSearchUrl("chrome-extension://test/search.html", "pixel art games"), "chrome-extension://test/search.html?q=pixel%20art%20games");
assert.equal(core.isLeanPlayerRequest("/watch", "?v=dQw4w9WgXcQ&youtubeLeanPlayer=1"), true);
assert.equal(core.isLeanPlayerRequest("/embed/dQw4w9WgXcQ", "?youtubeLeanPlayer=1"), false);
assert.equal(core.buildLeanWatchUrl("dQw4w9WgXcQ"), "https://www.youtube.com/watch?v=dQw4w9WgXcQ&youtubeLeanPlayer=1");
assert.equal(core.buildLeanWatchUrl("invalid"), "");

console.log("lean-core tests passed");
