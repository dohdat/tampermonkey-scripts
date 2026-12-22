package io.github.dohdat.ridotv;

import android.app.Activity;
import android.os.Build;
import android.view.View;
import android.view.ViewGroup.LayoutParams;
import android.widget.FrameLayout;

final class CatalogResumeCover extends View {
    private static final int ENTER_ANIMATION_FALLBACK_MS = 650;
    private final RevealGate gate = new RevealGate();
    private final Runnable enterFallback = this::enterAnimationFinished;

    CatalogResumeCover(Activity activity, FrameLayout root) {
        super(activity);
        // On Android TV this also lets the system use the theme for task snapshots on return.
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) activity.setRecentsScreenshotEnabled(false);
        setBackgroundColor(activity.getColor(R.color.rido_surface));
        setClickable(true);
        setFocusable(false);
        setImportantForAccessibility(IMPORTANT_FOR_ACCESSIBILITY_NO);
        root.addView(this, new FrameLayout.LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.MATCH_PARENT));
        hold();
    }

    void hold() {
        removeCallbacks(enterFallback);
        gate.reset();
        bringToFront();
        setVisibility(VISIBLE);
    }

    void startResume() {
        if (getVisibility() != VISIBLE) return;
        removeCallbacks(enterFallback);
        postDelayed(enterFallback, ENTER_ANIMATION_FALLBACK_MS);
    }

    void enterAnimationFinished() {
        removeCallbacks(enterFallback);
        if (gate.animationFinished()) setVisibility(GONE);
    }

    void contentReady() {
        if (gate.contentReady()) setVisibility(GONE);
    }

    @Override protected void onDetachedFromWindow() {
        removeCallbacks(enterFallback);
        super.onDetachedFromWindow();
    }

    static final class RevealGate {
        private boolean contentReady;
        private boolean animationFinished;

        void reset() {
            contentReady = false;
            animationFinished = false;
        }

        boolean contentReady() {
            contentReady = true;
            return animationFinished;
        }

        boolean animationFinished() {
            animationFinished = true;
            return contentReady;
        }
    }
}
