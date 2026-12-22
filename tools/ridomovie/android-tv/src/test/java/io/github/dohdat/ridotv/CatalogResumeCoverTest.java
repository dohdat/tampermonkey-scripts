package io.github.dohdat.ridotv;

import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

public class CatalogResumeCoverTest {
    @Test public void contentStaysCoveredWhileTheWindowIsEntering() {
        CatalogResumeCover.RevealGate gate = new CatalogResumeCover.RevealGate();
        assertFalse(gate.contentReady());
        assertTrue(gate.animationFinished());
    }

    @Test public void theWindowStaysCoveredUntilContentIsReady() {
        CatalogResumeCover.RevealGate gate = new CatalogResumeCover.RevealGate();
        assertFalse(gate.animationFinished());
        assertTrue(gate.contentReady());
    }

    @Test public void backgroundingClearsBothConditionsForTheNextReturn() {
        CatalogResumeCover.RevealGate gate = new CatalogResumeCover.RevealGate();
        gate.contentReady();
        assertTrue(gate.animationFinished());
        gate.reset();
        assertFalse(gate.animationFinished());
        gate.reset();
        assertFalse(gate.contentReady());
        assertTrue(gate.animationFinished());
    }
}
