package io.github.dohdat.ridotv;

import static org.junit.Assert.*;

import java.util.Map;

import org.junit.Test;

public class WebPolicyTest {
    @Test
    public void imdbLookupRequiresTheCurrentSiteMainFrame() {
        String origin = "https://ridomovie.to";
        assertTrue(WebPolicy.acceptsRatingLookup(WebPolicy.HOME, origin, true));
        assertTrue(WebPolicy.acceptsRatingLookup(origin + "/tv/tantara-2026", origin, true));
        assertFalse(WebPolicy.acceptsRatingLookup(WebPolicy.HOME, origin, false));
        assertFalse(WebPolicy.acceptsRatingLookup(WebPolicy.HOME, "https://www.ridomovie.to", true));
        assertFalse(WebPolicy.acceptsRatingLookup("https://example.com/movie/title", "https://example.com", true));
    }

    @Test
    public void onlyAnExplicitVerificationResponseCanUseTheSitePage() {
        assertTrue(WebPolicy.isSiteVerification(Map.of("CF-Mitigated", "challenge")));
        assertFalse(WebPolicy.isSiteVerification(Map.of("cf-mitigated", "blocked")));
        assertFalse(WebPolicy.isSiteVerification(Map.of("server", "cloudflare")));
        assertFalse(WebPolicy.isSiteVerification(null));
    }

    @Test
    public void backgroundVerificationChecksSameOriginPlaybackRequests() {
        String site = "https://ridomovie.to";
        assertTrue(WebPolicy.acceptsVerificationTarget(site + "/movie/example-2026", site));
        assertTrue(WebPolicy.acceptsVerificationTarget(site + "/tv/example/season-2/episode-3-rd3", site));
        assertTrue(WebPolicy.acceptsVerificationTarget(site + "/api/player?episode=2", site));
        assertFalse(WebPolicy.acceptsVerificationTarget(site + "/api/search", site));
        assertFalse(WebPolicy.acceptsVerificationTarget(site + "/movie/example%2Fother", site));
        assertFalse(WebPolicy.acceptsVerificationTarget(site + "/movie/example#id", site));
        assertFalse(WebPolicy.acceptsVerificationTarget("https://www.ridomovie.to/movie/example", site));
        assertFalse(WebPolicy.acceptsVerificationTarget("https://ridomovie.to.example.com/movie/example", site));
        assertFalse(WebPolicy.acceptsVerificationTarget(site + "/movie/example", null));
        assertTrue(WebPolicy.allowsVerificationResource(WebPolicy.HOME, true));
        assertTrue(WebPolicy.allowsVerificationResource("https://challenges.cloudflare.com/script.js", false));
        assertFalse(WebPolicy.allowsVerificationResource("https://challenges.cloudflare.com/script.js", true));
        assertFalse(WebPolicy.allowsVerificationResource("http://challenges.cloudflare.com/script.js", false));
    }

    @Test
    public void artworkVerificationAcceptsOnlyUnsignedSameOriginHomeArtwork() {
        String image = "https://ridomovie.to/uploads/tv/sample-poster-detail.webp";
        assertTrue(WebPolicy.acceptsArtworkVerificationTarget(image, WebPolicy.HOME));
        assertTrue(WebPolicy.acceptsArtworkVerificationTarget(
                "https://ridomovie.to/uploads/tv/sample/season-1/episode-backdrop-player-mobile.webp", WebPolicy.HOME));
        assertFalse(WebPolicy.acceptsArtworkVerificationTarget(image, "https://ridomovie.to/movies-rd1"));
        assertFalse(WebPolicy.acceptsArtworkVerificationTarget(image, "https://www.ridomovie.to/rd1"));
        assertFalse(WebPolicy.acceptsArtworkVerificationTarget(image + "?token=example", WebPolicy.HOME));
        assertFalse(WebPolicy.acceptsArtworkVerificationTarget(image.replace("/tv/", "/tv/%2e%2e/"), WebPolicy.HOME));
        assertFalse(WebPolicy.acceptsArtworkVerificationTarget(image.replace(".webp", ".svg"), WebPolicy.HOME));
        assertFalse(WebPolicy.acceptsArtworkVerificationTarget(image, null));
    }

