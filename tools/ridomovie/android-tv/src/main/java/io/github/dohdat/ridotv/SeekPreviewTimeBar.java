package io.github.dohdat.ridotv;

import android.animation.ValueAnimator;
import android.content.Context;
import android.util.AttributeSet;
import android.view.animation.DecelerateInterpolator;

import androidx.annotation.OptIn;
import androidx.media3.common.util.UnstableApi;
import androidx.media3.ui.DefaultTimeBar;

@OptIn(markerClass = UnstableApi.class)
public final class SeekPreviewTimeBar extends DefaultTimeBar {
    private static final long PREVIEW_MOTION_MS = 110;
    private final ValueAnimator motion = ValueAnimator.ofFloat(0f, 1f);
    private boolean previewing;
    private long displayedPosition;
    private long animationStart;
    private long animationTarget;

    public SeekPreviewTimeBar(Context context, AttributeSet attrs) {
        super(context, attrs);
        motion.setDuration(PREVIEW_MOTION_MS);
        motion.setInterpolator(new DecelerateInterpolator());
        motion.addUpdateListener(animator -> {
            float fraction = animator.getAnimatedFraction();
            showPosition(animationStart + Math.round((animationTarget - animationStart) * (double) fraction));
        });
    }

    @Override public void setPosition(long position) {
        if (!previewing) showPosition(position);
    }

    void previewPosition(long target) {
        previewing = true;
        motion.cancel();
        animationStart = displayedPosition;
        animationTarget = target;
        motion.start();
    }

    void finishPreview(long position) {
        motion.cancel();
        previewing = false;
        showPosition(position);
    }

    @Override protected void onDetachedFromWindow() {
        motion.cancel();
        previewing = false;
        super.onDetachedFromWindow();
    }

    private void showPosition(long position) {
        displayedPosition = position;
        super.setPosition(position);
    }
}
