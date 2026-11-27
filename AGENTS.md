# AGENTS
- Project mixes standalone Tampermonkey user scripts and Chrome MV3 extensions under `extensions/`. Keep instructions lean and practical.

## Guardrails
- Stick to plain JS/HTML/CSS already in use; avoid new build pipelines, bundlers, or frameworks.
- Maintain accurate Tampermonkey metadata blocks (name, namespace, version, match/grant). Bump `@version` when behavior changes.
- For the extension, preserve MV3 module service worker behavior; avoid persistent globals and keep background work minimal.
- No secrets in repo (OAuth client IDs stay placeholders). Pin external assets and add fallbacks if you must load from CDNs.
- Prefer IndexedDB (already used) over localStorage; avoid new storage backends unless justified.

## Coding Style
- Always add a `data-test-skedpal` attribute to any DOM elements you create or modify, to make debugging and test selectors stable and explicit.
- Any constants should be defined in `src/core/constants.js` or `src/ui/constants.js` as appropriate.
- Use theme.js colors and Tailwind classes consistently for UI elements; avoid hardcoded colors or styles.
- Reuse existing components, layout patterns, spacing, typography, and interaction styles before adding new UI so new features look and behave like the existing pages.
- Reuse shared icons before creating new SVGs. Any icon used in more than one place belongs in `src/ui/constants.js`; callers should import that constant instead of duplicating markup. For icon-only buttons, use `buildIconButton` from `src/ui/icon-button.js`, and add or reuse presets/variants when an action pattern repeats so repeated actions stay visually consistent.
- Favor small, single-purpose functions and composable helpers; keep shared utilities in `src/ui/utils.js` or nearby.
- Be defensive with DOM access (null checks, stable selectors). Avoid brittle selectors tied to cosmetic changes on target sites.
- For CSS, edit `styles/tailwind.input.css` and rebuild `styles/tailwind.css` with  
  `npm run build:css`.
- Any code that adds an event listener **must also define explicit cleanup**.
- Do not add event listeners without a clear removal path.
- Prefer patterns where adding a listener returns a cleanup function.
- Avoid anonymous functions in `addEventListener`, handlers must be named so they can be removed.
- Clean up listeners on:
  - DOM removal
  - feature teardown
  - navigation or reinjection
  - extension service worker shutdown paths

### Preferred pattern

```js
function setupResizeListener() {
  window.addEventListener("resize", onResize);

  return () => {
    window.removeEventListener("resize", onResize);
  };
}
```
## Testing & Validation
- Add unit tests for any new features or logic changes to prevent regressions.
- After any code changes, always run `npm run test:coverage` to confirm functionality and prevent regressions.
- After Skedpal extension changes, run `npm run reload:extension` from `extensions/Skedpal alternative` to reload the unpacked extension in regular Chrome. If the helper cannot auto-detect the current extension ID, pass `-- -ExtensionUrl "<current chrome-extension://.../pages/index.html?...>"` or set `SKEDPAL_EXTENSION_ID`.
- Do not perform Chrome DevTools MCP, browser-target, or live DOM checks by default. Use them only when the user asks for browser verification, `npm run reload:extension` fails, or the bug cannot be validated with tests and reload alone.
- Do not add coverage excludes for app code, test files, or feature folders. The only allowed coverage exclude is `vendor/**`; if coverage needs scoping, use `include` rules instead of new excludes.
- Ensure single injection guard, external libs load with fallbacks, and UI still usable with slow networks.
- Scheduler extension: load unpacked, exercise Tasks/TimeMaps/Schedule tabs, run **Reschedule Now**, and confirm events respect deadlines, priorities, and allowed TimeMaps within the 14-day horizon.
- Storage changes: verify IndexedDB migrations keep existing user data; avoid destructive schema tweaks without migration steps.
- Networked features: handle auth failures and rate limits gracefully; log errors to console, not alerts.


## File Organization
- Use `extensions/<project>/` for browser extensions, `tools/<tool-name>/` for standalone tools, and `archive/` for historical artifacts. The root [README](README.md) lists entry points and their working directories.
- On Windows, an extension folder name at the repo root can be a hidden junction for an existing Chrome registration. Use the Git-tracked paths under `extensions/` for builds, diffs, and edits.
- Group code by feature folders already present (`background`, `core`, `data`, `ui`, `ui/tasks`, `ui/state`); place new files alongside related code rather than growing a single file past the 600-line cap.
- Keep `manifest.json` host permissions tight and scope additions to what is strictly required.
- Images/assets live in `icons/`; vendorized libraries belong in `vendor/` and should be versioned.

