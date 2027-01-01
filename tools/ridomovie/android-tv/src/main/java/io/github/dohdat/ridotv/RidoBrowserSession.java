package io.github.dohdat.ridotv;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.pm.ApplicationInfo;
import android.graphics.Color;
import android.view.View;
import android.webkit.ServiceWorkerClient;
import android.webkit.ServiceWorkerController;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.widget.FrameLayout;

import androidx.webkit.ScriptHandler;
import androidx.webkit.WebMessageCompat;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;
import androidx.webkit.WebViewRenderProcess;

import org.json.JSONObject;

import java.io.ByteArrayInputStream;
import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.util.Collections;
import java.util.function.BiConsumer;

final class RidoBrowserSession implements AutoCloseable {
    private static final String TYPOGRAPHY = ":root { --rido-tv-font: Roboto, sans-serif; }\n";
    private static final ServiceWorkerClient AD_FILTER = new ServiceWorkerClient() {
        @Override
        public WebResourceResponse shouldInterceptRequest(WebResourceRequest request) {
            return filterResource(request);
        }
    };
    private static final String[] MESSAGE_LISTENERS = {
            IntroBridge.NAME, WatchSyncBridge.NAME, NativeMoviePlayback.NAME, SiteVerificationBridge.NAME,
            PlayerAudioPreferences.NAME, ConfirmationPrompt.NAME, CatalogTransition.READY_BRIDGE, DiscoverRatingsBridge.NAME,
            CnoSearchBridge.NAME
    };

    final NativeMoviePlayback nativeMovie;
    final SiteVerificationBridge siteVerification;
    final ConfirmationPrompt confirmationPrompt;
    final CnoPlayback cnoPlayback;
    private final WebView view;
    private final IntroBridge introBridge;
    private final WatchSyncBridge watchSyncBridge;
    private final DiscoverRatingsBridge discoverRatings;
    private final CnoSearchBridge cnoSearch;
    private final ScriptHandler documentScript;

