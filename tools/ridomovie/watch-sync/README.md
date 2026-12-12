# Continue Watching sync

Rido TV and the standalone userscript share the current movie or episode and its playback position. A playing title saves a checkpoint every eight seconds and when paused or seeked. The relay checks for updates on open and about every 20 seconds. Remove and Clear All apply to connected devices. Each device still has its own Favorites.

Select **Sync devices** on the Continue Watching row and enter the same code on each device. On desktop or mobile, use userscript version 5.36 or later. Android TV needs version 1.3.0 or later.

## Deploy a personal relay

1. In this directory, sign in with `npx wrangler login`.
2. Generate 32 random bytes and encode them as base64url without padding. In Node, use `require('node:crypto').randomBytes(32).toString('base64url')`. Save the result under `SYNC_TOKEN` in a private JSON file outside this repository.
3. Run `npx wrangler deploy --secrets-file <path-to-private-json>`. Use the `rido-watch-sync.<subdomain>.workers.dev` address returned by Wrangler. The sync code is `<subdomain>.<SYNC_TOKEN>`.

The code authorizes access to this private Continue Watching list. Treat it like a password. The relay stores only watch entries and removal markers. TV stores the code using the Android Keystore and the userscript keeps it in Tampermonkey storage.

Run `node --test worker.test.mjs` to check relay authentication, playback updates, and deletion conflicts.
