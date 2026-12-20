package io.github.dohdat.ridotv;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.pm.ApplicationInfo;
import android.graphics.Color;
import android.os.Bundle;
import android.view.Gravity;
import android.view.KeyEvent;
import android.view.View;
import android.view.WindowManager;
import android.webkit.ServiceWorkerClient;
import android.webkit.ServiceWorkerController;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;

import androidx.webkit.ScriptHandler;
import androidx.webkit.WebMessageCompat;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;

import org.json.JSONObject;

import java.io.ByteArrayInputStream;
import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.util.Collections;
import java.util.Objects;

public final class MainActivity extends Activity {
    private static final int FULLSCREEN_FADE_TO_DARK_MS = 150;
    private static final int FULLSCREEN_FADE_TO_PAGE_MS = 260;
    private static final ServiceWorkerClient AD_FILTER = new ServiceWorkerClient() {
        @Override
        public WebResourceResponse shouldInterceptRequest(WebResourceRequest request) {
            return filterResource(request);
        }
    };

    private FrameLayout root;
    private final HomeLoadRecovery homeLoadRecovery = new HomeLoadRecovery();
    private WebView browser;
    private LinearLayout errorPanel;
    private TextView errorText;
    private Button retry;
    private String activePageUrl = WebPolicy.HOME;
    private boolean pageLoading;
    private boolean returningHome;
    private boolean checkingBack;
    private ConfirmationPrompt confirmationPrompt;
    private View fullscreenView;
    private View fullscreenExitCover;
    private WebChromeClient.CustomViewCallback fullscreenCallback;
    private IntroBridge introBridge;
    private WatchSyncBridge watchSyncBridge;
    private NativeMoviePlayback nativeMovie;
    private SiteVerificationBridge siteVerification;
    private ScriptHandler documentScript;
    private CatalogTransition catalogTransition;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        root = new FrameLayout(this);
        root.setBackgroundColor(getColor(R.color.rido_surface));
        setContentView(root);
        hideSystemBars();

