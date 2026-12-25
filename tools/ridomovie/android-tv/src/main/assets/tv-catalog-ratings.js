function createTvImdbLookup(bridge) {
    if (!bridge) return undefined;
    const timeoutMs = 32_000;
    let requestId = 0;
    let previous = Promise.resolve();
    return (titles, signal) => {
        const request = previous.then(() => new Promise(resolve => {
            if (signal.aborted) return resolve(null);
            const replySignal = AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)]);
            const id = ++requestId;
            function finish(ratings) {
                replySignal.removeEventListener('abort', onAbort);
                if (bridge.onmessage === onReply) bridge.onmessage = null;
                resolve(ratings);
            }
            function onAbort() { finish(null); }
            function onReply(event) {
                try {
                    const response = JSON.parse(event.data);
                    if (response?.id === id) finish(response.ratings);
                } catch { /* Ignore unrelated or malformed replies. */ }
            }
            replySignal.addEventListener('abort', onAbort, { once: true });
            bridge.onmessage = onReply;
            try { bridge.postMessage(JSON.stringify({ id, titles })); }
            catch { finish(null); }
        }));
        previous = request;
        return request;
    };
}

function tvValidRating(score) {
    return Number.isFinite(score) && score >= 1 && score <= 10;
}

function tvRidoRating(value) {
    if (typeof value === 'string') {
        const match = value.trim().match(/^(?:(?:IMDb|★)\s*)?(\d{1,2}(?:\.\d+)?)\s*(?:\/\s*10)?$/i);
        value = match ? Number(match[1]) : undefined;
    }
    return tvValidRating(value) ? value : undefined;
}

function tvRidoRatingIn(container) {
    const badge = container.querySelector('.badge-rating, .highlight-rating, .imdb-score, [itemprop="ratingValue"]');
    return container.dataset?.ridoTvRating || badge?.getAttribute?.('content') || badge?.textContent;
}

