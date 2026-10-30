(function () {
  "use strict";

  let removeListeners = null;
  let shortsCleanupTimers = [];
  let headerSetupTimers = [];
  let adSkipSetupTimers = [];
  let adSkipObserver = null;
  let headerSuggestionsTimer = null;
  let headerSuggestionsRequest = null;
  let headerSuggestionIndex = -1;
  let leanHeaderInput = null;
  let leanHeaderSuggestions = null;
  let removeLeanHeader = null;
  let leanPlayerSetupTimers = [];
  let removeLeanPlayer = null;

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

    if (globalThis.YouTubeLeanCore.isShortsPath(pathname)) {
      window.location.replace("https://www.youtube.com/");
      return;
    }

    if (globalThis.YouTubeLeanCore.isLeanPlayerRequest(pathname, window.location.search)) {
      scheduleLeanPlayer();
      return;
    }

    scheduleShortsCleanups();
    scheduleLeanHeader();
    scheduleAdSkipObserver();
  }

  function onNavigationFinished() {
    removeLeanPlayerShell();
    if (removeLeanHeader) {
      removeLeanHeader();
      removeLeanHeader = null;
    }
    updateRouteState();
  }

  function clearLeanPlayerSetupTimers() {
    for (const timer of leanPlayerSetupTimers) {
      window.clearTimeout(timer);
    }
    leanPlayerSetupTimers = [];
  }

  function removeLeanPlayerShell() {
    clearLeanPlayerSetupTimers();
    if (removeLeanPlayer) {
      removeLeanPlayer();
      removeLeanPlayer = null;
    }
  }

  function setupLeanPlayer() {
    if (removeLeanPlayer || !document.body || !globalThis.YouTubeLeanCore.isLeanPlayerRequest(window.location.pathname, window.location.search)) {
      return;
    }
    const videoId = globalThis.YouTubeLeanPlayerCore.getVideoId(window.location.search);
    const embedUrl = globalThis.YouTubeLeanPlayerCore.buildEmbedUrl(videoId);
    if (!embedUrl) {
      return;
    }

    const shell = document.createElement("section");
    const toolbar = document.createElement("div");
    const backLink = document.createElement("a");
    const hint = document.createElement("p");
    const iframe = document.createElement("iframe");
    shell.id = "youtube-lean-player-overlay";
    shell.dataset.testSkedpal = "youtube-lean-player-overlay";
    toolbar.className = "youtube-lean-player-toolbar";
    toolbar.dataset.testSkedpal = "youtube-lean-player-toolbar";
    backLink.className = "youtube-lean-player-back";
    backLink.dataset.testSkedpal = "youtube-lean-player-back";
    backLink.href = getLocalSearchPageUrl() || "https://www.youtube.com/";
    backLink.textContent = "Back to YouTube";
    hint.className = "youtube-lean-player-hint";
    hint.dataset.testSkedpal = "youtube-lean-player-hint";
    hint.textContent = "Captions are enabled when available. Use the player's fullscreen control for a larger view.";
    iframe.allow = "accelerometer; autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture";
    iframe.allowFullscreen = true;
    iframe.className = "youtube-lean-player-frame";
    iframe.dataset.testSkedpal = "youtube-lean-player-frame";
    iframe.referrerPolicy = "strict-origin-when-cross-origin";
    iframe.src = embedUrl;
    iframe.title = "YouTube video player";
    toolbar.append(backLink, hint);
    shell.append(toolbar, iframe);
    document.body.append(shell);

    removeLeanPlayer = function removePlayer() {
      shell.remove();
    };
  }

  function scheduleLeanPlayer() {
    removeLeanPlayerShell();
    setupLeanPlayer();
    for (const delay of [120, 600]) {
      const timer = window.setTimeout(setupLeanPlayer, delay);
      leanPlayerSetupTimers.push(timer);
    }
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
    const skipButtons = document.querySelectorAll(globalThis.YouTubeLeanConstants.adSkipSelector);
    for (const button of skipButtons) {
      if (button.getClientRects().length > 0 && !button.disabled) {
        button.click();
        return true;
      }
    }
    return false;
  }

  function onAdPlayerMutations() {
    clickVisibleAdSkipButton();
  }

  function stopAdSkipObserver() {
    if (adSkipObserver) {
      adSkipObserver.disconnect();
      adSkipObserver = null;
    }
  }

  function setupAdSkipObserver() {
    if (adSkipObserver || !globalThis.YouTubeLeanCore.isWatchPath(window.location.pathname)) {
      return;
    }
    const player = document.querySelector("#movie_player");
    if (!player) {
      return;
    }
    clickVisibleAdSkipButton();
    adSkipObserver = new MutationObserver(onAdPlayerMutations);
    adSkipObserver.observe(player, {
      attributes: true,
      attributeFilter: ["class", "disabled"],
      childList: true,
      subtree: true
    });
  }

  function clearAdSkipSetupTimers() {
    for (const timer of adSkipSetupTimers) {
      window.clearTimeout(timer);
    }
    adSkipSetupTimers = [];
  }

  function scheduleAdSkipObserver() {
    clearAdSkipSetupTimers();
    stopAdSkipObserver();
    setupAdSkipObserver();
    for (const delay of [400, 1500]) {
      const timer = window.setTimeout(setupAdSkipObserver, delay);
      adSkipSetupTimers.push(timer);
    }
  }

  function setupLeanHeader() {
    if (removeLeanHeader || document.querySelector("[data-test-skedpal='youtube-lean-header-search']")) {
      return;
    }

    const masthead = document.querySelector("ytd-masthead");
    if (!masthead) {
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
    removeLeanPlayerShell();
    clearShortsCleanupTimers();
    clearHeaderSetupTimers();
    clearAdSkipSetupTimers();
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
    removeLeanPlayerShell();
    clearShortsCleanupTimers();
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
