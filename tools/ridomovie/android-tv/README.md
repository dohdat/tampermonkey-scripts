# RidoMovie for Android TV

RidoMovie opens a TV layout with a side rail, featured artwork, and browsable title rows. It bundles the [existing userscript](../ridomovie.user.js) at build time. Use the remote's directional pad and center button to browse, choose a server, or control the player. Back exits fullscreen or closes Search and then follows the site's history. Favorites and Continue Watching are stored on the TV.

The app blocks pop-ups, off-site page navigations, and requests to known ad hosts. Stream and image hosts can vary by server. The app sends IMDb IDs and episode numbers to IntroDB for community skip timings.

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
