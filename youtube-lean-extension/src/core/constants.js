(function () {
  "use strict";

  globalThis.YouTubeLeanConstants = Object.freeze({
    youtubeVideoIdPattern: /^[A-Za-z0-9_-]{11}$/,
    mastheadHeightVariable: "--youtube-lean-masthead-height",
    homeAttribute: "data-youtube-lean-home",
    leanAttribute: "data-youtube-lean-mode",
    videoTileSelector: [
      "ytd-rich-grid-media",
      "ytd-video-renderer",
      "ytd-compact-video-renderer"
    ].join(", ")
  });
})();
