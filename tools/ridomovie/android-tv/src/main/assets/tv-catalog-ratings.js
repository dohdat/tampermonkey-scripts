function createTvCatalogRatings({ create, events, onUpdate, safeSiteUrl }) {
    const storageKey = 'rido_tv_title_ratings_v2';
    const ratingMaxAgeMs = 24 * 60 * 60 * 1000;
    const minimum = 6;
    const highlightThreshold = 7.5;
    const cacheLimit = 512;
    const maxConcurrent = 2;
    const responseLimit = 512_000;
    const titlePath = /^\/(?:movie|tv)\/[a-z0-9][a-z0-9-]{0,159}$/i;
    const scores = new Map();
    const queued = new Set();
    const loading = new Map();
    const failed = new Set();
    const updates = new Set();
    const playerDialog = '.rido-tv-player-dialog';
    let updateTimer;
    let dirty = false;

    function parse(value) {
        if (typeof value === 'string') {
            const match = value.trim().match(/^(?:(?:IMDb|★)\s*)?(\d{1,2}(?:\.\d+)?)\s*(?:\/\s*10)?$/i);
            if (!match) return undefined;
            value = Number(match[1]);
        }
        return Number.isFinite(value) && value >= 0 && value <= 10 ? value : undefined;
    }

    try {
        const stored = JSON.parse(localStorage.getItem(storageKey));
        const now = Date.now();
        if (Array.isArray(stored)) {
            for (const entry of stored.slice(-cacheLimit)) {
                if (!Array.isArray(entry)) continue;
                const [key, value, checkedAt] = entry;
                const score = parse(value);
                if (titlePath.test(key) && score !== undefined && Number.isSafeInteger(checkedAt) &&
                    checkedAt <= now && now - checkedAt < ratingMaxAgeMs) scores.set(key, { score, checkedAt });
            }
        }
    } catch { /* The current page can still filter the catalog. */ }

    function remember(key, value) {
        const score = parse(value);
        if (!titlePath.test(key) || score === undefined || scores.get(key)?.score === score) return false;
        scores.delete(key);
        scores.set(key, { score, checkedAt: Date.now() });
        if (scores.size > cacheLimit) scores.delete(scores.keys().next().value);
        dirty = true;
        return true;
    }

    function persist() {
        if (!dirty) return;
        dirty = false;
        try {
            localStorage.setItem(storageKey, JSON.stringify([...scores].map(([key, { score, checkedAt }]) =>
                [key, score, checkedAt])));
        }
        catch { /* The in-memory ratings are still available. */ }
    }

    function passes(key) {
        return scores.get(key)?.score >= minimum;
    }

    function belowMinimum(key) {
        return scores.get(key)?.score < minimum;
    }

    function showBadge(container, key, before) {
        showScoreBadge(container, scores.get(key)?.score, before);
    }

    function showScoreBadge(container, score, before) {
        if (!container) return;
        const existing = container.querySelector(':scope > .rido-tv-imdb-badge');
        if (score === undefined) {
            existing?.remove();
            return;
        }
        const displayScore = score.toFixed(1);
        const label = 'IMDb ' + displayScore;
        const badge = existing || create('span', 'imdb-badge', label);
        if (badge.textContent !== label) badge.textContent = label;
        badge.toggleAttribute('data-rido-tv-imdb-highlight', Number(displayScore) > highlightThreshold);
        if (existing) return;
        if (before) before.before(badge);
        else container.append(badge);
    }

    function pending(key) {
        return !scores.has(key) && !failed.has(key) && (queued.has(key) || loading.has(key));
    }

    function rememberPage(data, fallbackType) {
        const items = data?.movies || data?.series || data?.items || data?.data;
        if (!Array.isArray(items)) return;
        for (const item of items.slice(0, cacheLimit)) {
            const type = item?.type || fallbackType;
            const slug = item?.slug || item?.current_slug;
            if (!item || !['movie', 'tv'].includes(type) || typeof slug !== 'string') continue;
            const key = item.url ? safeSiteUrl(item.url)?.pathname : '/' + type + '/' + slug;
            remember(key, item.vote_average);
        }
        persist();
    }

    function observeLoadMore() {
        const originalFetch = window.fetch;
        function catalogFetch(input, options) {
            const request = originalFetch.call(this, input, options);
            if (typeof input !== 'string' || options?.headers?.['X-Requested-With'] !== 'XMLHttpRequest') {
                return request;
            }
            const loader = window.LoadMoreModule;
            const config = loader?.getConfig?.();
            const expected = safeSiteUrl(config?.apiUrl || config?.baseUrl);
            const target = safeSiteUrl(input);
            const nextPage = loader?.getCurrentPage?.() + 1;
            const isCatalog = target?.origin === location.origin && expected?.origin === location.origin &&
                (config.apiUrl ? target.pathname === expected.pathname && target.searchParams.get('page') === String(nextPage)
                    : target.pathname === expected.pathname + '/' + config.pageSlug + '-' + nextPage);
            if (!isCatalog) return request;
            return request.then(response => {
                if (!response.ok) return response;
                // The site's AJAX card renderer omits the rating badge. Read the scores before it inserts the cards.
                const read = response.json;
                response.json = async function readCatalogPage() {
                    const data = await read.call(this);
                    rememberPage(data, config.contentType);
                    return data;
                };
                return response;
            });
        }
        window.fetch = catalogFetch;
        events.signal.addEventListener('abort', function restoreFetch() {
            if (window.fetch === catalogFetch) window.fetch = originalFetch;
        }, { once: true });
    }

    function detailRating(page, key) {
        const score = parse(page.querySelector('main .imdb-score, main [itemprop="ratingValue"]')?.textContent);
        if (score !== undefined) return score;
        const type = key.startsWith('/movie/') ? 'Movie' : 'TVSeries';
        for (const script of page.querySelectorAll('script[type="application/ld+json"]')) {
            try {
                const info = JSON.parse(script.textContent);
                if (info?.['@type'] === type) {
                    const aggregate = parse(info.aggregateRating?.ratingValue);
                    if (aggregate !== undefined) return aggregate;
                }
            } catch { /* Ignore malformed site metadata. */ }
        }
    }

    function flushUpdates() {
        updateTimer = undefined;
        const keys = [...updates];
        updates.clear();
        onUpdate(keys);
    }

    async function fetchRating(key, request) {
        let settled = false;
        try {
            const signal = AbortSignal.any([events.signal, request.signal, AbortSignal.timeout(8500)]);
            const response = await fetch(key, { signal, redirect: 'error' });
            if (!response.ok) throw new Error('Title rating unavailable');
            const html = await response.text();
            if (signal.aborted) throw signal.reason;
            if (html.length > responseLimit) throw new Error('Title rating page is too large');
            const page = new DOMParser().parseFromString(html, 'text/html');
            if (!scores.has(key) && !remember(key, detailRating(page, key))) failed.add(key);
            settled = true;
        } catch {
            if (!request.signal.aborted && !events.signal.aborted) {
                failed.add(key);
                settled = true;
            }
        } finally {
            loading.delete(key);
            if (request.signal.aborted && !events.signal.aborted) queued.add(key);
            if (settled && !events.signal.aborted) {
                updates.add(key);
                updateTimer ??= setTimeout(flushUpdates, 32);
            }
            pump();
        }
    }

    function pump() {
        if (!queued.size || events.signal.aborted || document.hidden || document.querySelector(playerDialog + '[open]')) return;
        while (loading.size < maxConcurrent && queued.size) {
            const key = queued.values().next().value;
            queued.delete(key);
            if (scores.has(key)) continue;
            const request = new AbortController();
            loading.set(key, request);
            fetchRating(key, request);
        }
    }

    function lookup(key) {
        if (!titlePath.test(key) || scores.has(key) || loading.has(key) || failed.has(key)) return;
        queued.add(key);
        pump();
    }

    function pause() {
        for (const request of loading.values()) request.abort();
    }

    function onPlayerClose(event) {
        if (event.target.matches?.(playerDialog)) pump();
    }

    window.addEventListener('rido-tv-playback-opening', pause, events);
    window.addEventListener('pagehide', pause, events);
    document.addEventListener('close', onPlayerClose, { ...events, capture: true });
    document.addEventListener('visibilitychange', pump, events);
    events.signal.addEventListener('abort', function cancelRatingUpdates() {
        clearTimeout(updateTimer);
        updates.clear();
    }, { once: true });
    return { belowMinimum, detailRating, lookup, observeLoadMore, passes, pending, persist, remember, showBadge, showScoreBadge };
}
