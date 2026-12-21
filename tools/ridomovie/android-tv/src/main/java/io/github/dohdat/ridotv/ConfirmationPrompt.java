package io.github.dohdat.ridotv;

import android.app.Activity;
import android.app.AlertDialog;
import android.net.Uri;
import android.webkit.WebView;

import androidx.webkit.JavaScriptReplyProxy;
import androidx.webkit.WebMessageCompat;
import androidx.webkit.WebViewCompat;

import org.json.JSONException;
import org.json.JSONObject;

import java.util.function.Consumer;

final class ConfirmationPrompt implements WebViewCompat.WebMessageListener {
    static final String NAME = "ridoTvConfirmation";
    private static final int MAX_MESSAGE_LENGTH = 4096;
    private static final int MAX_TITLE_LENGTH = 160;

    private final Activity activity;
    private final String capability;
    private final Runnable restoreSystemBars;
    private AlertDialog prompt;

    ConfirmationPrompt(Activity activity, String capability, Runnable restoreSystemBars) {
        this.activity = activity;
        this.capability = capability;
        this.restoreSystemBars = restoreSystemBars;
    }

    @Override
    public void onPostMessage(WebView browser, WebMessageCompat message, Uri origin, boolean mainFrame,
                              JavaScriptReplyProxy reply) {
        if (!mainFrame || !WebPolicy.SITE_ORIGINS.contains(origin.toString())
                || !WebPolicy.allowsPage(browser.getUrl(), true) || message.getType() != WebMessageCompat.TYPE_STRING) return;
        String data = message.getData();
        if (data == null || data.length() > MAX_MESSAGE_LENGTH) return;
        try {
            JSONObject request = new JSONObject(data);
            if (!capability.equals(request.optString("capability"))) return;
            int id = request.getInt("id");
            if (id < 1) return;
            String shelfKey = request.getString("shelf");
            String shelf = switch (shelfKey) {
                case "history" -> activity.getString(R.string.catalog_continue_watching);
                case "favorite" -> activity.getString(R.string.catalog_favorites);
                default -> null;
            };
            if (shelf == null) return;
            String title;
            int confirmLabel;
            String action = request.getString("action");
            switch (action) {
                case "add" -> {
                    if (!"favorite".equals(shelfKey)) return;
                    String name = request.getString("name").trim();
                    if (name.length() > MAX_TITLE_LENGTH) return;
                    title = name.isEmpty() ? activity.getString(R.string.add_saved_to_favorites)
                            : activity.getString(R.string.add_saved_confirmation, name);
                    confirmLabel = R.string.add_saved;
                }
                case "remove" -> {
                    String name = request.getString("name").trim();
                    if (name.length() > MAX_TITLE_LENGTH) return;
                    title = name.isEmpty() ? activity.getString(R.string.remove_saved_from_shelf, shelf)
                            : activity.getString(R.string.remove_saved_confirmation, name, shelf);
                    confirmLabel = R.string.remove_saved;
                }
                case "clear" -> {
                    title = activity.getString(R.string.clear_saved_confirmation, shelf);
                    confirmLabel = R.string.clear_saved;
                }
                default -> { return; }
            }
            if (!show(title, R.string.confirm_cancel, confirmLabel, initialFocusFor(action),
                    confirmed -> sendResult(reply, id, confirmed))) {
                sendResult(reply, id, false);
            }
        } catch (JSONException invalid) {
            // Ignore malformed commands from the page.
        }
    }

    static int initialFocusFor(String action) {
        boolean singleTitle = "add".equals(action) || "remove".equals(action);
        return singleTitle ? AlertDialog.BUTTON_POSITIVE : AlertDialog.BUTTON_NEGATIVE;
    }

    boolean show(String title, int cancelLabel, int confirmLabel, Consumer<Boolean> onResult) {
        return show(title, cancelLabel, confirmLabel, AlertDialog.BUTTON_NEGATIVE, onResult);
    }

    private boolean show(String title, int cancelLabel, int confirmLabel, int initialFocus, Consumer<Boolean> onResult) {
        if (prompt != null || activity.isFinishing() || activity.isDestroyed()) return false;
        boolean[] confirmed = {false};
        prompt = new AlertDialog.Builder(activity)
                .setTitle(title)
                .setNegativeButton(cancelLabel, null)
                .setPositiveButton(confirmLabel, (dialog, which) -> confirmed[0] = true)
                .create();
        prompt.setOnDismissListener(dialog -> {
            prompt = null;
            restoreSystemBars.run();
            onResult.accept(confirmed[0]);
        });
        prompt.show();
        prompt.getButton(initialFocus).requestFocus();
        return true;
    }

    void dismiss() {
        if (prompt != null) prompt.dismiss();
    }

    boolean isShowing() {
        return prompt != null;
    }

    void close() {
        if (prompt == null) return;
        prompt.setOnDismissListener(null);
        prompt.dismiss();
        prompt = null;
    }

    private static void sendResult(JavaScriptReplyProxy reply, int id, boolean confirmed) {
        try {
            reply.postMessage("{\"id\":" + id + ",\"confirmed\":" + confirmed + "}");
        } catch (IllegalStateException detached) {
            // The calling page was closed.
        }
    }
}
