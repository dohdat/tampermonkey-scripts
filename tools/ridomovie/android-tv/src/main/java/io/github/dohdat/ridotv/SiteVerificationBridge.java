package io.github.dohdat.ridotv;

import android.annotation.SuppressLint;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.FrameLayout;

import androidx.webkit.JavaScriptReplyProxy;
import androidx.webkit.WebMessageCompat;
import androidx.webkit.WebSettingsCompat;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;

import org.json.JSONException;
import org.json.JSONObject;

import java.io.ByteArrayInputStream;
import java.util.Collections;

final class SiteVerificationBridge implements WebViewCompat.WebMessageListener {
    static final String NAME = "ridoTvSiteVerification";
    private static final int MAX_MESSAGE_LENGTH = 8192;
    private static final long CHECK_TIMEOUT_MS = 15000;
    private static final long INTERACTIVE_TIMEOUT_MS = 40000;
    private static final long PROMPT_ACTION_DELAY_MS = 4000;
    private static final int PROMPT_ACTION_MARGIN_DP = 36;
    private static final long SETTLE_MS = 350;
    private static final String CHALLENGE_DOCUMENT = "Boolean(window._cf_chl_opt || document.querySelector("
            + "'#challenge-running, #challenge-stage, #challenge-form'))";
    private final FrameLayout root;
    private final String capability;
    private final Handler main = new Handler(Looper.getMainLooper());
    private Check active;

    SiteVerificationBridge(FrameLayout root, String capability) {
        this.root = root;
        this.capability = capability;
    }

    @Override
    public void onPostMessage(WebView browser, WebMessageCompat message, Uri origin, boolean mainFrame,
                              JavaScriptReplyProxy reply) {
        if (!mainFrame || !WebPolicy.SITE_ORIGINS.contains(origin.toString()) ||
                !WebPolicy.allowsPage(browser.getUrl(), true) || message.getType() != WebMessageCompat.TYPE_STRING) return;
        String data = message.getData();
        if (data == null || data.length() > MAX_MESSAGE_LENGTH) return;
        try {
            JSONObject request = new JSONObject(data);
            if (!capability.equals(request.optString("capability"))) return;
            int id = request.getInt("id");
            if (id < 1) return;
            if (request.optBoolean("cancel")) {
                if (active != null && active.id == id) cancel();
                return;
            }
            String url = request.getString("url");
            if (active != null || !WebPolicy.acceptsVerificationTarget(url, origin.toString())) {
                reply(reply, id, false);
                return;
            }
            try {
                active = new Check(id, reply, url);
                active.start(browser.getSettings().getUserAgentString());
            } catch (RuntimeException unavailable) {
                cancel();
                reply(reply, id, false);
            }
        } catch (JSONException invalid) {
            // Ignore incomplete or malformed commands.
        }
    }

    void cancel() {
        Check check = active;
        active = null;
        if (check != null) check.dispose();
    }

    private void finish(Check check, boolean ready) {
        if (active != check) return;
        cancel();
        reply(check.reply, check.id, ready);
    }

    private static void reply(JavaScriptReplyProxy reply, int id, boolean ready) {
        try {
            reply.postMessage("{\"id\":" + id + ",\"ready\":" + ready + "}");
        } catch (IllegalStateException detached) {
            // The calling page was closed.
        }
    }

    static final class PromptFrame {
        static final long NONE = -1;
        private enum State { BACKGROUND, AWAITING_CHOICE, AWAITING_FRAME, VISIBLE }
        private long navigation;
        private long offerAt = NONE;
        private State state = State.BACKGROUND;
        private boolean openedByUser;

        long navigation() { return navigation; }

        void nextPage() {
            navigation++;
            state = State.BACKGROUND;
        }

        long request(long now) {
            if (state != State.BACKGROUND) return NONE;
            if (offerAt == NONE) offerAt = now + PROMPT_ACTION_DELAY_MS;
            state = State.AWAITING_CHOICE;
            return navigation;
        }

        long actionDelay(long now) { return openedByUser ? 0 : Math.max(0, offerAt - now); }

