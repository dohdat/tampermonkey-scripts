(function () {
  "use strict";

  let removeListeners = null;
  let shortsCleanupTimers = [];

  function updateRouteState() {
    const pathname = window.location.pathname;
    if (globalThis.YouTubeLeanCore.isHomePath(pathname)) {
      document.documentElement.setAttribute("data-test-skedpal", "youtube-lean-root");
      document.documentElement.setAttribute(globalThis.YouTubeLeanConstants.homeAttribute, "true");
      document.documentElement.setAttribute(globalThis.YouTubeLeanConstants.leanAttribute, "true");
      document.documentElement.setAttribute("data-youtube-lean-watch", "false");
      scheduleShortsCleanups();
      return;
    }

    const isWatchPage = globalThis.YouTubeLeanCore.isWatchPath(pathname);
    document.documentElement.setAttribute("data-test-skedpal", "youtube-lean-root");
    document.documentElement.setAttribute(globalThis.YouTubeLeanConstants.homeAttribute, String(globalThis.YouTubeLeanCore.isHomePath(pathname)));
    document.documentElement.setAttribute(globalThis.YouTubeLeanConstants.leanAttribute, "true");
    document.documentElement.setAttribute("data-youtube-lean-watch", String(isWatchPage));
    if (globalThis.YouTubeLeanCore.isShortsPath(pathname)) {
      window.location.replace(globalThis.YouTubeLeanConstants.youtubeHomeUrl);
      return;
    }

    scheduleShortsCleanups();
  }

  function onNavigationFinished() {
    updateRouteState();
  }

  function onBackspace(event) {
    if (event.key !== "Backspace" || event.defaultPrevented || event.isComposing ||
        event.altKey || event.ctrlKey || event.metaKey || event.shiftKey ||
        globalThis.YouTubeLeanCore.isHomePath(window.location.pathname)) {
      return;
    }

    const { textEntrySelector, youtubeHomeUrl } = globalThis.YouTubeLeanConstants;
    if (event.composedPath().some((target) =>
      target.isContentEditable || target.matches?.(textEntrySelector))) {
      return;
    }

    event.preventDefault();
    event.stopImmediatePropagation();
    if (!event.repeat) {
      window.location.replace(youtubeHomeUrl);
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
    clearShortsCleanupTimers();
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
    clearShortsCleanupTimers();
  }

  function onPageHide(event) {
    if (!event.persisted) {
      teardown();
    }
  }

  function setupListeners() {
    window.addEventListener("yt-navigate-finish", onNavigationFinished, true);
    window.addEventListener("pagehide", onPageHide, true);
    window.addEventListener("keydown", onBackspace, true);
    document.addEventListener("pointerover", onTilePointerOver, true);
    document.addEventListener("mouseover", onTileMouseOver, true);

    return function removeAllListeners() {
      window.removeEventListener("yt-navigate-finish", onNavigationFinished, true);
      window.removeEventListener("pagehide", onPageHide, true);
      window.removeEventListener("keydown", onBackspace, true);
      document.removeEventListener("pointerover", onTilePointerOver, true);
      document.removeEventListener("mouseover", onTileMouseOver, true);
    };
  }

  updateRouteState();
  removeListeners = setupListeners();
})();
