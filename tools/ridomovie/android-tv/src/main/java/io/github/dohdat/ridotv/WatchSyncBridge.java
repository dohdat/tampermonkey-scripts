package io.github.dohdat.ridotv;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.Context;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.text.InputFilter;
import android.text.InputType;
import android.util.Base64;
import android.view.Window;
import android.view.WindowManager;
import android.webkit.WebView;
import android.widget.EditText;

import androidx.webkit.JavaScriptReplyProxy;
import androidx.webkit.WebMessageCompat;
import androidx.webkit.WebViewCompat;

import org.json.JSONException;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.KeyStore;
import java.security.SecureRandom;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.RejectedExecutionException;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;
import java.util.regex.Pattern;

import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;
import javax.net.ssl.HttpsURLConnection;

final class WatchSyncBridge implements WebViewCompat.WebMessageListener, AutoCloseable {
    static final String NAME = "ridoTvWatchSync";
    private static final String KEY_ALIAS = "watch-sync";
    private static final String CODE_PREF = "encrypted-code";
    private static final Pattern CODE = Pattern.compile("[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\\.[a-zA-Z0-9_-]{43}");
    private static final int MAX_REQUEST = 32 * 1024;
    private static final int MAX_RESPONSE = 512 * 1024;
    private static final String CIPHER = "AES/GCM/NoPadding";
    private final Activity activity;
    private final String capability;
    private final SharedPreferences prefs;
    private final Handler main = new Handler(Looper.getMainLooper());
    private final ThreadPoolExecutor worker = new ThreadPoolExecutor(
            1, 1, 15, TimeUnit.SECONDS, new ArrayBlockingQueue<>(2));
    private AlertDialog dialog;
    private WatchSyncPairing pairing;
    private int generation;
    private boolean closed;

    WatchSyncBridge(Activity activity) {
        this.activity = activity;
        byte[] bytes = new byte[32];
        new SecureRandom().nextBytes(bytes);
        capability = Base64.encodeToString(bytes, Base64.NO_WRAP);
        prefs = activity.getSharedPreferences(KEY_ALIAS, Context.MODE_PRIVATE);
        worker.allowCoreThreadTimeOut(true);
    }

    String capability() {
        return capability;
    }

    @Override
    public void onPostMessage(WebView view, WebMessageCompat message, Uri sourceOrigin,
                              boolean isMainFrame, JavaScriptReplyProxy reply) {
        if (closed || !isMainFrame || !WebPolicy.SITE_ORIGINS.contains(sourceOrigin.toString()) ||
                message.getType() != WebMessageCompat.TYPE_STRING) return;
        String raw = message.getData();
        if (raw == null || raw.length() > MAX_REQUEST) return;
        try {
            JSONObject request = new JSONObject(raw);
            if (!capability.equals(request.optString("capability"))) return;
            int id = request.getInt("id");
            if (id < 1) return;
            String action = request.getString("action");
            if ("settings".equals(action)) {
                showSettings(id, reply);
            } else if ("sync".equals(action) || "sync-cno".equals(action)) {
                if (!prefs.contains(CODE_PREF)) {
                    respond(id, reply, 204, "null");
                    return;
                }
                byte[] changes = request.getJSONArray("changes").toString().getBytes(StandardCharsets.UTF_8);
                if (changes.length > MAX_REQUEST) {
                    respond(id, reply, 400, "null");
                    return;
                }
                exchange(id, reply, changes, "sync-cno".equals(action) ? "/v1/watch/cno" : "/v1/watch");
            }
        } catch (JSONException malformed) {
            // Only the sync and settings protocol is accepted.
        }
    }

    private void showSettings(int id, JavaScriptReplyProxy reply) {
        if (dialog != null || pairing != null || activity.isFinishing()) {
            respond(id, reply, 304, "null");
            return;
        }
        if (!prefs.contains(CODE_PREF) && !BuildConfig.RIDO_PAIRING_RELAY.isEmpty()) {
            pairing = new WatchSyncPairing(activity, worker, BuildConfig.RIDO_PAIRING_RELAY, code -> {
                try {
                    saveCode(code);
                    generation++;
                    pairing = null;
                    respond(id, reply, 200, "null");
                    return true;
                } catch (GeneralSecurityException | IOException failed) {
                    return false;
                }
            }, () -> {
                pairing = null;
                showManualSettings(id, reply);
            }, () -> {
                pairing = null;
                respond(id, reply, 304, "null");
            });
            pairing.show();
            return;
        }
        showManualSettings(id, reply);
    }

