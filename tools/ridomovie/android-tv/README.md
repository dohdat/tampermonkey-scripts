# RidoMovie for Android TV

RidoMovie opens a TV layout with a side rail and browsable title rows. It bundles the [existing userscript](../ridomovie.user.js) at build time. Use the remote's directional pad and center button to browse, choose a server, or control the player. Back exits fullscreen or closes Search and then follows the site's history. Favorites and Continue Watching are stored on the TV.

The app blocks pop-ups, off-site page navigations, and requests to known ad hosts. Stream and image hosts can vary by server. The app sends IMDb IDs and episode numbers to IntroDB for community skip timings.

Movies and TV Shows have a Discover grid for titles from the US, South Korea, China, the UK, and Japan rated above 7.0. Posters show the Rido country filters that matched each title. Each tab reuses its saved Discover shelf for one hour. The next visit after the hour advances through the shuffled year filters, including Pre-2006. Use the refresh icon to pick a different year immediately. If a refresh fails, the previous shelf stays visible. Discover loads more rows as you browse near the bottom of the grid, up to 50 titles. The TV downloads the [IMDb ratings dataset](https://developer.imdb.com/non-commercial-datasets/) on demand and keeps a local copy for individual, personal non-commercial use. Rido supplies the titles, artwork, and fallback scores.

Information courtesy of IMDb (https://www.imdb.com). Used with permission.

## Build and install

Install JDK 17 and Android SDK Platform 35. Set `ANDROID_HOME` to the Android SDK directory and run these commands from this folder.

```powershell
.\gradlew.bat assembleDebug testDebugUnitTest lintDebug
node --test tv-catalog.test.js tv-controls.test.js ../ridomovie.test.js
```

The APK is at `build/outputs/apk/debug/RidoTV-debug.apk`. Pair the TV from **Developer options → Wireless debugging**. Use the pairing endpoint with `adb pair` and the separate debugging endpoint with `adb connect` if ADB doesn't connect automatically. Then run:

```powershell
adb install -r build/outputs/apk/debug/RidoTV-debug.apk
adb shell am start -n io.github.dohdat.ridotv/.MainActivity
```
