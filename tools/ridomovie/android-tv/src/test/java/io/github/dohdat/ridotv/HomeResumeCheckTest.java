package io.github.dohdat.ridotv;

import static io.github.dohdat.ridotv.HomeResumeCheck.Action.IGNORE;
import static io.github.dohdat.ridotv.HomeResumeCheck.Action.KEEP;
import static io.github.dohdat.ridotv.HomeResumeCheck.Action.RELOAD;
import static io.github.dohdat.ridotv.HomeResumeCheck.Action.REPLACE;
import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

public class HomeResumeCheckTest {
    private static final long TWO_HOURS_MS = 2 * 60 * 60 * 1000L;

    @Test
    public void coldLaunchAndOtherPagesSkipTheCheck() {
        HomeResumeCheck check = new HomeResumeCheck();

        assertFalse(check.takeFreshHome(10));
        assertNull(check.resume(true));
        check.pause(20);
        assertFalse(check.takeFreshHome(30));
        assertNull(check.resume(false));
        assertNull(check.resume(true));
    }

    @Test
    public void healthyHomeSurvivesAShortReturn() {
        HomeResumeCheck check = new HomeResumeCheck();
        check.pause(10);
        assertFalse(check.takeFreshHome(100));
        HomeResumeCheck.Attempt attempt = check.resume(true);

        assertEquals(KEEP, check.onReply(attempt, "1"));
        assertEquals(IGNORE, check.onTimeout(attempt));
    }

    @Test
    public void longIdleRequiresFreshHomeBeforeAnyInPageProbe() {
        HomeResumeCheck check = new HomeResumeCheck();
        check.pause(10);
        assertTrue(check.takeFreshHome(TWO_HOURS_MS));
        assertNull(check.resume(true));
        assertFalse(check.takeFreshHome(TWO_HOURS_MS));
    }

    @Test
    public void standbyInvalidatesTheBrowserEvenWithoutAnActivityPause() {
        HomeResumeCheck check = new HomeResumeCheck();
        assertTrue(check.enterStandby());
        assertFalse(check.enterStandby());
        assertTrue(check.takeFreshHome(100));
        assertFalse(check.takeFreshHome(100));
        assertTrue(check.enterStandby());
        assertTrue(check.takeFreshHome(200));
    }

    @Test
    public void standbyCancelsAnOutstandingProbeEvenWhenPauseArrivesLater() {
        HomeResumeCheck check = new HomeResumeCheck();
        check.pause(10);
        HomeResumeCheck.Attempt attempt = check.resume(true);

        assertTrue(check.enterStandby());
        check.pause(20);
        assertEquals(IGNORE, check.onReply(attempt, "0"));
        assertEquals(IGNORE, check.onTimeout(attempt));
        assertTrue(check.takeFreshHome(30));
    }

    @Test
    public void shortReturnPreservesAnOpenDialogOrPlayer() {
        HomeResumeCheck check = new HomeResumeCheck();
        check.pause(10);
        assertFalse(check.takeFreshHome(100));
        assertEquals(KEEP, check.onReply(check.resume(true), "0"));
    }

    @Test
    public void incompleteHomeReloadsAfterAShortReturn() {
        HomeResumeCheck check = new HomeResumeCheck();
        check.pause(10);

        assertEquals(RELOAD, check.onReply(check.resume(true), "-1"));
    }

    @Test
    public void unresponsiveHomeIsReplacedOnceAndLateRepliesAreIgnored() {
        HomeResumeCheck check = new HomeResumeCheck();
        check.pause(10);
        HomeResumeCheck.Attempt attempt = check.resume(true);

        assertEquals(REPLACE, check.onTimeout(attempt));
        assertEquals(IGNORE, check.onTimeout(attempt));
        assertEquals(IGNORE, check.onReply(attempt, "1"));
    }

    @Test
    public void staleCallbacksCannotAffectTheNextReturnOrNavigation() {
        HomeResumeCheck check = new HomeResumeCheck();
        check.pause(10);
        HomeResumeCheck.Attempt first = check.resume(true);
        check.pause(200);
        HomeResumeCheck.Attempt second = check.resume(true);

        assertEquals(IGNORE, check.onReply(first, "-1"));
        assertEquals(IGNORE, check.onTimeout(first));
        assertEquals(KEEP, check.onReply(second, "1"));

        check.pause(400);
        HomeResumeCheck.Attempt canceled = check.resume(true);
        check.cancel();
        assertEquals(IGNORE, check.onTimeout(canceled));
    }
}
