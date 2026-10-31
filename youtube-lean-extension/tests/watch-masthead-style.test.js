const assert = require("node:assert/strict");
const fs = require("node:fs");

const css = fs.readFileSync("styles/lean.css", "utf8");

assert.match(css, /html\[data-youtube-lean-watch="true"\] ytd-masthead #guide-button,/);
assert.match(css, /html\[data-youtube-lean-watch="true"\] ytd-masthead #center,/);
assert.match(css, /html\[data-youtube-lean-watch="true"\] ytd-masthead #end,/);
assert.match(css, /html\[data-youtube-lean-watch="true"\] ytd-masthead ytd-topbar-logo-renderer \{\s+opacity: \.22;/);
assert.doesNotMatch(css, /ytd-masthead:hover/);
assert.match(css, /html\[data-youtube-lean-watch="true"\] \{\s+--youtube-lean-masthead-height: 5\.6rem;\s+overflow-y: scroll !important;\s+scrollbar-gutter: stable;/);
assert.match(css, /html\[data-youtube-lean-watch="true"\] #movie_player \{\s+height: min\(calc\(100dvh - var\(--youtube-lean-masthead-height\)\), 56\.25vw\) !important;\s+left: 50% !important;\s+position: fixed !important;/);
assert.match(css, /html\[data-youtube-lean-watch="true"\] #movie_player\.ytp-fullscreen,\s+html\[data-youtube-lean-watch="true"\] #movie_player:fullscreen \{\s+height: 100dvh !important;\s+left: 0 !important;\s+top: 0 !important;\s+transform: none !important;\s+width: 100vw !important;/);

console.log("watch-masthead style tests passed");
