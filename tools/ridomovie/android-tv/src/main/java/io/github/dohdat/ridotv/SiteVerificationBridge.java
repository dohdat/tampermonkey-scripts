package io.github.dohdat.ridotv;

import android.annotation.SuppressLint;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;

import androidx.webkit.JavaScriptReplyProxy;
import androidx.webkit.WebMessageCompat;
import androidx.webkit.WebViewCompat;

import org.json.JSONException;
import org.json.JSONObject;

import java.io.ByteArrayInputStream;
import java.util.Collections;

final class SiteVerificationBridge implements WebViewCompat.WebMessageListener {
    static final String NAME = "ridoTvSiteVerification";
    private static final int MAX_MESSAGE_LENGTH = 8192;
    private static final long CHECK_TIMEOUT_MS = 15000;
    private static final long INTERACTIVE_TIMEOUT_MS = 40000;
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

    private final class Check extends WebViewClient {
        private final int id;
        private final JavaScriptReplyProxy reply;
        private final String url;
        private final Runnable timeout = () -> finish(this, false);
        private final Runnable settled = () -> finish(this, true);
        private WebView view;
        private View previousFocus;
        private String currentUrl;
        private boolean challenged;
        private boolean interactive;
        private long navigation;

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
            browser.setAlpha(0f);
            currentUrl = url;
            challenged = false;
            navigation++;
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
                showChallenge();
                return;
            }
            long page = navigation;
            browser.evaluateJavascript(CHALLENGE_DOCUMENT, result -> {
                if (active != this || page != navigation) return;
                if (challenged || "true".equals(result)) showChallenge();
                else if ("false".equals(result)) {
                    main.removeCallbacks(settled);
                    main.postDelayed(settled, SETTLE_MS);
                }
            });
        }

        private void showChallenge() {
            if (!interactive) {
                interactive = true;
                previousFocus = root.findFocus();
                main.removeCallbacks(timeout);
                main.postDelayed(timeout, INTERACTIVE_TIMEOUT_MS);
                view.bringToFront();
                view.setFocusableInTouchMode(true);
                view.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_AUTO);
            }
            view.setAlpha(1f);
            view.requestFocus();
        }

        @Override
        public boolean onRenderProcessGone(WebView browser, RenderProcessGoneDetail detail) {
            finish(this, false);
            return true;
        }

        void dispose() {
            main.removeCallbacks(timeout);
            main.removeCallbacks(settled);
            if (view == null) return;
            root.removeView(view);
            view.destroy();
            view = null;
            if (previousFocus != null && previousFocus.isAttachedToWindow()) previousFocus.requestFocus();
        }
    }
}
