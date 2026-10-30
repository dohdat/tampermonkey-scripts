const assert = require("node:assert/strict");
const fs = require("node:fs");

const css = fs.readFileSync("styles/lean.css", "utf8");

assert.match(css, /html\[data-youtube-lean-watch="true"\] ytd-masthead \{\s+opacity: \.22;/);
assert.match(css, /html\[data-youtube-lean-watch="true"\] ytd-masthead:hover,/);
assert.match(css, /html\[data-youtube-lean-watch="true"\] ytd-masthead:focus-within/);

console.log("watch-masthead style tests passed");
