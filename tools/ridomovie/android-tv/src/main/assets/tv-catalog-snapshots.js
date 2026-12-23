const tvSavedCatalogQuery = '?rido-saved=1';
const tvCatalogSnapshotPaths = new Map([
    ['/movies-rd1', 'movies'], ['/tv-series-rd1', 'series'], ['/channels', 'channels']
]);

function isTvSavedCatalogUrl(url) {
    return url.origin === 'https://ridomovie.to' && tvCatalogSnapshotPaths.has(url.pathname) &&
        url.search === tvSavedCatalogQuery && !url.hash;
}

function createTvCatalogSnapshots({ safeSiteUrl, create, events }) {
    const storagePrefix = 'rido_tv_catalog_snapshot_v1:';
    const continuationKey = 'rido_tv_catalog_continuation';
    const refreshIntervalMs = 60 * 60 * 1000;
    const retryIntervalMs = 5 * 60 * 1000;
    const requestTimeoutMs = 10_000;
    const maxPageLength = 1_000_000;
    const maxCacheLength = 220_000;
    const maxItems = 80;
    const maxFeaturedItems = 9;
    const itemsByPath = new Map();
    const layout = {
        movies: ['featured', 'movies'],
        series: ['episodes', 'series', 'featured'],
        channels: ['channels']
    };
    const labels = {
        featured: 'Featured', movies: 'Latest Movies', series: 'Latest TV Series',
        episodes: 'Latest Episodes', channels: 'Channels'
    };
    const selectors = {
        featured: '.rido-tv-feature-card, .highlights-section .highlight-card',
        movies: '.catalog-grid .movie-card', series: '.movies-section .movie-card, #seriesGrid .movie-card',
        episodes: '.episodes-section .episode-card', channels: '.channel-card'
    };
    const titleLink = 'a[href^="/movie/"], a[href^="/tv/"], a[href^="/channels/"]';
    const titleName = '.rido-tv-feature-title, .highlight-title, .movie-title, .episode-series-title, .channel-name, .channel-title';
    const episodePath = /^\/tv\/[^/]+\/season-\d+(?:-rd\d+)?\/episode-\d+(?:-rd\d+)?\/?$/i;
    const channelPath = /^\/channels\/[a-z0-9-]+\/?$/i;

    function text(value, limit = 140) {
        return typeof value === 'string' ? value.trim().slice(0, limit) : '';
    }

    function artworkUrl(value) {
        const url = typeof value === 'string' && value ? safeSiteUrl(value) : null;
        return url && url.href.length <= 700 && /^\/(?:uploads|images|assets)\//.test(url.pathname) ? url.href : '';
    }

    function itemFromData(item, kind, route) {
        if (!item || typeof item.href !== 'string') return null;
        const link = safeSiteUrl(item.href);
        const title = text(item.title);
        if (!link || link.href.length > 500 || !title) return null;
        const path = link.pathname;
        const isTv = kind === 'series' || (kind === 'featured' && route === 'series');
        const valid = kind === 'channels' ? channelPath.test(path) : kind === 'episodes' ? episodePath.test(path)
            : isTv ? /^\/tv\/[^/]+\/?$/.test(path) : /^\/movie\/[^/]+\/?$/.test(path);
        if (!valid) return null;
        const sources = [...new Set([artworkUrl(item.art), artworkUrl(item.alternateArt)].filter(Boolean))];
        return { href: path, title, art: sources[0] || '', alternateArt: sources[1] || '',
            rating: text(item.rating, 16), quality: text(item.quality, 20),
            detail: text(item.detail, 70), date: text(item.date, 34) };
    }

    function itemFromCard(card, kind, route) {
        const link = card.matches('a[href]') ? card : card.querySelector(titleLink);
        const image = card.querySelector('img');
        const declaredArt = artworkUrl(image?.getAttribute('data-rido-tv-home-art') || image?.getAttribute('data-src'));
        const sourceArt = artworkUrl(image?.getAttribute('src'));
        const decodedArt = image?.complete && image.naturalWidth > 0 ? artworkUrl(image.currentSrc) : '';
        const art = decodedArt && new URL(decodedArt).pathname.startsWith('/uploads/')
            ? decodedArt : declaredArt || decodedArt || sourceArt;
        return itemFromData({
            href: link?.getAttribute('href'),
            title: card.querySelector(titleName)?.textContent || image?.getAttribute('alt') || link?.textContent,
            art,
            alternateArt: [declaredArt, decodedArt, sourceArt].find(source => source && source !== art),
            rating: card.dataset.ridoTvRating || card.querySelector('.badge-rating, .highlight-rating')?.textContent,
            quality: card.querySelector('.badge-quality')?.textContent,
            detail: card.querySelector('.episode-season-episode, .episode-number, .episode-name')?.textContent,
            date: card.querySelector('.episode-date-badge')?.textContent
        }, kind, route);
    }

    function uniqueItems(items) {
        const byPath = new Map();
        for (const item of items) if (item && !byPath.has(item.href)) byPath.set(item.href, item);
        return [...byPath.values()].slice(0, maxItems);
    }

    function sectionsFromPage(page, route) {
        return layout[route].map(kind => {
            const featuredCards = kind === 'featured' ? page.querySelectorAll('.rido-tv-feature-card') : [];
            const cards = [...(featuredCards.length ? featuredCards : page.querySelectorAll(selectors[kind]))].slice(0, maxItems);
            const items = uniqueItems(cards.map(card => itemFromCard(card, kind, route)));
            if (kind !== 'featured') return { kind, items };
            const skip = route === 'movies' && !featuredCards.length ? 1 : 0;
            return { kind, items: items.slice(skip, skip + maxFeaturedItems) };
        });
    }

    function keepAvailableSections(sections, previous = []) {
        return sections.map(row => {
            const prior = previous.find(other => other.kind === row.kind);
            if (!prior) return row;
            if (!row.items.length) return prior;
            const priorItems = new Map(prior.items.map(item => [item.href, item]));
            const items = row.items.map(item => {
                const old = priorItems.get(item.href);
                if (!old) return item;
                const art = item.art || old.art;
                const alternateArt = [item.alternateArt, old.art, old.alternateArt].find(source => source && source !== art) || '';
                return { ...item, art, alternateArt };
            });
            return { ...row, items };
        });
    }

    function validSections(sections, route) {
        return sections.some(({ kind, items }) => items.length && (kind === route || (route === 'series' && kind === 'episodes')));
    }

    function read(path) {
        const route = tvCatalogSnapshotPaths.get(path);
        if (!route) return null;
        if (itemsByPath.has(path)) return itemsByPath.get(path);
        let snapshot = null;
        try {
            const raw = localStorage.getItem(storagePrefix + route);
            const data = raw && raw.length <= maxCacheLength && JSON.parse(raw);
            if (Number.isSafeInteger(data?.savedAt) && data.savedAt > 0 && data.savedAt <= Date.now() && Array.isArray(data.sections)) {
                const sections = layout[route].map(kind => {
                    const stored = data.sections.find(row => row?.kind === kind)?.items;
                    return { kind, items: Array.isArray(stored) ? uniqueItems(stored.slice(0, maxItems)
                        .map(item => itemFromData(item, kind, route))) : [] };
                });
                if (validSections(sections, route)) snapshot = { savedAt: data.savedAt, sections };
            }
        } catch { /* The live page is still available if storage is unavailable. */ }
        itemsByPath.set(path, snapshot);
        return snapshot;
    }

    function save(path, sections) {
        const route = tvCatalogSnapshotPaths.get(path);
        if (!route || !validSections(sections, route)) return;
        const snapshot = { savedAt: Date.now(), sections };
        try {
            const encoded = JSON.stringify(snapshot);
            if (encoded.length > maxCacheLength) return;
            localStorage.setItem(storagePrefix + route, encoded);
            itemsByPath.set(path, snapshot);
        } catch { /* Leave the last successfully saved catalog in place. */ }
    }

    function rememberLive(page, path) {
        const route = tvCatalogSnapshotPaths.get(path);
        if (!route || events.signal.aborted) return;
        const sections = sectionsFromPage(page, route);
        if (validSections(sections, route)) save(path, keepAvailableSections(sections, read(path)?.sections));
    }

    function destination(path) {
        const url = new URL(path, location.origin);
        if (url.origin === 'https://ridomovie.to' && read(path)) url.search = tvSavedCatalogQuery;
        return url.href;
    }

    function makeCard(item, kind) {
        const card = create('a', 'saved-catalog-card');
        card.href = item.href;
        if (item.rating) card.dataset.ridoTvRating = item.rating;
        const episode = kind === 'episodes';
        const channel = kind === 'channels';
        const featured = kind === 'featured';
        card.classList.add(episode ? 'episode-card' : channel ? 'channel-card' : featured ? 'rido-tv-feature-card' : 'movie-card');
        const image = create('img', 'art');
        image.alt = '';
        image.loading = 'lazy';
        image.decoding = 'async';
        setArtwork(image, item);
        if (channel || featured) {
            card.append(image, create('span', featured ? 'feature-title' : 'saved-channel-name', item.title));
            return card;
        }
        const thumbnail = create('div', 'saved-thumbnail');
        thumbnail.classList.add(episode ? 'episode-thumb' : 'movie-poster');
        thumbnail.append(image);
        if (item.quality) {
            const badge = create('span', 'saved-quality', item.quality);
            badge.classList.add('badge-quality');
            thumbnail.append(badge);
        }
        if (item.date && episode) {
            const badge = create('span', 'saved-episode-date', item.date);
            badge.classList.add('episode-date-badge');
            thumbnail.append(badge);
        }
        const label = create('span', 'saved-title', item.title);
        label.classList.add(episode ? 'episode-series-title' : 'movie-title');
        const info = create('div', 'saved-card-info');
        info.append(label);
        if (item.detail) info.append(create('span', 'saved-card-detail', item.detail));
        card.append(thumbnail, info);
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

    function render(main, path, snapshot) {
        const route = tvCatalogSnapshotPaths.get(path);
        for (const { kind, items } of snapshot.sections) {
            if (!items.length) continue;
            const section = create('section', 'saved-catalog-section');
            const grid = create('div', 'saved-catalog-grid');
            grid.dataset.ridoTvRow = kind === 'featured' || kind === 'episodes' ? 'landscape' : 'grid';
            if (kind === 'featured') section.classList.add('rido-tv-featured');
            if (kind === 'episodes') section.classList.add('episodes-section');
            if (kind === 'movies' || kind === 'series') grid.classList.add('catalog-grid');
            grid.append(...items.map(item => makeCard(item, kind)));
            section.append(create('h2', 'section-title', labels[kind]), grid);
            main.append(section);
        }
        if (route !== 'channels' || snapshot.sections.some(row => row.items.length === maxItems)) {
            const more = create('a', 'saved-catalog-more', route === 'movies' ? 'More movies' : route === 'series' ? 'More TV shows' : 'More channels');
            more.href = path;
            more.addEventListener('click', function rememberContinuation() {
                const last = [...main.querySelectorAll('.rido-tv-saved-catalog-card')].findLast(card =>
                    card.closest('[data-rido-tv-row="grid"]') && card.getClientRects().length);
                if (!last) return;
                try { sessionStorage.setItem(continuationKey, JSON.stringify({ path, href: last.getAttribute('href') })); }
                catch { /* The live catalog opens even without focus history. */ }
            }, events);
            main.append(more);
        }
    }

    function restoreContinuation(main, path) {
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

    async function refresh(path, snapshot) {
        const route = tvCatalogSnapshotPaths.get(path);
        if (!route || Date.now() - snapshot.savedAt < refreshIntervalMs || events.signal.aborted) return;
        try {
            const attemptKey = storagePrefix + 'attempt:' + route;
            const now = Date.now();
            try {
                const previousAttempt = Number(sessionStorage.getItem(attemptKey));
                if (previousAttempt > 0 && previousAttempt <= now && now - previousAttempt < retryIntervalMs) return;
                sessionStorage.setItem(attemptKey, String(now));
            } catch { /* Refresh still works when session storage is disabled. */ }
            const page = await fetchPage(path);
            if (!page || events.signal.aborted) return;
            const sections = sectionsFromPage(page, route);
            if (!validSections(sections, route)) return;
            if (route === 'movies') {
                const featuredPage = await fetchPage('/home-rd1').catch(() => null);
                if (featuredPage) {
                    const featured = sectionsFromPage(featuredPage, route).find(row => row.kind === 'featured');
                    if (featured.items.length) sections[0] = featured;
                }
            }
            if (!events.signal.aborted) save(path, keepAvailableSections(sections, snapshot.sections));
        } catch { /* Keep the saved list when the site is unreachable. */ }
    }

    return { read, destination, rememberLive, render, refresh, restoreContinuation };
}
