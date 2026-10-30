(function () {
  "use strict";

  function isHomePath(pathname) {
    return pathname === "/";
  }

  function isShortsPath(pathname) {
    return pathname.startsWith("/shorts/");
  }

  function isWatchPath(pathname) {
    return pathname === "/watch";
  }

  function isVideoTile(target) {
    return Boolean(target && typeof target.closest === "function" && target.closest(globalThis.YouTubeLeanConstants.videoTileSelector));
  }

  function isShortsLabel(text) {
    return typeof text === "string" && text.trim().toLowerCase() === "shorts";
  }

  function isTopbarLogo(target) {
    return Boolean(target && typeof target.closest === "function" && target.closest(globalThis.YouTubeLeanConstants.topbarLogoSelector));
  }

  function buildLocalSearchUrl(searchPageUrl, query) {
    return `${searchPageUrl}?q=${encodeURIComponent(query)}`;
  }

  function buildLeanWatchUrl(videoId) {
    if (!globalThis.YouTubeLeanConstants.youtubeVideoIdPattern.test(videoId)) {
      return "";
    }
    return `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`;
  }

  globalThis.YouTubeLeanCore = Object.freeze({
    isHomePath,
    isShortsPath,
    isWatchPath,
    isVideoTile,
    isShortsLabel,
    buildLeanWatchUrl,
    buildLocalSearchUrl,
    isTopbarLogo
  });
})();
