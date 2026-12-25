const tvDiscoverCountries = new Map([
    ['229', 'USA'], ['118', 'South Korea'], ['47', 'China'], ['76', 'UK'], ['110', 'Japan']
]);
const tvDiscoverCountryLabels = new Set(tvDiscoverCountries.values());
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
const tvDiscoverResponseLimit = 128_000;
const tvDiscoverImdbId = /^tt\d{7,9}$/;
const tvDiscoverTitlePath = /^\/(?:movie|tv)\/[a-z0-9][a-z0-9-]{0,159}$/i;
const tvDiscoverRotationStorage = 'rido_tv_discover_rotation_v1:';
const tvDiscoverShelfStorage = 'rido_tv_discover_shelf_v1:';
const tvDiscoverRefreshMs = 60 * 60 * 1000;
const tvDiscoverCacheLimit = 128_000;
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
    const lastYear = Math.max(tvDiscoverLastKnownYear, now.getFullYear());
    const supported = Array.from({ length: lastYear - tvDiscoverFirstYear + 1 }, (_, i) => tvDiscoverFirstYear + i);
    supported.push(tvDiscoverOlderYears);
    const previousYear = supported.includes(previous?.year) ? previous.year : undefined;
    const previousSeed = typeof previous?.seed === 'string' && previous.seed.startsWith(type + ':') &&
        /^\w+:\d{1,10}$/.test(previous.seed) ? previous.seed : undefined;
    const previousLead = typeof previous?.lead === 'string' &&
        (tvDiscoverImdbId.test(previous.lead) || tvDiscoverTitlePath.test(previous.lead)) ? previous.lead : undefined;
    const seed = type + ':' + Math.floor(random() * tvDiscoverRandomRange);
    const stored = Array.isArray(previous?.remaining) ? previous.remaining.slice(0, supported.length) : [];
    const remaining = [...new Set(stored.filter(year => supported.includes(year) && year !== previousYear))];
    if (resume && previousYear !== undefined && previousSeed) {
        return { seed: previousSeed, years: [previousYear], remaining, previousYear, previousSeed, previousLead };
    }
    if (remaining.length < tvDiscoverYearAttempts) {
        const nextCycle = supported.filter(year => year !== previousYear && !remaining.includes(year));
        remaining.push(...tvDiscoverShuffle(nextCycle, seed + ':years'));
    }
    const years = remaining.slice(0, tvDiscoverYearAttempts);
    if (previousYear !== undefined) years.push(previousYear);
    return { seed, years, remaining, previousYear, previousSeed, previousLead };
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

function tvDiscoverArtwork(value, safeSiteUrl) {
    const art = typeof value === 'string' && value && value.length < 600 ? safeSiteUrl(value) : null;
    return art && /^\/uploads\/(?:movies|tv)\//.test(art.pathname) ? art.href : '';
}

