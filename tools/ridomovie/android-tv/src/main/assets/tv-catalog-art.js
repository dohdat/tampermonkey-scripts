function createTvCatalogArt({ safeSiteUrl, create, titleLinks, events }) {
    const featuredKey = 'rido_tv_featured_movies_v1';
    const featuredLimit = 9;
    const homeUrl = '/home-rd1';
    const featuredPageLimit = 512_000;
    const artworkPending = 'data-rido-tv-artwork-pending';
    const artworkVariant = {
        'poster-list': 'poster-detail',
        'backdrop-episode': 'backdrop-player-mobile'
    };
    const upgrades = new WeakMap();
    const nearbyArtwork = typeof IntersectionObserver === 'function'
        ? new IntersectionObserver(onArtworkNearViewport, { rootMargin: '220px 160px' })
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
        image.loading = 'lazy';
        image.decoding = 'async';
        image.dataset.testSkedpal ||= 'rido-tv-catalog-artwork';
        image.setAttribute(artworkPending, '');
        if (nearbyArtwork) nearbyArtwork.observe(image);
        else applyArtwork(image, variant, variant.improved);
    }

    function applyArtwork(image, variant, source) {
        variant.requested = source;
        if (image.hasAttribute('data-src')) image.setAttribute('data-src', source);
        image.src = source;
        showLoadedArtwork(image, variant);
    }

    function showLoadedArtwork(image, variant) {
        if (image.complete && image.naturalWidth && image.currentSrc === variant.requested) {
            image.removeAttribute(artworkPending);
        }
    }

    function onArtworkLoad({ target: image }) {
        const variant = upgrades.get(image);
        if (variant) showLoadedArtwork(image, variant);
    }

    function onArtworkNearViewport(entries, observer) {
        if (events.signal.aborted) return;
        for (const { target, isIntersecting } of entries) {
            if (!target.isConnected) {
                observer.unobserve(target);
                upgrades.delete(target);
                target.removeAttribute(artworkPending);
            } else if (isIntersecting) {
                observer.unobserve(target);
                const variant = upgrades.get(target);
                if (variant) applyArtwork(target, variant, variant.improved);
            }
        }
    }

    function onArtworkError(event) {
        const image = event.target;
        const variant = upgrades.get(image);
        if (!variant || image.src !== variant.requested) return;
        if (variant.requested === variant.original) {
            image.removeAttribute(artworkPending);
            return;
        }
        event.stopImmediatePropagation();
        const source = variant.fallback || variant.original;
        variant.fallback = undefined;
        applyArtwork(image, variant, source);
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
        return featuredItem(link?.getAttribute('href'), image?.getAttribute('src'),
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
            const detail = item.rating ? 'IMDb ' + item.rating : '';
            link.append(image, create('span', 'feature-title', item.title), create('span', 'feature-meta', detail));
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

    document.addEventListener('load', onArtworkLoad, { ...events, capture: true });
    document.addEventListener('error', onArtworkError, { ...events, capture: true });
    events.signal.addEventListener('abort', function stopArtworkObservation() {
        nearbyArtwork?.disconnect();
    }, { once: true });
    return { featuredTitle, higherArtwork, mountFeatured, upgradeArtwork };
}
