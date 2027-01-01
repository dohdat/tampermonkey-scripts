package io.github.dohdat.ridotv;

import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import android.webkit.WebView;

import androidx.webkit.JavaScriptReplyProxy;
import androidx.webkit.WebMessageCompat;
import androidx.webkit.WebViewCompat;

import org.json.JSONException;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.URL;
import java.util.concurrent.Future;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;

import javax.net.ssl.HttpsURLConnection;

final class CnoSearchBridge implements WebViewCompat.WebMessageListener, AutoCloseable {
    static final String NAME = "ridoTvCno";
    private static final int MAX_RESPONSE_BYTES = 96 * 1024;
    private static final int MAX_QUERY_LENGTH = 120;
    private final Handler main = new Handler(Looper.getMainLooper());
    private final ThreadPoolExecutor worker = new ThreadPoolExecutor(
            1, 1, 15, TimeUnit.SECONDS, new LinkedBlockingQueue<>(1));
    private final String capability;
    private final CnoPlayback playback;
    private Future<?> search;
    private int generation;
    private boolean closed;

    CnoSearchBridge(String capability, CnoPlayback playback) {
        this.capability = capability;
        this.playback = playback;
        worker.allowCoreThreadTimeOut(true);
    }

    @Override
    public void onPostMessage(WebView view, WebMessageCompat message, Uri sourceOrigin,
                              boolean isMainFrame, JavaScriptReplyProxy reply) {
        if (closed || !isMainFrame || !WebPolicy.SITE_ORIGINS.contains(sourceOrigin.toString())
                || message.getType() != WebMessageCompat.TYPE_STRING) return;
        String raw = message.getData();
        if (raw == null || raw.length() > 512) return;
        try {
            JSONObject request = new JSONObject(raw);
            if (!capability.equals(request.optString("capability"))) return;
            if ("play".equals(request.optString("action"))) {
                String type = request.optString("type");
                int id = request.optInt("titleId", 0);
                String url = CnoPlayback.watchUrl(type, id, request.optInt("season", 1), request.optInt("episode", 1));
                JSONObject initial = new JSONObject();
                initial.put("type", type);
                initial.put("titleId", id);
                initial.put("title", request.optString("title"));
                initial.put("poster", request.optString("poster"));
                initial.put("favorite", request.optBoolean("favorite"));
                double seconds = request.optDouble("seconds", 0);
                initial.put("seconds", seconds >= 1 && seconds <= 86400 ? seconds : 0);
                playback.open(url, initial, result -> { if (!closed) reply.postMessage(result); });
                return;
            }
            int id = request.optInt("id", 0);
            String query = request.optString("query").trim();
            if (!"search".equals(request.optString("action")) || id <= 0
                    || query.length() < 2 || query.length() > MAX_QUERY_LENGTH) return;
            startSearch(id, query, reply);
        } catch (JSONException malformed) {
            // Ignore malformed messages from the page.
        }
    }

    private void startSearch(int id, String query, JavaScriptReplyProxy reply) {
        if (search != null) search.cancel(true);
        worker.purge();
        int current = ++generation;
        search = worker.submit(() -> {
            String results = fetch(query);
            main.post(() -> {
                if (closed || current != generation) return;
                String payload = results == null ? "null" : results;
                reply.postMessage("{\"id\":" + id + ",\"results\":" + payload + "}");
            });
        });
    }

    private static String fetch(String query) {
        HttpsURLConnection connection = null;
        try {
            URL endpoint = new URL(CnoPlayback.ORIGIN + "/api/search?q=" + Uri.encode(query) + "&type=all&page=1");
            connection = (HttpsURLConnection) endpoint.openConnection();
            connection.setInstanceFollowRedirects(false);
            connection.setConnectTimeout(2500);
            connection.setReadTimeout(3000);
            connection.setRequestProperty("Accept", "application/json");
            if (connection.getResponseCode() != 200) return null;
            try (InputStream input = connection.getInputStream(); ByteArrayOutputStream data = new ByteArrayOutputStream()) {
                byte[] buffer = new byte[4096];
                for (int count; (count = input.read(buffer)) != -1; ) {
                    if (Thread.currentThread().isInterrupted() || data.size() + count > MAX_RESPONSE_BYTES) return null;
                    data.write(buffer, 0, count);
                }
                return new JSONObject(data.toString("UTF-8")).getJSONArray("results").toString();
            }
        } catch (IOException | JSONException unavailable) {
            return null;
        } finally {
            if (connection != null) connection.disconnect();
        }
    }

    @Override
    public void close() {
        closed = true;
        worker.shutdownNow();
        main.removeCallbacksAndMessages(null);
    }
}
