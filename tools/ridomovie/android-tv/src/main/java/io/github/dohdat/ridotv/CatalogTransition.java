package io.github.dohdat.ridotv;

import android.view.View;
import android.webkit.WebView;
import android.widget.ProgressBar;
import android.widget.TextView;

final class CatalogTransition {
    static final String READY_BRIDGE = "ridoTvCatalogReady";
    private static final int FADE_OUT_MS = 440;
    private static final int MAX_PROGRESS_BEFORE_DRAW = 94;

    private final View cover;
    private final TextView title;
    private final ProgressBar progress;
    private String pendingUrl;
    private String committedUrl;
    private long generation;
    private boolean awaitingFrame;

    CatalogTransition(View cover) {
        this.cover = cover;
        title = cover.findViewById(R.id.catalog_loading_title);
        progress = cover.findViewById(R.id.catalog_loading_progress);
    }

    void begin(String url) {
        if (url != null && url.equals(pendingUrl)) return;
        WebPolicy.CatalogTab tab = WebPolicy.catalogTab(url);
        cancel();
        if (tab == null) return;
        pendingUrl = url;
        title.setText(switch (tab) {
            case HOME -> R.string.catalog_home;
            case MOVIES -> R.string.catalog_movies;
            case SERIES -> R.string.catalog_tv_shows;
        });
        progress.setProgress(0, false);
        cover.setAlpha(1f);
        cover.setVisibility(View.VISIBLE);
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
        awaitingFrame = true;
        long request = generation;
        webView.postVisualStateCallback(request, new WebView.VisualStateCallback() {
            @Override
            public void onComplete(long requestId) {
                if (requestId != generation || !isLoading()) return;
                pendingUrl = null;
                progress.setProgress(progress.getMax(), true);
                cover.animate().alpha(0f).setDuration(FADE_OUT_MS).withEndAction(() -> {
                    if (requestId == generation) cover.setVisibility(View.GONE);
                }).start();
            }
        });
    }

    void cancel() {
        generation++;
        pendingUrl = null;
        committedUrl = null;
        awaitingFrame = false;
        cover.animate().cancel();
        cover.setVisibility(View.GONE);
    }
}
