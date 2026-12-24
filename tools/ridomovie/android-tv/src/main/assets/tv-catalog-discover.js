const tvDiscoverCountries = ['229', '118', '47', '76']; // Rido Discover's USA, South Korea, China, and UK filters.
const tvDiscoverPageSize = 32;
const tvDiscoverFirstYear = 2006;
const tvDiscoverLastKnownYear = 2027;
const tvDiscoverOlderYears = 'pre-' + tvDiscoverFirstYear;
const tvDiscoverYearAttempts = 5;
const tvDiscoverMaxTitles = 50;
const tvDiscoverPageAheadPx = 360;
const tvDiscoverEmptyPageLimit = 3;
const tvDiscoverMinimumRating = 7;
const tvDiscoverPlaceholderCount = 4;
const tvDiscoverStartDelayMs = 180;
const tvDiscoverRequestTimeoutMs = 5_000;
const tvDiscoverRatingsTimeoutMs = 32_000;
const tvDiscoverResponseLimit = 128_000;
const tvDiscoverImdbId = /^tt\d{7,9}$/;
const tvDiscoverRotationStorage = 'rido_tv_discover_rotation_v1:';
const tvDiscoverRandomRange = 2 ** 32;

function tvDiscoverType(path) {
    if (/^\/movies(?:-rd\d+)?\/?$/i.test(path)) return 'movie';
    if (/^\/tv-series(?:-rd\d+)?\/?$/i.test(path)) return 'tv';
    return '';
}

function tvDiscoverRank(value) {
    let hash = 2166136261;
    for (let i = 0; i < value.length; i++) hash = Math.imul(hash ^ value.charCodeAt(i), 16777619);
    return hash >>> 0;
}

function tvDiscoverShuffle(items, seed) {
    let state = tvDiscoverRank(seed);
    for (let i = items.length - 1; i > 0; i--) {
        state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
        const swap = Math.floor(state / tvDiscoverRandomRange * (i + 1));
        [items[i], items[swap]] = [items[swap], items[i]];
    }
    return items;
}

function tvDiscoverRotation(now, type, previous, resume = false, random = Math.random) {
    const today = new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()));
    const lastYear = Math.max(tvDiscoverLastKnownYear, now.getFullYear());
    const supported = Array.from({ length: lastYear - tvDiscoverFirstYear + 1 }, (_, i) => tvDiscoverFirstYear + i);
    supported.push(tvDiscoverOlderYears);
    const previousYear = supported.includes(previous?.year) ? previous.year : undefined;
    const previousSeed = typeof previous?.seed === 'string' && previous.seed.startsWith(type + ':') &&
        /^\w+:\d{1,10}$/.test(previous.seed) ? previous.seed : undefined;
    const previousLead = typeof previous?.lead === 'string' && tvDiscoverImdbId.test(previous.lead) ? previous.lead : undefined;
    const seed = type + ':' + Math.floor(random() * tvDiscoverRandomRange);
    const date = today.toISOString().slice(0, 10);
    const stored = Array.isArray(previous?.remaining) ? previous.remaining.slice(0, supported.length) : [];
    const remaining = [...new Set(stored.filter(year => supported.includes(year) && year !== previousYear))];
    if (resume && previousYear !== undefined && previousSeed) {
        return { seed: previousSeed, date, years: [previousYear], remaining, previousYear, previousSeed, previousLead };
    }
    if (remaining.length < tvDiscoverYearAttempts) {
        const nextCycle = supported.filter(year => year !== previousYear && !remaining.includes(year));
        remaining.push(...tvDiscoverShuffle(nextCycle, seed + ':years'));
    }
    const years = remaining.slice(0, tvDiscoverYearAttempts);
    if (previousYear !== undefined) years.push(previousYear);
    return { seed, date, years, remaining, previousYear, previousSeed, previousLead };
}

function tvDiscoverReadRotation(type) {
    try { return JSON.parse(localStorage.getItem(tvDiscoverRotationStorage + type)); }
    catch { return null; }
}

