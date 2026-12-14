package io.github.dohdat.ridotv;

import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.util.AttributeSet;
import android.view.View;

public final class CatalogSkeletonView extends View {
    // Match the catalog rail, header, and card spacing at TV viewport sizes.
    private static final int ROWS = 2;
    private static final float CARD_GAP_DP = 16f;
    private static final float CARD_RADIUS_DP = 8f;
    private final Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final int surfaceColor;
    private final int cardColor;
    private final int detailColor;
    private final float density;
    private WebPolicy.CatalogTab tab = WebPolicy.CatalogTab.HOME;

    enum CardShape {
        LANDSCAPE(16f / 9f, .27f, 196f, 380f),
        PORTRAIT(2f / 3f, .14f, 121f, 202f),
        CHANNEL(4f / 3f, .18f, 128f, 210f);

        final float aspectRatio;
        final float widthRatio;
        final float minWidthDp;
        final float maxWidthDp;

        CardShape(float aspectRatio, float widthRatio, float minWidthDp, float maxWidthDp) {
            this.aspectRatio = aspectRatio;
            this.widthRatio = widthRatio;
            this.minWidthDp = minWidthDp;
            this.maxWidthDp = maxWidthDp;
        }
    }

    public CatalogSkeletonView(Context context, AttributeSet attrs) {
        super(context, attrs);
        surfaceColor = context.getColor(R.color.rido_surface);
        cardColor = context.getColor(R.color.rido_panel);
        detailColor = context.getColor(R.color.rido_control_focus);
        density = getResources().getDisplayMetrics().density;
    }

    void showTab(WebPolicy.CatalogTab next) {
        if (tab == next) return;
        tab = next;
        invalidate();
    }

    static CardShape cardShape(WebPolicy.CatalogTab tab, int row) {
        return switch (tab) {
            case HOME -> CardShape.LANDSCAPE;
            case MOVIES -> row == 0 ? CardShape.LANDSCAPE : CardShape.PORTRAIT;
            case SERIES -> CardShape.PORTRAIT;
            case CHANNELS -> CardShape.CHANNEL;
        };
    }

    @Override protected void onDraw(Canvas canvas) {
        super.onDraw(canvas);
        float width = getWidth();
        float height = getHeight();
        float rail = clamp(width * .146f, dp(128), dp(188));
        float edge = clamp(width * .03f, dp(22), dp(56));
        float left = rail + edge;
        float right = width - edge;
        if (right <= left) return;

        // Leave the live sidebar visible so moving focus can still interrupt a load.
        paint.setColor(surfaceColor);
        canvas.drawRect(rail, 0, width, height, paint);
        float header = clamp(height * .11f, dp(58), dp(78));
        paint.setColor(detailColor);
        canvas.drawRect(rail, header, width, header + dp(1), paint);
        block(canvas, left, header * .35f, Math.min(dp(142), right - left), dp(20), detailColor);

        float rowTop = header + dp(25);
        for (int row = 0; row < ROWS && rowTop < height; row++) {
            CardShape shape = cardShape(tab, row);
            if (row == 0 || tab == WebPolicy.CatalogTab.HOME || tab == WebPolicy.CatalogTab.MOVIES) {
                block(canvas, left, rowTop, Math.min(dp(108), right - left), dp(14), detailColor);
                rowTop += dp(25);
            }
            rowTop = drawCards(canvas, shape, left, right, rowTop);
        }
    }

    private float drawCards(Canvas canvas, CardShape shape, float left, float right, float top) {
        float available = right - left;
        float gap = dp(CARD_GAP_DP);
        float cardWidth = Math.min(available, clamp(getWidth() * shape.widthRatio,
                dp(shape.minWidthDp), dp(shape.maxWidthDp)));
        if (shape != CardShape.LANDSCAPE) {
            int columns = Math.max(1, (int) ((available + gap) / (cardWidth + gap)));
            cardWidth = (available - (columns - 1) * gap) / columns;
        }
        float bottom = top + cardWidth / shape.aspectRatio;
        int saved = canvas.save();
        canvas.clipRect(left, top, right, getHeight());
        for (float x = left; x < right; x += cardWidth + gap) {
            block(canvas, x, top, cardWidth, bottom - top, cardColor);
            if (shape == CardShape.CHANNEL) {
                block(canvas, x + cardWidth * .24f, top + (bottom - top) * .42f, cardWidth * .52f, dp(14), detailColor);
            } else {
                block(canvas, x, bottom + dp(9), cardWidth * .62f, dp(8), detailColor);
            }
        }
        canvas.restoreToCount(saved);
        return bottom + dp(35);
    }

    private void block(Canvas canvas, float x, float y, float width, float height, int color) {
        paint.setColor(color);
        float radius = Math.min(dp(CARD_RADIUS_DP), height / 2f);
        canvas.drawRoundRect(x, y, x + width, y + height, radius, radius, paint);
    }

    private static float clamp(float value, float min, float max) {
        return Math.max(min, Math.min(max, value));
    }

    private float dp(float value) {
        return value * density;
    }
}
