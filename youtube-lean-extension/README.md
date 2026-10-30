# YouTube Lean Player

Personal unpacked Chrome MV3 extension that combines conservative request filters with a minimal YouTube interface.

## What it does

- Blocks requests to dedicated Google ad hosts and a small set of YouTube ad endpoints.
- Routes Home and the YouTube logo to a tiny local search page, so the expensive Home feed never loads.
- Shows up to 12 data-only cards from the user's regular YouTube Home response on that landing page.
- Uses a responsive Home-card grid and preserves channel, view-count, and publish-age metadata when YouTube provides it.
- Replaces the watch-page masthead controls with a compact search box that returns to the local results page.
- Fades the compact watch-page masthead until it is hovered or keyboard-focused, keeping the video visually dominant.
- Provides the same suggestion dropdown and arrow-key search selection in the compact watch-page search box.
- Preconnects to YouTube from the local page before a video is selected, avoiding a cold connection for the next watch page.
- Carries the selected thumbnail into a short video skeleton before navigation, avoiding an abrupt card-to-watch-page handoff.
- Shows live YouTube search suggestions on that local search page, with arrow-key navigation and Enter to select.
- Renders search results locally with a lazy thumbnail plus title, channel, views, and publish age; video links open a minimal player shell over a YouTube watch page so the official embedded player receives a valid YouTube referrer. Captions are enabled by default when available and fullscreen is supported.
- Loads additional lightweight search cards as the user scrolls, using YouTube's search continuation data.
- Uses a passive watch-page observer to click a visible Skip Ad button immediately, with no repeating timer.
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

## Validation

```powershell
node tests/lean-core.test.js
node tests/search-core.test.js
node tests/youtube-search-core.test.js
node tests/home-cache-core.test.js
node tests/player-core.test.js
node tests/search-page-scripts.test.js
node tests/watch-masthead-style.test.js
node --check src/content.js
Get-Content -Raw manifest.json | ConvertFrom-Json | Out-Null
Get-Content -Raw rules/youtube-ad-filters.json | ConvertFrom-Json | Out-Null
```
