(function () {
  "use strict";

  let removeListeners = null;
  let shortsCleanupTimers = [];
  let headerSetupTimers = [];
  let adSkipObserver = null;
  let adSkipPlayerObserver = null;
  let adSkipFrame = null;
  let clickedAdSkipButtons = new WeakSet();
  let adPlaybackState = null;
  let headerSuggestionsTimer = null;
  let headerSuggestionsRequest = null;
  let headerSuggestionIndex = -1;
  let leanHeaderInput = null;
  let leanHeaderSuggestions = null;
  let removeLeanHeader = null;
  let mastheadResizeObserver = null;

  function getLocalSearchPageUrl() {
    const runtime = globalThis.chrome && globalThis.chrome.runtime;
    return runtime && typeof runtime.getURL === "function" ? runtime.getURL("search.html") : "";
  }

  function getLocalSearchUrl(query) {
    const localSearchPageUrl = getLocalSearchPageUrl();
    return localSearchPageUrl ? globalThis.YouTubeLeanCore.buildLocalSearchUrl(localSearchPageUrl, query) : "";
  }

  function updateRouteState() {
    const pathname = window.location.pathname;
    if (globalThis.YouTubeLeanCore.isHomePath(pathname)) {
      const localSearchPageUrl = getLocalSearchPageUrl();
      if (localSearchPageUrl) {
        window.location.replace(localSearchPageUrl);
      }
      return;
    }

    document.documentElement.setAttribute("data-test-skedpal", "youtube-lean-root");
    document.documentElement.setAttribute(globalThis.YouTubeLeanConstants.homeAttribute, String(globalThis.YouTubeLeanCore.isHomePath(pathname)));
    document.documentElement.setAttribute(globalThis.YouTubeLeanConstants.leanAttribute, "true");
    document.documentElement.setAttribute("data-youtube-lean-watch", String(globalThis.YouTubeLeanCore.isWatchPath(pathname)));
    if (!globalThis.YouTubeLeanCore.isWatchPath(pathname)) {
      stopMastheadHeightObserver();
    }

    if (globalThis.YouTubeLeanCore.isShortsPath(pathname)) {
      window.location.replace("https://www.youtube.com/");
      return;
    }

    scheduleShortsCleanups();
    scheduleLeanHeader();
    scheduleAdSkipObserver();
  }

  function onNavigationFinished() {
    stopMastheadHeightObserver();
    if (removeLeanHeader) {
      removeLeanHeader();
      removeLeanHeader = null;
    }
    updateRouteState();
  }

  function stopMastheadHeightObserver() {
    if (mastheadResizeObserver) {
      mastheadResizeObserver.disconnect();
      mastheadResizeObserver = null;
    }
    document.documentElement.style.removeProperty(globalThis.YouTubeLeanConstants.mastheadHeightVariable);
  }

  function onMastheadResize(entries) {
    const masthead = entries[0] && entries[0].target;
    const height = masthead ? masthead.getBoundingClientRect().height : 0;
    if (height > 0) {
      document.documentElement.style.setProperty(globalThis.YouTubeLeanConstants.mastheadHeightVariable, `${height}px`);
    }
  }

  function observeMastheadHeight(masthead) {
    if (!globalThis.YouTubeLeanCore.isWatchPath(window.location.pathname) || mastheadResizeObserver) {
      return;
    }
    mastheadResizeObserver = new ResizeObserver(onMastheadResize);
    mastheadResizeObserver.observe(masthead);
    onMastheadResize([{ target: masthead }]);
  }

  function onTilePointerOver(event) {
    if (globalThis.YouTubeLeanCore.isVideoTile(event.target)) {
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  }

  function onTileMouseOver(event) {
    if (globalThis.YouTubeLeanCore.isVideoTile(event.target)) {
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  }

  function onTopbarLogoClick(event) {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
      return;
    }
    if (!globalThis.YouTubeLeanCore.isTopbarLogo(event.target)) {
      return;
    }

    const localSearchPageUrl = getLocalSearchPageUrl();
    if (!localSearchPageUrl) {
      return;
    }
    event.preventDefault();
    event.stopImmediatePropagation();
    window.location.assign(localSearchPageUrl);
  }

  function onLeanHeaderSearchSubmit(event) {
    const input = event.currentTarget.querySelector("input");
    const query = input.value.trim();
    if (!query) {
      return;
    }
    const localSearchUrl = getLocalSearchUrl(query);
    if (localSearchUrl) {
      event.preventDefault();
      window.location.assign(localSearchUrl);
    }
  }

  function getHeaderSuggestionButtons() {
    return leanHeaderSuggestions ? [...leanHeaderSuggestions.querySelectorAll("button[data-test-skedpal='youtube-lean-header-suggestion']")] : [];
  }

  function clearHeaderSuggestions() {
    if (leanHeaderSuggestions) {
      leanHeaderSuggestions.replaceChildren();
    }
    headerSuggestionIndex = -1;
    if (leanHeaderInput) {
      leanHeaderInput.removeAttribute("aria-activedescendant");
    }
  }

  function setHeaderSuggestion(index) {
    const buttons = getHeaderSuggestionButtons();
    headerSuggestionIndex = index;
    for (const [buttonIndex, button] of buttons.entries()) {
      const isActive = buttonIndex === headerSuggestionIndex;
      button.classList.toggle("youtube-lean-header-suggestion--active", isActive);
      button.setAttribute("aria-selected", String(isActive));
      if (isActive) {
        leanHeaderInput.setAttribute("aria-activedescendant", button.id);
      }
    }
  }

  function renderHeaderSuggestions(values) {
    clearHeaderSuggestions();
    for (const value of values.slice(0, 8)) {
      const button = document.createElement("button");
      button.className = "youtube-lean-header-suggestion";
      button.dataset.query = value;
      button.dataset.testSkedpal = "youtube-lean-header-suggestion";
      button.id = `youtube-lean-header-suggestion-${leanHeaderSuggestions.childElementCount}`;
      button.setAttribute("role", "option");
      button.textContent = value;
      button.type = "button";
      leanHeaderSuggestions.append(button);
    }
  }

  async function loadHeaderSuggestions(query) {
    if (headerSuggestionsRequest) {
      headerSuggestionsRequest.abort();
    }
    const request = new AbortController();
    headerSuggestionsRequest = request;
    try {
      const response = await fetch(globalThis.YouTubeLeanSearchCore.buildSuggestionsUrl(query), { signal: request.signal });
      const result = await response.json();
      if (headerSuggestionsRequest === request) {
        renderHeaderSuggestions(globalThis.YouTubeLeanSearchCore.normalizeSuggestions(result));
      }
    } catch (error) {
      if (error.name !== "AbortError") {
        clearHeaderSuggestions();
      }
    }
  }

  function onLeanHeaderSearchInput() {
    const query = leanHeaderInput.value.trim();
    if (headerSuggestionsTimer !== null) {
      window.clearTimeout(headerSuggestionsTimer);
      headerSuggestionsTimer = null;
    }
    if (!query) {
      if (headerSuggestionsRequest) {
        headerSuggestionsRequest.abort();
        headerSuggestionsRequest = null;
      }
      clearHeaderSuggestions();
      return;
    }
    headerSuggestionsTimer = window.setTimeout(() => {
      headerSuggestionsTimer = null;
      loadHeaderSuggestions(query);
    }, 150);
  }

  function onLeanHeaderSearchKeyDown(event) {
    const buttons = getHeaderSuggestionButtons();
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      if (!buttons.length) {
        return;
      }
      event.preventDefault();
      const direction = event.key === "ArrowDown" ? "down" : "up";
      setHeaderSuggestion(globalThis.YouTubeLeanSearchCore.nextSuggestionIndex(headerSuggestionIndex, buttons.length, direction));
      return;
    }
    if (event.key === "Escape") {
      clearHeaderSuggestions();
      return;
    }
    if (event.key === "Enter" && headerSuggestionIndex >= 0 && buttons[headerSuggestionIndex]) {
      const localSearchUrl = getLocalSearchUrl(buttons[headerSuggestionIndex].dataset.query);
      if (localSearchUrl) {
        event.preventDefault();
        window.location.assign(localSearchUrl);
      }
    }
  }

  function onLeanHeaderSuggestionClick(event) {
    const button = event.target.closest("button[data-test-skedpal='youtube-lean-header-suggestion']");
    if (button) {
      const localSearchUrl = getLocalSearchUrl(button.dataset.query);
      if (localSearchUrl) {
        window.location.assign(localSearchUrl);
      }
    }
  }

  function cleanupHeaderSuggestions() {
    if (headerSuggestionsTimer !== null) {
      window.clearTimeout(headerSuggestionsTimer);
      headerSuggestionsTimer = null;
    }
    if (headerSuggestionsRequest) {
      headerSuggestionsRequest.abort();
      headerSuggestionsRequest = null;
    }
    clearHeaderSuggestions();
    leanHeaderInput = null;
    leanHeaderSuggestions = null;
  }

  function clickVisibleAdSkipButton() {
    const player = document.querySelector("#movie_player");
    if (!player || !player.classList.contains("ad-showing")) {
      return false;
    }
    const skipButtons = player.querySelectorAll(globalThis.YouTubeLeanConstants.adSkipSelector);
    for (const button of skipButtons) {
      if (isEnabledAdSkipButton(button) && !clickedAdSkipButtons.has(button)) {
        clickedAdSkipButtons.add(button);
        button.click();
        return true;
      }
    }
    return false;
  }

  function isEnabledAdSkipButton(button) {
    return button.getClientRects().length > 0 &&
      !button.disabled &&
      button.getAttribute("aria-disabled") !== "true" &&
      !button.classList.contains("ytp-ad-skip-button-disabled") &&
      !button.classList.contains("ytp-button-disabled");
  }

  function onAdPlayerMutations() {
    handleAdPlayback();
    scheduleAdSkipFrame();
  }

  function onAdPlayerRootMutations() {
    setupAdSkipObserver();
  }

  function handleAdPlayback() {
    if (!clickVisibleAdSkipButton()) {
      speedUpUnskippableAd();
    }
  }

  function onAdSkipAnimationFrame() {
    adSkipFrame = null;
    handleAdPlayback();
  }

  function scheduleAdSkipFrame() {
    if (adSkipFrame === null) {
      adSkipFrame = window.requestAnimationFrame(onAdSkipAnimationFrame);
    }
  }

  function stopAdSkipObserver() {
    if (adSkipObserver) {
      adSkipObserver.disconnect();
      adSkipObserver = null;
    }
    if (adSkipPlayerObserver) {
      adSkipPlayerObserver.disconnect();
      adSkipPlayerObserver = null;
    }
    if (adSkipFrame !== null) {
      window.cancelAnimationFrame(adSkipFrame);
      adSkipFrame = null;
    }
    clickedAdSkipButtons = new WeakSet();
    restoreAdPlayback();
  }

  function restoreAdPlayback() {
    if (!adPlaybackState) {
      return;
    }
    const video = document.querySelector("video.html5-main-video");
    if (video) {
      video.muted = adPlaybackState.muted;
      video.volume = adPlaybackState.volume;
      video.playbackRate = adPlaybackState.playbackRate;
    }
    adPlaybackState = null;
  }

  function speedUpUnskippableAd() {
    const player = document.querySelector("#movie_player");
    const video = document.querySelector("video.html5-main-video");
    if (!player || !video || !player.classList.contains("ad-showing")) {
      restoreAdPlayback();
      return;
    }
    if (!adPlaybackState) {
      adPlaybackState = {
        muted: video.muted,
        playbackRate: video.playbackRate,
        volume: video.volume
      };
    }
    video.muted = true;
    video.playbackRate = 16;
    fastForwardAd(video);
    video.play().catch(onAdPlaybackError);
  }

  function fastForwardAd(video) {
    if (!Number.isFinite(video.duration) || video.duration <= 0) {
      return;
    }
    const adEnd = Math.max(0, video.duration - 0.1);
    if (video.currentTime < adEnd) {
      video.currentTime = adEnd;
    }
  }

  function onAdPlaybackError() {
    // Playback can be user-gesture gated; the skip observer remains active.
  }

  function setupAdSkipObserver() {
    if (!globalThis.YouTubeLeanCore.isWatchPath(window.location.pathname)) {
      return;
    }
    const player = document.querySelector("#movie_player");
    if (!player) {
      if (adSkipPlayerObserver) {
        return;
      }
      adSkipPlayerObserver = new MutationObserver(onAdPlayerRootMutations);
      adSkipPlayerObserver.observe(document.documentElement, {
        childList: true,
        subtree: true
      });
      return;
    }
    if (adSkipObserver) {
      return;
    }
    if (adSkipPlayerObserver) {
      adSkipPlayerObserver.disconnect();
      adSkipPlayerObserver = null;
    }
    handleAdPlayback();
    adSkipObserver = new MutationObserver(onAdPlayerMutations);
    adSkipObserver.observe(player, {
      attributes: true,
      attributeFilter: ["aria-disabled", "aria-hidden", "class", "disabled", "style"],
      childList: true,
      subtree: true
    });
  }

  function scheduleAdSkipObserver() {
    stopAdSkipObserver();
    setupAdSkipObserver();
  }

  function setupLeanHeader() {
    if (removeLeanHeader || document.querySelector("[data-test-skedpal='youtube-lean-header-search']")) {
      return;
    }

    const masthead = document.querySelector("ytd-masthead");
    if (!masthead) {
      return;
    }
    observeMastheadHeight(masthead);
    if (globalThis.YouTubeLeanCore.isWatchPath(window.location.pathname)) {
      return;
    }

    const form = document.createElement("form");
    const input = document.createElement("input");
    const button = document.createElement("button");
    const suggestions = document.createElement("div");
    form.className = "youtube-lean-header-search";
    form.dataset.testSkedpal = "youtube-lean-header-search";
    input.dataset.testSkedpal = "youtube-lean-header-search-input";
    input.name = "query";
    input.placeholder = "Search YouTube";
    input.type = "search";
    input.setAttribute("aria-autocomplete", "list");
    input.setAttribute("aria-controls", "youtube-lean-header-suggestions");
    button.dataset.testSkedpal = "youtube-lean-header-search-submit";
    button.textContent = "Search";
    button.type = "submit";
    suggestions.className = "youtube-lean-header-suggestions";
    suggestions.dataset.testSkedpal = "youtube-lean-header-suggestions";
    suggestions.id = "youtube-lean-header-suggestions";
    suggestions.setAttribute("role", "listbox");
    form.append(input, button, suggestions);
    leanHeaderInput = input;
    leanHeaderSuggestions = suggestions;
    form.addEventListener("submit", onLeanHeaderSearchSubmit);
    input.addEventListener("input", onLeanHeaderSearchInput);
    input.addEventListener("keydown", onLeanHeaderSearchKeyDown);
    suggestions.addEventListener("click", onLeanHeaderSuggestionClick);
    masthead.append(form);

    removeLeanHeader = function removeHeader() {
      form.removeEventListener("submit", onLeanHeaderSearchSubmit);
      input.removeEventListener("input", onLeanHeaderSearchInput);
      input.removeEventListener("keydown", onLeanHeaderSearchKeyDown);
      suggestions.removeEventListener("click", onLeanHeaderSuggestionClick);
      cleanupHeaderSuggestions();
      form.remove();
    };
  }

  function clearHeaderSetupTimers() {
    for (const timer of headerSetupTimers) {
      window.clearTimeout(timer);
    }
    headerSetupTimers = [];
  }

  function scheduleLeanHeader() {
    clearHeaderSetupTimers();
    setupLeanHeader();
    for (const delay of [300, 1200]) {
      const timer = window.setTimeout(setupLeanHeader, delay);
      headerSetupTimers.push(timer);
    }
  }

  function hideShortsShelves() {
    const labelSelectors = [
      "yt-section-header-view-model span",
      "ytd-rich-shelf-renderer #title",
      "ytd-reel-shelf-renderer #title"
    ];
    const labels = document.querySelectorAll(labelSelectors.join(", "));

    for (const label of labels) {
      if (!globalThis.YouTubeLeanCore.isShortsLabel(label.textContent)) {
        continue;
      }

      const shelf = label.closest("grid-shelf-view-model, ytd-rich-section-renderer, ytd-item-section-renderer, ytd-reel-shelf-renderer, ytd-rich-shelf-renderer");
      if (shelf) {
        shelf.setAttribute("data-youtube-lean-shorts-shelf", "hidden");
        shelf.setAttribute("data-test-skedpal", "youtube-lean-shorts-shelf");
      }
    }
  }

  function clearShortsCleanupTimers() {
    for (const timer of shortsCleanupTimers) {
      window.clearTimeout(timer);
    }
    shortsCleanupTimers = [];
  }

  function scheduleShortsCleanups() {
    stopMastheadHeightObserver();
    clearShortsCleanupTimers();
    clearHeaderSetupTimers();
    stopAdSkipObserver();
    if (removeLeanHeader) {
      removeLeanHeader();
      removeLeanHeader = null;
    }
    for (const delay of [0, 600, 1800]) {
      const timer = window.setTimeout(hideShortsShelves, delay);
      shortsCleanupTimers.push(timer);
    }
  }

  function teardown() {
    if (removeListeners) {
      removeListeners();
      removeListeners = null;
    }
    stopMastheadHeightObserver();
    clearShortsCleanupTimers();
    stopAdSkipObserver();
  }

  function onPageHide() {
    teardown();
  }

  function setupListeners() {
    window.addEventListener("yt-navigate-finish", onNavigationFinished, true);
    window.addEventListener("pagehide", onPageHide, true);
    document.addEventListener("pointerover", onTilePointerOver, true);
    document.addEventListener("mouseover", onTileMouseOver, true);
    document.addEventListener("click", onTopbarLogoClick, true);

    return function removeAllListeners() {
      window.removeEventListener("yt-navigate-finish", onNavigationFinished, true);
      window.removeEventListener("pagehide", onPageHide, true);
      document.removeEventListener("pointerover", onTilePointerOver, true);
      document.removeEventListener("mouseover", onTileMouseOver, true);
      document.removeEventListener("click", onTopbarLogoClick, true);
    };
  }

  updateRouteState();
  removeListeners = setupListeners();
})();