function tvDiscoverReadShelf(type, safeSiteUrl, now) {
    try {
        const raw = localStorage.getItem(tvDiscoverShelfStorage + type);
        if (!raw || raw.length > tvDiscoverCacheLimit) return;
        const record = JSON.parse(raw);
        const { checkedAt, shelf } = record;
        if (!Number.isSafeInteger(checkedAt) || checkedAt <= 0 || checkedAt > now) return;
        if (!shelf) return { checkedAt };
        const { year, seed } = shelf;
        if ((year !== tvDiscoverOlderYears && (!Number.isInteger(year) || year < tvDiscoverFirstYear ||
            year > Math.max(tvDiscoverLastKnownYear, new Date(now).getFullYear()))) ||
            typeof seed !== 'string' || !/^\w+:\d{1,10}$/.test(seed) || !seed.startsWith(type + ':') ||
            !Array.isArray(shelf.items) || !Array.isArray(shelf.pages)) return;
        const paths = new Set();
        const items = shelf.items.slice(0, tvDiscoverMaxTitles).flatMap(item => {
            if (typeof item?.href !== 'string' || !tvDiscoverTitlePath.test(item.href) ||
                !item.href.startsWith('/' + type + '/') || paths.has(item.href) ||
                typeof item.title !== 'string' || !item.title.trim() ||
                !tvValidRating(item.score) || item.score <= tvDiscoverMinimumRating) return [];
            paths.add(item.href);
            const id = typeof item.id === 'string' && tvDiscoverImdbId.test(item.id) ? item.id : item.href;
            const countries = Array.isArray(item.countries) ?
                [...new Set(item.countries.slice(0, tvDiscoverCountries.size))].filter(country => tvDiscoverCountryLabels.has(country)) : [];
            return [{ href: item.href, id, title: item.title.trim().slice(0, 150), score: item.score, countries,
                art: tvDiscoverArtwork(item.art, safeSiteUrl) }];
        });
        const pages = new Map(shelf.pages.slice(0, tvDiscoverCountries.size).filter(entry =>
            Array.isArray(entry) && tvDiscoverCountries.has(entry[0]) && Number.isSafeInteger(entry[1]) && entry[1] > 1));
        return { checkedAt, shelf: { year, seed, items, pages } };
    } catch { /* Discover can still load with empty or unavailable storage. */ }
}

function tvDiscoverSaveShelf(type, checkedAt, shelf) {
    try {
        const snapshot = shelf && { year: shelf.year, seed: shelf.seed, items: shelf.items, pages: [...shelf.pages] };
        const payload = JSON.stringify({ checkedAt, shelf: snapshot });
        if (payload.length <= tvDiscoverCacheLimit) localStorage.setItem(tvDiscoverShelfStorage + type, payload);
    } catch { /* Keep the current shelf available if storage cannot be written. */ }
}

function tvDiscoverCandidates(data, type, year, today, isCam, safeSiteUrl) {
    const items = Array.isArray(data) ? data : [];
    return items.slice(0, tvDiscoverPageSize).flatMap(item => {
        if (item?.type !== type || item.status !== 'published' || isCam(item.quality)
            || typeof item.release_date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(item.release_date)
            || item.release_date > today) return [];
        const releaseYear = Number(item.release_date.slice(0, 4));
        if (year === tvDiscoverOlderYears ? releaseYear >= tvDiscoverFirstYear : releaseYear !== year) return [];
        const slug = item.slug || item.slug_en;
        const title = typeof item.title === 'string' ? item.title.trim().slice(0, 150) : '';
        if (!title || typeof slug !== 'string' || !/^[a-z0-9][a-z0-9-]{0,159}$/i.test(slug)) return [];
        const href = '/' + type + '/' + slug;
        const imdbId = typeof item.imdb_id === 'string' && tvDiscoverImdbId.test(item.imdb_id) &&
            Number(item.imdb_id.slice(2)) <= 134217727 ? item.imdb_id : undefined;
        const ridoScore = tvRidoRating(item.vote_average);
        if (!imdbId && ridoScore === undefined) return [];
        return [{ id: imdbId || href, title, href, ridoScore, art: tvDiscoverArtwork(item.poster_path, safeSiteUrl) }];
    });
}

