package io.github.dohdat.ridotv;

import android.graphics.drawable.Drawable;
import android.view.View;
import android.webkit.WebView;
import android.widget.ProgressBar;
import android.widget.TextView;

final class CatalogTransition {
    static final String READY_BRIDGE = "ridoTvCatalogReady";
    private static final int SHOW_DELAY_MS = 180;
    private static final int DRAW_CALLBACK_FALLBACK_MS = 160;
    private static final int FADE_OUT_MS = 120;
    private static final int MAX_PROGRESS_BEFORE_DRAW = 94;

    private final View cover;
    private final View splashContent;
    private final Drawable splashBackground;
    private final TextView title;
    private final ProgressBar splashProgress;
    private final ProgressBar tabProgress;
    private final Runnable showCover;
    private final Runnable revealFallback;
    private ProgressBar progress;
    private String pendingUrl;
    private String committedUrl;
    private long generation;
    private boolean awaitingFrame;
    private boolean hasStartedCatalog;

    CatalogTransition(View cover) {
        this.cover = cover;
        splashContent = cover.findViewById(R.id.catalog_loading_content);
        splashBackground = cover.getBackground();
        title = cover.findViewById(R.id.catalog_loading_title);
        splashProgress = cover.findViewById(R.id.catalog_loading_progress);
        tabProgress = cover.findViewById(R.id.catalog_tab_progress);
        showCover = () -> cover.setVisibility(View.VISIBLE);
        revealFallback = () -> finish(generation);
    }

    void begin(String url) {
        if (url != null && url.equals(pendingUrl)) return;
        WebPolicy.CatalogTab tab = WebPolicy.catalogTab(url);
        cancel();
        if (tab == null) return;
        pendingUrl = url;
        boolean startup = !hasStartedCatalog;
        hasStartedCatalog = true;
        progress = startup ? splashProgress : tabProgress;
        cover.setBackground(startup ? splashBackground : null);
        cover.setClickable(startup);
        splashContent.setVisibility(startup ? View.VISIBLE : View.GONE);
        tabProgress.setVisibility(startup ? View.GONE : View.VISIBLE);
        if (startup) {
            title.setText(switch (tab) {
                case HOME -> R.string.catalog_home;
                case MOVIES -> R.string.catalog_movies;
                case SERIES -> R.string.catalog_tv_shows;
                case CHANNELS -> R.string.catalog_channels;
            });
        }
        progress.setProgress(0, false);
        cover.setAlpha(1f);
        cover.postDelayed(showCover, SHOW_DELAY_MS);
    }

    boolean isLoading() {
        return pendingUrl != null;
    }

    static int advanceProgress(int current, int pageProgress) {
        return Math.max(current, Math.min(pageProgress, MAX_PROGRESS_BEFORE_DRAW));
    }

    void updateProgress(int pageProgress) {
        if (!isLoading()) return;
        int current = progress.getProgress();
        int next = advanceProgress(current, pageProgress);
        if (next > current) progress.setProgress(next, true);
    }

    void documentCommitted(String url) {
        if (isLoading()) committedUrl = url;
    }

    void revealWhenDrawn(WebView webView, String url) {
        if (!isLoading() || awaitingFrame || url == null || !url.equals(webView.getUrl())) return;
        if (!url.equals(pendingUrl) && !url.equals(committedUrl)) return;
        if (progress == tabProgress) {
            finish(generation);
            return;
        }
        awaitingFrame = true;
        long request = generation;
        cover.postDelayed(revealFallback, DRAW_CALLBACK_FALLBACK_MS);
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
        cover.removeCallbacks(showCover);
        cover.removeCallbacks(revealFallback);
        if (cover.getVisibility() != View.VISIBLE) return;
        if (progress == tabProgress) {
            cover.setVisibility(View.GONE);
            return;
        }
        progress.setProgress(progress.getMax(), false);
        cover.animate().alpha(0f).setDuration(FADE_OUT_MS).withEndAction(() -> {
            if (requestId == generation) cover.setVisibility(View.GONE);
        }).start();
    }

    void cancel() {
        generation++;
        pendingUrl = null;
        committedUrl = null;
        awaitingFrame = false;
        cover.removeCallbacks(showCover);
        cover.removeCallbacks(revealFallback);
        cover.animate().cancel();
        cover.setVisibility(View.GONE);
    }
}
