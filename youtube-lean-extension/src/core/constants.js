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
    ].join(", "),
    topbarLogoSelector: "ytd-topbar-logo-renderer a, a#logo",
    adSkipSelector: [
      ".ytp-ad-skip-button",
      ".ytp-ad-skip-button-modern",
      ".ytp-skip-ad-button",
      ".ytp-ad-skip-button-container button",
      ".ytp-ad-skip-button-slot button",
      "button[class*='ad-skip']",
      "button[aria-label*='Skip']"
    ].join(", ")
  });
})();
