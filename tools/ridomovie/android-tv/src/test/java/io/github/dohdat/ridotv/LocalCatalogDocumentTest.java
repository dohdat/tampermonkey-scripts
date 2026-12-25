package io.github.dohdat.ridotv;

import org.junit.Test;

import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

public class LocalCatalogDocumentTest {
    @Test
    public void guardsHomeAndLiveCatalogRequests() {
        assertTrue(LocalCatalogDocument.matches(WebPolicy.HOME, "GET", true));
        assertFalse(LocalCatalogDocument.matches(WebPolicy.HOME, "GET", false));
        assertFalse(LocalCatalogDocument.matches(WebPolicy.HOME, "POST", true));
        assertFalse(LocalCatalogDocument.matches(WebPolicy.HOME + "?other=1", "GET", true));
        assertFalse(LocalCatalogDocument.matches("https://ridomovie.to/movies-rd1", "GET", true));
        assertFalse(LocalCatalogDocument.matches("https://ridomovie.to/api/search", "GET", true));
        assertFalse(LocalCatalogDocument.matches("https://ridomovie.to.example/home-rd1", "GET", true));
        assertFalse(LocalCatalogDocument.matches("http://ridomovie.to/home-rd1", "GET", true));
    }

    @Test
    public void servesSavedCatalogOnlyForExactOptInNavigations() {
        String canonical = "https://ridomovie.to/channels";
        String local = canonical + "?rido-saved=1";
        assertTrue(LocalCatalogDocument.matches(local, "GET", true));
        assertFalse(LocalCatalogDocument.matches(canonical, "GET", true));
        assertFalse(LocalCatalogDocument.matches(local, "GET", false));
        assertFalse(LocalCatalogDocument.matches(local, "POST", true));
        assertFalse(LocalCatalogDocument.matches(local + "&page=2", "GET", true));
        assertFalse(LocalCatalogDocument.matches("https://ridomovie.to/channels/netflix?rido-saved=1", "GET", true));
        assertFalse(LocalCatalogDocument.matches("https://ridomovie.to/movie/test?rido-saved=1", "GET", true));
        assertFalse(LocalCatalogDocument.matches("https://ridomovie.to/movies-rd1?rido-saved=1", "GET", true));
        assertFalse(LocalCatalogDocument.matches("https://ridomovie.to/tv-series-rd1?rido-saved=1", "GET", true));
    }

    @Test
    public void servesTheBundledBackdropOnlyAsAnExactSiteSubresource() {
        String path = "/rido-tv-assets/tv-catalog-backdrop-v1.webp";
        assertTrue(LocalCatalogDocument.matchesBackdrop("https://ridomovie.to" + path, "GET", false));
        assertTrue(LocalCatalogDocument.matchesBackdrop("https://www.ridomovie.to" + path, "GET", false));
        assertFalse(LocalCatalogDocument.matchesBackdrop("http://ridomovie.to" + path, "GET", false));
        assertFalse(LocalCatalogDocument.matchesBackdrop("https://ridomovie.to.example" + path, "GET", false));
        assertFalse(LocalCatalogDocument.matchesBackdrop("https://ridomovie.to" + path, "GET", true));
        assertFalse(LocalCatalogDocument.matchesBackdrop("https://ridomovie.to" + path, "POST", false));
        assertFalse(LocalCatalogDocument.matchesBackdrop("https://ridomovie.to" + path + "?extra=1", "GET", false));
    }
}
