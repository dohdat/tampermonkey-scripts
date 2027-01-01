package io.github.dohdat.ridotv;

import android.app.Activity;
import android.content.Context;
import android.content.pm.ApplicationInfo;
import android.graphics.Color;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import android.text.TextUtils;
import android.util.Log;
import android.view.KeyEvent;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.webkit.WebView;
import android.widget.CompoundButton;
import android.widget.FrameLayout;
import android.widget.ProgressBar;
import android.widget.TextView;

import androidx.media3.common.AudioAttributes;
import androidx.media3.common.C;
import androidx.media3.common.MediaItem;
import androidx.media3.common.MimeTypes;
import androidx.media3.common.PlaybackException;
import androidx.media3.common.Player;
import androidx.media3.common.Tracks;
import androidx.media3.common.audio.AudioProcessor;
import androidx.media3.common.util.UnstableApi;
import androidx.annotation.OptIn;
import androidx.media3.datasource.okhttp.OkHttpDataSource;
import androidx.media3.exoplayer.DecoderCounters;
import androidx.media3.exoplayer.DefaultLoadControl;
import androidx.media3.exoplayer.DefaultRenderersFactory;
import androidx.media3.exoplayer.ExoPlayer;
import androidx.media3.exoplayer.audio.AudioSink;
import androidx.media3.exoplayer.audio.DefaultAudioSink;
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory;
import androidx.media3.ui.PlayerView;
import androidx.media3.ui.SubtitleView;
import androidx.webkit.JavaScriptReplyProxy;
import androidx.webkit.WebMessageCompat;
import androidx.webkit.WebViewCompat;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.IOException;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.Map;
import java.util.Locale;
import java.util.Set;
import java.util.concurrent.TimeUnit;

import okhttp3.HttpUrl;
import okhttp3.OkHttpClient;

@OptIn(markerClass = UnstableApi.class)
final class NativeMoviePlayback implements WebViewCompat.WebMessageListener, AutoCloseable {
    static final String NAME = "ridoTvNativeMovie";
    private static final long SEEK_MS = 10_000;
    private static final long SEEK_MEDIUM_HOLD_MS = 700;
    private static final long SEEK_LONG_HOLD_MS = 1400;
    private static final long SEEK_EXTENDED_HOLD_MS = 2400;
    private static final long SEEK_MEDIUM_STEP_MS = 30_000;
    private static final long SEEK_LONG_STEP_MS = 60_000;
    private static final long SEEK_EXTENDED_STEP_MS = 120_000;
    private static final long SEEK_SETTLE_MS = 300;
    private static final long SEEK_LABEL_MS = 1250;
    private static final long SEEK_RING_DELAY_MS = 180;
    private static final long SEEK_COMPLETE_FEEDBACK_MS = 220;
    private static final int CONTROLS_TIMEOUT_MS = 3000;
    private static final float CONTROLS_SUBTITLE_INSET = 0.27f;
    private static final long PROGRESS_MS = 8_000;
    private static final long PREPARE_TIMEOUT_MS = 14_000;
    private static final int FORWARD_BUFFER_MS = 120_000;
    private static final int TARGET_BUFFER_BYTES = 96 * 1024 * 1024;
    private static final int MAX_MESSAGE = 64 * 1024;
    private static final String ENGLISH = "en";
    private static final int[] PLAYER_ACTIONS = {androidx.media3.ui.R.id.exo_play_pause, R.id.rido_stable_volume,
            androidx.media3.ui.R.id.exo_subtitle, androidx.media3.ui.R.id.exo_settings};
    private final Activity activity;
    private final FrameLayout root;
    private final String capability;
    private final PlayerAudioPreferences audioPreferences;
    private final Handler main = new Handler(Looper.getMainLooper());
    private final Runnable timeout = () -> stop("failed");
    private final Runnable finishSeek = this::commitSeek;
    private final Runnable clearSeekLabel = this::hideSeekFeedback;
    private final Runnable showSeekRing = this::showSeekRing;
    private final View.OnLayoutChangeListener alignSeekFeedback = (timelineView, left, top, right, bottom,
            previousLeft, previousTop, previousRight, previousBottom) -> alignSeekFeedback(timelineView);
    private final Runnable checkpoint = new Runnable() {
        @Override public void run() {
            if (!active()) return;
            if (player.isPlaying()) reportPosition(false);
            main.postDelayed(this, PROGRESS_MS);
        }
    };
    private final OkHttpClient http = new OkHttpClient.Builder()
            .followRedirects(false)
            .followSslRedirects(false)
            .connectTimeout(8, TimeUnit.SECONDS)
            .readTimeout(12, TimeUnit.SECONDS)
            .build();
    private PlayerView view;
    private ExoPlayer player;
    private JavaScriptReplyProxy reply;
    private int requestId;
    private boolean rendered;
    private boolean closed;
    private boolean timelineRequested;
    private boolean centerHandled;
    private boolean bufferingSeek;
    private boolean seekRingVisible;
    private long seekFrom = C.TIME_UNSET;
    private long seekTarget = C.TIME_UNSET;
    private SeekPreviewTimeBar timeline;
    private SeekFeedbackView seekFeedback;
    private StableVolumeProcessor stableVolume;
    private CompoundButton stableVolumeToggle;

