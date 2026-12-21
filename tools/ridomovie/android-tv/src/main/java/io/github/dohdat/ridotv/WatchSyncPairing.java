package io.github.dohdat.ridotv;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.DialogInterface;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.view.Gravity;
import android.view.View;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.TextView;

import com.google.zxing.BarcodeFormat;
import com.google.zxing.WriterException;
import com.google.zxing.common.BitMatrix;
import com.google.zxing.qrcode.QRCodeWriter;

import org.json.JSONException;
import org.json.JSONObject;

import java.util.concurrent.Executor;
import java.util.concurrent.RejectedExecutionException;
import java.util.function.Consumer;
import java.util.function.Predicate;
import java.util.regex.Pattern;

final class WatchSyncPairing implements AutoCloseable {
    private static final String API = "/v1/pair/";
    private static final Pattern ID = Pattern.compile("[A-F0-9]{10}");
    private static final Pattern TOKEN = Pattern.compile("[A-Za-z0-9_-]{43}");
    private static final int MAX_TTL_SECONDS = 300;
    private static final int POLL_INTERVAL_MS = 2500;
    private static final int QR_PIXELS = 512;
    private static final byte[] EMPTY_BODY = new byte[0];

    private final Activity activity;
    private final Executor worker;
    private final String host;
    private final Predicate<String> onPaired;
    private final Runnable onManual;
    private final Runnable onCancel;
    private final Handler main = new Handler(Looper.getMainLooper());
    private final Runnable poll = this::pollClaim;
    private TextView status;
    private TextView pairingCode;
    private ImageView qr;
    private AlertDialog dialog;
    private String id;
    private String proof;
    private long expiresAt;
    private boolean closed;

    WatchSyncPairing(Activity activity, Executor worker, String host, Predicate<String> onPaired,
                     Runnable onManual, Runnable onCancel) {
        this.activity = activity;
        this.worker = worker;
        this.host = host;
        this.onPaired = onPaired;
        this.onManual = onManual;
        this.onCancel = onCancel;
    }

