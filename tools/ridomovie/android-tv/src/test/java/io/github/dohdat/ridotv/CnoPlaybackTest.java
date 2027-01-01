package io.github.dohdat.ridotv;

import org.junit.Test;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

public final class CnoPlaybackTest {
    @Test
    public void watchUrlsUseOnlyExpectedTypesAndStableTitleIds() {
        assertEquals("https://cno.to/watch/show/70440/1/1", CnoPlayback.watchUrl("tv", 70440));
        assertEquals("https://cno.to/watch/123", CnoPlayback.watchUrl("movie", 123));
        assertNull(CnoPlayback.watchUrl("https://example.com/", 123));
        assertNull(CnoPlayback.watchUrl("tv", 0));
    }

    @Test
    public void mainFrameNavigationStaysOnCnoOverHttps() {
        assertTrue(CnoPlayback.allowsPage("https://cno.to/watch/show/70440-tunnel/1/1"));
        assertFalse(CnoPlayback.allowsPage("http://cno.to/watch/12"));
        assertFalse(CnoPlayback.allowsPage("https://cno.to.fake.test/watch/12"));
        assertFalse(CnoPlayback.allowsPage("https://fake.test@cno.to/watch/12"));
        assertFalse(CnoPlayback.allowsPage("https://cno.to:8443/watch/12"));
        assertFalse(CnoPlayback.allowsPage("file:///data/movie"));
        assertFalse(CnoPlayback.allowsPage("intent://cno.to/watch/12"));
    }
}
