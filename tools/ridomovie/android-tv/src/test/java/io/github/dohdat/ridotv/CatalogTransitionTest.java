package io.github.dohdat.ridotv;

import static io.github.dohdat.ridotv.CatalogSkeletonView.CardShape.CHANNEL;
import static io.github.dohdat.ridotv.CatalogSkeletonView.CardShape.LANDSCAPE;
import static io.github.dohdat.ridotv.CatalogSkeletonView.CardShape.PORTRAIT;
import static org.junit.Assert.assertEquals;

import org.junit.Test;

public class CatalogTransitionTest {
    @Test
    public void catalogProgressOnlyAdvancesAndLeavesCompletionForTheDrawCallback() {
        assertEquals(0, CatalogTransition.advanceProgress(0, 0));
        assertEquals(64, CatalogTransition.advanceProgress(12, 64));
        assertEquals(64, CatalogTransition.advanceProgress(64, 20));
        assertEquals(94, CatalogTransition.advanceProgress(64, 100));
    }

    @Test
    public void shelfShapesMatchTheDestinationTab() {
        assertEquals(LANDSCAPE, CatalogSkeletonView.cardShape(WebPolicy.CatalogTab.HOME, 0));
        assertEquals(LANDSCAPE, CatalogSkeletonView.cardShape(WebPolicy.CatalogTab.HOME, 1));
        assertEquals(LANDSCAPE, CatalogSkeletonView.cardShape(WebPolicy.CatalogTab.MOVIES, 0));
        assertEquals(PORTRAIT, CatalogSkeletonView.cardShape(WebPolicy.CatalogTab.MOVIES, 1));
        assertEquals(LANDSCAPE, CatalogSkeletonView.cardShape(WebPolicy.CatalogTab.SERIES, 0));
        assertEquals(PORTRAIT, CatalogSkeletonView.cardShape(WebPolicy.CatalogTab.SERIES, 1));
        assertEquals(CHANNEL, CatalogSkeletonView.cardShape(WebPolicy.CatalogTab.CHANNELS, 0));
        assertEquals(CHANNEL, CatalogSkeletonView.cardShape(WebPolicy.CatalogTab.CHANNELS, 1));
    }
}
