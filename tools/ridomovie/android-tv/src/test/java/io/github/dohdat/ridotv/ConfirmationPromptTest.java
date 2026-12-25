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

    @Test
    public void catalogOptionsUseAnOpaquePanelAndFocusTheFavoriteAction() {
        assertEquals(R.id.confirmation_accept, ConfirmationPrompt.initialFocusFor("title-actions"));
        assertEquals(R.style.Theme_RidoTv_Confirmation_Opaque, ConfirmationPrompt.themeFor("title-actions"));
    }

    @Test
    public void addingOrRemovingATitleUsesAnOpaquePanel() {
        assertEquals(R.style.Theme_RidoTv_Confirmation_Opaque, ConfirmationPrompt.themeFor("add"));
        assertEquals(R.style.Theme_RidoTv_Confirmation_Opaque, ConfirmationPrompt.themeFor("remove"));
        assertEquals(R.style.Theme_RidoTv_Confirmation, ConfirmationPrompt.themeFor("clear"));
    }
}
