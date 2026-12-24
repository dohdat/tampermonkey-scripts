package io.github.dohdat.ridotv;

import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import android.os.Process;
import android.webkit.WebView;

import androidx.webkit.JavaScriptReplyProxy;
import androidx.webkit.WebMessageCompat;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.URL;
import java.nio.file.Files;
import java.nio.file.StandardCopyOption;
import java.util.LinkedHashSet;
import java.util.Set;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.RejectedExecutionException;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;
import java.util.zip.GZIPInputStream;

import javax.net.ssl.HttpsURLConnection;

final class DiscoverRatingsBridge implements WebViewCompat.WebMessageListener, AutoCloseable {
    static final String NAME = "ridoTvDiscoverRatings";
    private static final String DATASET = "https://datasets.imdbws.com/title.ratings.tsv.gz";
    private static final int MAX_IDS = 128; // Four Rido country pages of up to 32 titles each.
    private static final int MAX_REQUEST_CHARS = 2_048;
    private static final int MAX_DATASET_BYTES = 20 * 1024 * 1024;
    private static final long FRESH_FOR_MS = TimeUnit.DAYS.toMillis(1);
    private static final long KEEP_FOR_MS = TimeUnit.DAYS.toMillis(7);
    private static final long RETRY_AFTER_MS = TimeUnit.MINUTES.toMillis(5);

    private final File cache;
    private final Handler main = new Handler(Looper.getMainLooper());
    private final ThreadPoolExecutor worker = new ThreadPoolExecutor(
            1, 1, 15, TimeUnit.SECONDS, new ArrayBlockingQueue<>(1),
            task -> new Thread(() -> {
                Process.setThreadPriority(Process.THREAD_PRIORITY_BACKGROUND);
                task.run();
            }, "Rido Discover ratings"));
    private ImdbRatingIndex index;
    private long indexedAt;
    private long nextRetry;
    private boolean closed;

    DiscoverRatingsBridge(File cacheDirectory) {
        cache = new File(cacheDirectory, "imdb-title-ratings.tsv.gz");
        worker.allowCoreThreadTimeOut(true);
    }

    @Override
    public void onPostMessage(WebView view, WebMessageCompat message, Uri origin,
                              boolean isMainFrame, JavaScriptReplyProxy reply) {
        String page = view.getUrl();
        WebPolicy.CatalogTab tab = WebPolicy.catalogTab(page);
        if (closed || (tab != WebPolicy.CatalogTab.MOVIES && tab != WebPolicy.CatalogTab.SERIES)
                || !WebPolicy.acceptsCatalogReady(page, page, origin.toString(), isMainFrame)
                || message.getType() != WebMessageCompat.TYPE_STRING) return;
        String raw = message.getData();
        if (raw == null || raw.length() > MAX_REQUEST_CHARS) return;
        try {
            JSONObject request = new JSONObject(raw);
            int id = request.getInt("id");
            JSONArray requested = request.getJSONArray("titles");
            if (id <= 0 || requested.length() == 0 || requested.length() > MAX_IDS) return;
            Set<String> titles = new LinkedHashSet<>();
            for (int i = 0; i < requested.length(); i++) {
                String title = requested.getString(i);
                if (!ImdbRatingIndex.validId(title)) return;
                titles.add(title);
            }
            try {
                worker.execute(() -> {
                    String result = response(id, titles);
                    main.post(() -> {
                        if (page.equals(view.getUrl())) sendReply(reply, result);
                    });
                });
            } catch (RejectedExecutionException busy) {
                sendReply(reply, unavailable(id));
            }
        } catch (JSONException invalid) {
            // Only well-formed requests can schedule dataset work.
        }
    }

    private void sendReply(JavaScriptReplyProxy reply, String result) {
        if (!closed && WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) {
            reply.postMessage(result);
        }
    }

    private String response(int id, Set<String> titles) {
        try {
            ImdbRatingIndex ratings = load();
            JSONObject result = new JSONObject();
            for (String title : titles) {
                int score = ratings.ratingFor(title);
                if (score > 0) result.put(title, score / 10.0);
            }
            return new JSONObject().put("id", id).put("ratings", result).toString();
        } catch (IOException | JSONException unavailable) {
            return unavailable(id);
        }
    }

    private static String unavailable(int id) {
        return "{\"id\":" + id + ",\"ratings\":null}";
    }

    private ImdbRatingIndex load() throws IOException {
        long now = System.currentTimeMillis();
        if (index == null && age(now, cache.lastModified()) < KEEP_FOR_MS) {
            try {
                index = read(cache);
                indexedAt = cache.lastModified();
            } catch (IOException badCache) {
                // A fresh download can replace an interrupted or outdated cache.
            }
        }
        if (index != null && age(now, indexedAt) < FRESH_FOR_MS) return index;
        if (now >= nextRetry) {
            nextRetry = now + RETRY_AFTER_MS;
            try {
                index = download();
                indexedAt = System.currentTimeMillis();
                return index;
            } catch (IOException failure) {
                if (index == null || age(now, indexedAt) >= KEEP_FOR_MS) throw failure;
            }
        }
        if (index != null && age(now, indexedAt) < KEEP_FOR_MS) return index;
        throw new IOException("IMDb ratings unavailable");
    }

    private static long age(long now, long updated) {
        return updated > 0 && updated <= now ? now - updated : Long.MAX_VALUE;
    }

    private static ImdbRatingIndex read(File file) throws IOException {
        if (file.length() > MAX_DATASET_BYTES) throw new IOException("IMDb dataset is too large");
        try (FileInputStream input = new FileInputStream(file);
             GZIPInputStream gzip = new GZIPInputStream(input, 32_768)) {
            return ImdbRatingIndex.read(gzip);
        }
    }

    private ImdbRatingIndex download() throws IOException {
        File temporary = File.createTempFile("imdb-ratings-", ".gz", cache.getParentFile());
        HttpsURLConnection connection = null;
        try {
            connection = (HttpsURLConnection) new URL(DATASET).openConnection();
            connection.setInstanceFollowRedirects(false);
            connection.setConnectTimeout(5_000);
            connection.setReadTimeout(5_000);
            if (connection.getResponseCode() != 200 || connection.getContentLength() > MAX_DATASET_BYTES) {
                throw new IOException("IMDb dataset request failed");
            }
            long deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(18);
            try (InputStream input = connection.getInputStream(); FileOutputStream output = new FileOutputStream(temporary)) {
                byte[] buffer = new byte[32_768];
                int total = 0;
                for (int count; (count = input.read(buffer)) != -1; ) {
                    total += count;
                    if (total > MAX_DATASET_BYTES || System.nanoTime() >= deadline || Thread.currentThread().isInterrupted()) {
                        throw new IOException("IMDb dataset download stopped");
                    }
                    output.write(buffer, 0, count);
                }
            }
            ImdbRatingIndex refreshed = read(temporary);
            Files.move(temporary.toPath(), cache.toPath(), StandardCopyOption.ATOMIC_MOVE,
                    StandardCopyOption.REPLACE_EXISTING);
            return refreshed;
        } finally {
            if (connection != null) connection.disconnect();
            Files.deleteIfExists(temporary.toPath());
        }
    }

    @Override
    public void close() {
        closed = true;
        worker.shutdownNow();
        main.removeCallbacksAndMessages(null);
    }
}
