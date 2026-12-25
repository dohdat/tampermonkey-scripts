package io.github.dohdat.ridotv;

import android.app.Activity;
import android.app.AlertDialog;
import android.net.Uri;
import android.os.Build;
import android.view.LayoutInflater;
import android.view.View;
import android.view.Window;
import android.webkit.WebView;
import android.widget.Button;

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
    private static final int BACKGROUND_BLUR_DP = 18;

    private final Activity activity;
    private final String capability;
    private final Runnable restoreSystemBars;
    private AlertDialog prompt;
    private enum Choice { CANCEL, ACCEPT, PLAYED }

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
            if ("title-actions".equals(action)) {
                if ("favorite".equals(shelfKey)) showTitleActions(request, reply, id);
                return;
            }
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
            if (!show(title, R.string.confirm_cancel, confirmLabel, initialFocusFor(action), themeFor(action), false,
                    choice -> sendResult(reply, id, choice == Choice.ACCEPT))) {
                sendResult(reply, id, false);
            }
        } catch (JSONException invalid) {
            // Ignore malformed commands from the page.
        }
    }

    private void showTitleActions(JSONObject request, JavaScriptReplyProxy reply, int id) throws JSONException {
        if (!(request.get("name") instanceof String name) || !(request.get("favorite") instanceof Boolean favorite)) return;
        String title = name.trim();
        if (title.length() > MAX_TITLE_LENGTH) return;
        if (title.isEmpty()) title = activity.getString(R.string.title_options);
        int label = favorite ? R.string.remove_title_favorite : R.string.add_title_favorite;
        if (!show(title, R.string.confirm_cancel, label, initialFocusFor("title-actions"), themeFor("title-actions"), true,
                choice -> sendTitleChoice(reply, id, choice))) {
            sendTitleChoice(reply, id, Choice.CANCEL);
        }
    }

    static int initialFocusFor(String action) {
        return switch (action) {
            case "add", "remove", "title-actions" -> R.id.confirmation_accept;
            default -> R.id.confirmation_cancel;
        };
    }

    static int themeFor(String action) {
        return switch (action) {
            case "add", "remove", "title-actions" -> R.style.Theme_RidoTv_Confirmation_Opaque;
            default -> R.style.Theme_RidoTv_Confirmation;
        };
    }

    boolean show(String title, int cancelLabel, int confirmLabel, Consumer<Boolean> onResult) {
        return show(title, cancelLabel, confirmLabel, R.id.confirmation_cancel, R.style.Theme_RidoTv_Confirmation, false,
                choice -> onResult.accept(choice == Choice.ACCEPT));
    }

    private boolean show(String title, int cancelLabel, int confirmLabel, int initialFocus, int theme, boolean offerPlayed,
                         Consumer<Choice> onResult) {
        if (prompt != null || activity.isFinishing() || activity.isDestroyed()) return false;
        Choice[] choice = {Choice.CANCEL};
        AlertDialog.Builder builder = new AlertDialog.Builder(activity, theme);
        View actions = LayoutInflater.from(builder.getContext()).inflate(R.layout.confirmation_actions, null);
        Button cancel = actions.findViewById(R.id.confirmation_cancel);
        Button accept = actions.findViewById(R.id.confirmation_accept);
        cancel.setText(cancelLabel);
        accept.setText(confirmLabel);
        AlertDialog dialog = builder.setTitle(title).setView(actions).create();
        prompt = dialog;
        cancel.setOnClickListener(view -> dialog.dismiss());
        View.OnClickListener select = view -> {
            choice[0] = view == accept ? Choice.ACCEPT : Choice.PLAYED;
            dialog.dismiss();
        };
        accept.setOnClickListener(select);
        if (offerPlayed) {
            Button played = actions.findViewById(R.id.confirmation_played);
            played.setVisibility(View.VISIBLE);
            played.setOnClickListener(select);
            cancel.setNextFocusRightId(R.id.confirmation_played);
            accept.setNextFocusLeftId(R.id.confirmation_played);
        }
        dialog.setOnDismissListener(ignored -> {
            clearActions(dialog);
            prompt = null;
            restoreSystemBars.run();
            onResult.accept(choice[0]);
        });
        Window window = dialog.getWindow();
        if (window != null && theme == R.style.Theme_RidoTv_Confirmation && Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            window.setBackgroundBlurRadius(Math.round(BACKGROUND_BLUR_DP * activity.getResources().getDisplayMetrics().density));
        }
        dialog.show();
        actions.findViewById(initialFocus).requestFocus();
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
        clearActions(prompt);
        prompt.setOnDismissListener(null);
        prompt.dismiss();
        prompt = null;
    }

    private static void clearActions(AlertDialog dialog) {
        dialog.findViewById(R.id.confirmation_cancel).setOnClickListener(null);
        dialog.findViewById(R.id.confirmation_accept).setOnClickListener(null);
        dialog.findViewById(R.id.confirmation_played).setOnClickListener(null);
    }

    private static void sendResult(JavaScriptReplyProxy reply, int id, boolean confirmed) {
        send(reply, "{\"id\":" + id + ",\"confirmed\":" + confirmed + "}");
    }

    private static void sendTitleChoice(JavaScriptReplyProxy reply, int id, Choice choice) {
        String result = switch (choice) {
            case ACCEPT -> "\"favorite\"";
            case PLAYED -> "\"played\"";
            case CANCEL -> "null";
        };
        send(reply, "{\"id\":" + id + ",\"choice\":" + result + "}");
    }

    private static void send(JavaScriptReplyProxy reply, String response) {
        try {
            reply.postMessage(response);
        } catch (IllegalStateException detached) {
            // The calling page was closed.
        }
    }
}
