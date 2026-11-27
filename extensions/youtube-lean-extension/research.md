# Research: Clean-room YouTube Ad Handling

## Scope and constraints

- User requested a broader ad-handling rebuild after comparing a locally downloaded third-party extension, plus removal of every thumbnail/loading handoff.
- The implementation must be independent. The downloaded extension is only architectural evidence; none of its bundled code, rule bundles, remote endpoints, or branding will be copied.
- Keep this extension scoped to YouTube. Do not add `<all_urls>`, telemetry, a remote rule feed, broad `googlevideo.com` blocking, or an unbounded storage service.

## Current architecture

```
Home/search page
  search.js -> buildLeanWatchUrl(videoId, thumbnail) -> watch URL fragment
  video-transition.js -> thumbnail overlay -> player ready heuristic

Watch page
  static DNR rules -> block a few known hosts/endpoints
  content.js MutationObserver -> click enabled skip control
                              -> mute, 16x, seek an unskippable ad
```

### Current files and data flow

- `manifest.json:12-40` grants only `declarativeNetRequest` and YouTube/ad-host access. It injects the isolated content script at `document_start`.
- `rules/youtube-ad-filters.json:1-55` contains two third-party host blocks, two YouTube ad endpoint blocks, and one search header rule.
- `src/content.js:30-61` routes Home to `search.html` and starts the thumbnail transition on watch URLs.
- `src/content.js:302-421` is the current late fallback: it observes player mutations, clicks an enabled Skip button, or speeds/seeks an unskippable ad.
- `src/search.js:132-151` deliberately waits before navigating a clicked card. `src/core/lean-core.js:32-47` appends the thumbnail to the watch URL fragment. Those two paths exist only for the loading-thumbnail handoff.
- `src/video-transition.js` and `src/core/video-transition-core.js` own the watch-page overlay and its player-state heuristic. They are the source of the reported flicker because YouTube exposes transient ready/playback states during ad setup.

## Downloaded-extension observations (architecture only)

The local downloaded package is version 7.2.6 and has a broad manifest: all-sites content injection, `declarativeNetRequest`, `webRequest`, `storage`, `alarms`, tabs, and web-navigation permissions. It combines:

1. network rules,
2. cosmetic selectors,
3. player-response field pruning,
4. media-playlist pruning,
5. skip/fast-forward fallbacks, and
6. periodic remote rule retrieval.

The useful independent ideas are layered handling and narrow fallbacks. Its broad permissions, remote rule service, telemetry-oriented background behavior, and bundled implementation are out of scope.

## Prior regression and implications

The earlier main-world attempt replaced `ytInitialPlayerResponse` with a global accessor. That disrupted YouTube initialization and caused the masthead/player layout regression. A replacement must not define setters/getters for YouTube globals and must not alter non-player request bodies.

## Proposed clean-room architecture

```
static DNR rules (packaged, YouTube-only)
        |
        v
main-world response sanitizer (player endpoints only)
  - mutates parsed player JSON fields only
  - never hooks global initial-player setters
  - leaves media responses and unrelated YouTube APIs untouched
        |
        v
existing isolated content fallback
  - skip enabled buttons
  - fast-forward only while `ad-showing`
```

### Layer 1: packaged DNR

Expand only tightly scoped YouTube ad request patterns, preserving the existing search header exception. Rules will remain in the repository and be reviewed/tested with the manifest; they will not be downloaded at runtime.

### Layer 2: player-response sanitizer

Create an isolated, testable core that recursively removes only known player-ad payload keys (`adPlacements`, `playerAds`, and `adSlots`) from JSON objects.

Create a separate main-world runtime that applies the core only to known player-response request paths. It must:

- leave initial global setters/getters alone;
- leave media/DASH/HLS responses alone;
- preserve original response status, headers, and non-target payloads;
- support teardown on `pagehide`;
- have no Chrome API dependency in the main-world file.

### Layer 3: existing fallback

Retain the current observer and enabled-button predicate. It is useful when a delivery variant bypasses the earlier layers. No new broad media/M3U interception will be added in this iteration, because it risks playback buffering and does not satisfy the extension's lightweight contract.

### Transition removal

Remove all click-to-watch visual handoff code rather than tuning its heuristic:

- remove thumbnail URL-fragment construction;
- remove `video-transition` scripts, constants, styles, and tests;
- make search-card navigation immediate;
- remove the search-page loading skeleton and its CSS/animation if it becomes unused.

## Risks and mitigations

| Risk | Mitigation |
| --- | --- |
| YouTube changes player payloads | Keep key/path scope narrow and test fixtures explicit. Existing skip fallback remains. |
| Response interception breaks player startup | No global property setter, no generic Fetch/XHR hook, and browser verification from a real Home card. |
| Playback breaks from media blocking | Do not block `googlevideo.com` or rewrite playlists/media. |
| Permission/supply-chain expansion | No `<all_urls>`, no remote config, no external rule downloading. |
| Existing layout regresses | Validate masthead attributes and fixed player geometry in Chromium before handoff. |

## Validation evidence required

1. Unit tests for key pruning, target URL recognition, response pass-through, and listener cleanup.
2. Existing extension test suite, syntax checks, manifest/rules JSON parsing, and `git diff --check`.
3. Chromium debug profile: use the extension Home page, click an actual rendered Home card, confirm no thumbnail/loading overlay, no masthead/player geometry regression, and an ad-free content start or fallback behavior.

---

# Research: Native-SPA Lean Home

## Goal

Keep the current Lean Home visual design and card/cache behavior, but host it in the existing `youtube.com` document. A click on a Lean card must remain a normal relative YouTube watch link so YouTube's own document-level router handles it as a trusted SPA navigation rather than a new document load.

