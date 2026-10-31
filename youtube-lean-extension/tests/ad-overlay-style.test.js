const assert = require("node:assert/strict");
const fs = require("node:fs");

const css = fs.readFileSync("styles/lean.css", "utf8");

assert.match(css, /#movie_player \.ytp-ad-player-overlay,/);
assert.match(css, /#movie_player \.ytp-ad-preview-container,/);
assert.match(css, /#movie_player \.ytp-ad-image-overlay,\s+html\[data-youtube-lean-watch="true"\] #movie_player \.ytp-video-interstitial-buttoned-centered-layout__content \{\s+opacity: 0 !important;\s+pointer-events: none !important;\s+visibility: hidden !important;/);
assert.doesNotMatch(css, /#movie_player \.ytp-ad-skip-button/);
assert.doesNotMatch(css, /#movie_player \.ytp-skip-ad-button/);

console.log("ad overlay style tests passed");
