package io.github.dohdat.ridotv;

import android.annotation.SuppressLint;
import android.graphics.Color;
import android.view.Gravity;
import android.view.KeyEvent;
import android.view.View;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;

import androidx.webkit.ScriptHandler;
import androidx.webkit.WebMessageCompat;
import androidx.webkit.WebViewCompat;

import org.json.JSONException;
import org.json.JSONObject;

import java.io.ByteArrayInputStream;
import java.net.URI;
import java.util.Collections;
import java.util.function.Consumer;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** Keeps the provider's player separate from the WebView with Rido's app bridges. */
final class CnoPlayback implements AutoCloseable {
    static final String ORIGIN = "https://cno.to";
    private static final String BRIDGE = "ridoCnoPlayback";
    private static final Pattern CNO_WATCH_PATH = Pattern.compile(
            "^/watch/(?:([1-9][0-9]{0,9})(?:-[^/]+)?|show/([1-9][0-9]{0,9})(?:-[^/]+)?/(0|[1-9][0-9]{0,3})/([1-9][0-9]{0,4}))/?$");
    private static final long LOAD_TIMEOUT_MS = 15000;
    private static final long CHECKPOINT_CLOSE_MS = 350;
    private final FrameLayout root;
    private final WebView catalog;
    private final String remoteControls;
    private final Runnable loadTimeout = this::fail;
    private final Runnable closeTimeout = this::close;
    private FrameLayout overlay;
    private LinearLayout notice;
    private TextView status;
    private Button retry;
    private WebView player;
    private ScriptHandler controlsScript;
    private View customView;
    private WebChromeClient.CustomViewCallback customCallback;
    private String watchUrl;
    private JSONObject initial;
    private Consumer<String> reports;
    private boolean failed;
    private boolean closing;

    CnoPlayback(FrameLayout root, WebView catalog, String remoteControls) {
        this.root = root;
        this.catalog = catalog;
        this.remoteControls = remoteControls;
    }

    static String watchUrl(String type, int id) {
        return watchUrl(type, id, 1, 1);
    }

    static String watchUrl(String type, int id, int season, int episode) {
        if (id <= 0 || type == null) return null;
        return switch (type) {
            case "movie" -> ORIGIN + "/watch/" + id;
            case "tv" -> season >= 0 && season <= 9999 && episode >= 1 && episode <= 99999
                    ? ORIGIN + "/watch/show/" + id + "/" + season + "/" + episode : null;
            default -> null;
        };
    }

    static boolean allowsPage(String url) {
        if (url == null) return false;
        try {
            URI address = URI.create(url);
            return "https".equals(address.getScheme()) && "cno.to".equals(address.getHost())
                    && address.getRawUserInfo() == null && (address.getPort() == -1 || address.getPort() == 443);
        } catch (IllegalArgumentException invalid) {
            return false;
        }
    }

    boolean active() {
        return overlay != null;
    }

