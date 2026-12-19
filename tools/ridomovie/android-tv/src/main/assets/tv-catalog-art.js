function createTvCatalogArt({ safeSiteUrl, create, titleLinks, events }) {
    const featuredKey = 'rido_tv_featured_movies_v1';
    const featuredLimit = 9;
    const homeUrl = '/home-rd1';
    const featuredPageLimit = 512_000;
    const maxArtworkLoads = 2;
    const artworkVariant = {
        'poster-list': 'poster-detail',
        'backdrop-episode': 'backdrop-player-mobile'
    };
    const upgrades = new WeakMap();
    const queuedArtwork = new Set();
    const loadingArtwork = new Map();
    const nearbyArtwork = typeof IntersectionObserver === 'function'
        ? new IntersectionObserver(onArtworkNearViewport)
        : null;

    function higherArtwork(source, landscape) {
        const url = safeSiteUrl(source);
        if (!url || url.search || !/^\/uploads\/(?:movies|tv)\//.test(url.pathname)) return null;
        const kind = url.pathname.match(/-(poster-list|poster-detail|backdrop-episode)\.webp$/)?.[1];
        if (!kind) return null;
        const landscapePoster = landscape && kind.startsWith('poster-');
        const preferred = landscapePoster ? 'backdrop-player-mobile' : artworkVariant[kind];
        if (!preferred) return null;
        const original = url.href;
        const stem = url.pathname.slice(0, -kind.length - '.webp'.length);
        let fallback;
        if (landscapePoster && kind === 'poster-list') {
            url.pathname = stem + 'poster-detail.webp';
            fallback = url.href;
        }
        url.pathname = stem + preferred + '.webp';
        return { original, improved: url.href, fallback };
    }

    function upgradeArtwork(image, landscape = false) {
        if (!image || upgrades.has(image) || image.hasAttribute('srcset') || image.closest('picture')) return;
        const source = image.getAttribute('data-src') || image.getAttribute('src');
        const variant = higherArtwork(source, landscape);
        if (!variant) return;
        upgrades.set(image, variant);
        if (image.fetchPriority !== 'high') image.loading = 'lazy';
        image.decoding = 'async';
        image.dataset.testSkedpal ||= 'rido-tv-catalog-artwork';
        if (nearbyArtwork) nearbyArtwork.observe(image);
        else {
            queuedArtwork.add(image);
            pumpArtwork();
        }
    }

    async function loadArtwork(image, variant) {
        const candidate = document.createElement('img');
        loadingArtwork.set(image, candidate);
        if (typeof candidate.decode !== 'function') return;
        if (!image.complete && image.getAttribute('src') && typeof image.decode === 'function') {
            try { await image.decode(); } catch { /* The upgrade can supply missing artwork. */ }
        }
        for (const source of [variant.improved, variant.fallback].filter(Boolean)) {
            if (events.signal.aborted || !image.isConnected) return;
            try {
                candidate.src = source;
                await candidate.decode();
                const original = safeSiteUrl(image.getAttribute('data-src') || image.getAttribute('src'));
                if (!events.signal.aborted && image.isConnected && original?.href === variant.original) {
                    if (image.hasAttribute('data-src')) image.setAttribute('data-src', source);
                    image.src = source;
                }
                return;
            } catch { /* Keep the original artwork if the upgrade is unavailable. */ }
        }
    }

    function pumpArtwork() {
        if (events.signal.aborted) return;
        while (queuedArtwork.size && loadingArtwork.size < maxArtworkLoads) {
            const image = queuedArtwork.values().next().value;
            queuedArtwork.delete(image);
            const variant = upgrades.get(image);
            if (!variant || !image.isConnected) continue;
            void loadArtwork(image, variant).finally(() => {
                loadingArtwork.delete(image);
                pumpArtwork();
            });
        }
    }

    function onArtworkNearViewport(entries, observer) {
        if (events.signal.aborted) return;
        for (const { target, isIntersecting } of entries) {
            if (!target.isConnected) {
                observer.unobserve(target);
                upgrades.delete(target);
            } else if (isIntersecting) {
                observer.unobserve(target);
                queuedArtwork.add(target);
            }
        }
        pumpArtwork();
    }

    function featuredItem(href, source, title, rating) {
        const url = safeSiteUrl(href);
        const art = safeSiteUrl(source);
        if (!url || !art || typeof title !== 'string' || !title || !/^\/(?:movie|tv)\//i.test(url.pathname) ||
            !art.pathname.startsWith('/uploads/')) return null;
        return { url, art, title: title.slice(0, 150), rating: typeof rating === 'string' ? rating.slice(0, 12) : '' };
    }

    function featuredTitle(card) {
        const link = card.querySelector(titleLinks);
        const image = card.querySelector('img');
        return featuredItem(link?.getAttribute('href'), image?.getAttribute('data-rido-tv-home-art') ||
            image?.getAttribute('data-src') || image?.getAttribute('src'),
            card.querySelector('.highlight-title')?.textContent.trim() || image?.alt.trim(),
            card.querySelector('.highlight-rating')?.textContent.replace(/IMDb/i, '').trim());
    }

    function featuredTitles(root, type) {
        const cards = [...(root?.querySelectorAll('.highlight-card:not([data-rido-tv-hide-cam])') || [])];
        const items = cards.map(featuredTitle).filter(item => item?.url.pathname.startsWith('/' + type + '/'));
        return (type === 'movie' ? items.slice(1) : items).slice(0, featuredLimit);
    }

    function rememberFeatured(items) {
        if (!items.length) return;
        try {
            sessionStorage.setItem(featuredKey, JSON.stringify(items.map(({ url, art, title, rating }) =>
                ({ url: url.href, art: art.href, title, rating }))));
        } catch { /* Direct visits can still request the featured titles. */ }
    }

    function readFeatured() {
        try {
            const items = JSON.parse(sessionStorage.getItem(featuredKey));
            if (Array.isArray(items)) return items.slice(0, featuredLimit)
                .map(item => featuredItem(item?.url, item?.art, item?.title, item?.rating))
                .filter(item => item?.url.pathname.startsWith('/movie/'));
        } catch { /* Ignore missing or damaged tab storage. */ }
        return [];
    }

    function buildFeaturedRow(items) {
        const section = create('section', 'featured');
        const row = create('div', 'feature-row');
        row.dataset.ridoTvRow = 'landscape';
        for (const item of items) {
            const link = create('a', 'feature-card');
            link.href = item.url.href;
            link.dataset.ridoTvRating = item.rating;
            const image = create('img', 'art');
            image.alt = '';
            image.width = 320;
            image.height = 180;
            image.loading = 'lazy';
            image.decoding = 'async';
            image.src = item.art.href;
            upgradeArtwork(image);
            link.append(image, create('span', 'feature-title', item.title));
            row.append(link);
        }
        section.append(create('h2', 'section-title', 'Featured'), row);
        return section;
    }

    async function loadFeatured(attach) {
        const cached = readFeatured();
        if (cached.length) {
            attach(buildFeaturedRow(cached));
            return;
        }
        try {
            const signal = AbortSignal.any([events.signal, AbortSignal.timeout(10000)]);
            const response = await fetch(homeUrl, { signal, redirect: 'error' });
            if (!response.ok) return;
            const html = await response.text();
            if (html.length > featuredPageLimit || signal.aborted) return;
            const page = new DOMParser().parseFromString(html, 'text/html');
            const items = featuredTitles(page.querySelector('.highlights-section'), 'movie');
            rememberFeatured(items);
            if (items.length && !document.querySelector('.rido-tv-player-dialog[open]')) attach(buildFeaturedRow(items));
        } catch { /* Movies is still usable when the featured feed is unavailable. */ }
    }

    function mountFeatured(route, highlights, attach) {
        if (highlights && (route === 'home' || route === 'series')) {
            highlights.dataset.testSkedpal = 'rido-tv-source-highlights';
            highlights.hidden = true;
            if (route === 'home') rememberFeatured(featuredTitles(highlights, 'movie'));
            else {
                const items = featuredTitles(highlights, 'tv');
                if (items.length) attach(buildFeaturedRow(items));
            }
        }
        if (route === 'movies' && /^\/movies(?:-rd\d+)?\/?$/i.test(location.pathname)) loadFeatured(attach);
    }

    events.signal.addEventListener('abort', function stopArtworkObservation() {
        nearbyArtwork?.disconnect();
        queuedArtwork.clear();
        for (const candidate of loadingArtwork.values()) candidate.removeAttribute('src');
        loadingArtwork.clear();
    }, { once: true });
    return { featuredTitle, higherArtwork, mountFeatured, upgradeArtwork };
}
