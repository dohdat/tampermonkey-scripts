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
        assertEquals(LANDSCAPE, CatalogSkeletonView.cardShape(WebPolicy.CatalogTab.HOME));
        assertEquals(PORTRAIT, CatalogSkeletonView.cardShape(WebPolicy.CatalogTab.MOVIES));
        assertEquals(PORTRAIT, CatalogSkeletonView.cardShape(WebPolicy.CatalogTab.SERIES));
        assertEquals(CHANNEL, CatalogSkeletonView.cardShape(WebPolicy.CatalogTab.CHANNELS));
    }

    @Test
    public void movieAndSeriesSkeletonsStartWithDiscover() {
        assertEquals(R.string.catalog_discover, CatalogSkeletonView.firstSectionFor(WebPolicy.CatalogTab.MOVIES));
        assertEquals(R.string.catalog_discover, CatalogSkeletonView.firstSectionFor(WebPolicy.CatalogTab.SERIES));
    }
}