        boolean canOffer(long page, long now) {
            return page == navigation && state == State.AWAITING_CHOICE && !openedByUser && actionDelay(now) == 0;
        }

        boolean open(long page, long now) {
            if (!canOffer(page, now)) return false;
            openedByUser = true;
            return true;
        }

        boolean awaitFrame(long page) {
            if (page != navigation || state != State.AWAITING_CHOICE || !openedByUser) return false;
            state = State.AWAITING_FRAME;
            return true;
        }

        boolean ready(long page) {
            if (page != navigation || state != State.AWAITING_FRAME) return false;
            state = State.VISIBLE;
            return true;
        }
    }

    private final class Check extends WebViewClient {
        private final int id;
        private final JavaScriptReplyProxy reply;
        private final String url;
        private final Runnable timeout = () -> finish(this, false);
        private final Runnable settled = () -> finish(this, true);
        private final PromptFrame promptFrame = new PromptFrame();
        private Runnable pendingPrompt;
        private Button promptAction;
        private WebView view;
        private View previousFocus;
        private String currentUrl;
        private boolean challenged;
        private boolean interactive;

        Check(int id, JavaScriptReplyProxy reply, String url) {
            this.id = id;
            this.reply = reply;
            this.url = url;
        }

        @SuppressLint("SetJavaScriptEnabled")
        void start(String userAgent) {
            view = new WebView(root.getContext());
            WebSettings settings = view.getSettings();
            settings.setUserAgentString(userAgent);
            settings.setJavaScriptEnabled(true);
            settings.setDomStorageEnabled(true);
            settings.setAllowFileAccess(false);
            settings.setAllowContentAccess(false);
            settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
            if (WebViewFeature.isFeatureSupported(WebViewFeature.ALGORITHMIC_DARKENING)) {
                WebSettingsCompat.setAlgorithmicDarkeningAllowed(settings, true);
            }
            view.setBackgroundColor(root.getContext().getColor(R.color.rido_surface));
            view.setFocusable(false);
            view.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS);
            view.setAlpha(0f);
            view.setWebViewClient(this);
            root.addView(view, 0, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT,
                    ViewGroup.LayoutParams.MATCH_PARENT));
            currentUrl = url;
            main.postDelayed(timeout, CHECK_TIMEOUT_MS);
            view.loadUrl(url);
        }

        @Override
        public boolean shouldOverrideUrlLoading(WebView browser, WebResourceRequest request) {
            boolean blocked = !WebPolicy.allowsVerificationResource(request.getUrl().toString(), request.isForMainFrame());
            if (blocked && request.isForMainFrame()) main.post(() -> finish(this, false));
            return blocked;
        }

        @Override
        public WebResourceResponse shouldInterceptRequest(WebView browser, WebResourceRequest request) {
            if (WebPolicy.allowsVerificationResource(request.getUrl().toString(), request.isForMainFrame())) return null;
            return new WebResourceResponse("text/plain", "UTF-8", 403, "Blocked by RidoTV",
                    Collections.emptyMap(), new ByteArrayInputStream(new byte[0]));
        }

        @Override
        public void onPageStarted(WebView browser, String url, android.graphics.Bitmap icon) {
            if (active != this) return;
            main.removeCallbacks(settled);
            boolean hadFocus = browser.hasFocus() || (promptAction != null && promptAction.hasFocus());
            resetPromptPresentation();
            browser.setAlpha(0f);
            browser.setFocusable(false);
            browser.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS);
            if (hadFocus) restoreFocus();
            currentUrl = url;
            challenged = false;
        }

        @Override
        public void onReceivedHttpError(WebView browser, WebResourceRequest request, WebResourceResponse response) {
            if (active != this || !WebPolicy.acceptsPageError(request.getUrl().toString(), currentUrl, request.isForMainFrame())) return;
            main.removeCallbacks(settled);
            challenged = WebPolicy.isSiteVerification(response.getResponseHeaders());
            if (!challenged) main.post(() -> finish(this, false));
        }

        @Override
        public void onReceivedError(WebView browser, WebResourceRequest request, WebResourceError error) {
            if (request.isForMainFrame()) main.post(() -> finish(this, false));
        }

        @Override
        public void onPageFinished(WebView browser, String url) {
            if (active != this || !WebPolicy.allowsPage(url, true) ||
                    !WebPolicy.sameDocument(url, currentUrl) || !WebPolicy.sameDocument(url, browser.getUrl())) return;
            if (challenged) {
                preparePromptAction(browser);
                return;
            }
            long page = promptFrame.navigation();
            browser.evaluateJavascript(CHALLENGE_DOCUMENT, result -> {
                if (active != this || page != promptFrame.navigation()) return;
                if (challenged || "true".equals(result)) preparePromptAction(browser);
                else if ("false".equals(result)) {
                    main.removeCallbacks(settled);
                    main.postDelayed(settled, SETTLE_MS);
                }
            });
        }

        private void preparePromptAction(WebView browser) {
            long now = SystemClock.uptimeMillis();
            long page = promptFrame.request(now);
            if (page == PromptFrame.NONE) return;
            if (!interactive) {
                interactive = true;
                main.removeCallbacks(timeout);
                main.postDelayed(timeout, INTERACTIVE_TIMEOUT_MS);
            }
            pendingPrompt = () -> {
                pendingPrompt = null;
                if (!isCurrentPrompt(browser, page)) return;
                if (promptFrame.canOffer(page, SystemClock.uptimeMillis())) offerPromptAction(browser, page);
                else waitForPromptFrame(browser, page);
            };
            main.postDelayed(pendingPrompt, promptFrame.actionDelay(now));
        }

        private void offerPromptAction(WebView browser, long page) {
            previousFocus = root.findFocus();
            Button button = new Button(root.getContext());
            button.setText(R.string.continue_site_verification);
            button.setAllCaps(false);
            button.setFocusableInTouchMode(true);
            button.setOnClickListener(clicked -> {
                if (clicked == promptAction && isCurrentPrompt(browser, page) &&
                        promptFrame.open(page, SystemClock.uptimeMillis())) waitForPromptFrame(browser, page);
            });
            promptAction = button;
            int margin = Math.round(PROMPT_ACTION_MARGIN_DP * root.getResources().getDisplayMetrics().density);
            FrameLayout.LayoutParams placement = new FrameLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT,
                    ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.BOTTOM | Gravity.END);
            placement.setMargins(margin, margin, margin, margin);
            root.addView(button, placement);
            button.requestFocus();
        }

        private void waitForPromptFrame(WebView browser, long page) {
            if (!promptFrame.awaitFrame(page)) return;
            browser.postVisualStateCallback(page, new WebView.VisualStateCallback() {
                @Override
                public void onComplete(long requestId) {
                    if (!isCurrentPrompt(browser, requestId) || !promptFrame.ready(requestId)) return;
                    View focus = root.findFocus();
                    if (focus != browser && focus != promptAction) previousFocus = focus;
                    removePromptAction();
                    browser.bringToFront();
                    browser.setFocusableInTouchMode(true);
                    browser.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_AUTO);
                    browser.setAlpha(1f);
                    browser.requestFocus();
                }
            });
        }

        private boolean isCurrentPrompt(WebView browser, long page) {
            return active == this && view == browser && page == promptFrame.navigation() &&
                    WebPolicy.sameDocument(currentUrl, browser.getUrl());
        }

        private void resetPromptPresentation() {
            if (pendingPrompt != null) main.removeCallbacks(pendingPrompt);
            pendingPrompt = null;
            removePromptAction();
            promptFrame.nextPage();
        }

        private void removePromptAction() {
            if (promptAction == null) return;
            promptAction.setOnClickListener(null);
            root.removeView(promptAction);
            promptAction = null;
        }

        @Override
        public boolean onRenderProcessGone(WebView browser, RenderProcessGoneDetail detail) {
            finish(this, false);
            return true;
        }

        void dispose() {
            main.removeCallbacks(timeout);
            main.removeCallbacks(settled);
            resetPromptPresentation();
            if (view == null) return;
            root.removeView(view);
            view.destroy();
            view = null;
            restoreFocus();
        }

        private void restoreFocus() {
            if (previousFocus != null && previousFocus.isAttachedToWindow()) previousFocus.requestFocus();
        }
    }
}