    private void showManualSettings(int id, JavaScriptReplyProxy reply) {
        EditText input = new EditText(activity);
        input.setSingleLine(true);
        input.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_PASSWORD);
        input.setFilters(new InputFilter[]{new InputFilter.LengthFilter(107)});
        input.setHint(R.string.watch_sync_code);
        AlertDialog.Builder builder = new AlertDialog.Builder(activity)
                .setTitle(R.string.watch_sync_title)
                .setMessage(R.string.watch_sync_help)
                .setView(input)
                .setNegativeButton(android.R.string.cancel, (ignored, which) -> respond(id, reply, 304, "null"))
                .setPositiveButton(R.string.watch_sync_connect, null)
                .setOnCancelListener(ignored -> respond(id, reply, 304, "null"))
                .setOnDismissListener(ignored -> dialog = null);
        if (prefs.contains(CODE_PREF)) {
            builder.setNeutralButton(R.string.watch_sync_disconnect, (ignored, which) -> {
                generation++;
                prefs.edit().remove(CODE_PREF).apply();
                respond(id, reply, 204, "null");
            });
        }
        dialog = builder.create();
        Window window = dialog.getWindow();
        if (window != null) window.addFlags(WindowManager.LayoutParams.FLAG_SECURE);
        dialog.show();
        dialog.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener(ignored -> {
            String code = input.getText().toString().trim();
            if (!CODE.matcher(code).matches()) {
                input.setError(activity.getString(R.string.watch_sync_invalid));
                return;
            }
            try {
                saveCode(code);
                generation++;
                dialog.dismiss();
                respond(id, reply, 200, "null");
            } catch (GeneralSecurityException | IOException failed) {
                input.setError(activity.getString(R.string.watch_sync_unavailable));
            }
        });
    }

    private void exchange(int id, JavaScriptReplyProxy reply, byte[] changes, String route) {
        int requestGeneration = generation;
        String stored = prefs.getString(CODE_PREF, "");
        try {
            worker.execute(() -> {
                Result result = request(stored, changes, route);
                main.post(() -> {
                    if (generation == requestGeneration) respond(id, reply, result.status(), result.data());
                    else respond(id, reply, 304, "null");
                });
            });
        } catch (RejectedExecutionException busy) {
            respond(id, reply, 429, "null");
        }
    }

    private Result request(String stored, byte[] changes, String route) {
        try {
            String code = readCode(stored);
            if (!CODE.matcher(code).matches()) return new Result(401, "null");
            int delimiter = code.indexOf('.');
            return postRelay(code.substring(0, delimiter), route, code.substring(delimiter + 1), changes);
        } catch (GeneralSecurityException | IOException unavailable) {
            return new Result(0, "null");
        }
    }

    static String relayOrigin(String host) {
        return "https://rido-watch-sync." + host + ".workers.dev";
    }

    static Result postRelay(String host, String path, String bearer, byte[] body) {
        HttpsURLConnection connection = null;
        try {
            connection = (HttpsURLConnection) new URL(relayOrigin(host) + path).openConnection();
            connection.setInstanceFollowRedirects(false);
            connection.setConnectTimeout(3500);
            connection.setReadTimeout(4000);
            connection.setRequestMethod("POST");
            connection.setDoOutput(true);
            connection.setFixedLengthStreamingMode(body.length);
            if (bearer != null) connection.setRequestProperty("Authorization", "Bearer " + bearer);
            connection.setRequestProperty("Content-Type", "application/json");
            try (OutputStream stream = connection.getOutputStream()) {
                stream.write(body);
            }
            int status = connection.getResponseCode();
            if (status != 200) return new Result(status, "null");
            try (InputStream input = connection.getInputStream(); ByteArrayOutputStream data = new ByteArrayOutputStream()) {
                byte[] buffer = new byte[4096];
                for (int count; (count = input.read(buffer)) != -1; ) {
                    if (data.size() + count > MAX_RESPONSE) return new Result(502, "null");
                    data.write(buffer, 0, count);
                }
                return new Result(200, new JSONObject(data.toString("UTF-8")).toString());
            }
        } catch (IOException | JSONException unavailable) {
            return new Result(0, "null");
        } finally {
            if (connection != null) connection.disconnect();
        }
    }

    private SecretKey key(boolean create) throws GeneralSecurityException, IOException {
        KeyStore keyStore = KeyStore.getInstance("AndroidKeyStore");
        keyStore.load(null);
        if (keyStore.getKey(KEY_ALIAS, null) instanceof SecretKey existing) return existing;
        if (!create) throw new GeneralSecurityException("No sync key");
        KeyGenerator generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
        generator.init(new KeyGenParameterSpec.Builder(KEY_ALIAS,
                KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
                .setKeySize(256).setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build());
        return generator.generateKey();
    }

    private void saveCode(String code) throws GeneralSecurityException, IOException {
        Cipher cipher = Cipher.getInstance(CIPHER);
        cipher.init(Cipher.ENCRYPT_MODE, key(true));
        byte[] encrypted = cipher.doFinal(code.getBytes(StandardCharsets.UTF_8));
        String stored = Base64.encodeToString(cipher.getIV(), Base64.NO_WRAP) + "." +
                Base64.encodeToString(encrypted, Base64.NO_WRAP);
        prefs.edit().putString(CODE_PREF, stored).apply();
    }

    private String readCode(String stored) throws GeneralSecurityException, IOException {
        String[] parts = stored.split("\\.", 2);
        if (parts.length != 2) throw new GeneralSecurityException("Invalid sync credential");
        try {
            Cipher cipher = Cipher.getInstance(CIPHER);
            cipher.init(Cipher.DECRYPT_MODE, key(false),
                    new GCMParameterSpec(128, Base64.decode(parts[0], Base64.NO_WRAP)));
            return new String(cipher.doFinal(Base64.decode(parts[1], Base64.NO_WRAP)), StandardCharsets.UTF_8);
        } catch (IllegalArgumentException invalid) {
            throw new GeneralSecurityException("Invalid sync credential", invalid);
        }
    }

    private void respond(int id, JavaScriptReplyProxy reply, int status, String data) {
        if (!closed) reply.postMessage("{\"id\":" + id + ",\"status\":" + status + ",\"data\":" + data + "}");
    }

    @Override
    public void close() {
        closed = true;
        if (pairing != null) pairing.close();
        if (dialog != null) dialog.dismiss();
        worker.shutdownNow();
        main.removeCallbacksAndMessages(null);
    }

    record Result(int status, String data) {}
}
