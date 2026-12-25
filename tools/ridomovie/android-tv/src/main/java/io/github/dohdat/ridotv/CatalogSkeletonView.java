package io.github.dohdat.ridotv;

import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.Typeface;
import android.graphics.drawable.Drawable;
import android.util.AttributeSet;
import android.view.View;

public final class CatalogSkeletonView extends View {
    // Match the catalog rail, header, and card spacing at TV viewport sizes.
    private static final float CARD_GAP_DP = 16f;
    private static final float CARD_RADIUS_DP = 8f;
    private static final float RAIL_GAP_DP = 6f;
    private final Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final int surfaceColor;
    private final int sidebarColor;
    private final int cardColor;
    private final int detailColor;
    private final int textColor;
    private final float density;
    private WebPolicy.CatalogTab tab = WebPolicy.CatalogTab.HOME;
    private boolean sidebarPlaceholder;
    private Drawable launcherMark;
    private String heading;
    private String firstSection;
    private String secondSection;

    enum CardShape {
        LANDSCAPE(16f / 9f, .27f, 196f, 380f),
        PORTRAIT(2f / 3f, .14f, 121f, 202f),
        CHANNEL(1f, .14f, 121f, 202f);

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
        sidebarColor = context.getColor(R.color.rido_sidebar);
        cardColor = context.getColor(R.color.rido_panel);
        detailColor = context.getColor(R.color.rido_control_focus);
        textColor = context.getColor(R.color.rido_text);
        density = getResources().getDisplayMetrics().density;
        paint.setTypeface(Typeface.create("sans-serif", Typeface.BOLD));
        setLabels();
    }

    void showTab(WebPolicy.CatalogTab next, boolean includeSidebar) {
        if (tab == next && sidebarPlaceholder == includeSidebar) return;
        if (tab != next) {
            tab = next;
            setLabels();
        }
        sidebarPlaceholder = includeSidebar;
        invalidate();
    }

    boolean hasSidebarPlaceholder() {
        return sidebarPlaceholder && getVisibility() == VISIBLE;
    }

    private static int titleFor(WebPolicy.CatalogTab tab) {
        return switch (tab) {
            case HOME -> R.string.catalog_home;
            case MOVIES -> R.string.catalog_movies;
            case SERIES -> R.string.catalog_tv_shows;
            case CHANNELS -> R.string.catalog_channels;
        };
    }

    private void setLabels() {
        Context context = getContext();
        heading = context.getString(titleFor(tab));
        firstSection = context.getString(firstSectionFor(tab));
        secondSection = switch (tab) {
            case HOME -> context.getString(R.string.catalog_favorites);
            case MOVIES -> context.getString(R.string.catalog_latest_movies);
            case SERIES -> context.getString(R.string.catalog_latest_series);
            case CHANNELS -> "";
        };
    }

    static int firstSectionFor(WebPolicy.CatalogTab tab) {
        return switch (tab) {
            case HOME -> R.string.catalog_continue_watching;
            case MOVIES, SERIES -> R.string.catalog_discover;
            case CHANNELS -> R.string.catalog_channels;
        };
    }

    static CardShape cardShape(WebPolicy.CatalogTab tab) {
        return switch (tab) {
            case HOME -> CardShape.LANDSCAPE;
            case MOVIES, SERIES -> CardShape.PORTRAIT;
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

        float header = clamp(height * .11f, dp(58), dp(78));
        if (sidebarPlaceholder) drawSidebarPlaceholder(canvas, rail, height);
        paint.setColor(surfaceColor);
        canvas.drawRect(rail, 0, width, height, paint);
        paint.setColor(detailColor);
        canvas.drawRect(rail, header, width, header + dp(1), paint);
        paint.setColor(textColor);
        paint.setTextSize(clamp(width * .0285f, dp(22), dp(38)));
        canvas.drawText(heading, left, (header - paint.ascent() - paint.descent()) / 2f, paint);

        float sectionTop = header + dp(switch (tab) {
            case HOME -> 26;
            case MOVIES, SERIES -> 21;
            case CHANNELS -> 41;
        });
        drawLabel(canvas, firstSection, left, sectionTop);
        float firstCardTop = sectionTop + dp(switch (tab) {
            case HOME -> 49;
            case MOVIES, SERIES -> 41;
            case CHANNELS -> 56;
        });
        CardShape shape = cardShape(tab);
        float bottom = drawCards(canvas, shape, left, right, firstCardTop);
        if (tab == WebPolicy.CatalogTab.CHANNELS) {
            drawCards(canvas, shape, left, right, bottom + dp(22));
            return;
        }
        float nextSectionTop = bottom + dp(switch (tab) {
            case HOME -> 86;
            case MOVIES, SERIES -> 36;
            case CHANNELS -> 0;
        });
        if (nextSectionTop >= height) return;
        drawLabel(canvas, secondSection, left, nextSectionTop);
        drawCards(canvas, shape, left, right, nextSectionTop + dp(49));
    }

    private void drawSidebarPlaceholder(Canvas canvas, float rail, float height) {
        paint.setColor(sidebarColor);
        canvas.drawRect(0, 0, rail, height, paint);
        paint.setColor(detailColor);
        canvas.drawRect(rail - dp(1), 0, rail, height, paint);
        int markSize = Math.round(clamp(height * .08f, dp(46), dp(64)));
        int markLeft = Math.round((rail - markSize) / 2);
        int markTop = Math.round(clamp(height * .02f, dp(10), dp(18)));
        if (launcherMark == null) launcherMark = getContext().getDrawable(R.drawable.tv_launcher_mark);
        if (launcherMark != null) {
            launcherMark.setBounds(markLeft, markTop, markLeft + markSize, markTop + markSize);
            launcherMark.draw(canvas);
        }
        float rowHeight = clamp(height * .08f, dp(38), dp(54));
        float center = markTop + markSize + dp(RAIL_GAP_DP) + rowHeight / 2;
        for (int row = 0; row < 5; row++) {
            block(canvas, dp(19), center - dp(9), dp(18), dp(18), detailColor);
            block(canvas, dp(46), center - dp(5), rail * .37f, dp(10), detailColor);
            center += rowHeight + dp(RAIL_GAP_DP);
        }
    }

    private void drawLabel(Canvas canvas, String label, float x, float top) {
        paint.setColor(textColor);
        paint.setTextSize(clamp(getWidth() * .0218f, dp(18), dp(30)));
        canvas.drawText(label, x, top - paint.ascent(), paint);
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
        float cardHeight = shape == CardShape.CHANNEL
                ? clamp(getWidth() * .17f, dp(112), dp(210)) : cardWidth / shape.aspectRatio;
        float bottom = top + cardHeight;
        int saved = canvas.save();
        canvas.clipRect(left, top, right, getHeight());
        for (float x = left; x < right; x += cardWidth + gap) {
            block(canvas, x, top, cardWidth, bottom - top, cardColor);
            if (shape == CardShape.CHANNEL) {
                block(canvas, x + cardWidth * .22f, top + cardHeight * .34f, cardWidth * .56f, dp(28), detailColor);
                block(canvas, x + cardWidth * .32f, top + cardHeight * .65f, cardWidth * .36f, dp(8), detailColor);
            } else if (shape == CardShape.LANDSCAPE) {
                block(canvas, x, bottom + dp(12), cardWidth * .68f, dp(11), detailColor);
                block(canvas, x, bottom + dp(30), cardWidth * .42f, dp(7), detailColor);
            }
        }
        canvas.restoreToCount(saved);
        return bottom;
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
