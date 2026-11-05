const assert = require("node:assert/strict");
const fs = require("node:fs");

const css = fs.readFileSync("styles/lean.css", "utf8");

assert.match(css, /html\[data-youtube-lean-watch="true"\] ytd-masthead #guide-button,/);
assert.match(css, /html\[data-youtube-lean-watch="true"\] ytd-masthead #center,/);
assert.match(css, /html\[data-youtube-lean-watch="true"\] ytd-masthead #end \{/);
assert.match(css, /html\[data-youtube-lean-watch="true"\] ytd-masthead ytd-topbar-logo-renderer \{\s+opacity: \.22;/);
assert.doesNotMatch(css, /ytd-masthead:hover/);
assert.doesNotMatch(css, /html\[data-youtube-lean-watch="true"\] #movie_player/);
assert.doesNotMatch(css, /youtube-lean-masthead-height/);

console.log("watch-masthead style tests passed");
