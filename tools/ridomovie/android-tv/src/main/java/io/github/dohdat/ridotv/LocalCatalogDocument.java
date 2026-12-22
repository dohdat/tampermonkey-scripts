package io.github.dohdat.ridotv;

import android.content.res.AssetManager;
import android.util.Log;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;

import java.io.IOException;
import java.util.HashMap;
import java.util.Map;

final class LocalCatalogDocument {
    private static final String SAVED_QUERY = "?rido-saved=1";
    private static final String POLICY = "default-src 'none'; style-src 'unsafe-inline'; img-src https: data:; "
            + "connect-src " + String.join(" ", WebPolicy.SITE_ORIGINS) + "; "
            + "frame-src " + String.join(" ", WebPolicy.SCRIPT_ORIGINS) + "; "
            + "base-uri 'none'; form-action 'none'; frame-ancestors 'none'";

    private LocalCatalogDocument() {}

    static boolean isSavedCatalog(String url) {
        return ("https://ridomovie.to/movies-rd1" + SAVED_QUERY).equals(url)
                || ("https://ridomovie.to/tv-series-rd1" + SAVED_QUERY).equals(url)
                || ("https://ridomovie.to/channels" + SAVED_QUERY).equals(url);
    }

    static boolean matches(String url, String method, boolean mainFrame) {
        return mainFrame && "GET".equals(method) && (WebPolicy.HOME.equals(url) || isSavedCatalog(url));
    }

    static WebResourceResponse intercept(AssetManager assets, WebResourceRequest request) {
        // Keep the existing HTTPS origin for saved shelves, bridges, and site requests.
        if (!matches(request.getUrl().toString(), request.getMethod(), request.isForMainFrame())) return null;
        Map<String, String> headers = new HashMap<>();
        headers.put("Cache-Control", "no-store");
        headers.put("Content-Security-Policy", POLICY);
        try {
            return new WebResourceResponse("text/html", "UTF-8", 200, "OK", headers, assets.open("tv-catalog-shell.html"));
        } catch (IOException unavailable) {
            Log.w("RidoTV", "Bundled catalog document is unavailable", unavailable);
            return null;
        }
    }
}
