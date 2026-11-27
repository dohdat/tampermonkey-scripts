(function () {
  "use strict";

  function buildSuggestionsUrl(query) {
    return `https://www.youtube.com/complete/search?client=chrome&ds=yt&q=${encodeURIComponent(query)}`;
  }

  function normalizeSuggestions(result) {
    return Array.isArray(result && result[1]) ? result[1].filter((value) => typeof value === "string") : [];
  }

  function nextSuggestionIndex(currentIndex, total, direction) {
    if (total === 0) {
      return -1;
    }
    if (direction === "down") {
      return currentIndex >= total - 1 ? 0 : currentIndex + 1;
    }
    return currentIndex <= 0 ? total - 1 : currentIndex - 1;
  }

  globalThis.YouTubeLeanSearchCore = Object.freeze({
    buildSuggestionsUrl,
    normalizeSuggestions,
    nextSuggestionIndex
  });
})();