    void open(String url, JSONObject initial, Consumer<String> reports) {
        if (active() || !allowsPage(url) || !catalog.isAttachedToWindow()) return;
        watchUrl = url;
        this.initial = initial;
        this.reports = reports;
        overlay = new FrameLayout(root.getContext());
        overlay.setBackgroundColor(Color.BLACK);
        overlay.setKeepScreenOn(true);
        notice = new LinearLayout(root.getContext());
        notice.setOrientation(LinearLayout.VERTICAL);
        notice.setGravity(Gravity.CENTER);
        notice.setBackgroundColor(root.getResources().getColor(R.color.rido_surface, root.getContext().getTheme()));
        status = new TextView(root.getContext());
        status.setGravity(Gravity.CENTER);
        status.setTextSize(22);
        status.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE);
        retry = new Button(root.getContext());
        retry.setText(R.string.retry);
        retry.setOnClickListener(view -> load());
        notice.addView(status);
        notice.addView(retry);
        overlay.addView(notice, fillParent());
        root.addView(overlay, fillParent());
        catalog.setVisibility(View.INVISIBLE);
        load();
    }

    @SuppressLint("SetJavaScriptEnabled")
    private void load() {
        destroyPlayer();
        failed = false;
        status.setText(R.string.cno_loading);
        retry.setVisibility(View.GONE);
        notice.setVisibility(View.VISIBLE);
        try {
            player = new WebView(root.getContext());
        } catch (RuntimeException unavailable) {
            fail();
            return;
        }
        player.setBackgroundColor(Color.BLACK);
        WebSettings settings = player.getSettings();
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setMediaPlaybackRequiresUserGesture(false);
        player.setWebViewClient(new PlayerClient());
        player.setWebChromeClient(new PlayerChrome(player));
        WebViewCompat.addWebMessageListener(player, BRIDGE, Collections.singleton(ORIGIN),
                (view, message, origin, mainFrame, reply) -> receive(view, message, origin.toString(), mainFrame));
        controlsScript = WebViewCompat.addDocumentStartJavaScript(player,
                "const ridoCnoInitial = " + initial + ";\n" + remoteControls, Collections.singleton(ORIGIN));
        overlay.addView(player, 0, fillParent());
        player.requestFocus();
        root.postDelayed(loadTimeout, LOAD_TIMEOUT_MS);
        player.loadUrl(watchUrl);
    }

    static String canonicalWatchPath(String path) {
        if (path == null) return null;
        Matcher watch = CNO_WATCH_PATH.matcher(path);
        if (!watch.matches()) return null;
        return watch.group(1) != null ? "/watch/" + watch.group(1)
                : "/watch/show/" + watch.group(2) + "/" + watch.group(3) + "/" + watch.group(4);
    }

    private void receive(WebView view, WebMessageCompat message, String origin, boolean mainFrame) {
        if (view != player || !mainFrame || !ORIGIN.equals(origin) || message.getType() != WebMessageCompat.TYPE_STRING
                || !allowsPage(view.getUrl()) || reports == null) return;
        String raw = message.getData();
        if (raw == null || raw.length() > 768) return;
        try {
            JSONObject update = new JSONObject(raw);
            String path = canonicalWatchPath(URI.create(view.getUrl()).getPath());
            if (path == null || !path.equals(update.optString("path"))) return;
            String kind = update.optString("kind");
            if (!"watch".equals(kind) && !"favorite".equals(kind)) return;
            update.put("channel", "playback");
            reports.accept(update.toString());
        } catch (JSONException | IllegalArgumentException malformed) {
            // Ignore events outside the current playback session.
        }
    }

    private void fail() {
        if (!active() || failed) return;
        failed = true;
        destroyPlayer();
        status.setText(R.string.cno_playback_unavailable);
        notice.setVisibility(View.VISIBLE);
        retry.setVisibility(View.VISIBLE);
        retry.requestFocus();
    }

    private final class PlayerClient extends WebViewClient {
        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            return view != player || (request.isForMainFrame() && !allowsPage(request.getUrl().toString()));
        }

        @Override
        public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
            if (request.isForMainFrame() && !allowsPage(request.getUrl().toString())) {
                return new WebResourceResponse("text/plain", "UTF-8", 403, "Navigation blocked",
                        Collections.emptyMap(), new ByteArrayInputStream(new byte[0]));
            }
            return RidoBrowserSession.filterResource(request);
        }

        @Override
        public void onPageStarted(WebView view, String url, android.graphics.Bitmap favicon) {
            if (view == player && !allowsPage(url)) fail();
        }

        @Override
        public void onPageCommitVisible(WebView view, String url) {
            if (view != player || failed || !allowsPage(url)) return;
            root.removeCallbacks(loadTimeout);
            notice.setVisibility(View.GONE);
        }

        @Override
        public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
            if (view == player && request.isForMainFrame()) fail();
        }

        @Override
        public void onReceivedHttpError(WebView view, WebResourceRequest request, WebResourceResponse response) {
            if (view == player && request.isForMainFrame() && !WebPolicy.isSiteVerification(response.getResponseHeaders())) {
                fail();
            }
        }

        @Override
        public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
            if (view == player) fail();
            return true;
        }
    }

    private final class PlayerChrome extends WebChromeClient {
        private final WebView owner;

        PlayerChrome(WebView owner) {
            this.owner = owner;
        }

        @Override
        public void onShowCustomView(View view, CustomViewCallback callback) {
            if (owner != player || customView != null) {
                callback.onCustomViewHidden();
                return;
            }
            customView = view;
            customCallback = callback;
            player.setVisibility(View.INVISIBLE);
            overlay.addView(customView, fillParent());
            customView.requestFocus();
        }

        @Override
        public void onHideCustomView() {
            if (owner == player) exitFullscreen();
        }
    }

    private void exitFullscreen() {
        if (customView == null) return;
        overlay.removeView(customView);
        customView = null;
        WebChromeClient.CustomViewCallback callback = customCallback;
        customCallback = null;
        callback.onCustomViewHidden();
        if (player != null) {
            player.setVisibility(View.VISIBLE);
            player.requestFocus();
        }
    }

    boolean handleMediaKey(KeyEvent event) {
        String command = switch (event.getKeyCode()) {
            case KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE -> "if(v.paused)v.play().catch(()=>{});else v.pause();";
            case KeyEvent.KEYCODE_MEDIA_PLAY -> "v.play().catch(()=>{});";
            case KeyEvent.KEYCODE_MEDIA_PAUSE -> "v.pause();";
            case KeyEvent.KEYCODE_MEDIA_REWIND -> "v.currentTime=Math.max(0,v.currentTime-10);";
            case KeyEvent.KEYCODE_MEDIA_FAST_FORWARD -> "if(Number.isFinite(v.duration))v.currentTime=Math.min(v.duration,v.currentTime+10);";
            default -> null;
        };
        if (command == null || player == null) return false;
        if (event.getAction() == KeyEvent.ACTION_DOWN && allowsPage(player.getUrl())) {
            player.evaluateJavascript("(()=>{const v=document.querySelector('video');if(v){" + command + "}})()", null);
        }
        return true;
    }

    private void destroyPlayer() {
        root.removeCallbacks(loadTimeout);
        WebView oldPlayer = player;
        player = null;
        exitFullscreen();
        if (controlsScript != null) {
            controlsScript.remove();
            controlsScript = null;
        }
        if (oldPlayer != null) {
            WebViewCompat.removeWebMessageListener(oldPlayer, BRIDGE);
            overlay.removeView(oldPlayer);
            oldPlayer.destroy();
        }
    }

    void requestClose() {
        if (!active() || closing) return;
        if (player == null || !allowsPage(player.getUrl())) {
            close();
            return;
        }
        closing = true;
        root.postDelayed(closeTimeout, CHECKPOINT_CLOSE_MS);
        player.evaluateJavascript("window.dispatchEvent(new Event('rido-cno-checkpoint'))", null);
    }

    private static FrameLayout.LayoutParams fillParent() {
        return new FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT);
    }

    @Override
    public void close() {
        if (!active()) return;
        root.removeCallbacks(closeTimeout);
        closing = false;
        destroyPlayer();
        retry.setOnClickListener(null);
        root.removeView(overlay);
        overlay = null;
        notice = null;
        status = null;
        retry = null;
        reports = null;
        initial = null;
        catalog.setVisibility(View.VISIBLE);
        catalog.requestFocus();
    }
}