## Current navigation flow

```text
https://www.youtube.com/
  content.js:updateRouteState() (src/content.js:25-32)
  -> chrome.runtime.getURL("search.html")
  -> window.location.replace(chrome-extension://.../search.html)
  -> search.js renders cached/fetched Home cards
  -> <a href="https://www.youtube.com/watch?v=..."></a> (src/search.js:124-155)
  -> full top-level document navigation back to YouTube
  -> YouTube bootstraps the player again
```

This cross-origin round trip is the measured 3-5 second wait. It is independent of the removed built-in ad-blocking code. Native YouTube cards stay in the existing `youtube.com` document and are intercepted by YouTube's SPA router, which is why they feel immediate.

## Relevant implementation details

- `manifest.json:16-28` injects an isolated, document-start content-script bundle on YouTube. It can create a root in the live document without adding any new permission.
- `src/content.js:25-51` owns route transitions. The `/` branch is the only forced jump to `search.html`; the `/watch` branch already applies the theater attributes.
- `src/content.js:53-60` listens to YouTube's `yt-navigate-finish` lifecycle. This is the correct route boundary for mounting Home and unmounting it on a watch navigation.
- `src/search.js:334-494` contains the established Home behavior: preserve cards while the user hovers/focuses one, read/write IndexedDB cache, refresh only if cache is ten minutes old, and retain current cards on manual-refresh failure.
- `src/core/home-cache.js:4-72` and `src/core/home-cache-core.js:4-27` provide the existing IndexedDB cache contract. The Home controller should retain these semantics.
- `src/core/youtube-search-core.js:218-220` extracts the same signed-in Home cards from a `fetch("https://www.youtube.com/", { credentials: "include" })` response. That parser should be reused rather than depending on YouTube's volatile rendered-card DOM.
- `styles/search.css:202-254` defines the current Home grid/card appearance but is unscoped and must not be injected wholesale into YouTube. A new stylesheet must scope equivalent rules below a dedicated root, such as `[data-test-skedpal="youtube-lean-home"]`, so it cannot alter YouTube's regular elements.
- `styles/lean.css:121-144` owns the stable watch-player geometry. It must remain unchanged; the Home root needs a separate attribute to hide only `ytd-app` while Home is active, then restore it before an SPA watch transition.

## Proposed document lifecycle

```text
YouTube Home document
  -> content script mounts [data-test-skedpal="youtube-lean-home"]
  -> root renders cached cards immediately, then revalidates as today
  -> user clicks ordinary <a href="/watch?v=..."></a>
  -> root capture handler hides/removes itself without cancelling the event
  -> YouTube's own trusted click/router changes route in the same document
  -> yt-navigate-finish
  -> content script restores ytd-app and applies existing watch layout
```

The root must not call `window.location`, `history.pushState`, `preventDefault`, or synthesize a click for a card. Any of those would bypass or compete with YouTube's native router and reintroduce the latency problem.

## Risks and guardrails

- YouTube can replace route subtrees during SPA navigation. Mount against `document.body` and remove the root/restored visibility on both the direct card-click path and `yt-navigate-finish`/`pagehide` cleanup.
- The content script is isolated. Its DOM nodes are still part of the page event path, but the validation must prove an actual card click results in no document navigation and emits the normal YouTube route completion.
- Preserve named event handlers and explicit cleanup for the root, refresh button, pending timers, and abort controllers.
- The old extension search page may remain for explicit search results, but it must no longer be the default Home route or generate Home cards.

## Testable acceptance criteria

1. Loading `https://www.youtube.com/` leaves the browser on the YouTube origin and shows the Lean Home grid.
2. Home card links are same-origin relative `/watch?v=` anchors with no click-cancellation handler.
3. A real card click keeps the same document target, reaches `/watch`, and shows playback without a cross-document reload.
4. The existing cache and refresh behavior is retained.
5. Back/forward and direct watch navigation remove the Home root and restore the underlying YouTube app.
6. Search/Shorts/watch layout behavior remains intact and the extension continues to contain no ad-blocking implementation.

## Live validation correction

The proposed custom-card controller did not meet acceptance criterion 3. Dedicated Chromium showed its ordinary injected anchors caused `Page.frameNavigated` with a new document loader, even when the anchor used a YouTube-style class and was placed inside `ytd-app`.

The native Home cards behave differently. A real card click produced `Page.navigatedWithinDocument` from `/` to `/watch`, proving the expected SPA path. The current native card hierarchy is:

```text
ytd-browse
  ytd-two-column-browse-results-renderer
    ytd-rich-grid-renderer > #contents
      ytd-rich-item-renderer > #content
        yt-lockup-view-model
          div.ytLockupViewModelHost
            a.ytLockupViewModelContentImage[href^="/watch?v="]
```

Moving an actual native `ytLockupViewModelHost` into a temporary container within `ytd-app` preserved SPA navigation, but it would make the extension responsible for YouTube-owned render nodes and re-render recovery. The lower-risk architecture is therefore to keep native Home cards in their original hierarchy and use scoped CSS to present the Lean grid. That preserves YouTube's click behavior, metadata, feed updates, and player preloading without duplicating a Home fetch/cache controller.

## Performance refinement

Native Home retains more DOM than the former extension-page grid, which can make the initial screen feel heavy even though card navigation is instant. The current Lean Home page showed twelve cards. The lightweight native version will therefore display only the first twelve `ytd-rich-item-renderer` entries and hide additional rich-grid items and non-video shelves at the layout layer. The first twelve native card nodes, including their anchors, stay intact and continue to use YouTube's router.

This reduces visible layout/paint work and page density; it does not claim to remove YouTube's initial application bootstrap or feed network requests, which are necessary for native SPA navigation.
