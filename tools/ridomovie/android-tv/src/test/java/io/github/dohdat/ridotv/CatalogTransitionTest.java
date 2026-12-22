package io.github.dohdat.ridotv;

import static io.github.dohdat.ridotv.CatalogSkeletonView.CardShape.CHANNEL;
import static io.github.dohdat.ridotv.CatalogSkeletonView.CardShape.LANDSCAPE;
import static io.github.dohdat.ridotv.CatalogSkeletonView.CardShape.PORTRAIT;
import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

public class CatalogTransitionTest {
    @Test
    public void homeSkeletonWaitsForItsLiveSidebarAndContent() {
        assertTrue(CatalogTransition.waitsForHomeShell(WebPolicy.CatalogTab.HOME));
        assertFalse(CatalogTransition.waitsForHomeShell(WebPolicy.CatalogTab.MOVIES));
        assertFalse(CatalogTransition.waitsForHomeShell(WebPolicy.CatalogTab.SERIES));
        assertFalse(CatalogTransition.waitsForHomeShell(WebPolicy.CatalogTab.CHANNELS));
        assertFalse(CatalogTransition.waitsForHomeShell(null));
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
