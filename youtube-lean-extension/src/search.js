(function () {
  "use strict";

  const form = document.querySelector("#youtube-search-form");
  const input = document.querySelector("#youtube-search-input");
  const pageTitle = document.querySelector("#youtube-page-title");
  const suggestions = document.querySelector("#youtube-suggestions");
  const status = document.querySelector("#youtube-search-status");
  const results = document.querySelector("#youtube-search-results");
  const homeRefreshButton = document.querySelector("#youtube-home-refresh");
  const loadingPlayer = document.querySelector("#youtube-video-loading .video-loading-player");
  const loadingTitle = document.querySelector("#youtube-video-loading .video-loading-title");
  const loadingMetadata = document.querySelector("#youtube-video-loading .video-loading-metadata");
  const sentinel = document.querySelector("#youtube-search-sentinel");
  let suggestionsTimer = null;
  let suggestionsRequest = null;
  let resultsRequest = null;
  let moreResultsRequest = null;
  let resultsObserver = null;
  let continuation = "";
  let clientConfig = null;
  let warmupRequest = null;
  let resultCount = 0;
  let activeSuggestionIndex = -1;
  let pendingVideoUrl = "";
  let navigationTimer = null;
  let displayedHomeItems = [];
  let pendingHomeItems = null;
  let pendingHomeReconcileTimer = null;

  function getSuggestionButtons() {
    return [...suggestions.querySelectorAll("button[data-test-skedpal='youtube-lean-suggestion']")];
  }

  function clearSuggestions() {
    suggestions.replaceChildren();
    activeSuggestionIndex = -1;
    input.removeAttribute("aria-activedescendant");
  }

  function setActiveSuggestion(index) {
    const buttons = getSuggestionButtons();
    activeSuggestionIndex = index;
    for (const [buttonIndex, button] of buttons.entries()) {
      const isActive = buttonIndex === activeSuggestionIndex;
      button.classList.toggle("suggestion--active", isActive);
      button.setAttribute("aria-selected", String(isActive));
      if (isActive) {
        input.setAttribute("aria-activedescendant", button.id);
      }
    }
  }

  function renderSuggestions(values) {
    clearSuggestions();
    for (const value of values.slice(0, 8)) {
      const button = document.createElement("button");
      button.className = "suggestion";
      button.dataset.testSkedpal = "youtube-lean-suggestion";
      button.dataset.query = value;
      button.id = `youtube-lean-suggestion-${suggestions.childElementCount}`;
      button.setAttribute("role", "option");
      button.type = "button";
      button.textContent = value;
      suggestions.append(button);
    }
  }

  async function loadSuggestions(query) {
    if (suggestionsRequest) {
      suggestionsRequest.abort();
    }
    const request = new AbortController();
    suggestionsRequest = request;

    try {
      const url = globalThis.YouTubeLeanSearchCore.buildSuggestionsUrl(query);
      const response = await fetch(url, { signal: request.signal });
      const result = await response.json();
      if (suggestionsRequest !== request) {
        return;
      }
      const values = globalThis.YouTubeLeanSearchCore.normalizeSuggestions(result);
      renderSuggestions(values);
    } catch (error) {
      if (error.name !== "AbortError") {
        clearSuggestions();
      }
    }
  }

  function onSearchInput() {
    const query = input.value.trim();
    if (suggestionsTimer !== null) {
      window.clearTimeout(suggestionsTimer);
    }
    if (!query) {
      if (suggestionsRequest) {
        suggestionsRequest.abort();
        suggestionsRequest = null;
      }
      clearSuggestions();
      return;
    }

    suggestionsTimer = window.setTimeout(() => {
      suggestionsTimer = null;
      loadSuggestions(query);
    }, 150);
  }

  function searchFor(query) {
    clearSuggestions();
    window.location.assign(`${window.location.pathname}?q=${encodeURIComponent(query)}`);
  }

  function warmUpYouTube() {
    warmupRequest = new AbortController();
    fetch("https://www.youtube.com/generate_204", {
      credentials: "omit",
      signal: warmupRequest.signal
    }).catch(() => {});
  }

  function openPendingVideo() {
    navigationTimer = null;
    if (pendingVideoUrl) {
      window.location.assign(pendingVideoUrl);
    }
  }

  function onResultClick(event) {
    const link = event.target.closest("a[data-test-skedpal='youtube-lean-search-result']");
    if (!link || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
      return;
    }
    event.preventDefault();
    if (pendingVideoUrl) {
      return;
    }
    pendingVideoUrl = link.href;
    const thumbnail = link.querySelector("img");
    const title = link.querySelector(".result-title");
    const metadata = link.querySelector(".result-metadata");
    loadingPlayer.style.backgroundImage = thumbnail && thumbnail.currentSrc ? `url("${thumbnail.currentSrc}")` : "";
    loadingTitle.textContent = title ? title.textContent : "";
    loadingMetadata.textContent = metadata ? metadata.textContent : "";
    document.body.dataset.youtubeLeanNavigating = "true";
    window.requestAnimationFrame(() => {
      navigationTimer = window.setTimeout(openPendingVideo, 320);
    });
  }

  function getResultDetailsText(item) {
    return [item.channelName, item.viewsText, item.publishedText].filter(Boolean).join(" · ");
  }

  function createHomeResultCard(item) {
    const playerUrl = globalThis.YouTubeLeanCore.buildLeanWatchUrl(item.videoId);
    if (!playerUrl) {
      return null;
    }
    const link = document.createElement("a");
    const image = document.createElement("img");
    const detailsContainer = document.createElement("div");
    const title = document.createElement("h2");
    const metadata = document.createElement("p");

    link.className = "result";
    link.dataset.testSkedpal = "youtube-lean-search-result";
    link.dataset.youtubeLeanVideoId = item.videoId;
    link.href = playerUrl;
    image.alt = "";
    image.className = "result-thumbnail";
    image.dataset.testSkedpal = "youtube-lean-search-result-thumbnail";
    image.decoding = "async";
    image.loading = "lazy";
    image.src = item.thumbnailUrl;
    detailsContainer.className = "result-details";
    detailsContainer.dataset.testSkedpal = "youtube-lean-search-result-details";
    title.className = "result-title";
    title.dataset.testSkedpal = "youtube-lean-search-result-title";
    title.textContent = item.title;
    metadata.className = "result-metadata";
    metadata.dataset.testSkedpal = "youtube-lean-search-result-metadata";
    metadata.textContent = getResultDetailsText(item);
    detailsContainer.append(title, metadata);
    link.append(image, detailsContainer);
    return link;
  }

  function updateHomeResultCard(link, item) {
    const playerUrl = globalThis.YouTubeLeanCore.buildLeanWatchUrl(item.videoId);
    if (!playerUrl) {
      return false;
    }
    const image = link.querySelector(".result-thumbnail");
    const title = link.querySelector(".result-title");
    const metadata = link.querySelector(".result-metadata");
    link.dataset.youtubeLeanVideoId = item.videoId;
    link.href = playerUrl;
    if (image && image.src !== item.thumbnailUrl) {
      image.src = item.thumbnailUrl;
    }
    if (title) {
      title.textContent = item.title;
    }
    if (metadata) {
      metadata.textContent = getResultDetailsText(item);
    }
    return true;
  }

  function appendResults(items) {
    let appendedCount = 0;
    for (const item of items) {
      const playerUrl = globalThis.YouTubeLeanCore.buildLeanWatchUrl(item.videoId);
      if (!playerUrl) {
        continue;
      }
      const link = document.createElement("a");
      const image = document.createElement("img");
      const detailsContainer = document.createElement("div");
      const title = document.createElement("h2");
      const metadata = document.createElement("p");
      const details = [item.channelName, item.viewsText, item.publishedText].filter(Boolean);

      link.className = "result";
      link.dataset.testSkedpal = "youtube-lean-search-result";
      link.dataset.youtubeLeanVideoId = item.videoId;
      link.href = playerUrl;
      image.alt = "";
      image.className = "result-thumbnail";
      image.dataset.testSkedpal = "youtube-lean-search-result-thumbnail";
      image.decoding = "async";
      image.loading = "lazy";
      image.src = item.thumbnailUrl;
      detailsContainer.className = "result-details";
      detailsContainer.dataset.testSkedpal = "youtube-lean-search-result-details";
      title.className = "result-title";
      title.dataset.testSkedpal = "youtube-lean-search-result-title";
      title.textContent = item.title;
      metadata.className = "result-metadata";
      metadata.dataset.testSkedpal = "youtube-lean-search-result-metadata";
      metadata.textContent = details.join(" · ");
      detailsContainer.append(title, metadata);
      link.append(image, detailsContainer);
      results.append(link);
      appendedCount += 1;
    }
    resultCount += appendedCount;
  }

  function updateResultStatus() {
    status.textContent = continuation ? `${resultCount} video results` : `${resultCount} video results - End of results`;
  }

  function stopResultsObserver() {
    if (resultsObserver) {
      resultsObserver.disconnect();
      resultsObserver = null;
    }
  }

  async function loadMoreResults() {
    if (!continuation || !clientConfig || moreResultsRequest) {
      return;
    }
    const request = new AbortController();
    moreResultsRequest = request;
    try {
      const response = await fetch(`https://www.youtube.com/youtubei/v1/search?prettyPrint=false&key=${encodeURIComponent(clientConfig.apiKey)}`, {
        body: JSON.stringify({
          context: { client: { clientName: "WEB", clientVersion: clientConfig.clientVersion, visitorData: clientConfig.visitorData || undefined } },
          continuation
        }),
        method: "POST",
        signal: request.signal
      });
      if (!response.ok) {
        throw new Error(`YouTube continuation returned HTTP ${response.status}`);
      }
      const page = globalThis.YouTubeLeanSearchResultsCore.extractContinuationPage(await response.json());
      if (moreResultsRequest !== request) {
        return;
      }
      continuation = page.continuation;
      appendResults(page.results);
      updateResultStatus();
      if (!continuation) {
        stopResultsObserver();
      }
    } catch (error) {
      if (error.name !== "AbortError") {
        console.error("YouTube Lean Player could not load more results.", error);
        status.textContent = "Could not load more results.";
      }
    } finally {
      if (moreResultsRequest === request) {
        moreResultsRequest = null;
      }
    }
  }

  function onResultsIntersection(entries) {
    if (entries.some((entry) => entry.isIntersecting)) {
      loadMoreResults();
    }
  }

  function startResultsObserver() {
    stopResultsObserver();
    if (!continuation) {
      return;
    }
    resultsObserver = new IntersectionObserver(onResultsIntersection, { rootMargin: "600px 0px" });
    resultsObserver.observe(sentinel);
  }

  async function loadSearchResults(query) {
    if (resultsRequest) {
      resultsRequest.abort();
    }
    const request = new AbortController();
    resultsRequest = request;
    status.textContent = `Searching YouTube for “${query}”…`;
    results.replaceChildren();
    continuation = "";
    clientConfig = null;
    resultCount = 0;
    stopResultsObserver();
    if (moreResultsRequest) {
      moreResultsRequest.abort();
      moreResultsRequest = null;
    }

    try {
      const response = await fetch(`https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`, {
        credentials: "omit",
        signal: request.signal
      });
      const html = await response.text();
      if (resultsRequest !== request) {
        return;
      }
      const page = globalThis.YouTubeLeanSearchResultsCore.extractInitialSearchPage(html);
      continuation = page.continuation;
      clientConfig = page.config;
      appendResults(page.results);
      status.textContent = page.results.length ? "" : "No video results found.";
      if (page.results.length) {
        updateResultStatus();
      }
      startResultsObserver();
    } catch (error) {
      if (error.name !== "AbortError") {
        status.textContent = "Could not load results. Try searching again.";
      }
    }
  }

  function isHomeResultInteractionActive() {
    const hoveredCard = results.querySelector(".result:hover");
    const focusedCard = document.activeElement && document.activeElement.closest(".result");
    return Boolean(hoveredCard || (focusedCard && results.contains(focusedCard)));
  }

  function reconcileHomeVideos(items) {
    const cardsByVideoId = new Map();
    for (const card of results.querySelectorAll("a[data-test-skedpal='youtube-lean-search-result']")) {
      if (card.dataset.youtubeLeanVideoId) {
        cardsByVideoId.set(card.dataset.youtubeLeanVideoId, card);
      }
    }

    const nextCards = [];
    for (const item of items) {
      let card = cardsByVideoId.get(item.videoId);
      if (card) {
        cardsByVideoId.delete(item.videoId);
        if (!updateHomeResultCard(card, item)) {
          card.remove();
          card = null;
        }
      }
      if (!card) {
        card = createHomeResultCard(item);
      }
      if (card) {
        nextCards.push(card);
      }
    }

    let referenceNode = results.firstElementChild;
    for (const card of nextCards) {
      if (card !== referenceNode) {
        results.insertBefore(card, referenceNode);
      }
      referenceNode = card.nextElementSibling;
    }
    for (const card of cardsByVideoId.values()) {
      card.remove();
    }

    resultCount = nextCards.length;
    displayedHomeItems = items;
    pageTitle.textContent = "Your YouTube Home";
    status.textContent = `${nextCards.length} videos from your Home`;
  }

  function flushPendingHomeReconciliation() {
    pendingHomeReconcileTimer = null;
    if (!pendingHomeItems || isHomeResultInteractionActive()) {
      return;
    }
    const items = pendingHomeItems;
    pendingHomeItems = null;
    reconcileHomeVideos(items);
  }

  function schedulePendingHomeReconciliation() {
    if (!pendingHomeItems || pendingHomeReconcileTimer !== null) {
      return;
    }
    pendingHomeReconcileTimer = window.setTimeout(flushPendingHomeReconciliation, 0);
  }

  function requestHomeReconciliation(items) {
    if (isHomeResultInteractionActive()) {
      pendingHomeItems = items;
      return;
    }
    reconcileHomeVideos(items);
  }

  function onResultsPointerOut() {
    schedulePendingHomeReconciliation();
  }

  function onResultsFocusOut() {
    schedulePendingHomeReconciliation();
  }

  function renderHomeVideos(items) {
    results.replaceChildren();
    resultCount = 0;
    appendResults(items);
    displayedHomeItems = items;
    pageTitle.textContent = "Your YouTube Home";
    status.textContent = `${items.length} videos from your Home`;
  }

  function updateHomeRefreshButton(isRefreshing) {
    homeRefreshButton.disabled = isRefreshing;
    homeRefreshButton.dataset.refreshing = String(isRefreshing);
    homeRefreshButton.setAttribute("aria-busy", String(isRefreshing));
    homeRefreshButton.setAttribute("aria-label", isRefreshing ? "Refreshing Home videos" : "Refresh Home videos");
    homeRefreshButton.title = isRefreshing ? "Refreshing Home videos" : "Refresh Home videos";
  }

  async function refreshHomeVideos(showLoading, isManualRefresh = false) {
    const request = new AbortController();
    resultsRequest = request;
    if (showLoading) {
      status.textContent = "Loading your YouTube Home...";
      results.replaceChildren();
      resultCount = 0;
    }
    if (isManualRefresh) {
      status.textContent = "Refreshing your YouTube Home...";
      updateHomeRefreshButton(true);
    }

    try {
      const response = await fetch("https://www.youtube.com/", {
        credentials: "include",
        signal: request.signal
      });
      const html = await response.text();
      if (resultsRequest !== request) {
        return;
      }
      const items = globalThis.YouTubeLeanSearchResultsCore.extractHomeVideos(html);
      if (items.length) {
        if (showLoading) {
          renderHomeVideos(items);
        } else if (!globalThis.YouTubeLeanHomeCacheCore.areSameHomeVideos(displayedHomeItems, items)) {
          requestHomeReconciliation(items);
        } else if (isManualRefresh) {
          status.textContent = `${items.length} videos from your Home`;
        }
        globalThis.YouTubeLeanHomeCache.writeHomeCache(items).catch(() => {});
      } else if (showLoading) {
        pageTitle.textContent = "YouTube";
        status.textContent = "Your Home videos could not be loaded. Search for a video instead.";
      }
    } catch (error) {
      if (error.name !== "AbortError" && showLoading) {
        status.textContent = "Your Home videos could not be loaded. Search for a video instead.";
      } else if (error.name !== "AbortError" && isManualRefresh) {
        status.textContent = "Could not refresh your Home videos. Showing the last loaded videos.";
      }
    } finally {
      if (resultsRequest === request) {
        resultsRequest = null;
        if (isManualRefresh) {
          updateHomeRefreshButton(false);
        }
      }
    }
  }

  async function loadHomeVideos() {
    let cachedHome = null;
    try {
      cachedHome = await globalThis.YouTubeLeanHomeCache.readHomeCache();
    } catch (error) {
      cachedHome = null;
    }
    if (cachedHome) {
      renderHomeVideos(cachedHome.items);
      if (globalThis.YouTubeLeanHomeCacheCore.shouldRefreshHomeCache(cachedHome)) {
        refreshHomeVideos(false);
      }
      return;
    }
    refreshHomeVideos(true);
  }

  function onSearchKeyDown(event) {
    const buttons = getSuggestionButtons();
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      if (buttons.length === 0) {
        return;
      }
      event.preventDefault();
      const direction = event.key === "ArrowDown" ? "down" : "up";
      setActiveSuggestion(globalThis.YouTubeLeanSearchCore.nextSuggestionIndex(activeSuggestionIndex, buttons.length, direction));
      return;
    }
    if (event.key === "Escape") {
      clearSuggestions();
      return;
    }
    if (event.key === "Enter" && activeSuggestionIndex >= 0 && buttons[activeSuggestionIndex]) {
      event.preventDefault();
      searchFor(buttons[activeSuggestionIndex].dataset.query);
    }
  }

  function onSuggestionClick(event) {
    const button = event.target.closest("button[data-test-skedpal='youtube-lean-suggestion']");
    if (!button) {
      return;
    }

    searchFor(button.dataset.query);
  }

  function onSearchSubmit(event) {
    event.preventDefault();
    const query = input.value.trim();
    if (!query) {
      input.focus();
      return;
    }

    searchFor(query);
  }

  function onHomeRefreshClick() {
    if (resultsRequest) {
      resultsRequest.abort();
    }
    refreshHomeVideos(false, true);
  }

  function cleanup() {
    form.removeEventListener("submit", onSearchSubmit);
    input.removeEventListener("input", onSearchInput);
    input.removeEventListener("keydown", onSearchKeyDown);
    suggestions.removeEventListener("click", onSuggestionClick);
    results.removeEventListener("click", onResultClick);
    results.removeEventListener("pointerout", onResultsPointerOut);
    results.removeEventListener("focusout", onResultsFocusOut);
    homeRefreshButton.removeEventListener("click", onHomeRefreshClick);
    window.removeEventListener("pagehide", cleanup, true);
    if (suggestionsTimer !== null) {
      window.clearTimeout(suggestionsTimer);
      suggestionsTimer = null;
    }
    if (suggestionsRequest) {
      suggestionsRequest.abort();
      suggestionsRequest = null;
    }
    if (resultsRequest) {
      resultsRequest.abort();
      resultsRequest = null;
    }
    if (moreResultsRequest) {
      moreResultsRequest.abort();
      moreResultsRequest = null;
    }
    stopResultsObserver();
    if (warmupRequest) {
      warmupRequest.abort();
      warmupRequest = null;
    }
    if (navigationTimer !== null) {
      window.clearTimeout(navigationTimer);
      navigationTimer = null;
    }
    if (pendingHomeReconcileTimer !== null) {
      window.clearTimeout(pendingHomeReconcileTimer);
      pendingHomeReconcileTimer = null;
    }
    pendingHomeItems = null;
  }

  form.addEventListener("submit", onSearchSubmit);
  input.addEventListener("input", onSearchInput);
  input.addEventListener("keydown", onSearchKeyDown);
  suggestions.addEventListener("click", onSuggestionClick);
  results.addEventListener("click", onResultClick);
  results.addEventListener("pointerout", onResultsPointerOut);
  results.addEventListener("focusout", onResultsFocusOut);
  homeRefreshButton.addEventListener("click", onHomeRefreshClick);
  window.addEventListener("pagehide", cleanup, true);
  warmUpYouTube();

  const initialQuery = new URLSearchParams(window.location.search).get("q");
  document.body.dataset.youtubeLeanPage = initialQuery ? "search" : "home";
  if (initialQuery) {
    input.value = initialQuery;
    loadSearchResults(initialQuery);
  } else {
    loadHomeVideos();
  }
})();
