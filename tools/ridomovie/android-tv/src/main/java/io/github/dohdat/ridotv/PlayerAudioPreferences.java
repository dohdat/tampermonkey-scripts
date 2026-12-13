package io.github.dohdat.ridotv;

import android.content.Context;
import android.content.SharedPreferences;
import android.net.Uri;
import android.webkit.WebView;

import androidx.webkit.JavaScriptReplyProxy;
import androidx.webkit.WebMessageCompat;
import androidx.webkit.WebViewCompat;

final class PlayerAudioPreferences implements WebViewCompat.WebMessageListener {
    static final String NAME = "ridoTvPlayerAudio";
    private static final String STABLE_VOLUME = "stable-volume";
    private final SharedPreferences preferences;
    private final String capability;

    PlayerAudioPreferences(Context context, String capability) {
        preferences = context.getSharedPreferences("rido-player-audio", Context.MODE_PRIVATE);
        this.capability = capability;
    }

    boolean stableVolume() {
        return preferences.getBoolean(STABLE_VOLUME, true);
    }

    void setStableVolume(boolean enabled) {
        preferences.edit().putBoolean(STABLE_VOLUME, enabled).apply();
    }

    @Override public void onPostMessage(WebView view, WebMessageCompat message, Uri sourceOrigin,
                                       boolean isMainFrame, JavaScriptReplyProxy reply) {
        String origin = sourceOrigin.toString();
        if (isMainFrame || !WebPolicy.SCRIPT_ORIGINS.contains(origin) || WebPolicy.SITE_ORIGINS.contains(origin) ||
                message.getType() != WebMessageCompat.TYPE_STRING) return;
        String data = message.getData();
        if ((capability + ":on").equals(data)) setStableVolume(true);
        else if ((capability + ":off").equals(data)) setStableVolume(false);
        else if (!(capability + ":read").equals(data)) return;
        reply.postMessage(stableVolume() ? "on" : "off");
    }
}
