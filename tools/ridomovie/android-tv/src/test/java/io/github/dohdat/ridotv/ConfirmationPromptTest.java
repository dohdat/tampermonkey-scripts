package io.github.dohdat.ridotv;

import static org.junit.Assert.assertEquals;

import android.app.AlertDialog;

import org.junit.Test;

public class ConfirmationPromptTest {
    @Test
    public void singleFavoriteChangesFocusTheConfirmButton() {
        assertEquals(AlertDialog.BUTTON_POSITIVE, ConfirmationPrompt.initialFocusFor("favorite", "add"));
        assertEquals(AlertDialog.BUTTON_POSITIVE, ConfirmationPrompt.initialFocusFor("favorite", "remove"));
    }

    @Test
    public void clearingAListOrRemovingHistoryFocusesCancel() {
        assertEquals(AlertDialog.BUTTON_NEGATIVE, ConfirmationPrompt.initialFocusFor("favorite", "clear"));
        assertEquals(AlertDialog.BUTTON_NEGATIVE, ConfirmationPrompt.initialFocusFor("history", "clear"));
        assertEquals(AlertDialog.BUTTON_NEGATIVE, ConfirmationPrompt.initialFocusFor("history", "remove"));
    }
}
