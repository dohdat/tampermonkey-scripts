package io.github.dohdat.ridotv;

import static org.junit.Assert.assertEquals;

import org.junit.Test;

public class ConfirmationPromptTest {
    @Test
    public void addingOrRemovingATitleFocusesTheConfirmButton() {
        assertEquals(R.id.confirmation_accept, ConfirmationPrompt.initialFocusFor("add"));
        assertEquals(R.id.confirmation_accept, ConfirmationPrompt.initialFocusFor("remove"));
    }

    @Test
    public void clearingAListFocusesCancel() {
        assertEquals(R.id.confirmation_cancel, ConfirmationPrompt.initialFocusFor("clear"));
    }
}