    private static boolean isSupported() {
        return WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)
                && WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER);
    }

    static WebView createView(Activity activity) {
        try {
            if (!isSupported()) return null;
            WebView view = new WebView(activity);
            view.setBackgroundColor(Color.TRANSPARENT);
            view.setVerticalScrollBarEnabled(false);
            view.setHorizontalScrollBarEnabled(false);
            view.setOverScrollMode(View.OVER_SCROLL_NEVER);
            return view;
        } catch (RuntimeException unavailable) {
            return null;
        }
    }

    static boolean terminateRenderer(WebView view) {
        if (!WebViewFeature.isFeatureSupported(WebViewFeature.GET_WEB_VIEW_RENDERER)
                || !WebViewFeature.isFeatureSupported(WebViewFeature.WEB_VIEW_RENDERER_TERMINATE)) return false;
        WebViewRenderProcess renderer = WebViewCompat.getWebViewRenderProcess(view);
        return renderer != null && renderer.terminate();
    }

    @SuppressLint("SetJavaScriptEnabled")
    RidoBrowserSession(Activity activity, FrameLayout root, WebView view, Runnable onConfirmationDismiss,
                       BiConsumer<WebView, String> onCatalogReady) throws IOException {
        this.view = view;
        WebSettings settings = view.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setSupportMultipleWindows(true);
        settings.setLoadWithOverviewMode(true);
        settings.setUseWideViewPort(true);
        if ((activity.getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0) {
            WebView.setWebContentsDebuggingEnabled(true);
        }

        introBridge = new IntroBridge();
        watchSyncBridge = new WatchSyncBridge(activity);
        discoverRatings = new DiscoverRatingsBridge(activity.getCacheDir());
        String capability = watchSyncBridge.capability();
        String userscript = readAsset(activity, "ridomovie.user.js");
        String playerStyles = TYPOGRAPHY + readAsset(activity, "tv-player.css");
        String cnoStyles = playerStyles + readAsset(activity, "tv-cno-player.css");
        cnoPlayback = new CnoPlayback(root, view, "const ridoCnoStyles = " + JSONObject.quote(cnoStyles) + ";\n"
                + readAsset(activity, "tv-cno-player.js") + "\n" + userscript);
        cnoSearch = new CnoSearchBridge(capability, cnoPlayback);
        PlayerAudioPreferences audioPreferences = new PlayerAudioPreferences(activity, capability);
        nativeMovie = new NativeMoviePlayback(activity, root, capability, audioPreferences);
        siteVerification = new SiteVerificationBridge(root, capability);
        confirmationPrompt = new ConfirmationPrompt(activity, capability, onConfirmationDismiss);
        WebViewCompat.addWebMessageListener(view, IntroBridge.NAME, WebPolicy.SITE_ORIGINS, introBridge);
        WebViewCompat.addWebMessageListener(view, WatchSyncBridge.NAME, WebPolicy.SITE_ORIGINS, watchSyncBridge);
        if (WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) {
            WebViewCompat.addWebMessageListener(view, DiscoverRatingsBridge.NAME, WebPolicy.SITE_ORIGINS, discoverRatings);
        }
        WebViewCompat.addWebMessageListener(view, NativeMoviePlayback.NAME, WebPolicy.SITE_ORIGINS, nativeMovie);
        WebViewCompat.addWebMessageListener(view, SiteVerificationBridge.NAME, WebPolicy.SITE_ORIGINS, siteVerification);
        WebViewCompat.addWebMessageListener(view, PlayerAudioPreferences.NAME, WebPolicy.SCRIPT_ORIGINS, audioPreferences);
        WebViewCompat.addWebMessageListener(view, ConfirmationPrompt.NAME, WebPolicy.SITE_ORIGINS, confirmationPrompt);
        WebViewCompat.addWebMessageListener(view, CnoSearchBridge.NAME, WebPolicy.SITE_ORIGINS, cnoSearch);
        WebViewCompat.addWebMessageListener(view, CatalogTransition.READY_BRIDGE, WebPolicy.SITE_ORIGINS,
                (browser, message, sourceOrigin, isMainFrame, reply) -> {
                    if (message.getType() != WebMessageCompat.TYPE_STRING) return;
                    String url = message.getData();
                    if (WebPolicy.acceptsCatalogReady(url, browser.getUrl(), sourceOrigin.toString(), isMainFrame)) {
                        onCatalogReady.accept(browser, url);
                    }
                });
        documentScript = WebViewCompat.addDocumentStartJavaScript(view, appScript(activity, capability, userscript, playerStyles),
                WebPolicy.SCRIPT_ORIGINS);

        ServiceWorkerController workers = ServiceWorkerController.getInstance();
        workers.getServiceWorkerWebSettings().setAllowFileAccess(false);
        workers.getServiceWorkerWebSettings().setAllowContentAccess(false);
        workers.setServiceWorkerClient(AD_FILTER);
    }

    private static String appScript(Activity activity, String capability, String userscript, String playerStyles) throws IOException {
        String catalogStyles = TYPOGRAPHY + readAsset(activity, "tv-catalog.css") + readAsset(activity, "tv-overlays.css");
        return "(() => {\nconst ridoTvCatalogStyles = " + JSONObject.quote(catalogStyles)
                + ";\nconst ridoTvPlayerStyles = " + JSONObject.quote(playerStyles)
                + ";\nconst ridoTvAppVersion = " + JSONObject.quote(BuildConfig.VERSION_NAME)
                + ";\nconst tvWatchCapability = " + JSONObject.quote(capability)
                + ";\n" + readAsset(activity, "tv-stable-volume.js") + "\n" + readAsset(activity, "tv-catalog-favorites.js")
                + "\n" + readAsset(activity, "tv-watched-titles.js")
                + "\n" + readAsset(activity, "tv-controls.js")
                + "\n" + readAsset(activity, "tv-episodes.js") + "\n" + userscript
                + "\n" + readAsset(activity, "tv-catalog-art.js") + "\n" + readAsset(activity, "tv-catalog-ratings.js")
                + "\n" + readAsset(activity, "tv-catalog-sidebar.js") + "\n" + readAsset(activity, "tv-catalog-paging.js")
                + "\n" + readAsset(activity, "tv-home-shelves.js")
                + "\n" + readAsset(activity, "tv-catalog-snapshots.js")
                + "\n" + readAsset(activity, "tv-catalog-discover.js")
                + "\n" + readAsset(activity, "tv-search-providers.js")
                + "\n" + readAsset(activity, "tv-catalog.js") + "\n})();";
    }

    private static String readAsset(Activity activity, String name) throws IOException {
        try (BufferedReader reader = new BufferedReader(new InputStreamReader(
                activity.getAssets().open(name), StandardCharsets.UTF_8))) {
            StringBuilder text = new StringBuilder();
            for (String line; (line = reader.readLine()) != null; ) text.append(line).append('\n');
            return text.toString();
        }
    }

    static WebResourceResponse filterResource(WebResourceRequest request) {
        if (!WebPolicy.blocksResource(request.getUrl().toString())) return null;
        return new WebResourceResponse("text/plain", "UTF-8", 403, "Blocked by RidoTV",
                Collections.emptyMap(), new ByteArrayInputStream(new byte[0]));
    }

    @Override
    public void close() {
        confirmationPrompt.close();
        siteVerification.cancel();
        documentScript.remove();
        for (String name : MESSAGE_LISTENERS) WebViewCompat.removeWebMessageListener(view, name);
        introBridge.close();
        watchSyncBridge.close();
        discoverRatings.close();
        cnoSearch.close();
        cnoPlayback.close();
        nativeMovie.close();
    }
}
