package io.github.dohdat.ridotv;

import android.animation.ValueAnimator;
import android.content.Context;
import android.graphics.Rect;
import android.util.AttributeSet;
import android.view.View;
import android.view.ViewGroup;
import android.view.animation.LinearInterpolator;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.TextView;

public final class SeekFeedbackView extends LinearLayout {
    private static final long RING_ROTATION_MS = 950;
    private final ValueAnimator rotation = ValueAnimator.ofFloat(0f, 360f);
    private final Rect track = new Rect();
    private ImageView ring;
    private TextView label;
    private float fraction;

    public SeekFeedbackView(Context context, AttributeSet attrs) {
        super(context, attrs);
        rotation.setDuration(RING_ROTATION_MS);
        rotation.setRepeatCount(ValueAnimator.INFINITE);
        rotation.setInterpolator(new LinearInterpolator());
        rotation.addUpdateListener(animator -> ring.setRotation((float) animator.getAnimatedValue()));
    }

    @Override protected void onFinishInflate() {
        super.onFinishInflate();
        ring = findViewById(R.id.rido_seek_loading_ring);
        label = findViewById(R.id.rido_seek_preview);
    }

    void show(CharSequence text, long target, long duration, View timeline) {
        label.setText(text);
        fraction = target / (float) duration;
        setVisibility(VISIBLE);
        alignTo(timeline);
    }

    void alignTo(View timeline) {
        if (getVisibility() != VISIBLE || timeline.getWidth() == 0) return;
        ViewGroup parent = (ViewGroup) getParent();
        timeline.getDrawingRect(track);
        parent.offsetDescendantRectToMyCoords(timeline, track);
        float inset = getResources().getDimension(R.dimen.rido_player_scrubber_dragged_size) / 2f;
        float center = track.left + inset + fraction * (track.width() - 2 * inset);
        measure(MeasureSpec.UNSPECIFIED, MeasureSpec.UNSPECIFIED);
        int width = getMeasuredWidth();
        float left = Math.max(track.left, Math.min(center - width / 2f, track.right - width));
        int origin = getLayoutDirection() == LAYOUT_DIRECTION_RTL ? parent.getWidth() - width : 0;
        setTranslationX(left - origin);
    }

    void setBuffering(boolean buffering) {
        ring.setVisibility(buffering ? VISIBLE : INVISIBLE);
        if (buffering) {
            if (ValueAnimator.areAnimatorsEnabled() && !rotation.isStarted()) rotation.start();
        } else {
            rotation.cancel();
            ring.setRotation(0f);
        }
    }

    void hide() {
        setBuffering(false);
        setVisibility(GONE);
    }

    @Override protected void onDetachedFromWindow() {
        rotation.cancel();
        super.onDetachedFromWindow();
    }
}
