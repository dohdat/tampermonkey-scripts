package io.github.dohdat.ridotv;

import androidx.annotation.OptIn;
import androidx.media3.common.C;
import androidx.media3.common.audio.AudioProcessor;
import androidx.media3.common.util.UnstableApi;

import org.junit.Test;

import java.nio.ByteBuffer;
import java.nio.ByteOrder;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertTrue;

@OptIn(markerClass = UnstableApi.class)
public class StableVolumeProcessorTest {
    @Test public void boostsQuietAudioAndReducesLoudPeaksByDefault() throws Exception {
        StableVolumeProcessor processor = stereo();
        short[] quiet = process(processor, 2_000);
        short[] loud = process(processor, 30_000);
        assertTrue(quiet[0] > 2_500);
        assertTrue(loud[0] < 20_000);
        assertTrue(loud[0] > quiet[0]);
        assertEquals(loud[0] / 2.0, loud[1], 1);
        assertEquals(0, process(processor, 0)[0]);
    }

    @Test public void disablingStableVolumePreservesSamples() throws Exception {
        StableVolumeProcessor processor = stereo();
        process(processor, 30_000);
        processor.setEnabled(false);
        short[] unchanged = process(processor, 26_000);
        assertEquals(26_000, unchanged[0]);
        assertEquals(13_000, unchanged[1]);
    }

    @Test public void ignoresMedia3EmptyBufferBeforeTheFirstDecodedSamples() throws Exception {
        for (boolean enabled : new boolean[] {true, false}) {
            StableVolumeProcessor processor = stereo();
            processor.setEnabled(enabled);
            processor.queueInput(AudioProcessor.EMPTY_BUFFER);
            assertEquals(0, processor.getOutput().remaining());
            assertTrue(process(processor, 2_000)[0] >= 2_000);
        }
    }

    private static StableVolumeProcessor stereo() throws AudioProcessor.UnhandledAudioFormatException {
        StableVolumeProcessor processor = new StableVolumeProcessor();
        processor.configure(new AudioProcessor.AudioFormat(48_000, 2, C.ENCODING_PCM_16BIT));
        processor.flush();
        return processor;
    }

    private static short[] process(StableVolumeProcessor processor, int peak) {
        int frames = 48_000;
        ByteBuffer input = ByteBuffer.allocateDirect(frames * 2 * Short.BYTES).order(ByteOrder.nativeOrder());
        for (int index = 0; index < frames; index++) {
            int sample = index % 2 == 0 ? -peak : peak;
            input.putShort((short) sample).putShort((short) (sample / 2));
        }
        input.flip();
        processor.queueInput(input);
        ByteBuffer output = processor.getOutput();
        assertEquals(frames * 2 * Short.BYTES, output.remaining());
        output.position(output.limit() - 2 * Short.BYTES);
        return new short[] {output.getShort(), output.getShort()};
    }
}
