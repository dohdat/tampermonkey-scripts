# YouTube Lean Player

Personal unpacked Chrome MV3 extension that combines conservative request filters with a minimal YouTube interface.

## What it does

- Blocks requests to dedicated Google ad hosts and a small set of YouTube ad endpoints.
- Routes Home and the YouTube logo to a tiny local search page, so the expensive Home feed never loads.
- Shows up to 12 data-only cards from the user's regular YouTube Home response on that landing page.
- Keeps cached Home cards fixed for 10 minutes, then refreshes them automatically on your next Home visit; you can also refresh them manually at any time.
- Reconciles refreshed Home cards by video ID, preserving a card while it is hovered or focused instead of rebuilding the grid beneath it.
- Uses a responsive Home-card grid and preserves channel, view-count, and publish-age metadata when YouTube provides it.
- Keeps only a subdued YouTube logo on watch pages, hiding masthead controls so the video remains the focus.
- Preconnects to YouTube from the local page before a video is selected, avoiding a cold connection for the next watch page.
- Carries the selected thumbnail into a short video skeleton before navigation, avoiding an abrupt card-to-watch-page handoff.
- Shows live YouTube search suggestions on that local search page, with arrow-key navigation and Enter to select.
- Renders search results locally with a lazy thumbnail plus title, channel, views, and publish age; video links open the regular YouTube watch player.
- Reserves the watch-page scrollbar gutter before the regular player initializes, preventing a late scrollbar from changing its size.
- Pins the regular YouTube player to a centered 16:9 frame below the dynamically measured masthead, so YouTube's late layout calculation cannot move or resize it.
- Releases that frame in native fullscreen, preserving YouTube's full-viewport player geometry and in-video controls.
- Uses that same 16:9 frame for the click-transition thumbnail, keeping the handoff into video playback visually consistent.
- Keeps the transition thumbnail at full size throughout its loading animation instead of scaling it up into the player frame.
- Loads additional lightweight search cards as the user scrolls, using YouTube's search continuation data.
- Waits for the native player, then uses a passive observer to click current and legacy Skip Ad buttons as soon as YouTube enables them.
- Mutes and fast-forwards an unskippable in-player ad, then restores the previous sound and playback rate for the video.
- Hides the transient ad information and CTA layers while the native player skips or fast-forwards an ad.
- Removes the persistent sidebar plus current, legacy, and view-model-based Shorts shelves, promoted cards, side recommendations, comments, and live chat.
- Limits extension work on search pages: ad checks run only on video pages, Shorts cleanup is route-bound, and off-screen results defer rendering.
- Suppresses video-tile hover events that trigger thumbnail previews; clicking a normal video link still works.

It deliberately does **not** block `googlevideo.com` or broad YouTube API requests, since those rules commonly break ordinary playback. YouTube can change how ads are delivered, so no extension can promise permanent, complete ad filtering.

## Install locally

1. Open `chrome://extensions` in Chromium.
2. Enable **Developer mode**.
3. Select **Load unpacked** and choose this `youtube-lean-extension` folder.
4. Open or reload YouTube.

To disable it, toggle the extension off from `chrome://extensions`; it makes no changes to your browser profile beyond the loaded extension.

## SkedPal window shortcut

`Ctrl+Shift+9` is a global command that separates normal Chrome tabs into two windows: every tab whose title contains `SkedPal` goes into one window, and all other normal tabs go into the other. It reuses those windows on later runs, avoiding Chrome's new-window offset. The updated `TypeClipboard.ahk` maps `F6` to this command and then switches between SkedPal and the last app.

## Validation

```powershell
node tests/lean-core.test.js
node tests/search-core.test.js
node tests/youtube-search-core.test.js
node tests/home-cache-core.test.js
node tests/home-card-reconciliation.test.js
node tests/home-refresh.test.js
node tests/search-page-scripts.test.js
node tests/watch-masthead-style.test.js
node tests/loading-thumbnail-layout.test.js
node tests/manifest-scripts.test.js
node tests/masthead-height-observer.test.js
node tests/ad-skip-observer.test.js
node tests/ad-overlay-style.test.js
node --check src/content.js
Get-Content -Raw manifest.json | ConvertFrom-Json | Out-Null
Get-Content -Raw rules/youtube-ad-filters.json | ConvertFrom-Json | Out-Null
```