function tvDiscoverSelect(groups, scores, seed, shown = []) {
    const countriesByTitle = new Map();
    const queues = groups.map((group, index) => tvDiscoverShuffle(group.flatMap(item => {
        const verified = scores?.[item.id];
        const imdbScore = tvValidRating(verified) ? verified : item.imdbScore;
        const score = imdbScore ?? item.ridoScore;
        if (!tvValidRating(score) || score <= tvDiscoverMinimumRating) return [];
        if (item.country) {
            const countries = countriesByTitle.get(item.id) || new Set();
            countries.add(item.country);
            countriesByTitle.set(item.id, countries);
        }
        return [{ ...item, score, imdbScore }];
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
            items.push({ ...item, countries: [...(countriesByTitle.get(item.id) || [])] });
        }
    }
    return items;
}

async function tvDiscoverLoadBatch({ year, pages, seed, loadCountry, lookupRatings, signal, shown, isUnwatched = () => true }) {
    const batch = [...pages];
    const replies = await Promise.allSettled(batch.map(([country, page]) => loadCountry(year, country, page, signal)));
    if (signal.aborted || replies.every(result => result.status === 'rejected')) return;
    const nextPages = new Map(pages);
    let skippedWatched = false;
    const groups = replies.map((result, index) => {
        const [country, page] = batch[index];
        if (result.status === 'rejected') {
            nextPages.delete(country);
            return [];
        }
        if (result.value.hasMore) nextPages.set(country, page + 1);
        else nextPages.delete(country);
        const unwatched = result.value.items.filter(isUnwatched);
        skippedWatched ||= unwatched.length < result.value.items.length;
        return unwatched.map(item => ({ ...item, country: tvDiscoverCountries.get(country) }));
    });
    const ids = [...new Set(groups.flat().filter(item => item.imdbScore === undefined && tvDiscoverImdbId.test(item.id))
        .map(item => item.id))];
    const scores = ids.length ? await lookupRatings(ids, signal) : undefined;
    if (signal.aborted) return;
    return { items: tvDiscoverSelect(groups.map(group => group.filter(isUnwatched)), scores, seed, shown),
        pages: nextPages, skippedWatched };
}

async function tvDiscoverFindShelf({ rotation, loadCountry, lookupRatings, signal, isUnwatched }) {
    const tried = [];
    for (const year of rotation.years) {
        if (signal.aborted) return;
        const pages = new Map([...tvDiscoverCountries.keys()].map(country => [country, 1]));
        const load = pages => tvDiscoverLoadBatch({ year, pages, seed: rotation.seed + ':' + year,
            loadCountry, lookupRatings, signal, isUnwatched });
        let batch = await load(pages);
        // A page of watched titles can still have fresh recommendations on the next page.
        for (let i = 1; i < tvDiscoverEmptyPageLimit && batch?.skippedWatched && !batch.items.length && batch.pages.size; i++) {
            batch = await load(batch.pages);
        }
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

function mountTvDiscover(main, { type, create, safeSiteUrl, showScoreBadge, isCam, signal, lookupImdb, verifiedScore, resume, onReady }) {
    const cached = tvDiscoverReadShelf(type, safeSiteUrl, Date.now());
    const catalogRequests = new AbortController();
    const catalogSignal = AbortSignal.any([signal, catalogRequests.signal]);
    const section = create('section', 'discover');
    const header = create('div', 'discover-heading');
    const heading = create('h2', 'section-title', 'Discover');
    const count = create('span', 'discover-count');
    const refreshButton = create('button', 'discover-refresh');
    const refreshIcon = create('span', 'discover-refresh-icon', '↻');
    const grid = create('div', 'discover-grid');
    refreshButton.type = 'button';
    refreshButton.setAttribute('aria-label', 'Discover a different year');
    refreshIcon.setAttribute('aria-hidden', 'true');
    refreshButton.append(refreshIcon);
    count.setAttribute('role', 'status');
    section.setAttribute('aria-label', 'Discover');
    section.setAttribute('aria-busy', 'true');
    grid.dataset.ridoTvRow = 'grid';
    grid.setAttribute('aria-hidden', 'true');
    for (let i = 0; i < tvDiscoverPlaceholderCount; i++) grid.append(create('div', 'discover-placeholder'));
    header.append(heading, count, refreshButton);
    section.append(header, grid);
    main.prepend(section);
    const seenPages = new Map();
    const shown = [];
    const dialogs = '.rido-tv-player-dialog[open], .rido-tv-search-dialog[open]';
    let watched = tvWatchedTitles.snapshot();
    let reconcileFrame;
    let currentShelf;
    let refreshing = false;
    let stopPaging;
    let pauseCurrentPaging;

    function isUnwatched(item) {
        return !tvWatchedTitles.has(watched, item.href);
    }

    async function loadCountry(year, country, page, signal) {
        const url = new URL('/api/discover/filter', location.origin);
        url.search = new URLSearchParams({
            type, genres: '', years: String(year), min_rating: '0', country, network: '', page: String(page), lang: 'en'
        });
        const requestSignal = AbortSignal.any([signal, AbortSignal.timeout(tvDiscoverRequestTimeoutMs)]);
        const response = await fetch(url, { signal: requestSignal, redirect: 'error' });
        if (response.status === 429 || response.headers?.get('cf-mitigated') === 'challenge') {
            catalogRequests.abort();
        }
        if (!response.ok) throw new Error('Discover catalog is unavailable');
        const body = await response.text();
        if (body.length > tvDiscoverResponseLimit) throw new Error('Discover catalog is too large');
        const result = JSON.parse(body);
        if (result.success !== true || result.page !== page || !Array.isArray(result.data)) throw new Error('Invalid Discover catalog');
        const today = new Date();
        const releaseDay = new Date(Date.UTC(today.getFullYear(), today.getMonth(), today.getDate())).toISOString().slice(0, 10);
        const items = tvDiscoverCandidates(result.data, type, year, releaseDay, isCam, safeSiteUrl)
            .map(item => ({ ...item, imdbScore: verifiedScore?.(item.href) }));
        if (result.data.length !== tvDiscoverPageSize) return { items, hasMore: false };
        const key = year + ':' + country;
        const signatures = seenPages.get(key) || new Map();
        const signature = result.data.map(item => item?.slug || item?.imdb_id || '').join('|');
        const earlierPage = signatures.get(signature);
        if (earlierPage !== undefined && earlierPage !== page) return { items: [], hasMore: false };
        signatures.set(signature, page);
        seenPages.set(key, signatures);
        return { items, hasMore: true };
    }

    function lookupRatings(titles, signal) {
        return lookupImdb?.(titles, signal);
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
        const caption = create('span', 'feature-title');
        caption.append(create('span', 'discover-name', item.title));
        if (item.countries.length) caption.append(create('span', 'discover-country', item.countries.join(' · ')));
        link.append(image, caption);
        showScoreBadge(link, item.score);
        return link;
    }

    function appendCards(items, fromCache = false) {
        const next = items.filter(isUnwatched).slice(0, tvDiscoverMaxTitles - shown.length);
        if (!next.length) return;
        const cards = next.map(item => ({ ...item, card: makeCard(item) }));
        grid.append(...cards.map(item => item.card));
        shown.push(...cards);
        updateCount();
        onReady(grid, next, fromCache);
    }

    function updateCount() {
        count.textContent = shown.length === 1 ? '1 title' : shown.length ? shown.length + ' titles' : 'No titles available';
    }

    function removeWatchedCards() {
        reconcileFrame = undefined;
        if (document.querySelector(dialogs)) return;
        const focused = document.activeElement;
        const index = shown.findIndex(item => item.card === focused);
        const restore = index >= 0 && !isUnwatched(shown[index]);
        for (let i = shown.length - 1; i >= 0; i--) {
            if (isUnwatched(shown[i])) continue;
            shown[i].card.remove();
            shown.splice(i, 1);
        }
        if (!grid.hasAttribute('aria-hidden')) updateCount();
        if (restore) {
            const replacement = shown[Math.min(index, shown.length - 1)]?.card ||
                document.querySelector('.rido-tv-rail [aria-current="page"]');
            replacement?.focus();
        }
    }

    function queueReconcile() {
        if (reconcileFrame === undefined && shown.some(item => !isUnwatched(item))) {
            reconcileFrame = requestAnimationFrame(removeWatchedCards);
        }
    }

    function onHistoryChange() {
        watched = tvWatchedTitles.snapshot();
        queueReconcile();
    }

    tvWatchedTitles.subscribe(onHistoryChange, signal);
    document.addEventListener('close', queueReconcile, { capture: true, signal });

    function installPaging(shelf, checkedAt, fromCache = false) {
        stopPaging?.();
        pauseCurrentPaging = undefined;
        if (!shelf.pages.size || catalogSignal.aborted) return;
        const paging = new AbortController();
        const pagingSignal = AbortSignal.any([catalogSignal, paging.signal]);
        const events = { signal: pagingSignal };
        stopPaging = () => paging.abort();
        const { year, seed } = shelf;
        let pages = shelf.pages;
        let frame;
        let pageRequest;
        let browsed = !fromCache && grid.contains(document.activeElement);

        function saveProgress() {
            const latest = tvDiscoverReadShelf(type, safeSiteUrl, Date.now());
            if (latest?.checkedAt !== checkedAt) return;
            const items = shown.map(({ card, ...item }) => item);
            currentShelf = { year, seed, items, pages };
            tvDiscoverSaveShelf(type, checkedAt, currentShelf);
        }

        function canLoad() {
            if (refreshing || pagingSignal.aborted || !section.isConnected || !pages.size ||
                shown.length >= tvDiscoverMaxTitles || document.hidden || document.querySelector(dialogs)) return false;
            const { bottom } = grid.getBoundingClientRect();
            return bottom >= 0 && bottom < innerHeight + tvDiscoverPageAheadPx;
        }

        async function loadNearby() {
            frame = undefined;
            if (!canLoad() || pageRequest) return;
            const request = pageRequest = new AbortController();
            const signal = AbortSignal.any([pagingSignal, request.signal]);
            let emptyPages = 0;
            try {
                while (canLoad() && emptyPages < tvDiscoverEmptyPageLimit) {
                    const batch = await tvDiscoverLoadBatch({
                        year, pages, seed: seed + ':' + year, shown, loadCountry, lookupRatings, signal,
                        isUnwatched
                    });
                    if (catalogRequests.signal.aborted) {
                        pages.clear();
                        saveProgress();
                    }
                    if (signal.aborted || !section.isConnected) return;
                    if (!batch) {
                        pages.clear();
                        saveProgress();
                        return;
                    }
                    pages = batch.pages;
                    appendCards(batch.items);
                    saveProgress();
                    emptyPages = batch.items.length ? 0 : emptyPages + 1;
                }
            } finally {
                pageRequest = undefined;
                if (request.signal.aborted && !document.querySelector(dialogs)) schedule();
            }
        }

        function schedule() {
            if (browsed && !refreshing && frame === undefined && !pagingSignal.aborted && !pageRequest && pages.size &&
                shown.length < tvDiscoverMaxTitles) frame = requestAnimationFrame(loadNearby);
        }

        function pausePaging() {
            if (frame !== undefined) cancelAnimationFrame(frame);
            frame = undefined;
            pageRequest?.abort();
        }

        function onBrowse() {
            browsed = true;
            schedule();
        }

        grid.addEventListener('focusin', onBrowse, events);
        window.addEventListener('scroll', fromCache ? schedule : onBrowse, { ...events, passive: true });
        window.addEventListener('rido-tv-playback-opening', pausePaging, events);
        document.addEventListener('visibilitychange', schedule, events);
        document.addEventListener('close', schedule, { ...events, capture: true });
        pagingSignal.addEventListener('abort', pausePaging, { once: true });
        pauseCurrentPaging = pausePaging;
        schedule();
    }

    function renderShelf(shelf, fromCache) {
        currentShelf = shelf;
        const label = shelf.year === tvDiscoverOlderYears ? 'Pre-' + tvDiscoverFirstYear : shelf.year;
        heading.textContent = 'Discover · ' + label;
        section.setAttribute('aria-label', 'Discover ' + label);
        grid.replaceChildren();
        shown.length = 0;
        grid.removeAttribute('aria-hidden');
        section.removeAttribute('aria-busy');
        appendCards(shelf.items, fromCache);
        updateCount();
    }

    async function refreshShelf(manual = false) {
        if (refreshing || signal.aborted || catalogSignal.aborted || document.querySelector(dialogs)) return;
        const checkedAt = Date.now();
        const previous = currentShelf;
        const rotation = tvDiscoverRotation(new Date(), type, tvDiscoverReadRotation(type), !manual && resume);
        if (manual && previous) rotation.years = rotation.years.filter(year => year !== previous.year);
        refreshing = true;
        pauseCurrentPaging?.();
        refreshButton.setAttribute('aria-busy', 'true');
        if (manual) count.textContent = 'Refreshing…';
        const refresh = new AbortController();
        function stopRefresh() { refresh.abort(); }
        function keepPrevious() {
            if (!signal.aborted && !refresh.signal.aborted && section.isConnected) {
                if (!manual || catalogSignal.aborted) {
                    tvDiscoverSaveShelf(type, checkedAt, previous && { ...previous, pages: new Map() });
                }
                count.textContent = manual && previous && !catalogSignal.aborted
                    ? 'No other year available' : 'Discover temporarily unavailable';
            }
        }
        let next;
        try {
            window.addEventListener('rido-tv-playback-opening', stopRefresh, { once: true, signal: refresh.signal });
            const refreshSignal = AbortSignal.any([catalogSignal, refresh.signal]);
            const shelf = await tvDiscoverFindShelf({ rotation, loadCountry, lookupRatings,
                signal: refreshSignal, isUnwatched });
            if (signal.aborted || refresh.signal.aborted || !section.isConnected) return;
            tvDiscoverSaveRotation(type, rotation, shelf);
            if (!shelf?.items?.length) {
                keepPrevious();
                return;
            }
            next = { ...shelf, seed: rotation.seed, items: shelf.items.slice(0, tvDiscoverMaxTitles) };
            tvDiscoverSaveShelf(type, checkedAt, next);
        } catch {
            keepPrevious();
        } finally {
            refreshing = false;
            refreshButton.removeAttribute('aria-busy');
            if (manual && refresh.signal.aborted) updateCount();
            stopRefresh();
            section.removeAttribute('aria-busy');
            if (grid.hasAttribute('aria-hidden')) {
                grid.replaceChildren();
                grid.removeAttribute('aria-hidden');
            }
        }
        const focusInGrid = grid.contains(document.activeElement);
        if (next && (manual || !focusInGrid) && !document.querySelector(dialogs)) {
            renderShelf(next, false);
            if (focusInGrid) (shown[0]?.card || refreshButton).focus({ preventScroll: true });
            installPaging(next, checkedAt);
        }
    }

    function load() {
        if (cached?.shelf) renderShelf(cached.shelf, true);
        if (document.querySelector(dialogs)) {
            document.addEventListener('close', load, { once: true, capture: true, signal });
            return;
        }
        if (!cached || Date.now() - cached.checkedAt >= tvDiscoverRefreshMs) return refreshShelf();
        section.removeAttribute('aria-busy');
        if (cached.shelf) installPaging(cached.shelf, cached.checkedAt, true);
        else {
            grid.replaceChildren();
            grid.removeAttribute('aria-hidden');
            updateCount();
        }
    }

    function onRefreshClick(event) {
        if (!event.isTrusted && !tvActivatedClick(event)) return;
        event.preventDefault();
        event.stopPropagation();
        if (catalogSignal.aborted) count.textContent = 'Discover temporarily unavailable';
        else void refreshShelf(true);
    }

    refreshButton.addEventListener('click', onRefreshClick, { signal });
    const timer = setTimeout(load, cached?.shelf ? 0 : tvDiscoverStartDelayMs);
    signal.addEventListener('abort', function cancelDiscoverStart() {
        clearTimeout(timer);
        if (reconcileFrame !== undefined) cancelAnimationFrame(reconcileFrame);
    }, { once: true });
}
