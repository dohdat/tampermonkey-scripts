const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const context = vm.createContext({ globalThis: {} });
vm.runInContext(fs.readFileSync("src/core/home-cache-core.js", "utf8"), context, { filename: "src/core/home-cache-core.js" });

const core = context.globalThis.YouTubeLeanHomeCacheCore;
const savedAt = 1000;
const cache = core.normalizeHomeCache({ items: [{ title: "Home video", videoId: "home123" }], savedAt });
assert.deepEqual(JSON.parse(JSON.stringify(cache)), { items: [{ title: "Home video", videoId: "home123" }], savedAt });
assert.equal(core.normalizeHomeCache({ items: [], savedAt }), null);
assert.equal(core.areSameHomeVideos([{ videoId: "one" }, { videoId: "two" }], [{ videoId: "one" }, { videoId: "two" }]), true);
assert.equal(core.areSameHomeVideos([{ videoId: "one" }], [{ videoId: "two" }]), false);
assert.equal(core.shouldRefreshHomeCache(cache, savedAt + (10 * 60 * 1000) - 1), false);
assert.equal(core.shouldRefreshHomeCache(cache, savedAt + (10 * 60 * 1000)), true);

console.log("home-cache-core tests passed");
