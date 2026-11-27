const assert = require("node:assert/strict");
const fs = require("node:fs");

const css = fs.readFileSync("styles/lean.css", "utf8");

assert.match(css, /html\[data-youtube-lean-watch="true"\] ytd-masthead #center,/);
assert.doesNotMatch(css, /html\[data-youtube-lean-mode="true"\] ytd-masthead #center,/);
assert.doesNotMatch(css, /:not\(\[data-youtube-lean-home="true"\]\) ytd-masthead #center/);
assert.doesNotMatch(css, /:not\(\[data-youtube-lean-home="true"\]\) ytd-masthead #end/);
assert.doesNotMatch(css, /youtube-lean-header-search/);
assert.match(css, /html\[data-youtube-lean-mode="true"\] ytd-masthead #start \{\s+box-sizing: border-box;\s+padding-left: 16px;/);
assert.match(css, /html\[data-youtube-lean-home="true"\] ytd-masthead button\[aria-label="Ask YouTube"\],/);
assert.match(css, /html\[data-youtube-lean-home="true"\] ytd-masthead #voice-search-button/);
assert.match(css, /html\[data-youtube-lean-home="true"\] ytd-masthead #end button\[aria-label="Create"\],/);
assert.match(css, /html\[data-youtube-lean-home="true"\] ytd-masthead ytd-notification-topbar-button-renderer/);

console.log("native Home search style tests passed");
