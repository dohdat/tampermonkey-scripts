const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const context = vm.createContext({ globalThis: {} });
vm.runInContext(fs.readFileSync("src/core/search-core.js", "utf8"), context, { filename: "src/core/search-core.js" });

const core = context.globalThis.YouTubeLeanSearchCore;
assert.equal(core.buildSuggestionsUrl("skul the hero"), "https://www.youtube.com/complete/search?client=chrome&ds=yt&q=skul%20the%20hero");
assert.deepEqual([...core.normalizeSuggestions(["skul", ["skul the hero", 3, "skul game"]])], ["skul the hero", "skul game"]);
assert.deepEqual([...core.normalizeSuggestions(null)], []);
assert.equal(core.nextSuggestionIndex(-1, 3, "down"), 0);
assert.equal(core.nextSuggestionIndex(2, 3, "down"), 0);
assert.equal(core.nextSuggestionIndex(0, 3, "up"), 2);
assert.equal(core.nextSuggestionIndex(0, 0, "down"), -1);

console.log("search-core tests passed");
