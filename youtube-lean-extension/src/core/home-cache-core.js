(function () {
  "use strict";

  const homeRefreshIntervalMs = 10 * 60 * 1000;

  function normalizeHomeCache(value) {
    if (!value || !Array.isArray(value.items) || !Number.isFinite(value.savedAt)) {
      return null;
    }
    const items = value.items.filter((item) => item && typeof item.title === "string" && typeof item.videoId === "string");
    return items.length ? { items, savedAt: value.savedAt } : null;
  }

  function areSameHomeVideos(previousItems, nextItems) {
    return Array.isArray(previousItems) && Array.isArray(nextItems) && previousItems.length === nextItems.length && previousItems.every((item, index) => item.videoId === nextItems[index].videoId);
  }

  function shouldRefreshHomeCache(cache, now = Date.now()) {
    return Boolean(cache && now - cache.savedAt >= homeRefreshIntervalMs);
  }

  globalThis.YouTubeLeanHomeCacheCore = Object.freeze({
    areSameHomeVideos,
    normalizeHomeCache,
    shouldRefreshHomeCache
  });
})();
