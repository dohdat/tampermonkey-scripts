package io.github.dohdat.ridotv;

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
}
