package io.github.dohdat.ridotv;

import android.app.Activity;
import android.graphics.Color;
import android.os.Bundle;
import android.os.SystemClock;
import android.view.Gravity;
import android.view.KeyEvent;
import android.view.View;
import android.view.WindowManager;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;

import org.json.JSONObject;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.util.Collections;
import java.util.Objects;

public final class MainActivity extends Activity {
    private static final int FULLSCREEN_FADE_TO_DARK_MS = 150;
    private static final int FULLSCREEN_FADE_TO_PAGE_MS = 260;

    private FrameLayout root;
    private final HomeLoadRecovery homeLoadRecovery = new HomeLoadRecovery();
    private final HomeResumeCheck homeResume = new HomeResumeCheck();
    private final Runnable restartBrowser = this::restartBrowserIfNeeded;
    private Runnable resumeTimeout;
    private boolean resumed;
    private boolean restartedRenderer;
    private WebView browser;
    private LinearLayout errorPanel;
    private TextView errorText;
    private Button retry;
    private String activePageUrl = WebPolicy.HOME;
    private boolean pageLoading;
    private boolean returningHome;
    private boolean checkingBack;
    private RidoBrowserSession session;
    private View fullscreenView;
    private View fullscreenExitCover;
    private WebChromeClient.CustomViewCallback fullscreenCallback;
    private CatalogTransition catalogTransition;
    private TvStandbyMonitor standbyMonitor;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        root = new FrameLayout(this);
        root.setBackgroundColor(getColor(R.color.rido_surface));
        setContentView(root);
        hideSystemBars();
        catalogTransition = new CatalogTransition(this, root, this::recoverHomeLoad);
        standbyMonitor = new TvStandbyMonitor(this, this::enterStandby, this::resumeFreshHome);
        if (standbyMonitor.isAwake()) startBrowser();
        else enterStandby();
    }

    private void startBrowser() {
        browser = RidoBrowserSession.createView(this);
        if (browser == null) {
            showError(getString(R.string.update_webview), false);
            return;
        }
        root.addView(browser, 0, fillParent());
        try {
            session = new RidoBrowserSession(this, root, browser, this::hideSystemBars, this::revealCatalog);
        } catch (IOException missingAssets) {
            throw new IllegalStateException("The RidoMovie scripts were not bundled", missingAssets);
        }
        browser.setWebViewClient(new SiteClient());
        browser.setWebChromeClient(new VideoClient());
        loadFreshHome();
    }

    private void loadFreshHome() {
        clearError();
        homeLoadRecovery.reset();
        checkingBack = false;
        returningHome = false;
        activePageUrl = WebPolicy.HOME;
        catalogTransition.holdForFreshHome();
        reloadActivePage();
        browser.requestFocus();
    }

    private final class SiteClient extends WebViewClient {
        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            if (view != browser) return true;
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
            WebResourceResponse localResource = LocalCatalogDocument.intercept(getResources(), request);
            if (localResource != null) return localResource;
            return RidoBrowserSession.filterResource(request);
        }

        @Override
        public void onPageStarted(WebView view, String url, android.graphics.Bitmap favicon) {
            if (view != browser || !WebPolicy.allowsPage(url, true) || !acceptsPageStart(url)) return;
            cancelResumeCheck();
            session.confirmationPrompt.dismiss();
            session.siteVerification.cancel();
            activePageUrl = url;
            pageLoading = true;
            homeLoadRecovery.onPageStarted(url);
            clearError();
            catalogTransition.begin(url);
        }

        @Override
        public void onPageCommitVisible(WebView view, String url) {
            if (view != browser || !WebPolicy.sameDocument(url, activePageUrl)) return;
            pageLoading = false;
            returningHome = false;
            catalogTransition.documentCommitted(url);
            if (WebPolicy.catalogTab(url) == WebPolicy.CatalogTab.HOME) revealCatalog(view, url);
        }

        @Override
        public void onPageFinished(WebView view, String url) {
            if (view != browser || !WebPolicy.sameDocument(url, activePageUrl)) return;
            pageLoading = false;
            returningHome = false;
            revealCatalog(view, url);
        }

        @Override
        public void onReceivedHttpError(WebView view, WebResourceRequest request, WebResourceResponse response) {
            if (view != browser) return;
            boolean challenged = WebPolicy.isSiteVerification(response.getResponseHeaders());
            if (isActivePageError(request) && !challenged) {
                showPageError(getString(R.string.website_http_error, response.getStatusCode()));
            } else if (challenged && !request.isForMainFrame()) {
                String url = request.getUrl().toString();
                if (WebPolicy.acceptsArtworkVerificationTarget(url, view.getUrl())) {
                    view.evaluateJavascript("window.dispatchEvent(new CustomEvent('rido-tv-artwork-challenge',{detail:"
                            + JSONObject.quote(url) + "}))", null);
                }
            }
        }

        @Override
        public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
            if (view == browser && isActivePageError(request)) showPageError(getString(R.string.website_error));
        }

        @Override
        public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
            if (view == browser) replaceBrowser();
            return true;
        }
    }

    private void revealCatalog(WebView view, String url) {
        if (view != browser || !WebPolicy.sameDocument(url, activePageUrl)) return;
        catalogTransition.revealWhenDrawn(view, url, () -> {
            restartedRenderer = false;
            homeLoadRecovery.onPageReady(url, activePageUrl, view.getUrl());
        });
    }

    private void recoverHomeLoad(String url) {
        if (browser == null || isFinishing() || isDestroyed()) return;
        activePageUrl = url;
        if (!homeLoadRecovery.tryAutomaticRetry(url)) {
            browser.stopLoading();
            showPageError(getString(R.string.home_load_timeout));
            return;
        }
        reloadActivePage();
    }

    private void reloadActivePage() {
        pageLoading = true;
        catalogTransition.restart(activePageUrl);
        browser.loadUrl(activePageUrl);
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
        if (session != null) session.nativeMovie.stop("closed");
        closeFullscreen();
        clearFullscreenExitCover();
        if (catalogTransition != null) catalogTransition.cancel();
        if (session != null) session.siteVerification.cancel();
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
                if (browser == null) {
                    restartedRenderer = false;
                    startBrowser();
                    return;
                }
                homeLoadRecovery.reset();
                reloadActivePage();
            });
            errorPanel.addView(retry);
        }
        errorText.setText(message);
        retry.setVisibility(canRetry ? View.VISIBLE : View.GONE);
        if (errorPanel.getParent() == null) root.addView(errorPanel, fillParent());
        if (canRetry) retry.requestFocus();
        catalogTransition.resumeCover.contentReady();
    }

    private void clearError() {
        if (errorPanel != null && errorPanel.getParent() == root) {
            root.removeView(errorPanel);
            if (browser != null) browser.requestFocus();
        }
    }

    private void closeFullscreen() {
        if (fullscreenView == null) return;
        root.removeView(fullscreenView);
        fullscreenView = null;
        WebChromeClient.CustomViewCallback callback = fullscreenCallback;
        fullscreenCallback = null;
        getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        if (browser != null) {
            browser.setVisibility(View.VISIBLE);
            browser.requestFocus();
        }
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
            if (session != null) session.nativeMovie.stop("closed");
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
        if (session != null && session.cnoPlayback.active()) {
            if (event.getKeyCode() == KeyEvent.KEYCODE_BACK) {
                if (event.getAction() == KeyEvent.ACTION_UP && !event.isCanceled()) session.cnoPlayback.requestClose();
                return true;
            }
            if (session.cnoPlayback.handleMediaKey(event)) return true;
            if (event.getKeyCode() == KeyEvent.KEYCODE_DPAD_CENTER) return dispatchWebKey(event, KeyEvent.KEYCODE_ENTER);
            return super.dispatchKeyEvent(event);
        }
        boolean nativePlayback = session != null && session.nativeMovie.active();
        if (event.getKeyCode() == KeyEvent.KEYCODE_BACK &&
                (nativePlayback || fullscreenView != null || fullscreenExitCover != null)) {
            if (event.getAction() == KeyEvent.ACTION_UP && !event.isCanceled() && fullscreenExitCover == null) {
                backFromPlayback();
            }
            return true;
        }
        if (nativePlayback && session.nativeMovie.handleKey(event)) return true;
        if (browser != null && (errorPanel == null || errorPanel.getParent() == null)) {
            String menuPage = event.getKeyCode() == KeyEvent.KEYCODE_MENU && !nativePlayback && fullscreenView == null
                    ? browser.getUrl() : null;
            boolean favoritesMenu = menuPage != null && (WebPolicy.catalogTab(menuPage) == WebPolicy.CatalogTab.HOME
                    || menuPage.endsWith("#tm-favorites"));
            if (event.getKeyCode() == KeyEvent.KEYCODE_DPAD_CENTER || favoritesMenu) {
                return dispatchWebKey(event, favoritesMenu ? KeyEvent.KEYCODE_F10 : KeyEvent.KEYCODE_ENTER);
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

    private boolean dispatchWebKey(KeyEvent event, int keyCode) {
        return super.dispatchKeyEvent(new KeyEvent(event.getDownTime(), event.getEventTime(), event.getAction(),
                keyCode, event.getRepeatCount(), event.getMetaState(), event.getDeviceId(),
                event.getScanCode(), event.getFlags(), event.getSource()));
    }

    private void sendMediaCommand(String command) {
        browser.evaluateJavascript("window.dispatchEvent(new Event('rido-tv-" + command + "'))", null);
    }

    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        if (session != null && session.cnoPlayback.active()) {
            session.cnoPlayback.requestClose();
            return;
        }
        if (fullscreenExitCover != null || returningHome || checkingBack) return;
        if (fullscreenView != null || (session != null && session.nativeMovie.active())) {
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
        WebPolicy.CatalogTab tab = WebPolicy.catalogTab(page);
        if (catalogTransition.isLoading() && tab == WebPolicy.CatalogTab.HOME) {
            confirmExit();
            return;
        }
        if (catalogTransition.isLoading() && (tab == WebPolicy.CatalogTab.MOVIES || tab == WebPolicy.CatalogTab.SERIES)) {
            backFromPage(page);
            return;
        }
        checkingBack = true;
        WebView view = browser;
        view.evaluateJavascript("(() => { const dialog = document.querySelector("
                + "'.rido-tv-episodes-dialog[open]') || document.querySelector("
                + "'.rido-tv-player-dialog[open]') || document.querySelector("
                + "'.rido-tv-search-dialog[open]');"
                + " if (!dialog) return false;"
                + " if (dialog.matches('.rido-tv-player-dialog') && "
                + " !window.dispatchEvent(new Event('rido-tv-playback-back', {cancelable: true}))) return true;"
                + " if (dialog.dispatchEvent(new Event('cancel', {cancelable: true}))) dialog.close();"
                + " return true; })()", closed -> {
            if (view != browser) return;
            checkingBack = false;
            String currentPage = pageLoading ? activePageUrl : browser.getUrl();
            if (!"true".equals(closed) && !isFinishing() && !isDestroyed()
                    && Objects.equals(page, currentPage)) backFromPage(page);
        });
    }

    private void backFromPlayback() {
        if (session != null && session.nativeMovie.active()) {
            if (!session.nativeMovie.dismissControls()) fadeOutFullscreen();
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
        session.confirmationPrompt.show(getString(R.string.exit_confirmation), R.string.exit_stay, R.string.exit_confirm, confirmed -> {
            if (confirmed && !moveTaskToBack(false)) finish();
        });
    }

    @Override
    protected void onPause() {
        resumed = false;
        cancelResumeCheck();
        homeResume.pause(SystemClock.elapsedRealtime());
        if (session != null) session.cnoPlayback.close();
        if (browser != null) {
            if (session != null && session.nativeMovie.active()) session.nativeMovie.stop("closed");
            else sendMediaCommand("pause");
            sendMediaCommand("app-pausing");
            browser.onPause();
        }
        catalogTransition.resumeCover.hold();
        super.onPause();
    }

    @Override
    protected void onResume() {
        super.onResume();
        resumed = true;
        catalogTransition.resumeCover.startResume();
        if (!standbyMonitor.isAwake()) enterStandby();
        else if (!resumeFreshHome()) resumeBrowser();
        hideSystemBars();
    }

    @Override public void onEnterAnimationComplete() {
        if (resumed) catalogTransition.resumeCover.enterAnimationFinished();
    }

    private void enterStandby() {
        if (!homeResume.enterStandby()) return;
        if (resumed && browser != null) sendMediaCommand("app-pausing");
        parkBrowser();
    }

    private boolean resumeFreshHome() {
        if (!resumed || isFinishing() || !homeResume.takeFreshHome(SystemClock.elapsedRealtime())) return false;
        if (browser != null) parkBrowser();
        restartedRenderer = false;
        startBrowser();
        return true;
    }

    private void parkBrowser() {
        releaseBrowser();
        clearError();
        catalogTransition.holdForFreshHome();
    }

    private void resumeBrowser() {
        restartBrowserIfNeeded();
        WebView view = browser;
        if (view != null) view.onResume();
        String page = view == null ? null : view.getUrl();
        HomeResumeCheck.Attempt attempt = homeResume.resume(canCheckHome(view, page));
        if (attempt == null) {
            catalogTransition.resumeCover.contentReady();
            return;
        }
        resumeTimeout = () -> finishResumeCheck(view, page, homeResume.onTimeout(attempt));
        root.postDelayed(resumeTimeout, HomeResumeCheck.TIMEOUT_MS);
        homeResume.probeWhenDrawn(view, attempt, action -> finishResumeCheck(view, page, action));
    }

    private boolean canCheckHome(WebView view, String page) {
        return view != null && view == browser && resumed && !pageLoading && !catalogTransition.isLoading()
                && WebPolicy.catalogTab(page) == WebPolicy.CatalogTab.HOME && fullscreenView == null
                && fullscreenExitCover == null && session != null && !session.nativeMovie.active() && !session.confirmationPrompt.isShowing()
                && !hasError();
    }

    private void finishResumeCheck(WebView view, String page, HomeResumeCheck.Action action) {
        if (action == HomeResumeCheck.Action.IGNORE) return;
        cancelResumeCheck();
        if (!resumed || view != browser || isFinishing() || isDestroyed()) return;
        if (action == HomeResumeCheck.Action.KEEP || !canCheckHome(view, page) || !WebPolicy.sameDocument(page, view.getUrl())) {
            if (root.findFocus() == null) view.requestFocus();
            view.invalidate();
            catalogTransition.resumeCover.contentReady();
        } else if (action == HomeResumeCheck.Action.RELOAD) loadFreshHome();
        else if (!RidoBrowserSession.terminateRenderer(view)) replaceBrowser();
    }

    private void cancelResumeCheck() {
        homeResume.cancel();
        if (resumeTimeout != null) root.removeCallbacks(resumeTimeout);
        resumeTimeout = null;
    }

    private boolean hasError() {
        return errorPanel != null && errorPanel.getParent() == root;
    }

    private void replaceBrowser() {
        releaseBrowser();
        if (isFinishing() || isDestroyed()) return;
        if (restartedRenderer) {
            showPageError(getString(R.string.browser_resume_error));
            return;
        }
        restartedRenderer = true;
        root.post(restartBrowser);
    }

    private void restartBrowserIfNeeded() {
        if (resumed && browser == null && restartedRenderer && standbyMonitor.isAwake() && !hasError()
                && !isFinishing() && !isDestroyed()) startBrowser();
    }

    private void releaseBrowser() {
        cancelResumeCheck();
        WebView view = browser;
        browser = null;
        closeFullscreen();
        clearFullscreenExitCover();
        if (catalogTransition != null) catalogTransition.cancel();
        if (session != null) session.close();
        session = null;
        if (view != null) {
            root.removeView(view);
            view.destroy();
        }
    }

    @Override
    protected void onDestroy() {
        standbyMonitor.close();
        root.removeCallbacks(restartBrowser);
        if (retry != null) retry.setOnClickListener(null);
        releaseBrowser();
        super.onDestroy();
    }
}
