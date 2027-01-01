# Continue Watching and Favorites sync

Rido TV and the standalone userscript share Favorites and the current movie or episode and its playback position. A playing title saves a checkpoint every eight seconds and when paused or seeked. The relay checks for updates on open and about every 20 seconds. Remove and Clear All apply to the corresponding list on connected devices.

Select **Sync devices** on the Continue Watching row and enter the same code on each device. Favorites sync requires userscript 5.40 or Android TV 1.5.1 and the updated relay. Each updated device merges its existing Favorites on its first successful sync.

CNO playback progress and Favorites use the same sync code with Android TV 1.5.185, userscript 5.95, and the CNO-capable relay. Allow the userscript to run on `cno.to` on your phone. On TV, select a CNO result in Search or open a saved CNO card. Choose **Favorite** in the CNO player to save the title. Continue Watching reopens the same CNO movie or episode at the saved position.

On TV builds configured for QR pairing, select **Reconnect sync** on Home and scan the QR code. On your phone, autofill the code from your password manager or paste it and save it for next time. If you add the entry manually, use the QR page's site, **Rido Sync** as the username, and the full sync code as the password. You can also choose **Rido · Pair a TV** in an already-connected browser and enter the pairing code shown on the TV. The pairing request expires after five minutes and can connect one TV. **Enter sync code** is available on the TV for manual setup.

Enable QR pairing by deploying the relay and building Android TV with `-PridoPairingRelay=<workers.dev account subdomain>`. This setting contains only the relay's public subdomain and stays with the installed APK after clearing data. Keep the sync code itself private.

## Deploy a personal relay

1. In this directory, sign in with `npx wrangler login`.
2. Generate 32 random bytes and encode them as base64url without padding. In Node, use `require('node:crypto').randomBytes(32).toString('base64url')`. Save the result under `SYNC_TOKEN` in a private JSON file outside this repository.
3. Run `npx wrangler deploy --secrets-file <path-to-private-json>`. Use the `rido-watch-sync.<subdomain>.workers.dev` address returned by Wrangler. The sync code is `<subdomain>.<SYNC_TOKEN>`.

The code authorizes access to these private lists. Treat it like a password. The relay stores watch and favorite entries and removal markers. TV stores the code using the Android Keystore and the userscript keeps it in Tampermonkey storage.

Run `node --test worker.test.mjs pairing.test.mjs` to check sync and device pairing.