function tvDiscoverSaveRotation(type, rotation, shelf) {
    if (!shelf?.tried.length) return;
    try {
        const remaining = rotation.remaining.filter(year => !shelf.tried.includes(year));
        const previous = shelf.items?.length ? {
            year: shelf.year, seed: rotation.seed, lead: shelf.items[0].id
        } : { year: rotation.previousYear, seed: rotation.previousSeed, lead: rotation.previousLead };
        localStorage.setItem(tvDiscoverRotationStorage + type, JSON.stringify({ ...previous, remaining }));
    } catch { /* Discover still shuffles when browser storage is unavailable. */ }
}

function tvDiscoverCandidates(data, type, year, today, isCam, safeSiteUrl) {
    const items = Array.isArray(data) ? data : [];
    return items.slice(0, tvDiscoverPageSize).flatMap(item => {
        if (item?.type !== type || item.status !== 'published' || isCam(item.quality)
            || typeof item.release_date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(item.release_date)
            || item.release_date > today || typeof item.imdb_id !== 'string' || !tvDiscoverImdbId.test(item.imdb_id)
            || Number(item.imdb_id.slice(2)) > 134217727) return [];
        const releaseYear = Number(item.release_date.slice(0, 4));
        if (year === tvDiscoverOlderYears ? releaseYear >= tvDiscoverFirstYear : releaseYear !== year) return [];
        const slug = item.slug || item.slug_en;
        const title = typeof item.title === 'string' ? item.title.trim().slice(0, 150) : '';
        if (!title || typeof slug !== 'string' || !/^[a-z0-9][a-z0-9-]{0,159}$/i.test(slug)) return [];
        const art = typeof item.poster_path === 'string' && item.poster_path.length < 600
            ? safeSiteUrl(item.poster_path) : null;
        return [{ id: item.imdb_id, title, href: '/' + type + '/' + slug,
            art: art && /^\/uploads\/(?:movies|tv)\//.test(art.pathname) ? art.href : '' }];
    });
}

function tvDiscoverSelect(groups, scores, seed, shown = []) {
    const queues = groups.map((group, index) => tvDiscoverShuffle(group.flatMap(item => {
        const score = scores[item.id];
        return Number.isFinite(score) && score > tvDiscoverMinimumRating && score <= 10 ? [{ ...item, score }] : [];
    }), seed + ':country:' + index));
    if (tvDiscoverRank(seed + ':start') % 2) queues.reverse();
    const seen = new Set(shown.map(item => item.id));
    const paths = new Set(shown.map(item => item.href));
    const items = [];
    while (queues.some(queue => queue.length)) {
        for (const queue of queues) {
            let item = queue.shift();
            while (item && (seen.has(item.id) || paths.has(item.href))) item = queue.shift();
            if (!item) continue;
            seen.add(item.id);
            paths.add(item.href);
            items.push(item);
        }
    }
    return items;
}

async function tvDiscoverLoadBatch({ year, pages, seed, loadCountry, lookupRatings, signal, shown }) {
    const batch = [...pages];
    const replies = await Promise.allSettled(batch.map(([country, page]) => loadCountry(year, country, page)));
    if (signal.aborted || replies.every(result => result.status === 'rejected')) return;
    const nextPages = new Map(pages);
    const groups = replies.map((result, index) => {
        const [country, page] = batch[index];
        if (result.status === 'rejected') {
            nextPages.delete(country);
            return [];
        }
        if (result.value.hasMore) nextPages.set(country, page + 1);
        else nextPages.delete(country);
        return result.value.items;
    });
    const ids = [...new Set(groups.flat().map(item => item.id))];
    const scores = ids.length ? await lookupRatings(ids) : {};
    if (signal.aborted || !scores) return;
    return { items: tvDiscoverSelect(groups, scores, seed, shown), pages: nextPages };
}

async function tvDiscoverFindShelf({ rotation, loadCountry, lookupRatings, signal }) {
    const tried = [];
    for (const year of rotation.years) {
        if (signal.aborted) return;
        const pages = new Map(tvDiscoverCountries.map(country => [country, 1]));
        const batch = await tvDiscoverLoadBatch({ year, pages, seed: rotation.seed + ':' + year, loadCountry, lookupRatings, signal });
        if (!batch) break;
        tried.push(year);
        if (batch.items.length) {
            if (batch.items.length > 1 && year === rotation.previousYear && batch.items[0].id === rotation.previousLead) {
                batch.items.push(batch.items.shift());
            }
            return { year, ...batch, tried };
        }
    }
    if (tried.length && !signal.aborted) return { tried };
}

function mountTvDiscover(main, { type, create, safeSiteUrl, showScoreBadge, isCam, signal, bridge, resume, onReady }) {
    const fullRotation = tvDiscoverRotation(new Date(), type, tvDiscoverReadRotation(type), resume);
    const catalogRequests = new AbortController();
    const catalogSignal = AbortSignal.any([signal, catalogRequests.signal]);
    const section = create('section', 'discover');
    const header = create('div', 'discover-heading');
    const heading = create('h2', 'section-title', 'Discover');
    const count = create('span', 'discover-count');
    const grid = create('div', 'discover-grid');
    section.setAttribute('aria-label', 'Discover');
    section.setAttribute('aria-busy', 'true');
    grid.dataset.ridoTvRow = 'grid';
    grid.setAttribute('aria-hidden', 'true');
    for (let i = 0; i < tvDiscoverPlaceholderCount; i++) grid.append(create('div', 'discover-placeholder'));
    header.append(heading, count);
    section.append(header, grid);
    main.prepend(section);
    let requestId = 0;
    const seenPages = new Map();
    const shown = [];

    async function loadCountry(year, country, page) {
        const url = new URL('/api/discover/filter', location.origin);
        url.search = new URLSearchParams({
            type, genres: '', years: String(year), min_rating: '0', country, network: '', page: String(page), lang: 'en'
        });
        const requestSignal = AbortSignal.any([catalogSignal, AbortSignal.timeout(tvDiscoverRequestTimeoutMs)]);
        const response = await fetch(url, { signal: requestSignal, redirect: 'error' });
        if (response.status === 429 || response.headers?.get('cf-mitigated') === 'challenge') {
            catalogRequests.abort();
        }
        if (!response.ok) throw new Error('Discover catalog is unavailable');
        const body = await response.text();
        if (body.length > tvDiscoverResponseLimit) throw new Error('Discover catalog is too large');
        const result = JSON.parse(body);
        if (result.success !== true || result.page !== page || !Array.isArray(result.data)) throw new Error('Invalid Discover catalog');
        const items = tvDiscoverCandidates(result.data, type, year, fullRotation.date, isCam, safeSiteUrl);
        if (result.data.length !== tvDiscoverPageSize) return { items, hasMore: false };
        const key = year + ':' + country;
        const signatures = seenPages.get(key) || new Set();
        const signature = result.data.map(item => item?.slug || item?.imdb_id || '').join('|');
        if (signatures.has(signature)) return { items: [], hasMore: false };
        signatures.add(signature);
        seenPages.set(key, signatures);
        return { items, hasMore: true };
    }

    function lookupRatings(titles) {
        const id = ++requestId;
        const replySignal = AbortSignal.any([catalogSignal, AbortSignal.timeout(tvDiscoverRatingsTimeoutMs)]);
        return new Promise(resolve => {
            function finish(result) {
                replySignal.removeEventListener('abort', onAbort);
                if (bridge.onmessage === onReply) bridge.onmessage = null;
                resolve(result);
            }
            function onAbort() {
                finish(null);
            }
            function onReply(event) {
                try {
                    const response = JSON.parse(event.data);
                    if (response?.id === id) finish(response.ratings);
                } catch { /* Unrelated replies do not settle this request. */ }
            }
            if (replySignal.aborted) return resolve(null);
            replySignal.addEventListener('abort', onAbort, { once: true });
            bridge.onmessage = onReply;
            try { bridge.postMessage(JSON.stringify({ id, titles })); }
            catch { finish(null); }
        });
    }

    function makeCard(item) {
        const link = create('a', 'discover-card');
        link.classList.add('rido-tv-feature-card');
        link.href = item.href;
        const image = create('img', 'art');
        image.alt = '';
        image.width = 185;
        image.height = 278;
        image.loading = 'lazy';
        image.decoding = 'async';
        if (item.art) {
            image.addEventListener('error', function showFallbackArtwork() {
                image.src = '/images/placeholder-poster.jpg';
            }, { once: true, signal });
        }
        image.src = item.art || '/images/placeholder-poster.jpg';
        link.append(image, create('span', 'feature-title', item.title));
        showScoreBadge(link, item.score);
        return link;
    }

    function appendCards(items) {
        const next = items.slice(0, tvDiscoverMaxTitles - shown.length);
        if (!next.length) return;
        grid.append(...next.map(makeCard));
        shown.push(...next);
        count.textContent = shown.length === 1 ? '1 title' : shown.length + ' titles';
        onReady(grid);
    }

    function installPaging({ year, pages }) {
        if (!pages.size || shown.length >= tvDiscoverMaxTitles) return;
        const events = { signal: catalogSignal };
        const dialogs = '.rido-tv-player-dialog[open], .rido-tv-search-dialog[open]';
        let frame;
        let loading = false;
        let browsed = grid.contains(document.activeElement);

        function canLoad() {
            if (catalogSignal.aborted || !section.isConnected || !pages.size ||
                shown.length >= tvDiscoverMaxTitles || document.hidden || document.querySelector(dialogs)) return false;
            const { bottom } = grid.getBoundingClientRect();
            return bottom >= 0 && bottom < innerHeight + tvDiscoverPageAheadPx;
        }

        async function loadNearby() {
            frame = undefined;
            if (!canLoad() || loading) return;
            loading = true;
            let emptyPages = 0;
            try {
                while (canLoad() && emptyPages < tvDiscoverEmptyPageLimit) {
                    const batch = await tvDiscoverLoadBatch({
                        year, pages, seed: fullRotation.seed + ':' + year, shown, loadCountry, lookupRatings, signal: catalogSignal
                    });
                    if (catalogSignal.aborted || !section.isConnected) return;
                    if (!batch) {
                        pages.clear();
                        return;
                    }
                    pages = batch.pages;
                    appendCards(batch.items);
                    emptyPages = batch.items.length ? 0 : emptyPages + 1;
                }
            } finally {
                loading = false;
            }
        }

        function schedule() {
            if (browsed && frame === undefined && !catalogSignal.aborted && !loading && pages.size &&
                shown.length < tvDiscoverMaxTitles) frame = requestAnimationFrame(loadNearby);
        }

        function onBrowse() {
            browsed = true;
            schedule();
        }

        grid.addEventListener('focusin', onBrowse, events);
        window.addEventListener('scroll', onBrowse, { ...events, passive: true });
        document.addEventListener('visibilitychange', schedule, events);
        document.addEventListener('close', schedule, { ...events, capture: true });
        catalogSignal.addEventListener('abort', function stopPaging() {
            if (frame !== undefined) cancelAnimationFrame(frame);
        }, { once: true });
        schedule();
    }

    async function load() {
        try {
            const shelf = await tvDiscoverFindShelf({ rotation: fullRotation, loadCountry, lookupRatings, signal: catalogSignal });
            if (catalogSignal.aborted || !section.isConnected) return;
            tvDiscoverSaveRotation(type, fullRotation, shelf);
            if (!shelf?.items?.length) return;
            const label = shelf.year === tvDiscoverOlderYears ? 'Pre-' + tvDiscoverFirstYear : shelf.year;
            heading.textContent = 'Discover · ' + label;
            section.setAttribute('aria-label', 'Discover ' + label);
            grid.replaceChildren();
            grid.removeAttribute('aria-hidden');
            section.removeAttribute('aria-busy');
            appendCards(shelf.items);
            installPaging(shelf);
        } catch { /* The current catalog remains usable while Discover is unavailable. */ }
        finally {
            section.removeAttribute('aria-busy');
            if (grid.hasAttribute('aria-hidden')) section.remove();
        }
    }

    const timer = setTimeout(load, tvDiscoverStartDelayMs);
    catalogSignal.addEventListener('abort', function cancelDiscoverStart() {
        clearTimeout(timer);
    }, { once: true });
}
