package io.github.dohdat.ridotv;

import java.net.URI;
import java.util.Arrays;
import java.util.Collections;
import java.util.HashSet;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;

final class WebPolicy {
    static final String HOME = "https://ridomovie.to/home-rd1";
    static final Set<String> SITE_ORIGINS = hosts("https://ridomovie.to", "https://www.ridomovie.to");
    static final Set<String> SCRIPT_ORIGINS = hosts(
            "https://ridomovie.to", "https://www.ridomovie.to",
            "https://closeload.top", "https://ridorapid.closeload.top");
    private static final Set<String> AD_DOMAINS = hosts(
            "adnxs.com", "adsco.re", "adsterra.com", "adtrafficquality.google",
            "doubleclick.net", "exoclick.com", "googleadservices.com", "googlesyndication.com",
            "googletagmanager.com", "googletagservices.com", "hilltopads.net", "interlinecustomroofingllc.com",
            "juicyads.com", "onclickads.net", "popads.net", "popcash.net", "propellerads.com", "tagivi.com", "trafficjunky.net");
    private static final Pattern IMDB_ID = Pattern.compile("tt[0-9]{7,12}");
    private static final Pattern SEASON = Pattern.compile("[0-9]{1,4}");
    private static final Pattern EPISODE = Pattern.compile("[1-9][0-9]{0,4}");
    private static final Pattern HOME_TAB = Pattern.compile("/(?:rd[0-9]+|home(?:-rd[0-9]+)?)?/?", Pattern.CASE_INSENSITIVE);
    private static final Pattern MOVIES_TAB = Pattern.compile("/movies(?:-rd[0-9]+)?/?", Pattern.CASE_INSENSITIVE);
    private static final Pattern SERIES_TAB = Pattern.compile("/tv-series(?:-rd[0-9]+)?/?", Pattern.CASE_INSENSITIVE);
    private static final Pattern CHANNELS_TAB = Pattern.compile(
            "/channels(?:/[a-z0-9-]+(?:/page-[0-9]+)?)?/?", Pattern.CASE_INSENSITIVE);
    private static final Pattern VIDEO_CDN = Pattern.compile("srv[0-9]{1,3}\\.cdnimages[0-9]{1,6}\\.(?:shop|cyou)");
    private static final Pattern VERIFICATION_TARGET = Pattern.compile(
            "(?:/movie/[\\p{L}\\p{N}_-]+/?|/tv/[\\p{L}\\p{N}_-]+(?:/season-[0-9]+(?:-rd[0-9]+)?/episode-[0-9]+(?:-rd[0-9]+)?)?/?|/api/player)",
            Pattern.CASE_INSENSITIVE);
    private static final Pattern SAVED_ARTWORK = Pattern.compile("/uploads/(?:movies|tv)/(?:[a-z0-9_-]+/){0,3}[a-z0-9_-]+\\.webp",
            Pattern.CASE_INSENSITIVE);
    private static final Pattern PLAYER_CAPTION = Pattern.compile("/(?:vtt|srt)/(?:[a-z0-9_-]+/)*[a-z0-9._-]+\\.(?:vtt|srt)",
            Pattern.CASE_INSENSITIVE);

    enum CatalogTab { HOME, MOVIES, SERIES, CHANNELS }

    private WebPolicy() {}

    private static Set<String> hosts(String... values) {
        return Collections.unmodifiableSet(new HashSet<>(Arrays.asList(values)));
    }

    static boolean allowsPage(String url, boolean mainFrame) {
        String host = httpsHost(url);
        Set<String> origins = mainFrame ? SITE_ORIGINS : SCRIPT_ORIGINS;
        return host != null && origins.contains("https://" + host);
    }

    static CatalogTab catalogTab(String url) {
        if (url == null || !allowsPage(url, true)) return null;
        URI address = URI.create(url);
        String path = address.getRawPath();
        if (HOME_TAB.matcher(path.isEmpty() ? "/" : path).matches() && address.getRawFragment() == null) return CatalogTab.HOME;
        if (MOVIES_TAB.matcher(path).matches()) return CatalogTab.MOVIES;
        if (SERIES_TAB.matcher(path).matches()) return CatalogTab.SERIES;
        if (CHANNELS_TAB.matcher(path).matches()) return CatalogTab.CHANNELS;
        return null;
    }

    static boolean acceptsCatalogReady(String url, String currentUrl, String sourceOrigin, boolean mainFrame) {
        return mainFrame && url != null && url.length() <= 2048 && url.equals(currentUrl)
                && catalogTab(url) != null && httpsHost(url).equals(httpsHost(sourceOrigin));
    }

