# Revised Implementation Plan: Native YouTube Lean Home

## Confirmed approach

Do not replace Home cards. Keep YouTube's own Home feed, card elements, and click handlers in place; style that feed into the Lean Home presentation. Dedicated Chromium proved real native cards use `Page.navigatedWithinDocument` to reach watch pages, while injected links forced a fresh document load.

The scope remains Home-card playback performance. The separate extension search page remains available for explicit searches. No ad-blocking behavior or permission will be added.

## Changes Required

### 1. Stop redirecting YouTube Home to the extension page

**Files:** `src/content.js`, `tests/lean-home-route.test.js`.

**Change:** Replace the `/` branch's `window.location.replace(search.html)` with the normal Lean route attributes and Home lifecycle. Preserve the existing `yt-navigate-finish` listener so a Home-to-watch SPA navigation switches to the current theater layout without a document reload.

**Rationale:** The browser stays on `youtube.com`, retaining the initialized application and its own card router.

### 2. Style and trim native Home cards rather than injecting replacements

**Files:** new `styles/lean-home.css`, `manifest.json`, `tests/lean-home-style.test.js`.

**Change:** Add narrowly scoped Home-only selectors under `html[data-youtube-lean-home="true"]` for the observed native hierarchy:

```css
html[data-youtube-lean-home="true"] ytd-rich-grid-renderer #contents { /* Lean grid */ }
html[data-youtube-lean-home="true"] ytd-rich-item-renderer { /* Lean card shell */ }
html[data-youtube-lean-home="true"] .ytLockupViewModelHost { /* card details */ }
```

Retain native `<a href="/watch?v=...">` nodes untouched. Display only the first twelve rich-grid cards and hide later grid entries, Lean-excluded shelves/Shorts elements, and nonessential Home chrome. Never hide `ytd-app`, any of the first twelve card nodes, or their event targets.

**Rationale:** Native cards retain YouTube's trusted SPA routing and preloading semantics, while matching the density of the former lightweight twelve-card Home page.

### 3. Preserve watch layout and explicit search behavior

**Files:** `src/content.js`, `styles/lean.css`, existing watch/search tests as needed.

**Change:** Keep the current watch player geometry, masthead behavior, Shorts cleanup, topbar/search routing, and `search.html` query flow. The extension search page is no longer the default Home target; it remains an explicit search-result surface.

**Rationale:** This fixes the slow route without broadening scope into a separate in-page search implementation.

## Testing Strategy

- Assert Home does not redirect to `chrome.runtime.getURL("search.html")` and retains Lean route attributes.
- Assert the Home stylesheet scopes all rules under the Home attribute, limits only later native grid items, and has no selector that hides `ytd-app` or the first twelve native card anchors.
- Run every local test, script syntax checks, manifest JSON parsing, and `git diff --check` from `youtube-lean-extension`.
- In dedicated Chromium debug, navigate to `https://www.youtube.com/`; confirm the address remains YouTube and native card anchors are present. Physically click a visible native card and require `Page.navigatedWithinDocument` rather than `Page.frameNavigated`, then confirm the watch player is ready/playing with the Lean theater layout and no runtime exception.

## Rollback Plan

Restore the original Home redirect block in `src/content.js` and remove `styles/lean-home.css` from the manifest. The extension search page and watch layout remain intact.

## Detailed Todo

- [DONE] Remove the forced extension-page Home redirect and retain Home route state.
- [REVERTED] Add scoped, twelve-card native-feed Lean Home CSS and manifest registration.
- [DONE] Add focused route tests without changing native anchor behavior.
- [DONE] Run complete local validation.
- [DONE] Prove a real native Home-card click uses YouTube SPA navigation in dedicated Chromium.
