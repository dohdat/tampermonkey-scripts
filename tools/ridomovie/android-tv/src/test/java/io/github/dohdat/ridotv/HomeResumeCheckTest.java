package io.github.dohdat.ridotv;

import static io.github.dohdat.ridotv.HomeResumeCheck.Action.IGNORE;
import static io.github.dohdat.ridotv.HomeResumeCheck.Action.KEEP;
import static io.github.dohdat.ridotv.HomeResumeCheck.Action.RELOAD;
import static io.github.dohdat.ridotv.HomeResumeCheck.Action.REPLACE;
import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNull;

import org.junit.Test;

public class HomeResumeCheckTest {
    private static final long TWO_HOURS_MS = 2 * 60 * 60 * 1000L;

    @Test
    public void coldLaunchAndOtherPagesSkipTheCheck() {
        HomeResumeCheck check = new HomeResumeCheck();

        assertNull(check.resume(10, true));
        check.pause(20);
        assertNull(check.resume(30, false));
        assertNull(check.resume(40, true));
    }

    @Test
    public void healthyHomeSurvivesAShortReturn() {
        HomeResumeCheck check = new HomeResumeCheck();
        check.pause(10);
        HomeResumeCheck.Attempt attempt = check.resume(100, true);

        assertEquals(KEEP, check.onReply(attempt, "1"));
        assertEquals(IGNORE, check.onTimeout(attempt));
    }

    @Test
    public void longIdleRefreshesHomeButPreservesAnOpenDialogOrPlayer() {
        HomeResumeCheck check = new HomeResumeCheck();
        check.pause(10);
        assertEquals(RELOAD, check.onReply(check.resume(TWO_HOURS_MS, true), "1"));

        check.pause(TWO_HOURS_MS + 10);
        assertEquals(KEEP, check.onReply(check.resume(TWO_HOURS_MS * 2, true), "0"));
    }

    @Test
    public void incompleteHomeReloadsAfterAShortReturn() {
        HomeResumeCheck check = new HomeResumeCheck();
        check.pause(10);

        assertEquals(RELOAD, check.onReply(check.resume(100, true), "-1"));
    }

    @Test
    public void unresponsiveHomeIsReplacedOnceAndLateRepliesAreIgnored() {
        HomeResumeCheck check = new HomeResumeCheck();
        check.pause(10);
        HomeResumeCheck.Attempt attempt = check.resume(100, true);

        assertEquals(REPLACE, check.onTimeout(attempt));
        assertEquals(IGNORE, check.onTimeout(attempt));
        assertEquals(IGNORE, check.onReply(attempt, "1"));
    }

    @Test
    public void staleCallbacksCannotAffectTheNextReturnOrNavigation() {
        HomeResumeCheck check = new HomeResumeCheck();
        check.pause(10);
        HomeResumeCheck.Attempt first = check.resume(100, true);
        check.pause(200);
        HomeResumeCheck.Attempt second = check.resume(300, true);

        assertEquals(IGNORE, check.onReply(first, "-1"));
        assertEquals(IGNORE, check.onTimeout(first));
        assertEquals(KEEP, check.onReply(second, "1"));

        check.pause(400);
        HomeResumeCheck.Attempt canceled = check.resume(500, true);
        check.cancel();
        assertEquals(IGNORE, check.onTimeout(canceled));
    }
}
