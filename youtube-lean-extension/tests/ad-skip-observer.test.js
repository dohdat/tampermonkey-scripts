const assert = require("node:assert/strict");
const fs = require("node:fs");

const source = fs.readFileSync("src/content.js", "utf8");

assert.match(source, /let adSkipPlayerObserver = null;/);
assert.match(source, /function onAdPlayerRootMutations\(\) \{\s+setupAdSkipObserver\(\);\s+\}/);
assert.match(source, /adSkipPlayerObserver\.observe\(document\.documentElement, \{\s+childList: true,\s+subtree: true\s+\}\);/);
assert.match(source, /adSkipPlayerObserver\.disconnect\(\);/);
assert.match(source, /button\.getAttribute\("aria-disabled"\) !== "true"/);
assert.match(source, /function isEnabledAdSkipButton\(button\) \{/);
assert.match(source, /!button\.classList\.contains\("ytp-ad-skip-button-disabled"\)/);
assert.match(source, /!button\.classList\.contains\("ytp-button-disabled"\)/);
assert.match(source, /let clickedAdSkipButtons = new WeakSet\(\);/);
assert.match(source, /!clickedAdSkipButtons\.has\(button\)/);
assert.match(source, /clickedAdSkipButtons\.add\(button\);/);
assert.match(source, /function scheduleAdSkipFrame\(\) \{/);
assert.match(source, /window\.requestAnimationFrame\(onAdSkipAnimationFrame\)/);
assert.match(source, /window\.cancelAnimationFrame\(adSkipFrame\)/);
assert.match(source, /attributeFilter: \["aria-disabled", "aria-hidden", "class", "disabled", "style"\]/);
assert.match(source, /function handleAdPlayback\(\) \{\s+if \(!clickVisibleAdSkipButton\(\)\) \{\s+speedUpUnskippableAd\(\);/);
assert.match(source, /function speedUpUnskippableAd\(\) \{/);
assert.match(source, /video\.muted = true;/);
assert.match(source, /video\.playbackRate = 16;/);
assert.match(source, /function fastForwardAd\(video\) \{/);
assert.match(source, /video\.currentTime = adEnd;/);
assert.match(source, /function restoreAdPlayback\(\) \{/);
assert.match(source, /function teardown\(\) \{[\s\S]*?stopAdSkipObserver\(\);/);

console.log("ad skip observer tests passed");
