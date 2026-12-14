package io.github.dohdat.ridotv;

import static org.junit.Assert.assertEquals;

import org.junit.Test;

public class NativeMoviePlaybackTest {
    @Test
    public void remoteSeekStepIncreasesWithHoldDuration() {
        assertEquals(10_000, NativeMoviePlayback.seekStepMs(0));
        assertEquals(10_000, NativeMoviePlayback.seekStepMs(699));
        assertEquals(30_000, NativeMoviePlayback.seekStepMs(700));
        assertEquals(30_000, NativeMoviePlayback.seekStepMs(1399));
        assertEquals(60_000, NativeMoviePlayback.seekStepMs(1400));
        assertEquals(60_000, NativeMoviePlayback.seekStepMs(2399));
        assertEquals(120_000, NativeMoviePlayback.seekStepMs(2400));
        assertEquals(120_000, NativeMoviePlayback.seekStepMs(10_000));
    }
}