    void show() {
        LinearLayout content = new LinearLayout(activity);
        content.setOrientation(LinearLayout.VERTICAL);
        content.setGravity(Gravity.CENTER_HORIZONTAL);
        content.setPadding(dp(24), dp(4), dp(24), dp(12));
        qr = new ImageView(activity);
        qr.setContentDescription(activity.getString(R.string.watch_pair_qr));
        content.addView(qr, new LinearLayout.LayoutParams(dp(208), dp(208)));
        pairingCode = new TextView(activity);
        pairingCode.setTextSize(18);
        pairingCode.setPadding(0, dp(6), 0, 0);
        content.addView(pairingCode);
        status = new TextView(activity);
        status.setGravity(Gravity.CENTER);
        status.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE);
        status.setPadding(0, dp(6), 0, 0);
        content.addView(status);
        dialog = new AlertDialog.Builder(activity)
                .setTitle(R.string.watch_pair_title)
                .setView(content)
                .setNegativeButton(android.R.string.cancel, null)
                .setNeutralButton(R.string.watch_pair_manual, null)
                .setPositiveButton(R.string.retry, null)
                .create();
        dialog.setOnDismissListener(ignored -> {
            close();
            onCancel.run();
        });
        dialog.show();
        dialog.getButton(DialogInterface.BUTTON_NEUTRAL).setOnClickListener(ignored -> {
            close();
            onManual.run();
        });
        dialog.getButton(DialogInterface.BUTTON_POSITIVE).setOnClickListener(ignored -> start());
        dialog.getButton(DialogInterface.BUTTON_NEGATIVE).requestFocus();
        start();
    }

    private int dp(int value) {
        return Math.round(value * activity.getResources().getDisplayMetrics().density);
    }

    private void start() {
        abandonAttempt();
        dialog.getButton(DialogInterface.BUTTON_POSITIVE).setVisibility(View.GONE);
        status.setText(R.string.watch_pair_loading);
        qr.setVisibility(View.GONE);
        pairingCode.setVisibility(View.GONE);
        request(API + "start", null, this::onStarted);
    }

    private void onStarted(WatchSyncBridge.Result reply) {
        if (reply.status() != 200) {
            showError(R.string.watch_pair_unavailable);
            return;
        }
        try {
            JSONObject data = new JSONObject(reply.data());
            String requestedId = data.getString("id");
            String claim = data.getString("proof");
            int ttl = data.getInt("expiresIn");
            if (!ID.matcher(requestedId).matches() || !TOKEN.matcher(claim).matches() || ttl < 1 || ttl > MAX_TTL_SECONDS) {
                showError(R.string.watch_pair_unavailable);
                return;
            }
            id = requestedId;
            proof = claim;
            expiresAt = SystemClock.elapsedRealtime() + ttl * 1000L;
            qr.setImageBitmap(makeQr(WatchSyncBridge.relayOrigin(host) + "/pair#" + id));
            qr.setVisibility(View.VISIBLE);
            pairingCode.setText(activity.getString(R.string.watch_pair_code, id));
            pairingCode.setVisibility(View.VISIBLE);
            status.setText(R.string.watch_pair_scan);
            main.postDelayed(poll, POLL_INTERVAL_MS);
        } catch (JSONException | WriterException invalid) {
            abandonAttempt();
            showError(R.string.watch_pair_unavailable);
        }
    }

    private static Bitmap makeQr(String url) throws WriterException {
        BitMatrix matrix = new QRCodeWriter().encode(url, BarcodeFormat.QR_CODE, QR_PIXELS, QR_PIXELS);
        int[] colors = new int[QR_PIXELS * QR_PIXELS];
        for (int y = 0; y < QR_PIXELS; y++) {
            for (int x = 0; x < QR_PIXELS; x++) {
                colors[y * QR_PIXELS + x] = matrix.get(x, y) ? Color.BLACK : Color.WHITE;
            }
        }
        return Bitmap.createBitmap(colors, QR_PIXELS, QR_PIXELS, Bitmap.Config.ARGB_8888);
    }

    private void pollClaim() {
        if (expiresAt <= SystemClock.elapsedRealtime()) {
            abandonAttempt();
            showError(R.string.watch_pair_expired);
            return;
        }
        request(API + id + "/claim", proof, this::onClaim);
    }

    private void onClaim(WatchSyncBridge.Result reply) {
        if (reply.status() == 200) {
            proof = null;
            try {
                String code = new JSONObject(reply.data()).getString("code");
                String prefix = host + ".";
                if (code.startsWith(prefix) && TOKEN.matcher(code.substring(prefix.length())).matches() && onPaired.test(code)) {
                    close();
                    return;
                }
            } catch (JSONException malformed) {
                // A malformed grant cannot configure sync.
            }
            showError(R.string.watch_sync_unavailable);
        } else if (reply.status() == 410) {
            proof = null;
            showError(R.string.watch_pair_expired);
        } else if (reply.status() == 202 || reply.status() == 0 || reply.status() == 429 || reply.status() >= 500) {
            status.setText(reply.status() == 202 ? R.string.watch_pair_scan : R.string.watch_pair_unavailable);
            main.postDelayed(poll, POLL_INTERVAL_MS);
        } else {
            abandonAttempt();
            showError(R.string.watch_pair_unavailable);
        }
    }

    private void showError(int message) {
        qr.setImageDrawable(null);
        qr.setVisibility(View.GONE);
        pairingCode.setVisibility(View.GONE);
        status.setText(message);
        dialog.getButton(DialogInterface.BUTTON_POSITIVE).setVisibility(View.VISIBLE);
        dialog.getButton(DialogInterface.BUTTON_POSITIVE).requestFocus();
    }

    private void request(String path, String bearer, Consumer<WatchSyncBridge.Result> onReply) {
        try {
            worker.execute(() -> {
                WatchSyncBridge.Result reply = WatchSyncBridge.postRelay(host, path, bearer, EMPTY_BODY);
                main.post(() -> {
                    if (!closed && !activity.isFinishing()) onReply.accept(reply);
                });
            });
        } catch (RejectedExecutionException busy) {
            if (!closed) onReply.accept(new WatchSyncBridge.Result(429, "null"));
        }
    }

    private void abandonAttempt() {
        main.removeCallbacks(poll);
        if (proof != null) request(API + id + "/cancel", proof, ignored -> {});
        proof = null;
        id = null;
    }

    @Override
    public void close() {
        closed = true;
        abandonAttempt();
        main.removeCallbacksAndMessages(null);
        if (dialog != null) {
            dialog.setOnDismissListener(null);
            dialog.getButton(DialogInterface.BUTTON_NEUTRAL).setOnClickListener(null);
            dialog.getButton(DialogInterface.BUTTON_POSITIVE).setOnClickListener(null);
            dialog.dismiss();
            dialog = null;
        }
    }
}
