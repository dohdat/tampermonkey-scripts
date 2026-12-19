package io.github.dohdat.ridotv;

import static org.junit.Assert.assertEquals;

import android.app.AlertDialog;

import org.junit.Test;

public class ConfirmationPromptTest {
    @Test
    public void addingOrRemovingATitleFocusesTheConfirmButton() {
        assertEquals(AlertDialog.BUTTON_POSITIVE, ConfirmationPrompt.initialFocusFor("add"));
        assertEquals(AlertDialog.BUTTON_POSITIVE, ConfirmationPrompt.initialFocusFor("remove"));
    }

    @Test
    public void clearingAListFocusesCancel() {
        assertEquals(AlertDialog.BUTTON_NEGATIVE, ConfirmationPrompt.initialFocusFor("clear"));
    }
}
