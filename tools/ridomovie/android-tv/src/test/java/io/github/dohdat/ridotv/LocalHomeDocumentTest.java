package io.github.dohdat.ridotv;

import org.junit.Test;

import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

public class LocalHomeDocumentTest {
    @Test
    public void servesOnlyCanonicalHomeNavigation() {
        assertTrue(LocalHomeDocument.matches(WebPolicy.HOME, "GET", true));
        assertFalse(LocalHomeDocument.matches(WebPolicy.HOME, "GET", false));
        assertFalse(LocalHomeDocument.matches(WebPolicy.HOME, "POST", true));
        assertFalse(LocalHomeDocument.matches(WebPolicy.HOME + "?other=1", "GET", true));
        assertFalse(LocalHomeDocument.matches("https://ridomovie.to/movies-rd1", "GET", true));
        assertFalse(LocalHomeDocument.matches("https://ridomovie.to/api/search", "GET", true));
        assertFalse(LocalHomeDocument.matches("https://ridomovie.to.example/home-rd1", "GET", true));
        assertFalse(LocalHomeDocument.matches("http://ridomovie.to/home-rd1", "GET", true));
    }
}
