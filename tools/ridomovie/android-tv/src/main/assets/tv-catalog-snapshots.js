const tvSavedCatalogQuery = '?rido-saved=1';
const tvSavedCatalogPath = '/channels';
const tvCatalogSnapshotStorage = 'rido_tv_catalog_snapshot_v1:';

function isTvSavedCatalogUrl(url) {
    return url.origin === 'https://ridomovie.to' && url.pathname === tvSavedCatalogPath &&
        url.search === tvSavedCatalogQuery && !url.hash;
}

function clearRetiredTvCatalogCaches() {
    try {
        localStorage.removeItem(tvCatalogSnapshotStorage + 'movies');
        localStorage.removeItem(tvCatalogSnapshotStorage + 'series');
    } catch { /* Browsing is available without local storage. */ }
    try {
        sessionStorage.removeItem('rido_tv_featured_movies_v1');
        sessionStorage.removeItem(tvCatalogSnapshotStorage + 'attempt:movies');
        sessionStorage.removeItem(tvCatalogSnapshotStorage + 'attempt:series');
    } catch { /* Browsing is available without session storage. */ }
}

function retiredTvSavedCatalogPath(url) {
    if (url.origin === 'https://ridomovie.to' && url.search === tvSavedCatalogQuery && !url.hash &&
        (url.pathname === '/movies-rd1' || url.pathname === '/tv-series-rd1')) return url.pathname;
    return '';
}