    static boolean acceptsRatingLookup(String url, String sourceOrigin, boolean mainFrame) {
        return mainFrame && url != null && url.length() <= 2048 && allowsPage(url, true)
                && httpsHost(url).equals(httpsHost(sourceOrigin));
    }

    static boolean sameDocument(String first, String second) {
        return first != null && second != null && withoutFragment(first).equals(withoutFragment(second));
    }

    private static String withoutFragment(String url) {
        int fragment = url.indexOf('#');
        return fragment < 0 ? url : url.substring(0, fragment);
    }

    static boolean acceptsPageError(String failedUrl, String activeUrl, boolean mainFrame) {
        return mainFrame && sameDocument(failedUrl, activeUrl) && allowsPage(failedUrl, true);
    }

    static boolean isSiteVerification(Map<String, String> headers) {
        return headers != null && headers.entrySet().stream().anyMatch(header ->
                "cf-mitigated".equalsIgnoreCase(header.getKey()) && "challenge".equals(header.getValue()));
    }

    static boolean acceptsVerificationTarget(String url, String sourceOrigin) {
        if (url == null || url.length() > 4096 || !allowsPage(url, true) ||
                !httpsHost(url).equals(httpsHost(sourceOrigin))) return false;
        URI address = URI.create(url);
        return address.getRawFragment() == null && VERIFICATION_TARGET.matcher(address.getPath()).matches();
    }

    static boolean acceptsArtworkVerificationTarget(String url, String pageUrl) {
        if (url == null || url.length() > 2048 || catalogTab(pageUrl) != CatalogTab.HOME ||
                !allowsPage(url, true) || !httpsHost(url).equals(httpsHost(pageUrl))) return false;
        URI address = URI.create(url);
        return address.getRawQuery() == null && address.getRawFragment() == null &&
                SAVED_ARTWORK.matcher(address.getRawPath()).matches();
    }

    static boolean allowsVerificationResource(String url, boolean mainFrame) {
        return allowsPage(url, true) || (!mainFrame && "challenges.cloudflare.com".equals(httpsHost(url)));
    }

    static boolean blocksResource(String url) {
        String host = httpsHost(url);
        if (host == null) return url.regionMatches(true, 0, "http:", 0, 5);
        for (String domain = host; ; ) {
            if (AD_DOMAINS.contains(domain)) return true;
            int dot = domain.indexOf('.');
            if (dot < 0) return false;
            domain = domain.substring(dot + 1);
        }
    }

    static boolean allowsNativeVideoResource(String url) {
        if (url == null || url.length() > 8192) return false;
        String host = httpsHost(url);
        return host != null && VIDEO_CDN.matcher(host).matches();
    }

    static boolean allowsNativePlayerCaption(String url) {
        if (url == null || url.length() > 8192 || !allowsPage(url, false) || allowsPage(url, true)) return false;
        URI address = URI.create(url);
        return address.getRawFragment() == null && PLAYER_CAPTION.matcher(address.getRawPath()).matches();
    }

    static String introQuery(String imdb, boolean movie, String season, String episode) {
        if (!IMDB_ID.matcher(imdb).matches()) return null;
        if (movie) return "imdb_id=" + imdb + "&is_movie=true";
        if (!SEASON.matcher(season).matches() || !EPISODE.matcher(episode).matches()) return null;
        return "imdb_id=" + imdb + "&season=" + season + "&episode=" + episode;
    }

    static String alternateIntroQuery(String imdb, boolean movie, String season, String episode, String duration) {
        if (movie || !duration.matches("[1-9][0-9]{0,7}") || Integer.parseInt(duration) > 21600000) return null;
        String episodeQuery = introQuery(imdb, false, season, episode);
        return episodeQuery == null ? null : episodeQuery + "&duration_ms=" + duration + "&details=true";
    }

    private static String httpsHost(String url) {
        if (url == null) return null;
        try {
            URI parsed = URI.create(url);
            String host = parsed.getHost();
            if (!"https".equalsIgnoreCase(parsed.getScheme()) || host == null || parsed.getUserInfo() != null) {
                return null;
            }
            if (parsed.getPort() != -1 && parsed.getPort() != 443) return null;
            if (host.endsWith(".")) host = host.substring(0, host.length() - 1);
            return host.toLowerCase(Locale.ROOT);
        } catch (IllegalArgumentException invalid) {
            return null;
        }
    }
}