    @Test
    public void siteAndPlayerHaveSeparateNavigationScopes() {
        assertTrue(WebPolicy.allowsPage("https://ridomovie.to/tv/test", true));
        assertTrue(WebPolicy.allowsPage("https://WWW.RIDOMOVIE.TO:443/", true));
        assertTrue(WebPolicy.allowsPage("https://ridorapid.closeload.top/embed/1", false));
        assertFalse(WebPolicy.allowsPage("https://closeload.top/embed/1", true));
        assertFalse(WebPolicy.allowsPage("https://ridomovie.to.example.com/", true));
        assertFalse(WebPolicy.allowsPage("https://ridomovie.to@example.com/", true));
        assertFalse(WebPolicy.allowsPage("https://example.com@ridomovie.to/", true));
        assertFalse(WebPolicy.allowsPage("https://ridomovie.to:444/", true));
        assertFalse(WebPolicy.allowsPage("http://ridomovie.to/", true));
        assertFalse(WebPolicy.allowsPage("intent://ridomovie.to/", true));
    }

    @Test
    public void catalogTransitionCoversHomeAndTheCatalogTabs() {
        assertEquals(WebPolicy.CatalogTab.MOVIES, WebPolicy.catalogTab("https://ridomovie.to/movies-rd5?sort=new"));
        assertEquals(WebPolicy.CatalogTab.SERIES, WebPolicy.catalogTab("https://www.ridomovie.to/tv-series/"));
        assertEquals(WebPolicy.CatalogTab.CHANNELS, WebPolicy.catalogTab("https://ridomovie.to/channels"));
        assertEquals(WebPolicy.CatalogTab.CHANNELS, WebPolicy.catalogTab("https://ridomovie.to/channels/netflix/page-2"));
        assertNull(WebPolicy.catalogTab("https://other.example/channels/netflix"));
        assertEquals(WebPolicy.CatalogTab.HOME, WebPolicy.catalogTab(WebPolicy.HOME));
        assertEquals(WebPolicy.CatalogTab.HOME, WebPolicy.catalogTab("https://ridomovie.to"));
        assertEquals(WebPolicy.CatalogTab.HOME, WebPolicy.catalogTab("https://www.ridomovie.to/home-rd3/"));
        assertNull(WebPolicy.catalogTab(WebPolicy.HOME + "#tm-favorites"));
        assertNull(WebPolicy.catalogTab("https://ridomovie.to/tv/example"));
        assertNull(WebPolicy.catalogTab("https://closeload.top/movies-rd1"));
        assertNull(WebPolicy.catalogTab("https://ridomovie.to.example.com/tv-series-rd1"));
    }

    @Test
    public void catalogReadyMustComeFromTheCurrentTopLevelCatalog() {
        String movies = "https://ridomovie.to/movies-rd1";
        String series = "https://ridomovie.to/tv-series-rd1";
        String origin = "https://ridomovie.to";
        assertTrue(WebPolicy.acceptsCatalogReady(movies, movies, origin, true));
        assertFalse(WebPolicy.acceptsCatalogReady(movies, series, origin, true));
        assertFalse(WebPolicy.acceptsCatalogReady(movies, movies, origin, false));
        assertFalse(WebPolicy.acceptsCatalogReady(movies, movies, "https://www.ridomovie.to", true));
        assertTrue(WebPolicy.acceptsCatalogReady(WebPolicy.HOME, WebPolicy.HOME, origin, true));
        assertFalse(WebPolicy.acceptsCatalogReady(WebPolicy.HOME, movies, origin, true));
        assertFalse(WebPolicy.acceptsCatalogReady(WebPolicy.HOME, WebPolicy.HOME, origin, false));
    }

    @Test
    public void onlyTheActiveTopLevelPageCanShowRetry() {
        String oldPage = "https://ridomovie.to/tv/last-show";
        String nextPage = WebPolicy.HOME + "?sort=new";
        assertTrue(WebPolicy.acceptsPageError(nextPage, nextPage, true));
        assertTrue(WebPolicy.acceptsPageError(WebPolicy.HOME, WebPolicy.HOME + "#tm-favorites", true));
        assertFalse(WebPolicy.acceptsPageError(oldPage, nextPage, true));
        assertFalse(WebPolicy.acceptsPageError(nextPage, nextPage, false));
        assertFalse(WebPolicy.acceptsPageError(WebPolicy.HOME, nextPage, true));
        String outside = "https://other.example/home-rd1";
        assertFalse(WebPolicy.acceptsPageError(outside, outside, true));
    }