function createTvCatalogSnapshots({ safeSiteUrl, create, events }) {
    const storageKey = tvCatalogSnapshotStorage + 'channels';
    const continuationKey = 'rido_tv_catalog_continuation';
    const refreshIntervalMs = 60 * 60 * 1000;
    const retryIntervalMs = 5 * 60 * 1000;
    const requestTimeoutMs = 10_000;
    const maxPageLength = 1_000_000;
    const maxCacheLength = 220_000;
    const maxItems = 80;
    let cachedSnapshot;
    const titleLink = 'a[href^="/channels/"]';
    const channelPath = /^\/channels\/[a-z0-9-]+\/?$/i;

    function text(value, limit = 140) {
        return typeof value === 'string' ? value.trim().slice(0, limit) : '';
    }

    function artworkUrl(value) {
        const url = typeof value === 'string' && value ? safeSiteUrl(value) : null;
        return url && url.href.length <= 700 && /^\/(?:uploads|images|assets)\//.test(url.pathname) ? url.href : '';
    }

    function itemFromData(item) {
        if (!item || typeof item.href !== 'string') return null;
        const link = safeSiteUrl(item.href);
        const title = text(item.title);
        if (!link || link.href.length > 500 || !title) return null;
        if (!channelPath.test(link.pathname)) return null;
        const sources = [...new Set([artworkUrl(item.art), artworkUrl(item.alternateArt)].filter(Boolean))];
        return { href: link.pathname, title, art: sources[0] || '', alternateArt: sources[1] || '' };
    }

    function itemFromCard(card) {
        const link = card.matches('a[href]') ? card : card.querySelector(titleLink);
        const image = card.querySelector('img');
        const declaredArt = artworkUrl(image?.getAttribute('data-src'));
        const sourceArt = artworkUrl(image?.getAttribute('src'));
        const decodedArt = image?.complete && image.naturalWidth > 0 ? artworkUrl(image.currentSrc) : '';
        const art = decodedArt && new URL(decodedArt).pathname.startsWith('/uploads/')
            ? decodedArt : declaredArt || decodedArt || sourceArt;
        return itemFromData({
            href: link?.getAttribute('href'),
            title: card.querySelector('.channel-name, .channel-title')?.textContent || image?.getAttribute('alt') || link?.textContent,
            art,
            alternateArt: [declaredArt, decodedArt, sourceArt].find(source => source && source !== art)
        });
    }

    function uniqueItems(items) {
        const byPath = new Map();
        for (const item of items) if (item && !byPath.has(item.href)) byPath.set(item.href, item);
        return [...byPath.values()].slice(0, maxItems);
    }

    function itemsFromPage(page) {
        return uniqueItems([...page.querySelectorAll('.channel-card')].slice(0, maxItems).map(itemFromCard));
    }

    function keepAvailableArtwork(items, previous = []) {
        const priorItems = new Map(previous.map(item => [item.href, item]));
        return items.map(item => {
            const old = priorItems.get(item.href);
            if (!old) return item;
            const art = item.art || old.art;
            const alternateArt = [item.alternateArt, old.art, old.alternateArt].find(source => source && source !== art) || '';
            return { ...item, art, alternateArt };
        });
    }

    function read(path) {
        if (path !== tvSavedCatalogPath) return null;
        if (cachedSnapshot !== undefined) return cachedSnapshot;
        cachedSnapshot = null;
        try {
            const raw = localStorage.getItem(storageKey);
            const data = raw && raw.length <= maxCacheLength && JSON.parse(raw);
            if (Number.isSafeInteger(data?.savedAt) && data.savedAt > 0 && data.savedAt <= Date.now() && Array.isArray(data.sections)) {
                const stored = data.sections.find(row => row?.kind === 'channels')?.items;
                const items = Array.isArray(stored) ? uniqueItems(stored.slice(0, maxItems).map(itemFromData)) : [];
                if (items.length) cachedSnapshot = { savedAt: data.savedAt, items };
            }
        } catch { /* The live page is still available if storage is unavailable. */ }
        return cachedSnapshot;
    }

    function save(items, previous) {
        if (!items.length) return;
        const snapshot = { savedAt: Date.now(), items: keepAvailableArtwork(items, previous) };
        try {
            const encoded = JSON.stringify({ savedAt: snapshot.savedAt, sections: [{ kind: 'channels', items: snapshot.items }] });
            if (encoded.length > maxCacheLength) return;
            localStorage.setItem(storageKey, encoded);
            cachedSnapshot = snapshot;
        } catch { /* Leave the last successfully saved catalog in place. */ }
    }

    function rememberLive(page, path) {
        if (path !== tvSavedCatalogPath || events.signal.aborted) return;
        save(itemsFromPage(page), read(path)?.items);
    }

    function destination(path) {
        const url = new URL(path, location.origin);
        if (url.origin === 'https://ridomovie.to' && read(path)) url.search = tvSavedCatalogQuery;
        return url.href;
    }

    function makeCard(item) {
        const card = create('a', 'saved-catalog-card');
        card.href = item.href;
        card.classList.add('channel-card');
        const image = create('img', 'art');
        image.alt = '';
        image.loading = 'lazy';
        image.decoding = 'async';
        setArtwork(image, item);
        card.append(image, create('span', 'saved-channel-name', item.title));
        return card;
    }

    function setArtwork(image, { art, alternateArt }) {
        if (!art) {
            image.hidden = true;
            return;
        }
        let retried = false;
        image.addEventListener('load', function showLoadedArtwork() {
            delete image.dataset.ridoTvArtworkUnavailable;
        }, events);
        image.addEventListener('error', function handleArtworkError() {
            image.dataset.ridoTvArtworkUnavailable = '';
            if (!retried && alternateArt && image.src !== alternateArt) {
                retried = true;
                image.src = alternateArt;
            }
        }, events);
        image.src = art;
    }

    function render(main, snapshot) {
        const section = create('section', 'saved-catalog-section');
        const grid = create('div', 'saved-catalog-grid');
        grid.dataset.ridoTvRow = 'grid';
        grid.append(...snapshot.items.map(makeCard));
        section.append(create('h2', 'section-title', 'Channels'), grid);
        main.append(section);
        if (snapshot.items.length === maxItems) {
            const more = create('a', 'saved-catalog-more', 'More channels');
            more.href = tvSavedCatalogPath;
            more.addEventListener('click', function rememberContinuation() {
                const last = [...main.querySelectorAll('.rido-tv-saved-catalog-card')].findLast(card =>
                    card.closest('[data-rido-tv-row="grid"]') && card.getClientRects().length);
                if (!last) return;
                try { sessionStorage.setItem(continuationKey, JSON.stringify({ path: tvSavedCatalogPath, href: last.getAttribute('href') })); }
                catch { /* The live catalog opens even without focus history. */ }
            }, events);
            main.append(more);
        }
    }

    function restoreContinuation(main, path) {
        if (path !== tvSavedCatalogPath) return false;
        try {
            const state = JSON.parse(sessionStorage.getItem(continuationKey));
            if (state?.path !== path) return false;
            sessionStorage.removeItem(continuationKey);
            const target = [...main.querySelectorAll(titleLink)].find(link =>
                link.getAttribute('href') === state.href && link.getClientRects().length);
            if (!target) return false;
            target.focus({ preventScroll: true });
            target.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
            return true;
        } catch { return false; }
    }

    async function fetchPage(path) {
        const signal = AbortSignal.any([events.signal, AbortSignal.timeout(requestTimeoutMs)]);
        const response = await fetch(path, { signal, redirect: 'error', cache: 'no-cache', headers: { Accept: 'text/html' } });
        if (!response.ok || response.headers.get('cf-mitigated') === 'challenge' ||
            !response.headers.get('content-type')?.includes('text/html') || Number(response.headers.get('content-length')) > maxPageLength) return null;
        const html = await response.text();
        if (html.length > maxPageLength || signal.aborted) return null;
        return new DOMParser().parseFromString(html, 'text/html');
    }

    async function refresh(snapshot) {
        if (Date.now() - snapshot.savedAt < refreshIntervalMs || events.signal.aborted) return;
        try {
            const attemptKey = tvCatalogSnapshotStorage + 'attempt:channels';
            const now = Date.now();
            try {
                const previousAttempt = Number(sessionStorage.getItem(attemptKey));
                if (previousAttempt > 0 && previousAttempt <= now && now - previousAttempt < retryIntervalMs) return;
                sessionStorage.setItem(attemptKey, String(now));
            } catch { /* Refresh still works when session storage is disabled. */ }
            const page = await fetchPage(tvSavedCatalogPath);
            if (!page || events.signal.aborted) return;
            save(itemsFromPage(page), snapshot.items);
        } catch { /* Keep the saved list when the site is unreachable. */ }
    }

    return { read, destination, rememberLive, render, refresh, restoreContinuation };
}