## Chrome Debug
- Use this section only for explicit browser debugging, reload failures, or user-requested live verification. Do not proactively inspect Chrome/DevTools after normal code changes.
- The launcher should use Chromium for extension debugging:
  `C:\Users\datd\AppData\Local\Chromium\Application\chrome.exe`
- The launcher uses a persistent debug profile at `C:\Users\datd\AppData\Local\codex-chrome-profile`, so it must not touch the main Chrome profile or its cookies/sessions.
- The launcher can be overridden with `CHROME_DEBUG_PROFILE_DIR`, but it should still point to a dedicated debug profile, not a daily-use profile.
- Enhanced Safe Browsing must be off in the dedicated debug profile when loading unpacked extensions; Chromium ignores `--load-extension` for profiles opted into Enhanced Safe Browsing.
- Signing into the dedicated debug profile can turn Enhanced Safe Browsing back on via sync or account policy, so re-check `Default\\Preferences` if unpacked loading suddenly stops working again.
- Do not launch debug against `C:\Users\datd\AppData\Local\Google\Chrome\User Data\Default` or any real daily-use profile.
- Codex is configured with `chrome-devtools-mcp` in `C:\Users\datd\.codex\config.toml` and connects through `--browser-url=http://127.0.0.1:9222`.
- Fast path for "open Chromium debug": first try to reuse the existing debugging session. Run `Invoke-RestMethod -Uri "http://127.0.0.1:9222/json/list" -TimeoutSec 3` and inspect the returned `page` and `service_worker` targets before launching anything.
- If the endpoint returns an extension `page` target and the MV3 `service_worker`, do not kill or relaunch Chromium. Attach to that target, or navigate the existing page target to the desired view with DevTools/CDP.
- If the page target is `chrome-error://chromewebdata/`, keep the same Chromium process and navigate the target again to `chrome-extension://<current-debug-profile-extension-id>/pages/index.html?view=tasks`; do not restart Chromium just for this.
- If the Chrome DevTools MCP has no selected page or returns an empty page list while `http://127.0.0.1:9222/json/list` shows valid targets, use the raw DevTools target from `json/list` instead of restarting Chromium or searching for other browser tools.
- If the endpoint returns only non-extension targets, targets like `http://alternative/out`, or no MV3 service worker, treat it as a bad stale launch. Close only the dedicated debug Chromium process, then relaunch with the repo launcher below.
- If Chromium shows `Error Loading Extension` for `D:\tampermonkey-scripts\Skedpal`, the launch command split the `Skedpal alternative` path at the space. Dismiss the dialog, close only the dedicated debug Chromium process, and relaunch with `npm run debug:chromium` or the `-ForceRelaunch` command below.
- Only launch Chromium when the `9222` endpoint is unavailable or the existing `9222` session is the bad stale launch described above. From `extensions/Skedpal alternative`, run the launcher script; it handles spaces in the extension path when passing it to Chromium:
  ```powershell
  npm run debug:chromium
  ```
- If the stale "Error Loading Extension" dialog is already open, run:
  ```powershell
  npm run sync:runtime
  powershell -NoProfile -ExecutionPolicy Bypass -File scripts/open-chromium-debug.ps1 -ForceRelaunch
  ```
- A clean launch must show both an extension page target or `chrome://newtab` plus the MV3 service worker target `chrome-extension://<current-debug-profile-extension-id>/src/background/background.js`. If the service worker is missing, the extension did not load cleanly.
- If debugging the extension directly, open URLs like `chrome-extension://<current-debug-profile-extension-id>/pages/index.html?view=tasks`.
- Do not hardcode an old extension ID in docs or scripts. Read the current extension ID from `http://127.0.0.1:9222/json/list` by using the host from an existing `chrome-extension://...` page or service worker URL.
- The launcher should auto-reload extension pages on startup through DevTools; if a startup tab is still blocked, navigate the existing extension page target again once the browser is up.
- When explicitly verifying extension load through DevTools, a `chrome-extension://...` page target by itself is not enough to prove success; verify the document is not `chrome-error://chromewebdata/` and confirm the MV3 service worker target is present.

## Quick Review Checklist
- Metadata/version updated for user scripts; manifest and permissions remain minimal.
- Scheduling changes keep deadline/priority/TimeMap rules intact; background service worker remains lightweight.
- Tailwind rebuilt when HTML changes affect styles; generated CSS not edited by hand.

## Commit Message
- Always include a suggested commit message when making changes.
- Keep messages short, descriptive, and scoped to the change.
- Format: `<type>: <what changed>`
- Keep the final Codex response terse by default: 1-2 short lines, with extra detail only when requested or necessary for a blocker.

Example:
- `fix(favorites): hide sections with only future-scheduled tasks`
