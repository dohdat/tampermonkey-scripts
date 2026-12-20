package io.github.dohdat.ridotv;

import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

public class HomeLoadRecoveryTest {
    private static final String HOME = WebPolicy.HOME;
    private static final String ANOTHER_HOME = HOME + "?view=another";

    @Test
    public void theSameHomeLoadGetsOneAutomaticRetry() {
        HomeLoadRecovery recovery = new HomeLoadRecovery();

        assertTrue(recovery.tryAutomaticRetry(HOME));
        recovery.onPageStarted(HOME);
        assertFalse(recovery.tryAutomaticRetry(HOME));
    }

    @Test
    public void aDifferentHomeLoadGetsItsOwnRetry() {
        HomeLoadRecovery recovery = new HomeLoadRecovery();

        assertTrue(recovery.tryAutomaticRetry(HOME));
        recovery.onPageStarted(ANOTHER_HOME);
        assertTrue(recovery.tryAutomaticRetry(ANOTHER_HOME));
        assertFalse(recovery.tryAutomaticRetry(ANOTHER_HOME));
    }

    @Test
    public void redirectsCarryTheRetryLimitToTheDestination() {
        HomeLoadRecovery recovery = new HomeLoadRecovery();
        String destination = "https://www.ridomovie.to/home-rd2";

        assertTrue(recovery.tryAutomaticRetry(HOME));
        recovery.onRedirect(ANOTHER_HOME, destination);
        assertFalse(recovery.tryAutomaticRetry(HOME));

        recovery.onRedirect(HOME, destination);
        recovery.onPageStarted(destination);
        assertFalse(recovery.tryAutomaticRetry(destination));
    }

    @Test
    public void onlyTheReadyDocumentMatchingTheRequestAndCurrentPageResetsItsBudget() {
        HomeLoadRecovery recovery = new HomeLoadRecovery();

        assertTrue(recovery.tryAutomaticRetry(ANOTHER_HOME));
        recovery.onPageReady(HOME, HOME, HOME);
        assertFalse(recovery.tryAutomaticRetry(ANOTHER_HOME));
        recovery.onPageReady(ANOTHER_HOME, HOME, ANOTHER_HOME);
        assertFalse(recovery.tryAutomaticRetry(ANOTHER_HOME));
        recovery.onPageReady(ANOTHER_HOME, ANOTHER_HOME, HOME);
        assertFalse(recovery.tryAutomaticRetry(ANOTHER_HOME));

        recovery.onPageReady(ANOTHER_HOME, ANOTHER_HOME, ANOTHER_HOME);
        assertTrue(recovery.tryAutomaticRetry(ANOTHER_HOME));
    }

    @Test
    public void leavingHomeClearsThePreviousRetry() {
        HomeLoadRecovery recovery = new HomeLoadRecovery();

        assertTrue(recovery.tryAutomaticRetry(HOME));
        recovery.onPageStarted("https://ridomovie.to/movies-rd1");
        recovery.onPageStarted(HOME);
        assertTrue(recovery.tryAutomaticRetry(HOME));
    }

    @Test
    public void manualRetryStartsANewBudget() {
        HomeLoadRecovery recovery = new HomeLoadRecovery();

        assertTrue(recovery.tryAutomaticRetry(HOME));
        assertFalse(recovery.tryAutomaticRetry(HOME));
        recovery.reset();
        assertTrue(recovery.tryAutomaticRetry(HOME));
        assertFalse(recovery.tryAutomaticRetry(HOME));
    }
}
