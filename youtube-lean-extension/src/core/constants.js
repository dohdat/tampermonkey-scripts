(function () {
  "use strict";

  globalThis.YouTubeLeanConstants = Object.freeze({
    youtubeEmbedBaseUrl: "https://www.youtube.com/embed/",
    youtubeVideoIdPattern: /^[A-Za-z0-9_-]{11}$/,
    leanPlayerQueryParameter: "youtubeLeanPlayer",
    leanPlayerQueryValue: "1",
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
      ".ytp-ad-skip-button-container button",
      ".ytp-ad-skip-button-slot button",
      "button[class*='ad-skip']"
    ].join(", ")
  });
})();
