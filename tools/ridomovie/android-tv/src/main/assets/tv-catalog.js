(() => {
    'use strict';

    const sites = ['https://ridomovie.to', 'https://www.ridomovie.to'];
    if (window !== window.top || !sites.includes(location.origin)) return;

    clearRetiredTvCatalogCaches();
    const retiredPath = retiredTvSavedCatalogPath(location);
    if (retiredPath) {
        location.replace(retiredPath);
        return;
    }

    const route = pageRoute(location.pathname);
    const home = route === 'home';
    const channelListing = route === 'channels' && /^\/channels\/[^/]+/i.test(location.pathname);
    const browsableCatalog = route === 'movies' || route === 'series' || route === 'channels';
    const interactiveLoadingRail = route === 'movies' || route === 'series';
    const homeFeed = ':is(.highlights-section, .movies-section, .episodes-section, .catalog-grid)';
    const detail = route === 'detail';
    const lifecycle = new AbortController();
    const events = { signal: lifecycle.signal };
    const cnoSearch = createTvCnoSearch(window.ridoTvCno,
        typeof tvWatchCapability === 'string' ? tvWatchCapability : '', lifecycle.signal,
        message => tvCnoContext.library?.receive(message));
    if (cnoSearch) tvCnoContext.play = function playCnoTitle(item) {
        cnoSearch.play(item.type, item.titleId, { season: item.season, episode: item.episode, seconds: item.position,
            title: item.title, poster: item.poster, favorite: item.favorite });
    };
    const titleLinks = 'a[href^="/movie/"], a[href^="/tv/"]';
    const catalogLinks = route === 'channels' ? titleLinks + ', a.channel-card[href^="/channels/"]' : titleLinks;
    const titleCards = home ? '#tm-history .tm-item, #tm-favorites .tm-item'
        : '.movie-card, .episode-card, .highlight-card, .rido-tv-feature-card:not(.rido-tv-discover-card), .tm-item';
    const ratingKeyAttribute = 'data-rido-tv-rating-key';
    const catalogArt = createTvCatalogArt({ safeSiteUrl, create, titleLinks, events });
    const lookupImdb = createTvImdbLookup(window.ridoTvDiscoverRatings);
    const ratings = createTvCatalogRatings({ create, events, onUpdate: onRatingUpdate, safeSiteUrl, lookupImdb });
    const ratingObserver = home && lookupImdb && typeof IntersectionObserver === 'function'
        ? new IntersectionObserver(verifyVisibleRatings) : undefined;
    const snapshots = createTvCatalogSnapshots({ safeSiteUrl, create, events });
    const liveCatalogPath = !location.search && location.pathname === tvSavedCatalogPath ? location.pathname : '';
    const camAttribute = 'data-rido-tv-hide-cam';
    const ratingAttribute = 'data-rido-tv-hide-rating';
    const camStorageKey = 'rido_tv_cam_titles';
    const searchDelayMs = 220;
    const searchCharacters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
    const searchActions = [[' ', 'Space'], ['delete', 'Delete'], ['clear', 'Clear']];
    const svgNamespace = 'http://www.w3.org/2000/svg';
    const railIconPaths = {
        search: 'M16 16l4.5 4.5M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 0 1 15 0Z',
        home: 'M3 10.5 12 3l9 7.5M5 9v10a1.5 1.5 0 0 0 1.5 1.5h11A1.5 1.5 0 0 0 19 19V9M9.5 20.5V15a1 1 0 0 1 1-1h3a1 1 0 0 1 1 1v5.5',
        movies: 'M3 10h18v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-9Zm0 0-.7-3a1.5 1.5 0 0 1 1.1-1.8l15-3.5a1.5 1.5 0 0 1 1.8 1.1l.7 3Zm4.5-5.8 2 4.1m4.5-5.6 2 4.1M10 13.5l4.5 2-4.5 2Z',
        series: 'M5 4.5h14a2 2 0 0 1 2 2V16a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6.5a2 2 0 0 1 2-2ZM12 18v3m-3.5 0h7',
        channels: 'M5 3.5h3.5A1.5 1.5 0 0 1 10 5v3.5A1.5 1.5 0 0 1 8.5 10H5a1.5 1.5 0 0 1-1.5-1.5V5A1.5 1.5 0 0 1 5 3.5Z' +
            'M15.5 3.5H19A1.5 1.5 0 0 1 20.5 5v3.5A1.5 1.5 0 0 1 19 10h-3.5A1.5 1.5 0 0 1 14 8.5V5a1.5 1.5 0 0 1 1.5-1.5Z' +
            'M5 14h3.5a1.5 1.5 0 0 1 1.5 1.5V19a1.5 1.5 0 0 1-1.5 1.5H5A1.5 1.5 0 0 1 3.5 19v-3.5A1.5 1.5 0 0 1 5 14Z' +
            'M15.5 14H19a1.5 1.5 0 0 1 1.5 1.5V19a1.5 1.5 0 0 1-1.5 1.5h-3.5A1.5 1.5 0 0 1 14 19v-3.5a1.5 1.5 0 0 1 1.5-1.5Z'
    };
    const navigation = [
        ['home', 'Home', '/home-rd1'],
        ['movies', 'Movies', '/movies-rd1'],
        ['series', 'TV Shows', '/tv-series-rd1'],
        ['channels', 'Channels', '/channels']
    ];
    let rail;
    let loadingRail;
    let catalog;
    let catalogObserver;
    let snapshotTimer;
    let homeFeedObserver;
    let camTitles;
    let searchDialog;
    let searchSource;
    let searchTrigger;
    let searchInput;
    let searchResults;
    let searchQuery = '';
    let searchTimer;
    let searchRequest;
    let lastBrowseFocus;
    let initialPageFocus;

    function pageRoute(path) {
        if (/^\/(?:rd\d+|home(?:-rd\d+)?)?\/?$/i.test(path)) return 'home';
        if (/^\/(?:movie|tv)\/[^/]+/i.test(path)) return 'detail';
        if (/^\/channels(?:\/[a-z0-9-]+(?:\/page-\d+)?)?\/?$/i.test(path)) return 'channels';
        if (/^\/tv-series(?:[-/]|$)/i.test(path) || /^\/(?:genre|year)\/[^/]+\/tv\/?$/i.test(path)) return 'series';
        if (/^\/movies(?:[-/]|$)/i.test(path) || /^\/(?:genre|year)\/[^/]+(?:\/(?:movie|movies))?\/?$/i.test(path)) return 'movies';
        return 'browse';
    }

    function create(tag, type, text) {
        const node = document.createElement(tag);
        node.className = 'rido-tv-' + type;
        node.dataset.testSkedpal = 'rido-tv-' + type;
        if (text) node.textContent = text;
        return node;
    }

    function bindLink(link, path) {
        link.href = path;
        return link;
    }

    function safeSiteUrl(value, base = location.href) {
        if (!value) return null;
        try {
            const url = new URL(value, base);
            return sites.includes(url.origin) && !url.username && !url.password ? url : null;
        } catch {
            return null;
        }
    }

    function titleKey(href) {
        const url = safeSiteUrl(href);
        return url?.pathname.match(/^\/(?:movie|tv)\/[^/]+/i)?.[0];
    }

    function isCam(quality) {
        return typeof quality === 'string' && quality.trim().toUpperCase() === 'CAM';
    }

    function knownCamTitles() {
        if (camTitles) return camTitles;
        try {
            const entries = JSON.parse(sessionStorage.getItem(camStorageKey));
            if (Array.isArray(entries)) return camTitles = new Set(entries.filter(key => typeof key === 'string'));
        } catch { /* Quality badges still work without tab storage. */ }
        return camTitles = new Set();
    }

    function rememberQuality(titles, key, quality) {
        if (!key || typeof quality !== 'string' || !quality.trim()) return false;
        if (!isCam(quality)) return titles.delete(key);
        if (titles.has(key)) return false;
        titles.add(key);
        return true;
    }

    function saveCamTitles(titles) {
        try { sessionStorage.setItem(camStorageKey, JSON.stringify([...titles].slice(-256))); }
        catch { /* The current page still has the quality data. */ }
    }

    function filterCatalog(main, changedCards) {
        const titles = knownCamTitles();
        const cards = [...(changedCards || main.querySelectorAll(titleCards))].map(describeCatalogCard);
        let qualityChanged = false;
        for (const { key, quality } of cards) {
            if (rememberQuality(titles, key, quality)) qualityChanged = true;
        }
        if (qualityChanged) saveCamTitles(titles);
        const affected = changedCards && qualityChanged
            ? [...main.querySelectorAll(titleCards)].map(describeCatalogCard) : cards;
        applyCatalogFilters(affected, titles);
        if (home) refreshHomeShelves(main);
    }

    function applyCatalogFilters(cards, titles) {
        for (const { card, key, quality, imdbId } of cards) {
            if (key) {
                card.dataset.testSkedpal ||= 'rido-tv-catalog-card';
                if (card.getAttribute(ratingKeyAttribute) !== key) card.setAttribute(ratingKeyAttribute, key);
            }
            else if (card.hasAttribute(ratingKeyAttribute)) card.removeAttribute(ratingKeyAttribute);
            const hide = isCam(quality) || (!quality?.trim() && titles.has(key));
            if (hide !== card.hasAttribute(camAttribute)) {
                card.dataset.testSkedpal ||= 'rido-tv-catalog-card';
                card.toggleAttribute(camAttribute, hide);
            }
            const saved = card.matches('.tm-item');
            const imdbBelowMinimum = ratings.belowMinimum(key);
            const ridoRating = tvRidoRatingIn(card);
            const hideRating = imdbBelowMinimum ||
                (channelListing && Boolean(key) && ratings.belowDisplayedMinimum(key, ridoRating));
            if (hideRating !== card.hasAttribute(ratingAttribute)) {
                card.dataset.testSkedpal ||= 'rido-tv-catalog-card';
                card.toggleAttribute(ratingAttribute, hideRating);
            }
            if (!hide && (!home || saved)) {
                if (key && imdbId && !imdbBelowMinimum) ratings.verify(key, imdbId);
                if (hideRating) continue;
                if (!imdbId && key && saved && ratingObserver) ratingObserver.observe(card);
                else if (!imdbId && key && saved) ratings.verify(key);
                const poster = card.matches('.rido-tv-feature-card') ? card :
                    card.querySelector('.movie-poster, .episode-thumb, .tm-thumb');
                ratings.showBadge(poster, key, ridoRating);
                catalogArt.upgradeArtwork(card.querySelector('img'), saved);
            }
        }
    }

    function refreshHomeShelves(main) {
        updateTvHomeShelves(main, create);
    }

    function verifyVisibleRatings(entries, observer) {
        for (const { isIntersecting, target } of entries) {
            if (!isIntersecting) continue;
            observer.unobserve(target);
            ratings.verify(target.getAttribute(ratingKeyAttribute));
        }
    }

    function onHomeSyncSettled() {
        if (catalog) refreshHomeShelves(catalog);
    }

    function deferHomeFeedArtwork(records) {
        const images = new Set();
        for (const record of records) {
            if (record.type === 'attributes') images.add(record.target);
            for (const node of record.addedNodes) {
                if (node.matches?.('img')) images.add(node);
                for (const image of node.querySelectorAll?.('img') || []) images.add(image);
            }
        }
        for (const image of images) {
            if (!image.matches('img') || !image.closest(homeFeed)) continue;
            image.dataset.testSkedpal ||= 'rido-tv-home-deferred-artwork';
            if (image.hasAttribute('src')) image.removeAttribute('src');
            image.loading = 'lazy';
            if (image.hasAttribute('srcset')) image.removeAttribute('srcset');
        }
    }

    function describeCatalogCard(card) {
        const link = card.matches('a[href]') ? card : card.querySelector(titleLinks + ', a.tm-card[href]');
        return {
            card,
            key: titleKey(link?.getAttribute('href')),
            quality: card.querySelector('.badge-quality')?.textContent,
            imdbId: card.dataset.imdbId || link?.dataset?.imdbId
        };
    }

    function onRatingUpdate(keys) {
        if (!catalog) return;
        const active = document.activeElement;
        // Lookup keys are validated title paths before the request is queued.
        const selector = keys.map(key => '[' + ratingKeyAttribute + '="' + key + '"]').join(',');
        if (selector) {
            applyCatalogFilters([...catalog.querySelectorAll(selector)].map(describeCatalogCard), knownCamTitles());
            for (const item of searchResults?.querySelectorAll(selector) || []) {
                const key = item.getAttribute(ratingKeyAttribute);
                item.toggleAttribute(ratingAttribute, ratings.belowMinimum(key));
                ratings.showBadge(item.querySelector('.rido-tv-search-result-info'), key);
            }
            if (!searchRequest && searchResults?.querySelector('a[' + ratingAttribute + ']') &&
                !searchResults.querySelector('a:not([' + ratingAttribute + '])')) {
                const focused = searchResults.contains(active);
                searchResults.replaceChildren(searchStatus('No results found', 'search-no-results'));
                if (focused) searchInput?.focus({ preventScroll: true });
            }
        }
        if (active?.closest?.('[' + ratingAttribute + ']')) {
            if (searchResults?.contains(active)) {
                const next = searchResults.querySelector('a:not([' + ratingAttribute + '])');
                (next || searchInput)?.focus({ preventScroll: true });
            } else if (catalog.contains(active)) setPageFocus(catalog);
        }
        if (home) refreshHomeShelves(catalog);
        if (detail && keys.includes(titleKey(location.href))) updateWatchPageRating(catalog, titleKey(location.href));
    }

    function onCatalogUpdate(records) {
        const changes = new Set();
        let addedShelf = false;
        for (const record of records) {
            const parent = record.target.closest?.(titleCards);
            if (parent) changes.add(parent);
            for (const node of record.addedNodes) {
                if (home && node.matches?.('#tm-history, #tm-favorites')) addedShelf = true;
                if (node.matches?.(titleCards)) changes.add(node);
                for (const card of node.querySelectorAll?.(titleCards) || []) changes.add(card);
            }
        }
        if (changes.size) filterCatalog(catalog, changes);
        else if (addedShelf) refreshHomeShelves(catalog);
        if (liveCatalogPath && !snapshots.read(liveCatalogPath)) scheduleLiveSnapshot();
    }

    function scheduleLiveSnapshot() {
        if (snapshotTimer !== undefined) return;
        snapshotTimer = setTimeout(function saveLiveCatalog() {
            snapshotTimer = undefined;
            snapshots.rememberLive(catalog, liveCatalogPath);
        }, 80);
    }

    function makeRailItem(tag, icon, label) {
        const item = create(tag, 'rail-item');
        const symbol = document.createElementNS(svgNamespace, 'svg');
        symbol.setAttribute('class', 'rido-tv-rail-icon');
        symbol.setAttribute('viewBox', '0 0 24 24');
        symbol.setAttribute('aria-hidden', 'true');
        symbol.dataset.testSkedpal = 'rido-tv-rail-icon';
        const path = document.createElementNS(svgNamespace, 'path');
        path.setAttribute('d', railIconPaths[icon]);
        path.dataset.testSkedpal = 'rido-tv-rail-icon-path';
        symbol.append(path);
        item.dataset.ridoTvNav = icon;
        item.setAttribute('aria-label', label);
        item.append(symbol, create('span', 'rail-label', label));
        return item;
    }

    function buildCatalogBar(main) {
        const page = navigation.find(([tab]) => tab === route);
        if (!page) return;
        const bar = create('header', 'top-bar');
        bar.append(create('h1', 'page-heading', page[1]));
        document.body.prepend(bar);
        if (route !== 'home') installTvCatalogFavorites(main, bar, events, route === 'movies' || route === 'series');
    }

    const focusKey = 'rido_tv_browse_focus';
    const rememberedControls = '.rido-tv-main a[href], .rido-tv-rail [data-rido-tv-nav]';

    function focusHistory() {
        try {
            const entries = JSON.parse(sessionStorage.getItem(focusKey));
            return Array.isArray(entries) ? entries : [];
        } catch {
            return [];
        }
    }

    function rememberFocus() {
        const active = document.activeElement?.closest(rememberedControls);
        const preferred = active?.closest('.rido-tv-main') ? active : lastBrowseFocus;
        const target = preferred?.isConnected ? preferred : active;
        const href = target?.closest('.rido-tv-main a[href]')?.getAttribute('href');
        const nav = target?.closest('.rido-tv-rail [data-rido-tv-nav]')?.dataset.ridoTvNav;
        if (!href && !nav) return;
        try {
            const page = location.pathname + location.search + location.hash;
            const entries = focusHistory().filter(entry => entry?.page !== page);
            const discover = Boolean(target?.closest('.rido-tv-discover'));
            sessionStorage.setItem(focusKey, JSON.stringify([{ page, href, nav, discover }, ...entries].slice(0, 8)));
        } catch { /* The layout still works when tab storage is unavailable. */ }
    }

    function onBrowseFocus(event) {
        const target = event.target.closest('.rido-tv-main a[href]');
        if (!target) return;
        lastBrowseFocus = target;
        if (!detail && !home && !target.matches('.rido-tv-discover-card')) ratings.verify(titleKey(target.href));
    }

    function restoreHomeFocus() {
        if (!catalog || document.hidden || document.querySelector('dialog[open]') ||
            document.documentElement.hasAttribute('data-rido-tv-tab-opening')) return;
        const active = document.activeElement;
        if (active && active !== document.body && active !== document.documentElement && active.getClientRects().length) return;
        if (lastBrowseFocus?.isConnected && lastBrowseFocus.getClientRects().length) {
            lastBrowseFocus.focus({ preventScroll: true });
        } else setPageFocus(catalog);
    }

    function setPageFocus(main) {
        let target;
        if (performance.getEntriesByType('navigation')[0]?.type === 'back_forward') {
            const page = location.pathname + location.search + location.hash;
            const previous = focusHistory().find(entry => entry?.page === page);
            if (previous?.href) {
                target = [...main.querySelectorAll('a[href]')].find(link =>
                    link.getAttribute('href') === previous.href && link.getClientRects().length);
            } else if (previous?.nav) {
                target = [...rail.querySelectorAll('[data-rido-tv-nav]')].find(item => item.dataset.ridoTvNav === previous.nav);
            }
        }
        if (!target && home) {
            const preferred = location.hash === '#tm-favorites' ? '#tm-favorites .tm-card' : '#tm-history .tm-card, #tm-favorites .tm-card';
            target = [...main.querySelectorAll(preferred)].find(item => item.getClientRects().length);
        }
        if (!target) {
            const preferred = detail ? '#player-cover[data-action], #seasons-section-container a.episode-link'
                : '[data-rido-tv-entry], .catalog-grid a[href], .movies-section a[href], .episodes-section a[href]';
            target = [...main.querySelectorAll(preferred)].find(item => item.getClientRects().length)
                || rail.querySelector('[aria-current="page"]') || rail.querySelector('a');
        }
        target?.focus({ preventScroll: true });
        target?.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
        return target;
    }

    function makeRail(showSearch) {
        const nav = create('nav', 'rail');
        nav.setAttribute('aria-label', 'Browse RidoMovie');
        const mark = create('img', 'rail-mark');
        mark.alt = '';
        mark.src = '/rido-tv-assets/tv-launcher-mark-v1.webp';
        nav.append(mark);
        if (showSearch) nav.append(makeRailItem('button', 'search', 'Search'));
        for (const [key, label, path] of navigation) {
            const link = bindLink(makeRailItem('a', key, label), snapshots.destination(path));
            if (key === route) link.setAttribute('aria-current', 'page');
            nav.append(link);
        }
        if (typeof ridoTvAppVersion === 'string' && ridoTvAppVersion) {
            nav.append(create('span', 'app-version', 'v' + ridoTvAppVersion));
        }
        return nav;
    }

    function buildRail(main) {
        searchSource = main.querySelector('.menu-search:has(#menuSearchInput)');
        const nav = rail || makeRail(Boolean(searchSource));
        searchTrigger = nav.querySelector('[data-rido-tv-nav="search"]');
        if (searchTrigger && searchSource) {
            searchTrigger.type = 'button';
            searchTrigger.disabled = false;
            searchTrigger.setAttribute('aria-haspopup', 'dialog');
            searchTrigger.addEventListener('click', openSearch, events);
        } else if (searchTrigger) {
            searchTrigger.remove();
            searchTrigger = null;
        }
        if (!rail) bindSidebar(nav);
        return nav;
    }

    function bindSidebar(nav) {
        const tabLinks = new Map([...nav.querySelectorAll('a[data-rido-tv-nav]')].map(link => [link, link.href]));
        installTvSidebarNavigation(nav, tabLinks, events);
    }

    function openSearch() {
        if (!searchDialog) {
            searchInput = searchSource.querySelector('#menuSearchInput');
            searchResults = searchSource.querySelector('#menuSearchDropdown');
            if (!searchInput || !searchResults) return;
            searchDialog = create('dialog', 'search-dialog');
            const title = create('h2', 'search-title', 'Search');
            title.id = 'rido-tv-search-title';
            searchDialog.setAttribute('aria-labelledby', title.id);
            const close = create('button', 'search-close', 'Close');
            close.type = 'button';
            close.addEventListener('click', closeSearch, events);
            searchDialog.addEventListener('close', restoreSearchFocus, events);
            const header = create('header', 'search-header');
            header.append(title, close);
            const body = create('div', 'search-body');
            const entry = create('div', 'search-entry');
            const results = create('div', 'search-results');
            searchInput.setAttribute('inputmode', 'none');
            searchInput.setAttribute('aria-label', 'Search movies and TV shows');
            searchInput.placeholder = 'Movies and TV shows';
            searchSource.dataset.testSkedpal = 'rido-tv-site-search';
            searchSource.addEventListener('input', onSearchInput, { ...events, capture: true });
            searchSource.addEventListener('click', onSearchClick, { ...events, capture: true });
            searchResults.addEventListener('click', onCnoPlay, { ...events, capture: true });
            results.append(searchResults);
            entry.append(searchSource, buildSearchKeyboard());
            body.append(entry, results);
            searchDialog.append(header, body);
            document.body.append(searchDialog);
        }
        if (!searchDialog.open) searchDialog.showModal();
        searchDialog.querySelector('[data-rido-tv-search-key]')?.focus({ preventScroll: true });
        onSearchInput();
    }

    function buildSearchKeyboard() {
        const keyboard = create('div', 'search-keyboard');
        keyboard.setAttribute('role', 'group');
        keyboard.setAttribute('aria-label', 'Search keyboard');
        for (const [value, label] of [...searchCharacters].map(letter => [letter.toLowerCase(), letter]).concat(searchActions)) {
            const key = create('button', 'search-key', label);
            key.type = 'button';
            key.dataset.ridoTvSearchKey = value;
            keyboard.append(key);
        }
        keyboard.addEventListener('click', onSearchKey, events);
        return keyboard;
    }

    function searchKeyValue(current, key) {
        if (key === 'delete') return current.slice(0, -1);
        if (key === 'clear') return '';
        return (current + key).slice(0, 120);
    }

    function onSearchKey(event) {
        const key = event.target.closest('[data-rido-tv-search-key]');
        if (!key) return;
        searchInput.value = searchKeyValue(searchInput.value, key.dataset.ridoTvSearchKey);
        onSearchInput();
    }

    function closeSearch() {
        searchDialog.close();
    }

    function restoreSearchFocus() {
        stopSearch();
        searchQuery = '';
        searchTrigger.focus({ preventScroll: true });
    }

    function stopSearch() {
        clearTimeout(searchTimer);
        searchRequest?.abort();
    }

    function onSearchInput(event) {
        if (event && event.target !== searchInput) return;
        event?.stopImmediatePropagation();
        const query = searchInput.value.trim();
        if (searchQuery === query) return;
        searchQuery = query;
        stopSearch();
        searchResults.classList.remove('active');
        searchResults.replaceChildren();
        if (query.length >= 2) searchTimer = setTimeout(() => searchTitles(query), searchDelayMs);
    }

    function onSearchClick(event) {
        if (!event.target.closest('[data-action="perform-menu-search"]')) return;
        event.preventDefault();
        event.stopImmediatePropagation();
        stopSearch();
        const query = searchInput.value.trim();
        if (query.length >= 2) searchTitles(query);
    }

    function searchEntries(data, titles) {
        const entries = [];
        let changed = false;
        for (const item of Array.isArray(data?.data) ? data.data : []) {
            if (!['movie', 'tv'].includes(item?.type) || typeof item.title !== 'string' ||
                typeof item.slug !== 'string' || !/^[a-z0-9-]+$/i.test(item.slug)) continue;
            const href = '/' + item.type + '/' + item.slug;
            if (rememberQuality(titles, href, item.quality)) changed = true;
            if (isCam(item.quality) || titles.has(href) || ratings.belowMinimum(href)) continue;
            ratings.rememberRido(href, item.vote_average);
            ratings.verify(href, item.imdb_id);
            const year = typeof item.release_date === 'string' ? /^\d{4}/.exec(item.release_date)?.[0] : undefined;
            entries.push({ href, label: item.title, image: item.poster_path,
                meta: [item.type === 'tv' ? 'TV Series' : 'Movie', year].filter(Boolean).join(' · ') });
        }
        for (const person of Array.isArray(data?.cast) ? data.cast : []) {
            if (typeof person?.name !== 'string' || typeof person.slug !== 'string' || !/^[a-z0-9-]+$/i.test(person.slug)) continue;
            entries.push({ href: '/cast/' + person.slug, label: person.name, image: person.image_path, meta: 'Actor' });
        }
        return { entries, changed };
    }

    function onCnoPlay(event) {
        const result = event.target.closest('a[data-rido-tv-cno-id]');
        if (!result) return;
        event.preventDefault();
        event.stopImmediatePropagation();
        if (!event.isTrusted && !tvActivatedClick(event)) return;
        const type = result.dataset.ridoTvCnoType;
        const titleId = Number(result.dataset.ridoTvCnoId);
        const item = { id: type + ':' + titleId, type, titleId,
            title: result.querySelector('.rido-tv-search-result-title')?.textContent,
            poster: result.querySelector('img')?.src };
        tvCnoContext.play?.(tvCnoContext.library?.playback(item) || item);
    }

    function buildSearchResult({ href, label, image, meta, cno }) {
        const link = bindLink(create('a', 'search-result'), href);
        link.classList.add('search-item');
        if (cno) {
            link.dataset.ridoTvCnoId = String(cno.titleId);
            link.dataset.ridoTvCnoType = cno.type;
        } else if (href.startsWith('/cast/')) link.classList.add('search-item-person');
        else if (titleKey(href)) link.dataset.ridoTvPlay = '';
        const artwork = cno ? image : safeSiteUrl(typeof image === 'string' ? image : '')?.href;
        const picture = create('img', 'search-image');
        picture.src = artwork || (href.startsWith('/cast/') ? '/images/placeholder-avatar.jpg' : '/images/placeholder-poster.jpg');
        picture.alt = '';
        picture.loading = 'lazy';
        picture.decoding = 'async';
        if (!cno) catalogArt.upgradeArtwork(picture);
        picture.width = 72;
        picture.height = 96;
        const info = create('div', 'search-result-info');
        info.classList.add('search-item-info');
        info.append(create('h4', 'search-result-title', label), create('span', 'search-result-meta', meta));
        const ratingKey = titleKey(href);
        if (ratingKey) link.setAttribute(ratingKeyAttribute, ratingKey);
        ratings.showBadge(info, ratingKey);
        link.append(picture, info);
        return link;
    }

    function searchStatus(text, className) {
        const status = create('div', 'search-status', text);
        status.classList.add(className);
        status.setAttribute('role', 'status');
        return status;
    }

    async function searchTitles(query) {
        const request = new AbortController();
        searchRequest = request;
        const dropdown = searchResults;
        dropdown.dataset.testSkedpal ||= 'rido-tv-search-results';
        dropdown.classList.add('active');
        const status = searchStatus('Searching…', 'search-loading');
        dropdown.replaceChildren(status);
        const sources = [['Rido', () => searchRidoTitles(query, request.signal)]];
        if (cnoSearch) sources.push(['CNO', () => cnoSearch.search(query, request.signal)]);
        try {
            await searchTvProviders(sources, request.signal, (entries, state) => {
                for (const entry of entries) dropdown.insertBefore(buildSearchResult(entry), status);
                const hasResults = Boolean(dropdown.querySelector('a:not([' + ratingAttribute + '])'));
                const text = tvSearchStatus({ ...state, hasResults });
                if (text) {
                    status.textContent = text;
                    status.classList.toggle('search-loading', state.pending.length > 0);
                    status.classList.toggle('search-no-results', state.pending.length === 0);
                } else status.remove();
            });
        } finally {
            if (searchRequest === request) searchRequest = undefined;
        }
    }

    async function searchRidoTitles(query, signal) {
        const url = new URL('/api/search', location.origin);
        url.search = new URLSearchParams({ q: query, lang: document.documentElement.lang || 'en', limit: '8' });
        const response = await fetch(url, { signal: AbortSignal.any([signal, AbortSignal.timeout(6500)]) });
        if (!response.ok) return null;
        const data = await response.json();
        signal.throwIfAborted();
        const titles = knownCamTitles();
        const { entries, changed } = searchEntries(data, titles);
        if (changed) {
            saveCamTitles(titles);
            filterCatalog(catalog);
        }
        return entries;
    }

    function markCatalogRow(section, kind) {
        const anchor = section.querySelector(catalogLinks);
        if (!anchor) return;
        let item = anchor;
        while (item.parentElement && item !== section) {
            const parent = item.parentElement;
            const tiles = [...parent.children].filter(child => child.matches(catalogLinks) || child.querySelector(catalogLinks));
            if (tiles.length > 1) {
                parent.dataset.ridoTvRow = kind;
                parent.dataset.testSkedpal ||= 'rido-tv-catalog-row';
                return;
            }
            item = parent;
        }
    }

    function mountCatalog(main, useSiteFeatured = true) {
        catalog = main;
        const discoverType = tvDiscoverType(location.pathname);
        if (discoverType === 'tv') main.querySelector(':scope > .episodes-section')?.remove();
        filterCatalog(main);
        const highlights = main.querySelector('.highlights-section');
        if (lookupImdb && discoverType) {
            catalogArt.mountFeatured(route, highlights);
            mountTvDiscover(main, { type: discoverType, create, safeSiteUrl, showScoreBadge: ratings.showScoreBadge,
                isCam, signal: events.signal, lookupImdb, verifiedScore: ratings.verifiedScore, resume: !!previousDiscoverHref(),
                onReady(row, items, fromCache) {
                    if (!fromCache) {
                        ratings.rememberVerified(items.map(item => [item.href, item.imdbScore]));
                        for (const item of items) if (item.imdbScore === undefined) ratings.rememberRido(item.href, item.score);
                    }
                    restoreDiscoverFocus(row);
                } });
        } else if (useSiteFeatured) catalogArt.mountFeatured(route, highlights, section => {
            main.append(section);
            filterCatalog(main, section.querySelectorAll(titleCards));
        });
        if (!home) {
            for (const section of main.querySelectorAll('.movies-section, .episodes-section, .catalog-grid')) {
                markCatalogRow(section, section.matches('.episodes-section') ? 'landscape' : 'grid');
            }
        }
        catalogObserver = new MutationObserver(onCatalogUpdate);
        catalogObserver.observe(main, { childList: true, subtree: true });
        if (!home && main.querySelector('#loadMoreBtn')) {
            ratings.observeLoadMore();
            installTvCatalogPaging(main, titleLinks, events);
        }
    }

    function previousDiscoverHref() {
        if (performance.getEntriesByType('navigation')[0]?.type !== 'back_forward') return;
        const page = location.pathname + location.search + location.hash;
        const previous = focusHistory().find(entry => entry?.page === page);
        if (previous?.discover) return previous.href;
    }

    function restoreDiscoverFocus(row) {
        if (document.activeElement !== initialPageFocus || document.hidden) return;
        const href = previousDiscoverHref();
        if (!href) return;
        const target = [...row.querySelectorAll('a[href]')].find(link => link.getAttribute('href') === href);
        target?.focus({ preventScroll: true });
        target?.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
    }

    function mountWatchPage(main) {
        const key = titleKey(location.href);
        ratings.verify(key);
        if (ratings.belowMinimum(key)) {
            updateWatchPageRating(main, key);
            return;
        }
        const player = main.querySelector('#video-ui-container, #backdrop-player');
        const cover = player?.querySelector('#player-cover[data-action]');
        if (!cover) return;
        const originalTitle = main.querySelector('h1');
        const title = (originalTitle?.textContent.trim() || document.title.split(/\s+[|–]\s+/)[0])
            .replace(/^Watch\s+/i, '').replace(/\s+Season\s+\d+\s*,?\s+Episode\s+\d+.*$/i, '').trim();
        if (title) {
            const header = create('div', 'watch-header');
            header.append(create('h1', 'watch-title', title));
            player.before(header);
            if (originalTitle && !player.contains(originalTitle)) {
                originalTitle.dataset.testSkedpal ||= 'rido-tv-source-title';
                originalTitle.hidden = true;
            }
            cover.setAttribute('aria-label', 'Play ' + title);
        }
        cover.dataset.testSkedpal ||= 'rido-tv-play-cover';
        cover.tabIndex = -1;
        updateWatchPageRating(main, key);
    }

    function updateWatchPageRating(main, key) {
        const belowMinimum = ratings.belowMinimum(key);
        main.toggleAttribute('data-rido-tv-rating-blocked', belowMinimum);
        const notice = main.querySelector('.rido-tv-rating-notice');
        if (belowMinimum && !notice) {
            const message = create('p', 'rating-notice', 'This title is below your IMDb 6.0 minimum.');
            const focused = main.contains(document.activeElement);
            message.tabIndex = -1;
            main.prepend(message);
            if (focused) message.focus({ preventScroll: true });
        } else if (!belowMinimum) notice?.remove();
        ratings.showBadge(main.querySelector('.rido-tv-watch-header'), key, tvRidoRatingIn(main));
    }

    function startTheme() {
        const root = document.documentElement;
        if (!root || root.hasAttribute('data-rido-tv-loading')) return;
        const style = create('style', 'theme');
        style.textContent = ridoTvCatalogStyles;
        root.setAttribute('data-rido-tv-loading', '');
        root.dataset.testSkedpal ||= 'rido-tv-document';
        root.prepend(style);
        if (home) {
            root.setAttribute('data-rido-tv-home', '');
            homeFeedObserver = new MutationObserver(deferHomeFeedArtwork);
            homeFeedObserver.observe(root, { childList: true, subtree: true, attributes: true, attributeFilter: ['src', 'srcset'] });
        }
        if (!navigation.some(([tab]) => tab === route)) return;
        loadingRail = create('div', 'loading-rail');
        loadingRail.classList.add('rido-tv-layout');
        if (hasTvSidebarFocusIntent()) loadingRail.dataset.ridoTvShowFocus = '';
        const nav = makeRail(true);
        if (interactiveLoadingRail) {
            loadingRail.dataset.ridoTvInteractive = '';
            const search = nav.querySelector('[data-rido-tv-nav="search"]');
            if (search) search.disabled = true;
            rail = nav;
            bindSidebar(nav);
        } else {
            loadingRail.inert = true;
            loadingRail.setAttribute('aria-hidden', 'true');
        }
        loadingRail.append(nav);
        root.append(loadingRail);
        if (interactiveLoadingRail && hasTvSidebarFocusIntent()) {
            nav.querySelector('[aria-current="page"]')?.focus({ preventScroll: true });
        }
    }

    function mountParsedCatalog() {
        if (document.readyState !== 'interactive') return;
        const main = document.querySelector('main, .main-container');
        if (main?.querySelector(catalogLinks)) mount();
    }

    function mount() {
        document.removeEventListener('readystatechange', mountParsedCatalog);
        document.removeEventListener('DOMContentLoaded', mount);
        rootObserver?.disconnect();
        let saved;
        try {
            const body = document.body;
            if (!body) return;
            const main = document.querySelector('main, .main-container') || body;
            if (isTvSavedCatalogUrl(location) && document.documentElement.hasAttribute('data-rido-tv-bundled')) {
                saved = snapshots.read(location.pathname);
                if (!saved) {
                    location.replace(location.pathname);
                    return;
                }
                main.dataset.ridoTvSavedCatalog = '';
                body.dataset.testSkedpal = 'rido-tv-saved-catalog';
                snapshots.render(main, saved);
            }
            startTheme();
            const active = document.activeElement;
            const loadingFocus = rail?.contains(active) ? active : null;
            rail = buildRail(main);
            body.prepend(rail);
            body.classList.add('rido-tv-layout');
            body.dataset.testSkedpal ||= 'rido-tv-layout';
            main.classList.add('rido-tv-main');
            main.dataset.ridoTvPage = route;
            main.dataset.testSkedpal ||= 'rido-tv-main';
            mountCatalog(main, !saved);
            if (home) {
                window.addEventListener('rido-tv-home-sync-settled', onHomeSyncSettled, events);
                window.addEventListener('focus', restoreHomeFocus, events);
                window.addEventListener('rido-tv-app-resumed', restoreHomeFocus, events);
                document.addEventListener('visibilitychange', restoreHomeFocus, events);
            }
            if (detail) mountWatchPage(main);
            buildCatalogBar(main);
            document.addEventListener('focusin', onBrowseFocus, events);
            if (loadingFocus && rail.contains(loadingFocus)) {
                const restored = loadingFocus.getAttribute('aria-current') === 'page' && restoreTvSidebarFocus(rail, events);
                if (!restored && loadingFocus !== document.activeElement) loadingFocus.focus({ preventScroll: true });
            } else if (!restoreTvSidebarFocus(rail, events) && !snapshots.restoreContinuation(main, liveCatalogPath)) {
                initialPageFocus = setPageFocus(main);
            }
            main.dataset.ridoTvReady = '';
        } finally {
            loadingRail?.remove();
            loadingRail = undefined;
            document.documentElement?.removeAttribute('data-rido-tv-loading');
        }
        if (browsableCatalog || (home && !location.hash)) {
            window.ridoTvCatalogReady?.postMessage(location.href);
        }
        if (saved) void snapshots.refresh(saved);
        else if (liveCatalogPath) scheduleLiveSnapshot();
    }

    function onPageHide(event) {
        rememberFocus();
        stopSearch();
        if (!event.persisted) {
            catalogObserver?.disconnect();
            homeFeedObserver?.disconnect();
            ratingObserver?.disconnect();
            clearTimeout(snapshotTimer);
            lifecycle.abort();
        }
    }

    let rootObserver;
    if (document.documentElement) startTheme();
    else {
        rootObserver = new MutationObserver(function onDocumentRoot() {
            if (!document.documentElement) return;
            rootObserver.disconnect();
            startTheme();
        });
        rootObserver.observe(document, { childList: true });
    }
    if (browsableCatalog) document.addEventListener('readystatechange', mountParsedCatalog, events);
    document.addEventListener('DOMContentLoaded', mount, { ...events, once: true });
    window.addEventListener('pagehide', onPageHide, events);
})();
