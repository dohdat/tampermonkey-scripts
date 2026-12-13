package io.github.dohdat.ridotv;

import androidx.annotation.OptIn;
import androidx.media3.common.C;
import androidx.media3.common.audio.AudioProcessor;
import androidx.media3.common.audio.BaseAudioProcessor;
import androidx.media3.common.util.UnstableApi;

import java.nio.ByteBuffer;

@OptIn(markerClass = UnstableApi.class)
final class StableVolumeProcessor extends BaseAudioProcessor {
    private static final float THRESHOLD_DB = -18f;
    private static final float RATIO = 2.7f;
    private static final float KNEE_DB = 12f;
    private static final float MAKEUP_DB = 4f;
    private static final float ATTACK_SECONDS = 0.008f;
    private static final float RELEASE_SECONDS = 0.28f;
    private static final int PEAK_STEP = 128;
    private static final int OUTPUT_CEILING = 29_200;
    private static final float[] GAINS = buildGainTable();

    private volatile boolean enabled = true;
    private short[] frame = new short[0];
    private float gain = 1f;
    private float attack;
    private float release;

    void setEnabled(boolean enabled) {
        this.enabled = enabled;
    }

    @Override protected AudioFormat onConfigure(AudioFormat format) {
        return format.encoding == C.ENCODING_PCM_16BIT ? format : AudioProcessor.AudioFormat.NOT_SET;
    }

    @Override protected void onFlush() {
        gain = 1f;
        if (inputAudioFormat == AudioFormat.NOT_SET) return;
        if (frame.length != inputAudioFormat.channelCount) frame = new short[inputAudioFormat.channelCount];
        attack = smoothing(ATTACK_SECONDS);
        release = smoothing(RELEASE_SECONDS);
    }

    @Override public void queueInput(ByteBuffer input) {
        if (!input.hasRemaining()) return;
        ByteBuffer output = replaceOutputBuffer(input.remaining());
        int frameBytes = inputAudioFormat.bytesPerFrame;
        if (!enabled || frameBytes <= 0) {
            gain = 1f;
            output.put(input);
        } else {
            while (input.remaining() >= frameBytes) {
                int peak = 0;
                for (int channel = 0; channel < frame.length; channel++) {
                    short sample = input.getShort();
                    frame[channel] = sample;
                    peak = Math.max(peak, Math.abs((int) sample));
                }
                float target = GAINS[peak / PEAK_STEP];
                gain += (target - gain) * (target < gain ? attack : release);
                // A shared gain preserves the balance between channels and leaves headroom for peaks.
                if (peak > 0) gain = Math.min(gain, (float) OUTPUT_CEILING / peak);
                for (short sample : frame) output.putShort((short) Math.round(sample * gain));
            }
            output.put(input);
        }
        output.flip();
    }

    private float smoothing(float seconds) {
        return (float) (1 - Math.exp(-1 / (seconds * inputAudioFormat.sampleRate)));
    }

    private static float[] buildGainTable() {
        float[] table = new float[32_768 / PEAK_STEP + 1];
        for (int index = 0; index < table.length; index++) {
            double level = 20 * Math.log10(Math.max(1, index * PEAK_STEP) / 32_768.0);
            double aboveKnee = Math.max(0, level - THRESHOLD_DB + KNEE_DB / 2);
            double compressed = aboveKnee < KNEE_DB ? aboveKnee * aboveKnee / (2 * KNEE_DB)
                    : level - THRESHOLD_DB;
            double reduction = compressed * (1 - 1 / RATIO);
            table[index] = (float) Math.pow(10, (MAKEUP_DB - reduction) / 20);
        }
        return table;
    }
}
