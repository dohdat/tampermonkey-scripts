(function () {
  "use strict";

  globalThis.YouTubeLeanConstants = Object.freeze({
    youtubeVideoIdPattern: /^[A-Za-z0-9_-]{11}$/,
    skedPalTitlePattern: /\bskedpal\b/i,
    homeAttribute: "data-youtube-lean-home",
    leanAttribute: "data-youtube-lean-mode",
    videoTileSelector: [
      "ytd-rich-grid-media",
      "ytd-video-renderer",
      "ytd-compact-video-renderer"
    ].join(", ")
  });
})();
