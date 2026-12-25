package io.github.dohdat.ridotv;

import android.annotation.SuppressLint;
import android.content.res.Resources;
import android.util.Log;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;

import java.io.IOException;
import java.io.InputStream;
import java.util.Collections;
import java.util.HashMap;
import java.util.Map;

final class LocalCatalogDocument {
    private static final String SAVED_QUERY = "?rido-saved=1";
    private static final String BACKDROP_ASSET = "tv-catalog-backdrop-v1.webp";
    private static final String BACKDROP_PATH = "/rido-tv-assets/" + BACKDROP_ASSET;
    private static final String LAUNCHER_MARK_PATH = "/rido-tv-assets/tv-launcher-mark-v1.webp";
    private static final String POLICY = "default-src 'none'; style-src 'unsafe-inline'; img-src https: data:; "
            + "connect-src " + String.join(" ", WebPolicy.SITE_ORIGINS) + "; "
            + "frame-src " + String.join(" ", WebPolicy.SCRIPT_ORIGINS) + "; "
            + "base-uri 'none'; form-action 'none'; frame-ancestors 'none'";

    private LocalCatalogDocument() {}

    static boolean isSavedCatalog(String url) {
        return ("https://ridomovie.to/channels" + SAVED_QUERY).equals(url);
    }

    static boolean matches(String url, String method, boolean mainFrame) {
        return mainFrame && "GET".equals(method) && (WebPolicy.HOME.equals(url) || isSavedCatalog(url));
    }

    static boolean matchesBackdrop(String url, String method, boolean mainFrame) {
        return matchesImage(url, method, mainFrame, BACKDROP_PATH);
    }

    static boolean matchesLauncherMark(String url, String method, boolean mainFrame) {
        return matchesImage(url, method, mainFrame, LAUNCHER_MARK_PATH);
    }

    private static boolean matchesImage(String url, String method, boolean mainFrame, String path) {
        return !mainFrame && "GET".equals(method) && url.endsWith(path)
                && WebPolicy.SITE_ORIGINS.contains(url.substring(0, url.length() - path.length()));
    }

    private static WebResourceResponse bundledImage(InputStream image) {
        return new WebResourceResponse("image/webp", null, 200, "OK",
                Collections.singletonMap("Cache-Control", "public, max-age=31536000, immutable"), image);
    }

    // openRawResource also accepts file-backed drawables.
    @SuppressLint("ResourceType")
    private static WebResourceResponse bundledLauncherMark(Resources resources) {
        return bundledImage(resources.openRawResource(R.drawable.tv_launcher_mark));
    }

    static WebResourceResponse intercept(Resources resources, WebResourceRequest request) {
        String url = request.getUrl().toString();
        try {
            if (matchesLauncherMark(url, request.getMethod(), request.isForMainFrame())) {
                return bundledLauncherMark(resources);
            }
            if (matchesBackdrop(url, request.getMethod(), request.isForMainFrame())) {
                return bundledImage(resources.getAssets().open(BACKDROP_ASSET));
            }
        } catch (IOException | Resources.NotFoundException unavailable) {
            Log.w("RidoTV", "Bundled catalog artwork is unavailable", unavailable);
            return null;
        }
        // Keep the existing HTTPS origin for saved shelves, bridges, and site requests.
        if (!matches(url, request.getMethod(), request.isForMainFrame())) return null;
        Map<String, String> headers = new HashMap<>();
        headers.put("Cache-Control", "no-store");
        headers.put("Content-Security-Policy", POLICY);
        try {
            return new WebResourceResponse("text/html", "UTF-8", 200, "OK", headers,
                    resources.getAssets().open("tv-catalog-shell.html"));
        } catch (IOException unavailable) {
            Log.w("RidoTV", "Bundled catalog document is unavailable", unavailable);
            return null;
        }
    }
}