    @Test
    public void adFilterKeepsMediaResourcesReachable() {
        assertTrue(WebPolicy.blocksResource("https://pubads.g.doubleclick.net/gampad/ads"));
        assertTrue(WebPolicy.blocksResource("https://googleads.g.doubleclick.net./pagead"));
        assertTrue(WebPolicy.blocksResource("https://www.googletagmanager.com/gtm.js"));
        assertTrue(WebPolicy.blocksResource("https://tagivi.com/loader"));
        assertTrue(WebPolicy.blocksResource("https://interlinecustomroofingllc.com/25"));
        assertFalse(WebPolicy.blocksResource("https://example.com/doubleclick.net/playlist.m3u8"));
        assertFalse(WebPolicy.blocksResource("https://notdoubleclick.net/playlist.m3u8"));
        assertFalse(WebPolicy.blocksResource("https://tagivi.com.example.com/poster.jpg"));
        assertFalse(WebPolicy.blocksResource("https://srv9.cdnimages1740.shop/video/playlist.m3u8"));
        assertFalse(WebPolicy.blocksResource("https://media.example.com/episode.m3u8"));
    }

    @Test
    public void introDbQueriesOnlyContainValidatedMediaIdentifiers() {
        assertEquals("imdb_id=tt0133093&is_movie=true", WebPolicy.introQuery("tt0133093", true, "", ""));
        assertEquals("imdb_id=tt0944947&season=0&episode=3", WebPolicy.introQuery("tt0944947", false, "0", "3"));
        assertNull(WebPolicy.introQuery("tt0944947&url=evil", true, "", ""));
        assertNull(WebPolicy.introQuery("tt0944947", false, "1", "3&x=1"));
        assertNull(WebPolicy.introQuery("tt0944947", false, "", "1"));
    }

    @Test
    public void alternateTimingsOnlyAcceptValidTvEpisodeAndRuntime() {
        assertEquals("imdb_id=tt0460649&season=1&episode=3&duration_ms=1281657&details=true",
                WebPolicy.alternateIntroQuery("tt0460649", false, "1", "3", "1281657"));
        assertNull(WebPolicy.alternateIntroQuery("tt0460649", false, "1", "3", "1281657&x=1"));
        assertNull(WebPolicy.alternateIntroQuery("tt0460649", false, "1", "3", "21600001"));
        assertNull(WebPolicy.alternateIntroQuery("tt0460649", true, "1", "3", "1281657"));
    }

    @Test
    public void nativeVideoRequestsRequireAnApprovedHttpsCdn() {
        assertTrue(WebPolicy.allowsNativeVideoResource("https://srv9.cdnimages1740.shop/signed/playlist"));
        assertTrue(WebPolicy.allowsNativeVideoResource("https://srv4.cdnimages379.cyou:443/part.jpg"));
        assertFalse(WebPolicy.allowsNativeVideoResource("https://srv9.cdnimages1740.shop.example.com/"));
        assertFalse(WebPolicy.allowsNativeVideoResource("https://other.test@srv9.cdnimages1740.shop/"));
        assertFalse(WebPolicy.allowsNativeVideoResource("http://srv9.cdnimages1740.shop/"));
        assertFalse(WebPolicy.allowsNativeVideoResource("https://srv9.cdnimages1740.shop:8443/"));
        assertFalse(WebPolicy.allowsNativeVideoResource("https://127.0.0.1/local"));
    }

    @Test
    public void nativeCaptionsCanLoadFromTheApprovedPlayerSubtitlePath() {
        String caption = "https://closeload.top/vtt/k/english.VTT";
        assertTrue(WebPolicy.allowsNativePlayerCaption(caption));
        assertTrue(WebPolicy.allowsNativePlayerCaption("https://ridorapid.closeload.top/vtt/k/english.srt?sig=abc"));
        assertTrue(WebPolicy.allowsNativePlayerCaption("https://ridorapid.closeload.top/srt/00037/english.vtt"));
        assertFalse(WebPolicy.allowsNativeVideoResource(caption));
        assertFalse(WebPolicy.allowsNativePlayerCaption("https://ridomovie.to/vtt/k/english.vtt"));
        assertFalse(WebPolicy.allowsNativePlayerCaption("https://closeload.top.example.com/vtt/k/english.vtt"));
        assertFalse(WebPolicy.allowsNativePlayerCaption("https://closeload.top/not-vtt/english.vtt"));
        assertFalse(WebPolicy.allowsNativePlayerCaption("https://closeload.top/vtt/k/%2e%2e/english.vtt"));
        assertFalse(WebPolicy.allowsNativePlayerCaption("https://closeload.top/vtt/k/stream.m3u8"));
    }
}
