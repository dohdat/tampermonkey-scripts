package io.github.dohdat.ridotv;

import org.junit.Test;

import static io.github.dohdat.ridotv.SiteVerificationBridge.PromptFrame;
import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

public class SiteVerificationPromptFrameTest {
    @Test
    public void backgroundPageFramesCannotRevealAVerificationPrompt() {
        PromptFrame frame = new PromptFrame();
        frame.nextPage();
        assertFalse(frame.canOffer(frame.navigation(), 4000));
        assertFalse(frame.awaitFrame(frame.navigation()));
        assertFalse(frame.ready(frame.navigation()));
    }

    @Test
    public void theDelayOffersAnActionButOnlyTheUserCanOpenThePrompt() {
        PromptFrame frame = new PromptFrame();
        frame.nextPage();
        long prompt = frame.request(100);

        assertEquals(frame.navigation(), prompt);
        assertEquals(PromptFrame.NONE, frame.request(100));
        assertEquals(4000, frame.actionDelay(100));
        assertEquals(1, frame.actionDelay(4099));
        assertFalse(frame.open(prompt, 4099));
        assertTrue(frame.canOffer(prompt, 4100));
        assertFalse(frame.awaitFrame(prompt));
        assertFalse(frame.ready(prompt));
        assertFalse(frame.canOffer(prompt - 1, 4100));
        assertTrue(frame.open(prompt, 4100));
        assertFalse(frame.open(prompt, 4100));
        assertTrue(frame.awaitFrame(prompt));
        assertFalse(frame.awaitFrame(prompt));
        assertTrue(frame.ready(prompt));
        assertFalse(frame.ready(prompt));
        assertEquals(PromptFrame.NONE, frame.request(4100));
    }

    @Test
    public void redirectDiscardsTheOldFrameWithoutConsumingTheNewPrompt() {
        PromptFrame frame = new PromptFrame();
        frame.nextPage();
        long beforeRedirect = frame.request(100);
        frame.nextPage();
        long afterRedirect = frame.request(3000);

        assertEquals(1100, frame.actionDelay(3000));
        assertFalse(frame.canOffer(beforeRedirect, 4100));
        assertFalse(frame.open(beforeRedirect, 4100));
        assertTrue(frame.canOffer(afterRedirect, 4100));
        assertFalse(frame.awaitFrame(afterRedirect));
    }

    @Test
    public void verificationThatFinishesDuringTheDelayStaysBehindPlayback() {
        PromptFrame frame = new PromptFrame();
        long checking = frame.request(500);

        frame.nextPage();

        assertFalse(frame.canOffer(checking, 4500));
        assertFalse(frame.canOffer(frame.navigation(), 4500));
        assertFalse(frame.awaitFrame(frame.navigation()));
    }

    @Test
    public void closingTheCheckInvalidatesThePendingFrame() {
        PromptFrame frame = new PromptFrame();
        long pending = frame.request(0);
        assertTrue(frame.open(pending, 4000));
        assertTrue(frame.awaitFrame(pending));
        frame.nextPage();

        assertFalse(frame.ready(pending));
        assertFalse(frame.ready(frame.navigation()));
    }

    @Test
    public void openingVerificationOnceKeepsSubsequentPromptsInTheSameCheckAccessible() {
        PromptFrame frame = new PromptFrame();
        long first = frame.request(0);
        assertTrue(frame.open(first, 4000));
        assertTrue(frame.awaitFrame(first));
        frame.nextPage();
        long next = frame.request(4500);

        assertEquals(0, frame.actionDelay(4500));
        assertFalse(frame.canOffer(next, 4500));
        assertTrue(frame.awaitFrame(next));
        assertFalse(frame.ready(first));
        assertTrue(frame.ready(next));
    }
}
