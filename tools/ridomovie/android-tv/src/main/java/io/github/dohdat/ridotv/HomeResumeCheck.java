package io.github.dohdat.ridotv;

import android.webkit.WebView;

import java.util.function.Consumer;

final class HomeResumeCheck {
    static final long TIMEOUT_MS = 4_000;
    private static final long LONG_IDLE_MS = 2 * 60 * 1000L;
    static final String HOME_READY = """
            (() => {
                const root = document.documentElement;
                if (root.hasAttribute('data-rido-tv-loading') || root.hasAttribute('data-rido-tv-tab-opening')) return false;
                const main = document.querySelector('.rido-tv-main[data-rido-tv-page="home"][data-rido-tv-ready]');
                const rail = document.querySelector('body > .rido-tv-rail');
                const homeLink = rail?.querySelector('[data-rido-tv-nav="home"][aria-current="page"]');
                return [main, rail, homeLink].every(element => {
                    if (!element) return false;
                    const bounds = element.getBoundingClientRect();
                    const style = getComputedStyle(element);
                    return bounds.width > 0 && bounds.height > 0 && bounds.right > 0 && bounds.left < window.innerWidth &&
                        style.visibility === 'visible' && Number(style.opacity) > 0;
                });
            })()
            """;
    static final String PROBE = "(() => {"
            + " if (document.fullscreenElement || document.querySelector('dialog[open]')) return 0;"
            + " if (!(" + HOME_READY + ")) return -1;"
            + " window.dispatchEvent(new Event('rido-tv-app-resumed')); return 1;"
            + " })()";

    enum Action { IGNORE, KEEP, RELOAD, REPLACE }

    static final class Attempt {}

    private long pausedAt = -1;
    private Attempt pending;
    private boolean inStandby;

    boolean enterStandby() {
        if (inStandby) return false;
        inStandby = true;
        cancel();
        return true;
    }

    boolean takeFreshHome(long elapsedTime) {
        if (!inStandby && (pausedAt < 0 || elapsedTime - pausedAt < LONG_IDLE_MS)) return false;
        inStandby = false;
        pausedAt = -1;
        cancel();
        return true;
    }

    void pause(long elapsedTime) {
        cancel();
        pausedAt = elapsedTime;
    }

    Attempt resume(boolean checkingHome) {
        pending = checkingHome && pausedAt >= 0 ? new Attempt() : null;
        pausedAt = -1;
        return pending;
    }

    void probeWhenDrawn(WebView browser, Attempt attempt, Consumer<Action> onResult) {
        browser.evaluateJavascript(PROBE, reply -> {
            if (attempt != pending) return;
            if (!"1".equals(reply)) {
                onResult.accept(onReply(attempt, reply));
                return;
            }
            browser.postVisualStateCallback(0, new WebView.VisualStateCallback() {
                @Override public void onComplete(long requestId) {
                    onResult.accept(onReply(attempt, reply));
                }
            });
        });
    }

    Action onReply(Attempt attempt, String reply) {
        if (!complete(attempt)) return Action.IGNORE;
        if ("0".equals(reply) || "1".equals(reply)) return Action.KEEP;
        return Action.RELOAD;
    }

    Action onTimeout(Attempt attempt) {
        return complete(attempt) ? Action.REPLACE : Action.IGNORE;
    }

    private boolean complete(Attempt attempt) {
        if (attempt == null || attempt != pending) return false;
        cancel();
        return true;
    }

    void cancel() {
        pending = null;
    }
}
