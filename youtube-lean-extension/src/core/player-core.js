(function () {
  "use strict";

  function isYouTubeVideoId(value) {
    return typeof value === "string" && globalThis.YouTubeLeanConstants.youtubeVideoIdPattern.test(value);
  }

  function getVideoId(search) {
    const videoId = new URLSearchParams(search).get("v") || "";
    return isYouTubeVideoId(videoId) ? videoId : "";
  }

  function buildEmbedUrl(videoId) {
    if (!isYouTubeVideoId(videoId)) {
      return "";
    }
    const params = new URLSearchParams({
      autoplay: "1",
      cc_load_policy: "1",
      cc_lang_pref: "en",
      controls: "1",
      fs: "1",
      playsinline: "1",
      rel: "0"
    });
    return `${globalThis.YouTubeLeanConstants.youtubeEmbedBaseUrl}${encodeURIComponent(videoId)}?${params}`;
  }

  globalThis.YouTubeLeanPlayerCore = Object.freeze({
    buildEmbedUrl,
    getVideoId,
    isYouTubeVideoId
  });
})();