    NativeMoviePlayback(Activity activity, FrameLayout root, String capability, PlayerAudioPreferences audioPreferences) {
        this.activity = activity;
        this.root = root;
        this.capability = capability;
        this.audioPreferences = audioPreferences;
    }

    @Override
    public void onPostMessage(WebView webView, WebMessageCompat message, Uri sourceOrigin,
                              boolean isMainFrame, JavaScriptReplyProxy proxy) {
        if (closed || !isMainFrame || !WebPolicy.SITE_ORIGINS.contains(sourceOrigin.toString()) ||
                message.getType() != WebMessageCompat.TYPE_STRING) return;
        String raw = message.getData();
        if (raw == null || raw.length() > MAX_MESSAGE) return;
        try {
            JSONObject request = new JSONObject(raw);
            if (!capability.equals(request.optString("capability"))) return;
            int id = request.getInt("id");
            if (id <= 0) return;
            if (request.optBoolean("stop")) {
                if (id == requestId) stop("closed");
                return;
            }
            String url = request.getString("url");
            String origin = request.getString("origin");
            double seconds = request.optDouble("seconds", 0);
            if (active() || !WebPolicy.allowsNativeVideoResource(url) || !WebPolicy.SCRIPT_ORIGINS.contains(origin) ||
                    WebPolicy.SITE_ORIGINS.contains(origin) || !Double.isFinite(seconds) || seconds < 0 || seconds > 86400) {
                send(proxy, id, "failed", 0, 0, false);
                return;
            }
            reply = proxy;
            requestId = id;
            start(url, origin, webView.getSettings().getUserAgentString(), Math.round(seconds * 1000),
                    subtitles(request.optJSONArray("tracks")), request.optString("title"));
        } catch (JSONException invalid) {
            // A malformed page message never configures the player or opens a connection.
        } catch (RuntimeException unavailable) {
            stop("failed");
        }
    }

    private static ArrayList<MediaItem.SubtitleConfiguration> subtitles(JSONArray tracks) {
        ArrayList<MediaItem.SubtitleConfiguration> subtitles = new ArrayList<>();
        if (tracks == null) return subtitles;
        for (int index = 0; index < Math.min(12, tracks.length()); index++) {
            JSONObject track = tracks.optJSONObject(index);
            if (track == null) continue;
            String url = track.optString("url");
            if (!WebPolicy.allowsNativeVideoResource(url) && !WebPolicy.allowsNativePlayerCaption(url)) continue;
            Uri uri = Uri.parse(url);
            String path = uri.getPath();
            String mime = path != null && path.toLowerCase(java.util.Locale.ROOT).endsWith(".srt")
                    ? MimeTypes.APPLICATION_SUBRIP : MimeTypes.TEXT_VTT;
            String label = track.optString("label");
            if (label.length() > 60) label = label.substring(0, 60);
            String language = ENGLISH.equals(track.optString("language")) ? ENGLISH : null;
            subtitles.add(new MediaItem.SubtitleConfiguration.Builder(uri)
                    .setMimeType(mime).setLabel(label).setLanguage(language).build());
        }
        return subtitles;
    }

