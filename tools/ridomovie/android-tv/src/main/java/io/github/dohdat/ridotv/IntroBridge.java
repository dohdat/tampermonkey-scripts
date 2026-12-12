package io.github.dohdat.ridotv;

import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import android.webkit.WebView;

import androidx.webkit.JavaScriptReplyProxy;
import androidx.webkit.WebMessageCompat;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;

import org.json.JSONException;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.URL;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.RejectedExecutionException;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;

import javax.net.ssl.HttpsURLConnection;

final class IntroBridge implements WebViewCompat.WebMessageListener, AutoCloseable {
    static final String NAME = "ridoTvIntro";
    private static final String ENDPOINT = "https://api.introdb.app/segments?";
    private static final String ALTERNATE_ENDPOINT = "https://api.theintrodb.org/v4/media?";
    private static final int MAX_RESPONSE_BYTES = 64 * 1024;
    private final Handler main = new Handler(Looper.getMainLooper());
    private final ThreadPoolExecutor worker = new ThreadPoolExecutor(
            2, 2, 15, TimeUnit.SECONDS, new ArrayBlockingQueue<>(6));
    private boolean closed;

    IntroBridge() {
        worker.allowCoreThreadTimeOut(true);
    }

    @Override
    public void onPostMessage(WebView view, WebMessageCompat message, Uri sourceOrigin,
                              boolean isMainFrame, JavaScriptReplyProxy reply) {
        if (closed || !isMainFrame || !WebPolicy.allowsPage(sourceOrigin.toString(), true)
                || message.getType() != WebMessageCompat.TYPE_STRING) return;
        String raw = message.getData();
        if (raw == null || raw.length() > 320) return;

        try {
            JSONObject request = new JSONObject(raw);
            int id = request.getInt("id");
            if (id <= 0) return;
            String imdb = request.getString("imdb");
            boolean movie = request.getBoolean("movie");
            boolean alternate = request.optBoolean("alternate");
            String season = request.optString("season");
            String episode = request.optString("episode");
            String query = alternate ? WebPolicy.alternateIntroQuery(imdb, movie, season, episode, request.optString("duration"))
                    : WebPolicy.introQuery(imdb, movie, season, episode);
            if (query == null) {
                sendReply(reply, response(id, 400, ""));
                return;
            }
            try {
                worker.execute(() -> {
                    String result = fetch(id, (alternate ? ALTERNATE_ENDPOINT : ENDPOINT) + query);
                    main.post(() -> sendReply(reply, result));
                });
            } catch (RejectedExecutionException busy) {
                sendReply(reply, response(id, 429, ""));
            }
        } catch (JSONException malformed) {
            // A non-userscript caller sent an invalid request.
        }
    }

    private void sendReply(JavaScriptReplyProxy reply, String message) {
        if (!closed && WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) {
            reply.postMessage(message);
        }
    }

    private String fetch(int id, String url) {
        HttpsURLConnection connection = null;
        try {
            connection = (HttpsURLConnection) new URL(url).openConnection();
            connection.setInstanceFollowRedirects(false);
            connection.setConnectTimeout(2500);
            connection.setReadTimeout(3000);
            connection.setRequestProperty("Accept", "application/json");
            int status = connection.getResponseCode();
            if (status != 200) return response(id, status, "");

            try (InputStream input = connection.getInputStream();
                 ByteArrayOutputStream data = new ByteArrayOutputStream()) {
                byte[] buffer = new byte[4096];
                for (int count; (count = input.read(buffer)) != -1; ) {
                    if (data.size() + count > MAX_RESPONSE_BYTES) return response(id, 502, "");
                    data.write(buffer, 0, count);
                }
                return response(id, 200, data.toString("UTF-8"));
            }
        } catch (IOException unavailable) {
            return response(id, 0, "");
        } finally {
            if (connection != null) connection.disconnect();
        }
    }

    private String response(int id, int status, String body) {
        return "{\"id\":" + id + ",\"status\":" + status + ",\"responseText\":" + JSONObject.quote(body) + "}";
    }

    @Override
    public void close() {
        closed = true;
        worker.shutdownNow();
        main.removeCallbacksAndMessages(null);
    }
}