        try {
            browser = new WebView(this);
        } catch (RuntimeException unavailable) {
            showError(getString(R.string.update_webview), false);
            return;
        }
        browser.setBackgroundColor(Color.TRANSPARENT);
        browser.setVerticalScrollBarEnabled(false);
        browser.setHorizontalScrollBarEnabled(false);
        browser.setOverScrollMode(View.OVER_SCROLL_NEVER);
        root.addView(browser, fillParent());
        View catalogCover = getLayoutInflater().inflate(R.layout.catalog_loading, root, false);
        root.addView(catalogCover);
        catalogTransition = new CatalogTransition(catalogCover, this::recoverHomeLoad);
        try {
            if (!configureBrowser()) {
                showError(getString(R.string.update_webview), false);
                return;
            }
        } catch (IOException missingAssets) {
            throw new IllegalStateException("The RidoMovie scripts were not bundled", missingAssets);
        }
        if (state == null || browser.restoreState(state) == null) {
            pageLoading = true;
            catalogTransition.begin(WebPolicy.HOME);
            browser.loadUrl(WebPolicy.HOME);
        }
        browser.requestFocus();
    }

    @SuppressLint("SetJavaScriptEnabled")
    private boolean configureBrowser() throws IOException {
        if (!WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)
                || !WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) return false;

        WebSettings settings = browser.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setSupportMultipleWindows(true);
        settings.setLoadWithOverviewMode(true);
        settings.setUseWideViewPort(true);

        if ((getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0) {
            WebView.setWebContentsDebuggingEnabled(true);
        }

        introBridge = new IntroBridge();
        watchSyncBridge = new WatchSyncBridge(this);
        PlayerAudioPreferences audioPreferences = new PlayerAudioPreferences(this, watchSyncBridge.capability());
        nativeMovie = new NativeMoviePlayback(this, root, watchSyncBridge.capability(), audioPreferences);
        siteVerification = new SiteVerificationBridge(root, watchSyncBridge.capability());
        confirmationPrompt = new ConfirmationPrompt(this, watchSyncBridge.capability(), this::hideSystemBars);
        WebViewCompat.addWebMessageListener(browser, IntroBridge.NAME, WebPolicy.SITE_ORIGINS, introBridge);
        WebViewCompat.addWebMessageListener(browser, WatchSyncBridge.NAME, WebPolicy.SITE_ORIGINS, watchSyncBridge);
        WebViewCompat.addWebMessageListener(browser, NativeMoviePlayback.NAME, WebPolicy.SITE_ORIGINS, nativeMovie);
        WebViewCompat.addWebMessageListener(browser, SiteVerificationBridge.NAME, WebPolicy.SITE_ORIGINS, siteVerification);
        WebViewCompat.addWebMessageListener(browser, PlayerAudioPreferences.NAME, WebPolicy.SCRIPT_ORIGINS, audioPreferences);
        WebViewCompat.addWebMessageListener(browser, ConfirmationPrompt.NAME, WebPolicy.SITE_ORIGINS, confirmationPrompt);
        WebViewCompat.addWebMessageListener(browser, CatalogTransition.READY_BRIDGE, WebPolicy.SITE_ORIGINS,
                (view, message, sourceOrigin, isMainFrame, reply) -> {
                    if (message.getType() == WebMessageCompat.TYPE_STRING) {
                        String url = message.getData();
                        if (WebPolicy.acceptsCatalogReady(url, view.getUrl(), sourceOrigin.toString(), isMainFrame)) {
                            revealCatalog(view, url);
                        }
                    }
                });
        String catalogStyles = readAsset("tv-catalog.css") + readAsset("tv-overlays.css");
        String script = "(() => {\nconst ridoTvCatalogStyles = " + JSONObject.quote(catalogStyles)
                + ";\nconst ridoTvPlayerStyles = " + JSONObject.quote(readAsset("tv-player.css"))
                + ";\nconst ridoTvAppVersion = " + JSONObject.quote(BuildConfig.VERSION_NAME)
                + ";\nconst tvWatchCapability = " + JSONObject.quote(watchSyncBridge.capability())
                + ";\n" + readAsset("tv-stable-volume.js") + "\n" + readAsset("tv-catalog-favorites.js")
                + "\n" + readAsset("tv-controls.js")
                + "\n" + readAsset("tv-episodes.js") + "\n" + readAsset("ridomovie.user.js")
                + "\n" + readAsset("tv-catalog-art.js") + "\n" + readAsset("tv-catalog-ratings.js")
                + "\n" + readAsset("tv-catalog-sidebar.js") + "\n" + readAsset("tv-catalog-paging.js")
                + "\n" + readAsset("tv-home-shelves.js")
                + "\n" + readAsset("tv-catalog.js") + "\n})();";
        documentScript = WebViewCompat.addDocumentStartJavaScript(browser, script, WebPolicy.SCRIPT_ORIGINS);

        ServiceWorkerController workers = ServiceWorkerController.getInstance();
        workers.getServiceWorkerWebSettings().setAllowFileAccess(false);
        workers.getServiceWorkerWebSettings().setAllowContentAccess(false);
        workers.setServiceWorkerClient(AD_FILTER);
        browser.setWebViewClient(new SiteClient());
        browser.setWebChromeClient(new VideoClient());
        return true;
    }

    private String readAsset(String name) throws IOException {
        try (BufferedReader reader = new BufferedReader(new InputStreamReader(
                getAssets().open(name), StandardCharsets.UTF_8))) {
            StringBuilder text = new StringBuilder();
            for (String line; (line = reader.readLine()) != null; ) text.append(line).append('\n');
            return text.toString();
        }
    }

    private static WebResourceResponse filterResource(WebResourceRequest request) {
        if (!WebPolicy.blocksResource(request.getUrl().toString())) return null;
        return new WebResourceResponse("text/plain", "UTF-8", 403, "Blocked by RidoTV",
                Collections.emptyMap(), new ByteArrayInputStream(new byte[0]));
    }

    private final class SiteClient extends WebViewClient {
        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            String url = request.getUrl().toString();
            if (!WebPolicy.allowsPage(url, request.isForMainFrame())) return true;
            if (request.isForMainFrame()) {
                if (!acceptsPageStart(url)) return true;
                WebPolicy.CatalogTab tab = WebPolicy.catalogTab(url);
                if (request.isRedirect()) homeLoadRecovery.onRedirect(activePageUrl, url);
                if (!url.equals(view.getUrl()) && tab != null) {
                    activePageUrl = url;
                    pageLoading = true;
                    catalogTransition.begin(url);
                } else if (request.isRedirect() && pageLoading) activePageUrl = url;
            }
            return false;
        }

        @Override
        public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
            if (request.isForMainFrame() && !WebPolicy.allowsPage(request.getUrl().toString(), true)) {
                return new WebResourceResponse("text/plain", "UTF-8", 403, "Navigation blocked",
                        Collections.emptyMap(), new ByteArrayInputStream(new byte[0]));
            }
            return filterResource(request);
        }

        @Override
        public void onPageStarted(WebView view, String url, android.graphics.Bitmap favicon) {
            if (!WebPolicy.allowsPage(url, true) || !acceptsPageStart(url)) return;
            confirmationPrompt.dismiss();
            siteVerification.cancel();
            activePageUrl = url;
            pageLoading = true;
            homeLoadRecovery.onPageStarted(url);
            clearError();
            catalogTransition.begin(url);
        }

        @Override
        public void onPageCommitVisible(WebView view, String url) {
            if (!WebPolicy.sameDocument(url, activePageUrl)) return;
            pageLoading = false;
            returningHome = false;
            catalogTransition.documentCommitted(url);
            if (WebPolicy.catalogTab(url) == WebPolicy.CatalogTab.HOME) revealHomeIfReady(view, url);
        }

        @Override
        public void onPageFinished(WebView view, String url) {
            if (!WebPolicy.sameDocument(url, activePageUrl)) return;
            pageLoading = false;
            returningHome = false;
            if (WebPolicy.catalogTab(url) == WebPolicy.CatalogTab.HOME) revealHomeIfReady(view, url);
            else revealCatalog(view, url);
        }

        @Override
        public void onReceivedHttpError(WebView view, WebResourceRequest request, WebResourceResponse response) {
            if (isActivePageError(request) && !WebPolicy.isSiteVerification(response.getResponseHeaders())) {
                showPageError(getString(R.string.website_http_error, response.getStatusCode()));
            }
        }

        @Override
        public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
            if (isActivePageError(request)) showPageError(getString(R.string.website_error));
        }
    }

    private void revealHomeIfReady(WebView view, String url) {
        if (!catalogTransition.isLoading()) return;
        // A slow subresource can delay page completion. The mounted catalog can already accept remote input.
        view.evaluateJavascript("!!document.querySelector('.rido-tv-main[data-rido-tv-page=\"home\"][data-rido-tv-ready]') && "
                + "!document.documentElement.hasAttribute('data-rido-tv-loading')", ready -> {
            if ("true".equals(ready) && view == browser && WebPolicy.sameDocument(url, activePageUrl)) {
                revealCatalog(view, url);
            }
        });
    }

    private void revealCatalog(WebView view, String url) {
        homeLoadRecovery.onPageReady(url, activePageUrl, view.getUrl());
        catalogTransition.revealWhenDrawn(view, url);
    }

    private void recoverHomeLoad(String url) {
        if (browser == null || isFinishing() || isDestroyed()) return;
        activePageUrl = url;
        if (!homeLoadRecovery.tryAutomaticRetry(url)) {
            browser.stopLoading();
            showPageError(getString(R.string.home_load_timeout));
            return;
        }
        pageLoading = true;
        catalogTransition.cancel();
        catalogTransition.begin(url);
        browser.loadUrl(url);
    }

    private boolean acceptsPageStart(String url) {
        return !returningHome || WebPolicy.catalogTab(url) == WebPolicy.CatalogTab.HOME;
    }

    private boolean isActivePageError(WebResourceRequest request) {
        return WebPolicy.acceptsPageError(request.getUrl().toString(), activePageUrl, request.isForMainFrame());
    }

    private void showPageError(String message) {
        pageLoading = false;
        returningHome = false;
        showError(message, true);
    }

    private final class VideoClient extends WebChromeClient {
        @Override
        public void onProgressChanged(WebView view, int newProgress) {
            catalogTransition.updateProgress(newProgress);
        }

        @Override
        public boolean onCreateWindow(WebView view, boolean isDialog, boolean isUserGesture,
                                      android.os.Message resultMsg) {
            return false;
        }

        @Override
        public void onShowCustomView(View view, CustomViewCallback callback) {
            if (fullscreenView != null) {
                callback.onCustomViewHidden();
                return;
            }
            clearFullscreenExitCover();
            fullscreenView = view;
            fullscreenCallback = callback;
            browser.setVisibility(View.INVISIBLE);
            root.addView(view, fillParent());
            view.requestFocus();
            getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            hideSystemBars();
        }

        @Override
        public void onHideCustomView() {
            closeFullscreen();
        }
    }

    private void showError(String message, boolean canRetry) {
        if (nativeMovie != null) nativeMovie.stop("closed");
        closeFullscreen();
        clearFullscreenExitCover();
        if (catalogTransition != null) catalogTransition.cancel();
        if (siteVerification != null) siteVerification.cancel();
        if (errorPanel == null) {
            errorPanel = new LinearLayout(this);
            errorPanel.setOrientation(LinearLayout.VERTICAL);
            errorPanel.setGravity(Gravity.CENTER);
            errorPanel.setBackgroundColor(Color.rgb(16, 22, 27));
            errorText = new TextView(this);
            errorText.setTextSize(22);
            errorText.setGravity(Gravity.CENTER);
            errorPanel.addView(errorText);
            retry = new Button(this);
            retry.setText(R.string.retry);
            retry.setOnClickListener(view -> {
                clearError();
                homeLoadRecovery.reset();
                pageLoading = true;
                catalogTransition.begin(activePageUrl);
                browser.loadUrl(activePageUrl);
            });
            errorPanel.addView(retry);
        }
        errorText.setText(message);
        retry.setVisibility(canRetry ? View.VISIBLE : View.GONE);
        if (errorPanel.getParent() == null) root.addView(errorPanel, fillParent());
        if (canRetry) retry.requestFocus();
    }

    private void clearError() {
        if (errorPanel != null && errorPanel.getParent() == root) {
            root.removeView(errorPanel);
            browser.requestFocus();
        }
    }

    private void closeFullscreen() {
        if (fullscreenView == null) return;
        root.removeView(fullscreenView);
        fullscreenView = null;
        WebChromeClient.CustomViewCallback callback = fullscreenCallback;
        fullscreenCallback = null;
        getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        browser.setVisibility(View.VISIBLE);
        browser.requestFocus();
        callback.onCustomViewHidden();
        hideSystemBars();
    }

    private void fadeOutFullscreen() {
        View cover = new View(this);
        cover.setBackgroundColor(Color.rgb(8, 13, 16));
        cover.setAlpha(0f);
        cover.setClickable(true);
        fullscreenExitCover = cover;
        root.addView(cover, fillParent());
        cover.animate().alpha(1f).setDuration(FULLSCREEN_FADE_TO_DARK_MS).withEndAction(() -> {
            if (fullscreenExitCover != cover || browser == null) return;
            if (nativeMovie != null) nativeMovie.stop("closed");
            closeFullscreen();
            sendMediaCommand("pause");
            browser.postVisualStateCallback(0, new WebView.VisualStateCallback() {
                @Override
                public void onComplete(long requestId) {
                    if (fullscreenExitCover != cover) return;
                    cover.animate().alpha(0f).setDuration(FULLSCREEN_FADE_TO_PAGE_MS)
                            .withEndAction(MainActivity.this::clearFullscreenExitCover).start();
                }
            });
        }).start();
    }

    private void clearFullscreenExitCover() {
        View cover = fullscreenExitCover;
        if (cover == null) return;
        fullscreenExitCover = null;
        cover.animate().cancel();
        root.removeView(cover);
    }

    private FrameLayout.LayoutParams fillParent() {
        return new FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT);
    }

    @SuppressWarnings("deprecation")
    private void hideSystemBars() {
        getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_FULLSCREEN);
    }

    @Override
    public boolean dispatchKeyEvent(KeyEvent event) {
        boolean nativePlayback = nativeMovie != null && nativeMovie.active();
        if (event.getKeyCode() == KeyEvent.KEYCODE_BACK &&
                (nativePlayback || fullscreenView != null || fullscreenExitCover != null)) {
            if (event.getAction() == KeyEvent.ACTION_UP && !event.isCanceled() && fullscreenExitCover == null) {
                backFromPlayback();
            }
            return true;
        }
        if (nativePlayback && nativeMovie.handleKey(event)) return true;
        if (browser != null && (errorPanel == null || errorPanel.getParent() == null)) {
            String menuPage = event.getKeyCode() == KeyEvent.KEYCODE_MENU && !nativePlayback && fullscreenView == null
                    ? browser.getUrl() : null;
            boolean favoritesMenu = menuPage != null && (WebPolicy.catalogTab(menuPage) == WebPolicy.CatalogTab.HOME
                    || menuPage.endsWith("#tm-favorites"));
            if (event.getKeyCode() == KeyEvent.KEYCODE_DPAD_CENTER || favoritesMenu) {
                int keyCode = favoritesMenu ? KeyEvent.KEYCODE_F10 : KeyEvent.KEYCODE_ENTER;
                KeyEvent webKey = new KeyEvent(event.getDownTime(), event.getEventTime(), event.getAction(),
                        keyCode, event.getRepeatCount(), event.getMetaState(), event.getDeviceId(),
                        event.getScanCode(), event.getFlags(), event.getSource());
                return super.dispatchKeyEvent(webKey);
            }
            String command = switch (event.getKeyCode()) {
                case KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE -> "toggle";
                case KeyEvent.KEYCODE_MEDIA_PLAY -> "play";
                case KeyEvent.KEYCODE_MEDIA_PAUSE -> "pause";
                case KeyEvent.KEYCODE_MEDIA_REWIND -> "rewind";
                case KeyEvent.KEYCODE_MEDIA_FAST_FORWARD -> "forward";
                default -> null;
            };
            if (command != null) {
                if (event.getAction() == KeyEvent.ACTION_DOWN) sendMediaCommand(command);
                return true;
            }
        }
        return super.dispatchKeyEvent(event);
    }

    private void sendMediaCommand(String command) {
        browser.evaluateJavascript("window.dispatchEvent(new Event('rido-tv-" + command + "'))", null);
    }

    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        if (fullscreenExitCover != null || returningHome || checkingBack) return;
        if (fullscreenView != null || (nativeMovie != null && nativeMovie.active())) {
            backFromPlayback();
            return;
        }
        boolean pageFailed = errorPanel != null && errorPanel.getParent() == root;
        if (browser == null || (pageFailed && retry.getVisibility() != View.VISIBLE)) {
            super.onBackPressed();
            return;
        }
        if (pageFailed) {
            backFromPage(activePageUrl);
            return;
        }
        String page = pageLoading ? activePageUrl : browser.getUrl();
        if (catalogTransition.isLoading() && WebPolicy.catalogTab(page) == WebPolicy.CatalogTab.HOME) {
            confirmExit();
            return;
        }
        checkingBack = true;
        browser.evaluateJavascript("(() => { const dialog = document.querySelector("
                + "'.rido-tv-episodes-dialog[open]') || document.querySelector("
                + "'.rido-tv-player-dialog[open]') || document.querySelector("
                + "'.rido-tv-search-dialog[open]');"
                + " if (!dialog) return false;"
                + " if (dialog.matches('.rido-tv-player-dialog') && "
                + " !window.dispatchEvent(new Event('rido-tv-playback-back', {cancelable: true}))) return true;"
                + " if (dialog.dispatchEvent(new Event('cancel', {cancelable: true}))) dialog.close();"
                + " return true; })()", closed -> {
            checkingBack = false;
            String currentPage = pageLoading ? activePageUrl : browser.getUrl();
            if (!"true".equals(closed) && !isFinishing() && !isDestroyed()
                    && Objects.equals(page, currentPage)) backFromPage(page);
        });
    }

    private void backFromPlayback() {
        if (nativeMovie != null && nativeMovie.active()) {
            if (!nativeMovie.dismissControls()) fadeOutFullscreen();
            return;
        }
        browser.evaluateJavascript("window.dispatchEvent(new Event('rido-tv-playback-back', {cancelable: true}))", result -> {
            if (fullscreenView != null && fullscreenExitCover == null && !"false".equals(result)) fadeOutFullscreen();
        });
    }

    private void backFromPage(String url) {
        if (WebPolicy.catalogTab(url) == WebPolicy.CatalogTab.HOME) {
            confirmExit();
            return;
        }
        returningHome = pageLoading || !WebPolicy.sameDocument(browser.getUrl(), WebPolicy.HOME);
        pageLoading = returningHome;
        activePageUrl = WebPolicy.HOME;
        clearError();
        browser.loadUrl(WebPolicy.HOME);
    }

    private void confirmExit() {
        confirmationPrompt.show(getString(R.string.exit_confirmation), R.string.exit_stay, R.string.exit_confirm, confirmed -> {
            if (confirmed && !moveTaskToBack(false)) finish();
        });
    }

    @Override
    protected void onPause() {
        if (browser != null) {
            if (nativeMovie != null && nativeMovie.active()) nativeMovie.pause();
            else sendMediaCommand("pause");
            browser.onPause();
        }
        super.onPause();
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (browser != null) browser.onResume();
        hideSystemBars();
    }

    @Override
    protected void onSaveInstanceState(Bundle state) {
        super.onSaveInstanceState(state);
        if (browser != null) browser.saveState(state);
    }

    @Override
    protected void onDestroy() {
        if (confirmationPrompt != null) confirmationPrompt.close();
        closeFullscreen();
        clearFullscreenExitCover();
        if (catalogTransition != null) catalogTransition.cancel();
        if (retry != null) retry.setOnClickListener(null);
        if (siteVerification != null) siteVerification.cancel();
        if (documentScript != null && WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)) {
            documentScript.remove();
        }
        if (introBridge != null) {
            if (WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) {
                WebViewCompat.removeWebMessageListener(browser, IntroBridge.NAME);
                WebViewCompat.removeWebMessageListener(browser, WatchSyncBridge.NAME);
                WebViewCompat.removeWebMessageListener(browser, NativeMoviePlayback.NAME);
                WebViewCompat.removeWebMessageListener(browser, ConfirmationPrompt.NAME);
                WebViewCompat.removeWebMessageListener(browser, SiteVerificationBridge.NAME);
                WebViewCompat.removeWebMessageListener(browser, CatalogTransition.READY_BRIDGE);
            }
            introBridge.close();
            watchSyncBridge.close();
            nativeMovie.close();
        }
        if (browser != null) {
            root.removeView(browser);
            browser.destroy();
            browser = null;
        }
        super.onDestroy();
    }
}