    private void start(String url, String origin, String userAgent, long position,
                       ArrayList<MediaItem.SubtitleConfiguration> subtitles, String title) {
        Set<HttpUrl> captionUrls = new HashSet<>();
        for (MediaItem.SubtitleConfiguration subtitle : subtitles) {
            HttpUrl caption = HttpUrl.parse(subtitle.uri.toString());
            if (caption != null) captionUrls.add(caption);
        }
        OkHttpClient playbackHttp = http.newBuilder().addInterceptor(chain -> {
            HttpUrl address = chain.request().url();
            if (!captionUrls.contains(address) && !WebPolicy.allowsNativeVideoResource(address.toString())) {
                throw new IOException("Unsupported playback resource");
            }
            return chain.proceed(chain.request());
        }).build();
        OkHttpDataSource.Factory source = new OkHttpDataSource.Factory(playbackHttp).setUserAgent(userAgent)
                .setDefaultRequestProperties(Map.of("Origin", origin, "Referer", origin + "/"));
        DefaultLoadControl loadControl = new DefaultLoadControl.Builder()
                .setBufferDurationsMs(FORWARD_BUFFER_MS, FORWARD_BUFFER_MS,
                        DefaultLoadControl.DEFAULT_BUFFER_FOR_PLAYBACK_MS,
                        DefaultLoadControl.DEFAULT_BUFFER_FOR_PLAYBACK_AFTER_REBUFFER_MS)
                .setTargetBufferBytes(TARGET_BUFFER_BYTES)
                .setPrioritizeTimeOverSizeThresholds(false)
                .build();
        StableVolumeProcessor processor = new StableVolumeProcessor();
        stableVolume = processor;
        processor.setEnabled(audioPreferences.stableVolume());
        DefaultRenderersFactory renderers = new DefaultRenderersFactory(activity) {
            @Override protected AudioSink buildAudioSink(Context context, boolean enableFloatOutput,
                                                        boolean enableAudioTrackPlaybackParams) {
                return new DefaultAudioSink.Builder(context)
                        .setAudioProcessors(new AudioProcessor[] {processor})
                        .setEnableAudioTrackPlaybackParams(enableAudioTrackPlaybackParams)
                        .build();
            }
        };
        player = new ExoPlayer.Builder(activity, renderers).setMediaSourceFactory(new DefaultMediaSourceFactory(source))
                .setLoadControl(loadControl)
                .setSeekBackIncrementMs(SEEK_MS).setSeekForwardIncrementMs(SEEK_MS).build();
        player.setTrackSelectionParameters(player.getTrackSelectionParameters().buildUpon()
                .setPreferredTextLanguage(ENGLISH).build());
        player.setAudioAttributes(AudioAttributes.DEFAULT, true);
        view = (PlayerView) activity.getLayoutInflater().inflate(R.layout.native_movie_player, root, false);
        view.setBackgroundColor(Color.BLACK);
        view.setPlayer(player);
        styleBufferingIndicator();
        view.setShowBuffering(PlayerView.SHOW_BUFFERING_WHEN_PLAYING);
        view.setShowNextButton(false);
        view.setShowPreviousButton(false);
        view.setShowFastForwardButton(false);
        view.setShowRewindButton(false);
        view.setShowSubtitleButton(!subtitles.isEmpty());
        view.setControllerAutoShow(false);
        view.setControllerAnimationEnabled(false);
        view.setControllerShowTimeoutMs(CONTROLS_TIMEOUT_MS);
        timeline = view.findViewById(androidx.media3.ui.R.id.exo_progress);
        seekFeedback = view.findViewById(R.id.rido_seek_feedback);
        timeline.addOnLayoutChangeListener(alignSeekFeedback);
        stableVolumeToggle = view.findViewById(R.id.rido_stable_volume);
        stableVolumeToggle.setChecked(audioPreferences.stableVolume());
        stableVolumeToggle.setOnCheckedChangeListener(this::onStableVolumeChanged);
        TextView heading = view.findViewById(R.id.rido_player_title);
        heading.setText(title.substring(0, Math.min(160, title.length())));
        heading.setVisibility(TextUtils.isEmpty(title) ? View.GONE : View.VISIBLE);
        view.setControllerVisibilityListener((PlayerView.ControllerVisibilityListener) visibility -> {
            if (view == null) return;
            SubtitleView subtitlesView = view.getSubtitleView();
            if (subtitlesView != null) subtitlesView.setBottomPaddingFraction(visibility == View.VISIBLE
                    ? CONTROLS_SUBTITLE_INSET : SubtitleView.DEFAULT_BOTTOM_PADDING_FRACTION);
            if (visibility != View.VISIBLE) {
                timelineRequested = false;
                view.requestFocus();
            }
        });
        view.hideController();
        root.addView(view, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        view.requestFocus();
        activity.getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        player.addListener(new Player.Listener() {
            @Override public void onRenderedFirstFrame() {
                if (rendered) return;
                rendered = true;
                main.removeCallbacks(timeout);
                main.postDelayed(checkpoint, PROGRESS_MS);
            }

            @Override public void onPlayWhenReadyChanged(boolean playWhenReady, int reason) {
                if (!playWhenReady) reportPosition(true);
            }

            @Override public void onPositionDiscontinuity(Player.PositionInfo oldPosition, Player.PositionInfo newPosition, int reason) {
                if (reason == Player.DISCONTINUITY_REASON_SEEK) reportPosition(true);
            }

            @Override public void onPlaybackStateChanged(int state) {
                if (state == Player.STATE_ENDED) stop("closed");
                else if (state != Player.STATE_BUFFERING) finishSeekBuffering();
            }

            @Override public void onTracksChanged(Tracks tracks) {
                if (view == null) return;
                view.setShowSubtitleButton(tracks.isTypeSupported(C.TRACK_TYPE_TEXT));
                view.findViewById(androidx.media3.ui.R.id.exo_subtitle)
                        .setActivated(tracks.isTypeSelected(C.TRACK_TYPE_TEXT));
            }

            @Override public void onPlayerError(PlaybackException error) {
                stop("failed");
            }
        });
        player.setMediaItem(new MediaItem.Builder().setUri(url).setMimeType(MimeTypes.APPLICATION_M3U8)
                .setSubtitleConfigurations(subtitles).build(), position);
        player.prepare();
        player.play();
        main.postDelayed(timeout, PREPARE_TIMEOUT_MS);
        send(reply, requestId, "started", 0, 0, false);
    }

    boolean active() {
        return player != null;
    }

    private void onStableVolumeChanged(CompoundButton button, boolean enabled) {
        stableVolume.setEnabled(enabled);
        audioPreferences.setStableVolume(enabled);
    }

    boolean handleKey(KeyEvent event) {
        if (!active()) return false;
        int key = event.getKeyCode();
        View focus = view.findFocus();
        boolean visible = view.isControllerFullyVisible();
        boolean buttonsFocused = visible && focus != null && focus != view && focus != timeline;
        boolean horizontal = key == KeyEvent.KEYCODE_DPAD_LEFT || key == KeyEvent.KEYCODE_DPAD_RIGHT;
        boolean up = key == KeyEvent.KEYCODE_DPAD_UP;
        boolean center = key == KeyEvent.KEYCODE_DPAD_CENTER || key == KeyEvent.KEYCODE_ENTER;
        if (center) return handleCenter(event, visible, buttonsFocused);
        boolean handled = horizontal || up || key == KeyEvent.KEYCODE_DPAD_DOWN ||
                key == KeyEvent.KEYCODE_MEDIA_REWIND || key == KeyEvent.KEYCODE_MEDIA_FAST_FORWARD ||
                key == KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE || key == KeyEvent.KEYCODE_MEDIA_PLAY ||
                key == KeyEvent.KEYCODE_MEDIA_PAUSE;
        if (!handled) return false;
        if (event.getAction() != KeyEvent.ACTION_DOWN || (up && event.getRepeatCount() > 0)) return true;
        switch (key) {
            case KeyEvent.KEYCODE_DPAD_UP -> {
                if (!visible) showPlaybackControls();
                else if (focus == timeline && timelineRequested) dismissControls();
                else {
                    timelineRequested = true;
                    showTimeline();
                }
            }
            case KeyEvent.KEYCODE_DPAD_DOWN -> {
                if (buttonsFocused) view.showController();
                else showPlaybackControls();
            }
            case KeyEvent.KEYCODE_DPAD_LEFT, KeyEvent.KEYCODE_DPAD_RIGHT -> {
                int direction = key == KeyEvent.KEYCODE_DPAD_LEFT ? -1 : 1;
                if (buttonsFocused) moveActionFocus(focus, direction);
                else {
                    long heldMs = event.getRepeatCount() > 0 ? event.getEventTime() - event.getDownTime() : 0;
                    previewSeek(direction * seekStepMs(heldMs));
                }
            }
            case KeyEvent.KEYCODE_MEDIA_REWIND -> previewSeek(-SEEK_MS);
            case KeyEvent.KEYCODE_MEDIA_FAST_FORWARD -> previewSeek(SEEK_MS);
            case KeyEvent.KEYCODE_MEDIA_PLAY -> player.play();
            case KeyEvent.KEYCODE_MEDIA_PAUSE -> player.pause();
            case KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE -> toggle();
        }
        return true;
    }

    private boolean handleCenter(KeyEvent event, boolean visible, boolean buttonsFocused) {
        if (event.getAction() == KeyEvent.ACTION_UP) {
            boolean handled = centerHandled;
            centerHandled = false;
            return handled;
        }
        if (event.getAction() != KeyEvent.ACTION_DOWN || event.getRepeatCount() > 0) return centerHandled;

        // Keep the whole press with the handler that owned key down, even after focus moves.
        centerHandled = !buttonsFocused;
        if (!visible) {
            commitSeek();
            player.pause();
            showPlaybackControls();
        } else {
            view.showController();
            if (centerHandled) toggle();
        }
        return centerHandled;
    }

    private void toggle() {
        commitSeek();
        if (player.getPlayWhenReady()) player.pause();
        else player.play();
    }

    private void showPlaybackControls() {
        view.showController();
        view.findViewById(androidx.media3.ui.R.id.exo_play_pause).requestFocus();
    }

    private void showTimeline() {
        view.showController();
        timeline.requestFocus();
    }

    private void moveActionFocus(View focus, int direction) {
        view.showController();
        boolean pastCurrent = false;
        for (int i = direction > 0 ? 0 : PLAYER_ACTIONS.length - 1; i >= 0 && i < PLAYER_ACTIONS.length; i += direction) {
            View action = view.findViewById(PLAYER_ACTIONS[i]);
            if (action == focus) pastCurrent = true;
            else if (pastCurrent && action != null && action.isShown() && action.isEnabled()) {
                action.requestFocus();
                return;
            }
        }
    }

    static long seekStepMs(long heldMs) {
        if (heldMs >= SEEK_EXTENDED_HOLD_MS) return SEEK_EXTENDED_STEP_MS;
        if (heldMs >= SEEK_LONG_HOLD_MS) return SEEK_LONG_STEP_MS;
        if (heldMs >= SEEK_MEDIUM_HOLD_MS) return SEEK_MEDIUM_STEP_MS;
        return SEEK_MS;
    }

    private void styleBufferingIndicator() {
        ProgressBar indicator = view.findViewById(androidx.media3.ui.R.id.exo_buffering);
        if (indicator == null) return;
        int size = activity.getResources().getDimensionPixelSize(R.dimen.rido_player_buffering_size);
        int inset = activity.getResources().getDimensionPixelSize(R.dimen.rido_player_buffering_inset);
        ViewGroup.LayoutParams layout = indicator.getLayoutParams();
        layout.width = size;
        layout.height = size;
        indicator.setLayoutParams(layout);
        indicator.setBackgroundResource(R.drawable.player_buffering_glass);
        indicator.setPadding(inset, inset, inset, inset);
        indicator.setIndeterminateTintList(null);
        indicator.setIndeterminateDrawable(activity.getDrawable(R.drawable.player_buffering_ring));
    }

    private void previewSeek(long offsetMs) {
        long duration = player.getDuration();
        if (duration <= 0 || !player.isCurrentMediaItemSeekable()) return;
        long current = seekTarget == C.TIME_UNSET ? player.getCurrentPosition() : seekTarget;
        long target = Math.max(0, Math.min(duration, current + offsetMs));
        if (target == current) return;
        if (seekTarget == C.TIME_UNSET) {
            seekFrom = current;
        }
        seekTarget = target;
        showTimeline();
        timeline.previewPosition(seekTarget);
        long seconds = seekTarget / 1000;
        String clock = seconds >= 3600
                ? String.format(Locale.getDefault(), "%d:%02d:%02d", seconds / 3600, seconds / 60 % 60, seconds % 60)
                : String.format(Locale.getDefault(), "%02d:%02d", seconds / 60, seconds % 60);
        seekFeedback.show(activity.getString(R.string.rido_player_seek_preview, clock, (seekTarget - seekFrom) / 1000),
                seekTarget, duration, timeline);
        main.removeCallbacks(finishSeek);
        main.removeCallbacks(clearSeekLabel);
        main.postDelayed(finishSeek, SEEK_SETTLE_MS);
        if (!seekRingVisible) main.postDelayed(clearSeekLabel, SEEK_LABEL_MS);
    }

    private void commitSeek() {
        main.removeCallbacks(finishSeek);
        if (!active() || seekTarget == C.TIME_UNSET) return;
        long target = seekTarget;
        long start = seekFrom;
        seekFrom = C.TIME_UNSET;
        seekTarget = C.TIME_UNSET;
        if (target != start) {
            bufferingSeek = seekFeedback.getVisibility() == View.VISIBLE;
            if (bufferingSeek) view.setShowBuffering(PlayerView.SHOW_BUFFERING_NEVER);
            player.seekTo(target);
            if (bufferingSeek && player.getPlaybackState() == Player.STATE_BUFFERING) {
                main.removeCallbacks(showSeekRing);
                if (!seekRingVisible) main.postDelayed(showSeekRing, SEEK_RING_DELAY_MS);
            } else finishSeekBuffering();
        }
        timeline.finishPreview(player.getCurrentPosition());
    }

    private void alignSeekFeedback(View track) {
        if (seekFeedback != null) seekFeedback.alignTo(track);
    }

    private void showSeekRing() {
        if (!bufferingSeek || player.getPlaybackState() != Player.STATE_BUFFERING) return;
        seekRingVisible = true;
        main.removeCallbacks(clearSeekLabel);
        view.setControllerShowTimeoutMs(0);
        seekFeedback.setBuffering(true);
    }

    private void finishSeekBuffering() {
        if (!bufferingSeek) return;
        bufferingSeek = false;
        main.removeCallbacks(showSeekRing);
        view.setShowBuffering(PlayerView.SHOW_BUFFERING_WHEN_PLAYING);
        if (!seekRingVisible) return;
        seekRingVisible = false;
        seekFeedback.setBuffering(false);
        view.setControllerShowTimeoutMs(CONTROLS_TIMEOUT_MS);
        main.postDelayed(clearSeekLabel, seekTarget == C.TIME_UNSET ? SEEK_COMPLETE_FEEDBACK_MS : SEEK_LABEL_MS);
    }

    private void hideSeekFeedback() {
        finishSeekBuffering();
        main.removeCallbacks(clearSeekLabel);
        if (seekFeedback != null) seekFeedback.hide();
    }

    boolean dismissControls() {
        if (!active() || !view.isControllerFullyVisible()) return false;
        commitSeek();
        clearSeekLabel.run();
        view.hideController();
        view.requestFocus();
        return true;
    }

    private void reportPosition(boolean urgent) {
        if (!rendered || !active()) return;
        send(reply, requestId, "position", player.getCurrentPosition() / 1000.0,
                Math.max(0, player.getDuration()) / 1000.0, urgent);
        if (!urgent && (activity.getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0) {
            DecoderCounters counters = player.getVideoDecoderCounters();
            if (counters != null) {
                counters.ensureUpdated();
                Log.d("RidoNativeMovie", "rendered=" + counters.renderedOutputBufferCount + " dropped=" + counters.droppedBufferCount);
            }
        }
    }

    void stop(String reason) {
        if (!active() && reply == null) return;
        reportPosition(true);
        main.removeCallbacks(timeout);
        main.removeCallbacks(checkpoint);
        main.removeCallbacks(finishSeek);
        hideSeekFeedback();
        seekFrom = C.TIME_UNSET;
        seekTarget = C.TIME_UNSET;
        seekFeedback = null;
        if (timeline != null) timeline.removeOnLayoutChangeListener(alignSeekFeedback);
        timeline = null;
        timelineRequested = false;
        centerHandled = false;
        if (stableVolumeToggle != null) stableVolumeToggle.setOnCheckedChangeListener(null);
        stableVolumeToggle = null;
        stableVolume = null;
        if (view != null) {
            view.setControllerVisibilityListener((PlayerView.ControllerVisibilityListener) null);
            view.setPlayer(null);
            root.removeView(view);
            view = null;
        }
        if (player != null) {
            ExoPlayer previous = player;
            player = null;
            previous.release();
        }
        rendered = false;
        activity.getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        send(reply, requestId, reason, 0, 0, false);
        reply = null;
        requestId = 0;
    }

    private void send(JavaScriptReplyProxy target, int id, String state, double seconds, double duration, boolean urgent) {
        if (!closed && target != null) {
            target.postMessage("{\"id\":" + id + ",\"state\":" + JSONObject.quote(state) +
                    ",\"seconds\":" + seconds + ",\"duration\":" + duration + ",\"urgent\":" + urgent + "}");
        }
    }

    @Override public void close() {
        closed = true;
        stop("closed");
    }
}
