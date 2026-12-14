# Tampermonkey scripts and browser extensions

## Browser extensions

| Project | Location | Local check |
| --- | --- | --- |
| SkedPal alternative | [Skedpal alternative](<extensions/Skedpal alternative/>) | `npm run test:coverage` |
| Ferber Check-In Timer | [Ferber Check-In Timer](<extensions/Ferber Check-In Timer/>) | `npm test` |
| Slack Sync Capture | [slack-sync-capture-extension](extensions/slack-sync-capture-extension/) | `node --check` on the JavaScript files |
| YouTube Lean | [youtube-lean-extension](extensions/youtube-lean-extension/) | `node --test` |

Run each check from its project directory. For a fresh unpacked install, use the paths under `extensions/`. Run `npm run sync:runtime` in SkedPal before loading its `out/` directory. Use `npm run reload:extension` there to refresh an existing installation.

Existing Windows installations use hidden junctions at the old root paths. A junction is a local filesystem link to the matching folder under `extensions/`. Chrome can keep using the registered paths and their extension IDs, settings, and data. Git tracks the projects under `extensions/`.

## Tools

- [Slack & GitLab AI Assistant](tools/ai-assistant/ai-assistant.user.js) adds writing and reply tools to Slack and GitLab composers. Its AI actions send message text to Groq.
- [Codex Review](tools/codex-review/) contains the Tampermonkey userscript, review launchers, and tests. [Raw userscript](https://raw.githubusercontent.com/dohdat/tampermonkey-scripts/main/tools/codex-review/code-review.js)
- [Jira Tools](tools/jira-tools/jira-tools.user.js) adds Jira shortcuts, Salesforce case links and URL markers, and troubleshooting and RCA prompts. [Raw userscript](https://raw.githubusercontent.com/dohdat/tampermonkey-scripts/refs/heads/main/tools/jira-tools/jira-tools.user.js)
- [RidoMovie Continue Watching + Favorites](tools/ridomovie/ridomovie.user.js) is a Tampermonkey userscript for watch history and favorites. [Raw userscript](https://raw.githubusercontent.com/dohdat/tampermonkey-scripts/main/tools/ridomovie/ridomovie.user.js)
- [RidoMovie for Android TV](tools/ridomovie/android-tv/) bundles the userscript with TV remote navigation, fullscreen playback, and ad blocking.
- [Rido sync](tools/ridomovie/watch-sync/) shares Favorites and playback positions between Android TV and the userscript.
- [Tubi Player Controls](tools/tubi-player/tubi-player.user.js) adds 10-second remote seeking and a redesigned loading screen to Tubi.
- [Cisco Webex Auto Join](tools/webex/cisco-webex-auto-join.user.js) joins Webex in the browser after confirming the microphone is muted and the camera is off.
- [TypeClipboard](tools/typeclipboard/) contains the launcher, controller helper, and machine-local settings and Python dependencies. Start [TypeClipboard.ahk](tools/typeclipboard/TypeClipboard.ahk) with AutoHotkey v1.
- [Codex skills](tools/codex-skills/) contains the skills maintained in this repo.

To switch an existing Tampermonkey installation to GitHub updates, open **Dashboard → Utilities → Import from URL** and import the raw userscript once. Tampermonkey checks `main` for newer `@version` values. Enable **Automatic installation** in Tampermonkey's **Script Update** settings to apply updates automatically.

## Archive

[archive](archive/) holds the historical undo patch and the unused PNG from the YouTube Lean icon work.

The former root `node_modules` contained a standalone Tailwind 4 install and is archived locally at `archive/local/node_modules`. SkedPal uses its own Tailwind dependency.
