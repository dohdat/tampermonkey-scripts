package io.github.dohdat.ridotv;

final class HomeLoadRecovery {
    private String retriedUrl;

    boolean tryAutomaticRetry(String url) {
        if (WebPolicy.sameDocument(url, retriedUrl)) return false;
        retriedUrl = url;
        return true;
    }

    void onRedirect(String from, String to) {
        if (WebPolicy.sameDocument(from, retriedUrl) && WebPolicy.catalogTab(to) == WebPolicy.CatalogTab.HOME) {
            retriedUrl = to;
        }
    }

    void onPageStarted(String url) {
        if (WebPolicy.catalogTab(url) != WebPolicy.CatalogTab.HOME) reset();
    }

    void onPageReady(String url, String requestedUrl, String displayedUrl) {
        if (WebPolicy.sameDocument(url, retriedUrl) && WebPolicy.sameDocument(url, requestedUrl)
                && WebPolicy.sameDocument(url, displayedUrl)) {
            reset();
        }
    }

    void reset() {
        retriedUrl = null;
    }
}
