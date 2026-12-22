package io.github.dohdat.ridotv;

import android.app.Activity;
import android.view.View;
import android.webkit.WebView;
import android.widget.FrameLayout;

import java.util.function.Consumer;

final class CatalogTransition {
    static final String READY_BRIDGE = "ridoTvCatalogReady";
    private static final int HOME_READY_TIMEOUT_MS = 12_000;
    private static final int HOME_READY_RECHECK_MS = 150;
    private static final int DRAW_CALLBACK_FALLBACK_MS = 160;
    private static final int FADE_OUT_MS = 120;
    final CatalogResumeCover resumeCover;
    private final CatalogSkeletonView cover;
    private final Runnable revealFallback;
    private final Runnable homeReadyTimeout;
    private Runnable homeReadyRetry;
    private String pendingUrl;
    private String committedUrl;
    private long generation;
    private boolean awaitingFrame;

    CatalogTransition(Activity activity, FrameLayout root, Consumer<String> onHomeTimeout) {
        cover = new CatalogSkeletonView(activity, null);
        cover.setVisibility(View.GONE);
        cover.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO);
        root.addView(cover, new FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT));
        resumeCover = new CatalogResumeCover(activity, root);
        revealFallback = () -> finish(generation);
        homeReadyTimeout = () -> {
            if (waitsForHomeShell(WebPolicy.catalogTab(pendingUrl))) onHomeTimeout.accept(pendingUrl);
        };
    }

    void begin(String url) {
        if (url != null && url.equals(pendingUrl)) return;
        restart(url);
    }

    void restart(String url) {
        WebPolicy.CatalogTab tab = WebPolicy.catalogTab(url);
        boolean includeSidebar = waitsForHomeShell(tab) && cover.hasSidebarPlaceholder();
        cancel();
        if (tab == null) return;
        pendingUrl = url;
        if (LocalCatalogDocument.isSavedCatalog(url)) resumeCover.contentReady();
        else showSkeleton(tab, includeSidebar);
        if (waitsForHomeShell(tab)) cover.postDelayed(homeReadyTimeout, HOME_READY_TIMEOUT_MS);
    }

    static boolean waitsForHomeShell(WebPolicy.CatalogTab tab) {
        return tab == WebPolicy.CatalogTab.HOME;
    }

    void holdForFreshHome() {
        cancel();
        showSkeleton(WebPolicy.CatalogTab.HOME, true);
    }

    private void showSkeleton(WebPolicy.CatalogTab tab, boolean includeSidebar) {
        cover.showTab(tab, includeSidebar);
        cover.setClickable(includeSidebar);
        cover.setAlpha(1f);
        cover.setVisibility(View.VISIBLE);
        resumeCover.contentReady();
    }

    boolean isLoading() {
        return pendingUrl != null;
    }

    void documentCommitted(String url) {
        if (WebPolicy.sameDocument(pendingUrl, url)) committedUrl = url;
    }

    void revealWhenDrawn(WebView webView, String url, Runnable onHomeDrawn) {
        if (url == null || !url.equals(webView.getUrl())) return;
        if (!isLoading()) {
            if (WebPolicy.catalogTab(url) == null) resumeCover.contentReady();
            return;
        }
        if (awaitingFrame || (!url.equals(pendingUrl) && !url.equals(committedUrl))) return;
        awaitingFrame = true;
        if (waitsForHomeShell(WebPolicy.catalogTab(url))) {
            waitForHomeShell(webView, generation, onHomeDrawn);
            return;
        }
        if (cover.getVisibility() != View.VISIBLE) {
            finish(generation);
            return;
        }
        cover.postDelayed(revealFallback, DRAW_CALLBACK_FALLBACK_MS);
        revealFrame(webView, generation, null);
    }

    private void waitForHomeShell(WebView webView, long request, Runnable onDrawn) {
        if (request != generation) return;
        homeReadyRetry = null;
        webView.evaluateJavascript(HomeResumeCheck.HOME_READY, ready -> {
            if (request != generation) return;
            if ("true".equals(ready)) {
                revealFrame(webView, request, onDrawn);
            } else {
                homeReadyRetry = () -> waitForHomeShell(webView, request, onDrawn);
                cover.postDelayed(homeReadyRetry, HOME_READY_RECHECK_MS);
            }
        });
    }

    private void revealFrame(WebView webView, long request, Runnable onDrawn) {
        webView.postVisualStateCallback(request, new WebView.VisualStateCallback() {
            @Override
            public void onComplete(long requestId) {
                if (requestId == generation && isLoading() && onDrawn != null) onDrawn.run();
                finish(requestId);
            }
        });
    }

    private void finish(long requestId) {
        if (requestId != generation || !isLoading()) return;
        pendingUrl = null;
        cover.removeCallbacks(revealFallback);
        cover.removeCallbacks(homeReadyTimeout);
        if (cover.getVisibility() != View.VISIBLE) return;
        if (cover.hasSidebarPlaceholder()) {
            cover.showTab(WebPolicy.CatalogTab.HOME, false);
            cover.setClickable(false);
        }
        cover.animate().alpha(0f).setDuration(FADE_OUT_MS).withEndAction(() -> {
            if (requestId == generation) cover.setVisibility(View.GONE);
        }).start();
    }

    void cancel() {
        generation++;
        pendingUrl = null;
        committedUrl = null;
        awaitingFrame = false;
        if (homeReadyRetry != null) cover.removeCallbacks(homeReadyRetry);
        homeReadyRetry = null;
        cover.removeCallbacks(revealFallback);
        cover.removeCallbacks(homeReadyTimeout);
        cover.animate().cancel();
        cover.setVisibility(View.GONE);
    }
}
