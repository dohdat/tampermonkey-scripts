package io.github.dohdat.ridotv;

final class HomeResumeCheck {
    static final long TIMEOUT_MS = 4_000;
    private static final long LONG_IDLE_MS = 30 * 60 * 1000L;
    static final String HOME_READY = "!!document.querySelector('.rido-tv-main[data-rido-tv-page=\"home\"][data-rido-tv-ready]')"
            + " && !document.documentElement.hasAttribute('data-rido-tv-loading')";
    static final String PROBE = "(() => {"
            + " if (document.fullscreenElement || document.querySelector('dialog[open]')) return 0;"
            + " if (!(" + HOME_READY + ") || document.documentElement.hasAttribute('data-rido-tv-tab-opening')) return -1;"
            + " window.dispatchEvent(new Event('rido-tv-app-resumed')); return 1;"
            + " })()";

    enum Action { IGNORE, KEEP, RELOAD, REPLACE }

    record Attempt(boolean longIdle) {}

    private long pausedAt = -1;
    private Attempt pending;

    void pause(long elapsedTime) {
        cancel();
        pausedAt = elapsedTime;
    }

    Attempt resume(long elapsedTime, boolean checkingHome) {
        pending = checkingHome && pausedAt >= 0 ? new Attempt(elapsedTime - pausedAt >= LONG_IDLE_MS) : null;
        pausedAt = -1;
        return pending;
    }

    Action onReply(Attempt attempt, String reply) {
        if (!complete(attempt)) return Action.IGNORE;
        if ("0".equals(reply) || ("1".equals(reply) && !attempt.longIdle())) return Action.KEEP;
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
