package io.github.dohdat.ridotv;

import android.app.Activity;
import android.graphics.drawable.Drawable;
import android.view.LayoutInflater;
import android.view.View;
import android.webkit.WebView;
import android.widget.FrameLayout;
import android.widget.ProgressBar;
import android.widget.TextView;

import java.util.function.Consumer;

final class CatalogTransition {
    static final String READY_BRIDGE = "ridoTvCatalogReady";
    private static final int HOME_READY_TIMEOUT_MS = 12_000;
    private static final int DRAW_CALLBACK_FALLBACK_MS = 160;
    private static final int FADE_OUT_MS = 180;
    private static final int STARTUP_FADE_OUT_MS = 280;
    private static final int MAX_PROGRESS_BEFORE_DRAW = 94;

    final CatalogResumeCover resumeCover;
    private final View cover;
    private final View splashContent;
    private final Drawable splashBackground;
    private final TextView title;
    private final ProgressBar splashProgress;
    private final CatalogSkeletonView tabSkeleton;
    private final Runnable revealFallback;
    private final Runnable homeReadyTimeout;
    private String pendingUrl;
    private String committedUrl;
    private long generation;
    private boolean awaitingFrame;
    private boolean hasStartedCatalog;

    CatalogTransition(Activity activity, FrameLayout root, Consumer<String> onHomeTimeout) {
        cover = LayoutInflater.from(activity).inflate(R.layout.catalog_loading, root, false);
        root.addView(cover);
        resumeCover = new CatalogResumeCover(activity, root);
        splashContent = cover.findViewById(R.id.catalog_loading_content);
        splashBackground = cover.getBackground();
        title = cover.findViewById(R.id.catalog_loading_title);
        splashProgress = cover.findViewById(R.id.catalog_loading_progress);
        tabSkeleton = cover.findViewById(R.id.catalog_tab_skeleton);
        revealFallback = () -> finish(generation);
        homeReadyTimeout = () -> {
            if (WebPolicy.catalogTab(pendingUrl) == WebPolicy.CatalogTab.HOME) onHomeTimeout.accept(pendingUrl);
        };
    }

    void begin(String url) {
        if (url != null && url.equals(pendingUrl)) return;
        WebPolicy.CatalogTab tab = WebPolicy.catalogTab(url);
        boolean startup = !hasStartedCatalog || (tab == WebPolicy.CatalogTab.HOME && waitingForHomeSplash());
        cancel();
        if (tab == null) return;
        pendingUrl = url;
        hasStartedCatalog = true;
        if (startup) {
            showSplash(tab);
        } else {
            cover.setBackground(null);
            cover.setClickable(false);
            splashContent.setVisibility(View.GONE);
            tabSkeleton.setVisibility(View.VISIBLE);
            tabSkeleton.showTab(tab);
        }
        cover.setAlpha(1f);
        cover.setVisibility(View.VISIBLE);
        resumeCover.contentReady();
        if (tab == WebPolicy.CatalogTab.HOME) cover.postDelayed(homeReadyTimeout, HOME_READY_TIMEOUT_MS);
    }

    void restart(String url) {
        if (waitingForHomeSplash()) hasStartedCatalog = false;
        cancel();
        begin(url);
    }

    private boolean waitingForHomeSplash() {
        return WebPolicy.catalogTab(pendingUrl) == WebPolicy.CatalogTab.HOME && splashContent.getVisibility() == View.VISIBLE;
    }

    void holdForFreshHome() {
        cancel();
        hasStartedCatalog = false;
        showSplash(WebPolicy.CatalogTab.HOME);
        cover.setAlpha(1f);
        cover.setVisibility(View.VISIBLE);
        resumeCover.contentReady();
    }

    private void showSplash(WebPolicy.CatalogTab tab) {
        cover.setBackground(splashBackground);
        cover.setClickable(true);
        splashContent.setVisibility(View.VISIBLE);
        tabSkeleton.setVisibility(View.GONE);
        title.setText(CatalogSkeletonView.titleFor(tab));
        splashProgress.setProgress(0, false);
    }

    boolean isLoading() {
        return pendingUrl != null;
    }

    static int advanceProgress(int current, int pageProgress) {
        return Math.max(current, Math.min(pageProgress, MAX_PROGRESS_BEFORE_DRAW));
    }

    void updateProgress(int pageProgress) {
        if (!isLoading() || splashContent.getVisibility() != View.VISIBLE) return;
        int current = splashProgress.getProgress();
        int next = advanceProgress(current, pageProgress);
        if (next > current) splashProgress.setProgress(next, true);
    }

    void documentCommitted(String url) {
        if (WebPolicy.sameDocument(pendingUrl, url)) committedUrl = url;
    }

    void revealWhenDrawn(WebView webView, String url) {
        if (url == null || !url.equals(webView.getUrl())) return;
        if (!isLoading()) {
            if (WebPolicy.catalogTab(url) == null) resumeCover.contentReady();
            return;
        }
        if (awaitingFrame || (!url.equals(pendingUrl) && !url.equals(committedUrl))) return;
        if (cover.getVisibility() != View.VISIBLE) {
            finish(generation);
            return;
        }
        awaitingFrame = true;
        long request = generation;
        if (!waitingForHomeSplash()) cover.postDelayed(revealFallback, DRAW_CALLBACK_FALLBACK_MS);
        webView.postVisualStateCallback(request, new WebView.VisualStateCallback() {
            @Override
            public void onComplete(long requestId) {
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
        boolean startup = splashContent.getVisibility() == View.VISIBLE;
        if (startup) {
            splashProgress.setProgress(splashProgress.getMax(), false);
        }
        cover.animate().alpha(0f).setDuration(startup ? STARTUP_FADE_OUT_MS : FADE_OUT_MS).withEndAction(() -> {
            if (requestId == generation) cover.setVisibility(View.GONE);
        }).start();
    }

    void cancel() {
        generation++;
        pendingUrl = null;
        committedUrl = null;
        awaitingFrame = false;
        cover.removeCallbacks(revealFallback);
        cover.removeCallbacks(homeReadyTimeout);
        cover.animate().cancel();
        cover.setVisibility(View.GONE);
    }
}