function createTvCatalogRatings({ create, events, onUpdate, safeSiteUrl, lookupImdb }) {
    const imdbStorageKey = 'rido_tv_verified_imdb_ratings_v1';
    const ratingMaxAgeMs = 24 * 60 * 60 * 1000;
    const minimum = 6;
    const highlightThreshold = 7.5;
    const cacheLimit = 512;
    const maxConcurrent = 2;
    const maxBatch = 32;
    const responseLimit = 512_000;
    const titlePath = /^\/(?:movie|tv)\/[a-z0-9][a-z0-9-]{0,159}$/i;
    const imdbId = /^tt\d{7,9}$/;
    const imdbScores = new Map();
    const ridoScores = new Map();
    const imdbQueue = new Map();
    const imdbAttempted = new Map();
    const updates = new Set();
    const playerDialog = '.rido-tv-player-dialog';
    let updateTimer;
    let imdbTimer;
    let verifying = false;
    let imdbStopped = false;

    try {
        const stored = JSON.parse(localStorage.getItem(imdbStorageKey));
        const now = Date.now();
        if (Array.isArray(stored)) {
            for (const entry of stored.slice(-cacheLimit)) {
                if (!Array.isArray(entry)) continue;
                const [key, score, checkedAt] = entry;
                if (typeof key === 'string' && titlePath.test(key) && tvValidRating(score) && Number.isSafeInteger(checkedAt) &&
                    checkedAt <= now && now - checkedAt < ratingMaxAgeMs) imdbScores.set(key, { score, checkedAt });
            }
        }
    } catch { /* Verified scores can still be loaded for this page. */ }

    function belowMinimum(key) {
        return verifiedScore(key) < minimum;
    }

    function verifiedScore(key) {
        return imdbScores.get(key)?.score;
    }

    function preferredScore(key, fallback) {
        return verifiedScore(key) ?? ridoScores.get(key) ?? tvRidoRating(fallback);
    }

    function belowDisplayedMinimum(key, fallback) {
        return Number(preferredScore(key, fallback)?.toFixed(1)) < minimum;
    }

    function showBadge(container, key, fallback) {
        showScoreBadge(container, preferredScore(key, fallback));
    }

    function showScoreBadge(container, score) {
        if (!container) return;
        const existing = container.querySelector(':scope > .rido-tv-imdb-badge');
        if (!tvValidRating(score)) {
            existing?.remove();
            return;
        }
        const displayScore = score.toFixed(1);
        const label = '★ ' + displayScore;
        const badge = existing || create('span', 'imdb-badge', label);
        if (badge.textContent !== label) badge.textContent = label;
        badge.toggleAttribute('data-rido-tv-imdb-highlight', Number(displayScore) >= highlightThreshold);
        if (!existing) container.append(badge);
    }

    function verifyPage(data, fallbackType) {
        const items = data?.movies || data?.series || data?.items || data?.data;
        if (!Array.isArray(items)) return;
        for (const item of items.slice(0, cacheLimit)) {
            const type = item?.type || fallbackType;
            const slug = item?.slug || item?.current_slug;
            if (!item || !['movie', 'tv'].includes(type) || typeof slug !== 'string') continue;
            const key = item.url ? safeSiteUrl(item.url)?.pathname : '/' + type + '/' + slug;
            if (!key?.startsWith('/' + type + '/')) continue;
            rememberRido(key, item.vote_average);
            if (validImdbId(item.imdb_id)) verify(key, item.imdb_id);
        }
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
                // Retain rating data before the site inserts its cards.
                const read = response.json;
                response.json = async function readCatalogPage() {
                    const data = await read.call(this);
                    verifyPage(data, config.contentType);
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

    function flushUpdates() {
        updateTimer = undefined;
        const keys = [...updates];
        updates.clear();
        onUpdate(keys);
    }

    function notifyUpdate(key) {
        updates.add(key);
        updateTimer ??= setTimeout(flushUpdates, 32);
    }

    function rememberRido(key, value) {
        const score = tvRidoRating(value);
        if (events.signal.aborted || !titlePath.test(key) || score === undefined || ridoScores.get(key) === score) return;
        ridoScores.delete(key);
        ridoScores.set(key, score);
        if (ridoScores.size > cacheLimit) ridoScores.delete(ridoScores.keys().next().value);
        if (!imdbScores.has(key)) notifyUpdate(key);
    }

    function rememberVerified(entries) {
        let changed = false;
        for (const [key, score] of entries) {
            if (!titlePath.test(key) || !tvValidRating(score)) continue;
            imdbQueue.delete(key);
            if (imdbScores.get(key)?.score === score) continue;
            imdbScores.delete(key);
            imdbScores.set(key, { score, checkedAt: Date.now() });
            if (imdbScores.size > cacheLimit) imdbScores.delete(imdbScores.keys().next().value);
            changed = true;
            notifyUpdate(key);
        }
        if (changed) {
            try { localStorage.setItem(imdbStorageKey, JSON.stringify([...imdbScores].map(([key, { score, checkedAt }]) =>
                [key, score, checkedAt]))); }
            catch { /* The in-memory ratings are still available. */ }
        }
    }

    async function findImdbId(key) {
        const [type, slug] = key.slice(1).split('/');
        const query = slug.replace(/-rd\d+$/i, '').replace(/-\d{4}$/i, '').replace(/-watch-online$/i, '').replace(/-/g, ' ');
        if (query.length < 2) return;
        const signal = AbortSignal.any([events.signal, AbortSignal.timeout(5000)]);
        const parameters = new URLSearchParams({ q: query, lang: 'en', limit: '8' });
        try {
            const response = await fetch('/api/search?' + parameters, { signal, redirect: 'error' });
            if (response.status === 429 || response.headers?.get('cf-mitigated') === 'challenge') {
                imdbStopped = true;
                for (const [path, id] of imdbQueue) if (!id) imdbQueue.delete(path);
            }
            if (!response.ok) return;
            const text = await response.text();
            if (text.length > responseLimit) return;
            const data = JSON.parse(text).data;
            if (!Array.isArray(data)) return;
            const matches = data.slice(0, 8).filter(item => item?.type === type &&
                [item.slug, item.slug_en].some(alias => typeof alias === 'string' && alias.toLowerCase() === slug.toLowerCase()));
            const verified = matches.find(item => validImdbId(item.imdb_id));
            rememberRido(key, (verified || matches[0])?.vote_average);
            return verified?.imdb_id;
        } catch { /* The title remains available without a badge. */ }
    }

    function validImdbId(id) {
        return typeof id === 'string' && imdbId.test(id) && Number(id.slice(2)) <= 134217727;
    }

    async function verifyQueued() {
        imdbTimer = undefined;
        if (!canVerify() || verifying || !imdbQueue.size) return;
        verifying = true;
        const pending = [];
        let searches = 0;
        for (const [key, id] of imdbQueue) {
            if (!id && searches >= maxConcurrent) continue;
            if (!id) searches++;
            pending.push([key, id]);
            if (pending.length >= maxBatch) break;
        }
        for (const [key] of pending) {
            imdbAttempted.set(key, imdbQueue.get(key));
            imdbQueue.delete(key);
        }
        try {
            const entries = await Promise.all(pending.map(async ([key, id]) => [key, id || await findImdbId(key)]));
            const ids = [...new Set(entries.map(([, id]) => id).filter(Boolean))];
            if (!ids.length || events.signal.aborted) return;
            const ratings = await lookupImdb(ids, events.signal);
            if (!ratings || events.signal.aborted) return;
            rememberVerified(entries.map(([key, id]) => [key, id && ratings[id]]));
        } finally {
            verifying = false;
            queueVerification();
        }
    }

    function canVerify() {
        return !events.signal.aborted && !document.hidden && !document.querySelector(playerDialog + '[open]');
    }

    function queueVerification() {
        if (imdbQueue.size && !verifying && imdbTimer === undefined && canVerify()) imdbTimer = setTimeout(verifyQueued, 32);
    }

    function verify(key, id) {
        if (!lookupImdb || !titlePath.test(key) || imdbScores.has(key)) return;
        if (validImdbId(id) && imdbAttempted.get(key) !== id) imdbQueue.set(key, id);
        else if (!imdbQueue.has(key) && !imdbAttempted.has(key) && !imdbStopped) imdbQueue.set(key, undefined);
        queueVerification();
    }

    function onPlayerClose(event) {
        if (event.target.matches?.(playerDialog)) queueVerification();
    }

    document.addEventListener('close', onPlayerClose, { ...events, capture: true });
    document.addEventListener('visibilitychange', queueVerification, events);
    events.signal.addEventListener('abort', function cancelRatingUpdates() {
        clearTimeout(updateTimer);
        clearTimeout(imdbTimer);
        imdbQueue.clear();
        updates.clear();
    }, { once: true });
    return { belowMinimum, belowDisplayedMinimum, observeLoadMore, rememberRido, rememberVerified,
        showBadge, showScoreBadge, verifiedScore, verify };
}
