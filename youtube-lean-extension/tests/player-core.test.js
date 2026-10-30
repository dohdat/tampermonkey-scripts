const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const context = vm.createContext({ URLSearchParams, globalThis: {} });
for (const file of ["src/core/constants.js", "src/core/player-core.js"]) {
  vm.runInContext(fs.readFileSync(file, "utf8"), context, { filename: file });
}

const core = context.globalThis.YouTubeLeanPlayerCore;
assert.equal(core.isYouTubeVideoId("dQw4w9WgXcQ"), true);
assert.equal(core.isYouTubeVideoId("not-a-video-id"), false);
assert.equal(core.getVideoId("?v=dQw4w9WgXcQ"), "dQw4w9WgXcQ");
assert.equal(core.getVideoId("?v=not-a-video-id"), "");
assert.equal(core.buildEmbedUrl("dQw4w9WgXcQ"), "https://www.youtube.com/embed/dQw4w9WgXcQ?autoplay=1&cc_load_policy=1&cc_lang_pref=en&controls=1&fs=1&playsinline=1&rel=0");
assert.equal(core.buildEmbedUrl("invalid"), "");

console.log("player-core tests passed");
