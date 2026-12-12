const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const test = require('node:test');
const vm = require('node:vm');

const source = ['tv-catalog-art.js', 'tv-catalog-ratings.js', 'tv-catalog.js']
    .map(name => readFileSync(require.resolve('./src/main/assets/' + name), 'utf8')).join('\n');

function catalogHelpers(pathname = '/home-rd1', storage = new Map()) {
    const window = { addEventListener() {} };
    window.top = window;
    const attributes = new Set();
    const handlers = new Map();
    const inserted = [];
    const documentElement = {
        dataset: {},
        hasAttribute: name => attributes.has(name),
        setAttribute: name => attributes.add(name),
        removeAttribute: name => attributes.delete(name),
        prepend: element => inserted.push(element)
    };
    let helpers;
    vm.runInNewContext(source.replace(/\}\)\(\);\s*$/, 'publish({ ...catalogArt, markCatalogRow, pageRoute, filterCatalog, searchEntries, buildSearchResult, searchKeyValue, mountCatalog, setPageFocus, ratings, makeRailItem });\n})();'), {
        window, document: { documentElement, hidden: true, createElement: fakeElement, createElementNS: (_, tag) => fakeElement(tag),
            addEventListener: (name, handler) => handlers.set(name, handler) }, AbortController, URL,
        location: { origin: 'https://ridomovie.to', href: 'https://ridomovie.to' + pathname, pathname, hash: '' },
        sessionStorage: { getItem: key => storage.get(key), setItem: (key, value) => storage.set(key, value) },
        MutationObserver: class { observe() {} },
        performance: { getEntriesByType: () => [] },
        ridoTvCatalogStyles: '.rido-tv-layout { color: white; }',
        publish: module => { helpers = module; }
    });
    return { ...helpers, documentElement, handlers, inserted, window };
}

test('the rail uses distinct decorative icons and keeps each destination label on its control', () => {
    const { makeRailItem } = catalogHelpers();
    const entries = [['search', 'Search'], ['home', 'Home'], ['movies', 'Movies'], ['series', 'TV Shows'],
        ['channels', 'Channels'], ['list', 'My Favorites']];
    const paths = new Set();
    for (const [id, label] of entries) {
        const item = makeRailItem(id === 'search' ? 'button' : 'a', id, label);
        const [icon, title] = item.children;
        assert.equal(item.dataset.ridoTvNav, id);
        assert.equal(item.getAttribute('aria-label'), label);
        assert.equal(title.textContent, label);
        assert.equal(icon.tag, 'svg');
        assert.equal(icon.getAttribute('aria-hidden'), 'true');
        assert.equal(icon.getAttribute('viewBox'), '0 0 24 24');
        const drawing = icon.children[0].getAttribute('d');
        assert.match(drawing, /^M/);
        paths.add(drawing);
    }
    assert.equal(paths.size, entries.length);
});

function fakeElement(tag) {
    const attributes = new Map();
    if (tag === 'img') attributes.set('src', '');
    return {
        tag, dataset: {}, children: [], classList: { add() {} },
        get src() { return attributes.get('src'); },
        set src(value) { attributes.set('src', value); },
        getAttribute(name) { return attributes.get(name); },
        hasAttribute(name) { return attributes.has(name); },
        setAttribute(name, value) { attributes.set(name, value); },
        toggleAttribute(name, force) { force ? attributes.set(name, '') : attributes.delete(name); },
        matches(selector) { return selector === 'a[href]' && this.tag === 'a' && !!this.href; },
        closest() { return null; },
        querySelector() { return null; },
        querySelectorAll() { return []; },
        append(...nodes) { this.children.push(...nodes); }
    };
}

test('Home gives Continue Watching initial focus and passes the Featured titles to Movies', () => {
    const storage = new Map();
    const { mountCatalog, setPageFocus } = catalogHelpers('/home-rd1', storage);
    const highlights = { dataset: {}, querySelectorAll: () => [
        featuredCard('/movie/clayface', '/uploads/movies/clayface.webp', 'Clayface'),
        featuredCard('/movie/another', '/uploads/movies/another.webp', 'Another')
    ] };
    const focused = [];
    const historyCard = { getClientRects: () => [{}], focus: () => focused.push('history'), scrollIntoView() {} };
    const appended = [];
    const main = {
        querySelector: () => highlights,
        querySelectorAll: selector => selector === '#tm-history .tm-card, #tm-favorites .tm-card' ? [historyCard] : [],
        prepend: () => assert.fail('Home created a featured banner'),
        append: section => appended.push(section.className)
    };
    mountCatalog(main);
    setPageFocus(main);
    assert.equal(highlights.hidden, true);
    assert.deepEqual(appended, []);
    assert.deepEqual(focused, ['history']);

    const grid = { className: 'catalog-grid' };
    const movies = [grid];
    const moviesCatalog = catalogHelpers('/movies-rd1', storage);
    const moviesMain = {
        querySelector: () => null,
        querySelectorAll: selector => selector === '.rido-tv-feature-card' ? [movies[0].children[1].children[0]] : [],
        prepend: section => movies.unshift(section)
    };
    moviesCatalog.mountCatalog(moviesMain);
    assert.equal(movies[0].className, 'rido-tv-featured');
    assert.equal(movies[1], grid);
    const feature = movies[0].children[1].children[0];
    assert.equal(feature.href, 'https://ridomovie.to/movie/another');
    feature.getClientRects = () => [{}];
    feature.focus = () => focused.push('featured');
    feature.scrollIntoView = () => {};
    assert.equal(moviesCatalog.setPageFocus(moviesMain), feature);
    assert.deepEqual(focused, ['history', 'featured']);
});

test('TV Shows keeps featured titles in a shelf with no separate banner', () => {
    const { mountCatalog } = catalogHelpers('/tv-series-rd1');
    const highlights = { dataset: {}, querySelectorAll: () => [
        featuredCard('/tv/featured', '/uploads/tv/featured.webp', 'Featured')
    ] };
    const appended = [];
    mountCatalog({ querySelector: () => highlights, querySelectorAll: () => [],
        prepend: () => assert.fail('TV Shows created a separate banner'),
        append: section => appended.push(section.className) });
    assert.equal(highlights.hidden, true);
    assert.deepEqual(appended, ['rido-tv-featured']);
});

function featuredCard(href, src, title) {
    const nodes = {
        'a[href^="/movie/"], a[href^="/tv/"]': { getAttribute: () => href },
        img: { getAttribute: () => src, alt: title },
        '.highlight-title': { textContent: title },
        '.highlight-rating': { textContent: 'IMDb 7.5' }
    };
    return { querySelector: selector => nodes[selector] };
}

test('the featured shelf reuses artwork and ratings from valid RidoMovie title cards', () => {
    const { featuredTitle } = catalogHelpers();
    const title = featuredTitle(featuredCard('/movie/example', '/uploads/movies/example.webp', 'Example'));
    assert.equal(title.title, 'Example');
    assert.equal(title.url.href, 'https://ridomovie.to/movie/example');
    assert.equal(title.art.href, 'https://ridomovie.to/uploads/movies/example.webp');
    assert.equal(title.rating, '7.5');
});

test('featured titles reject off-site links and artwork outside the site uploads path', () => {
    const { featuredTitle } = catalogHelpers();
    assert.equal(featuredTitle(featuredCard('https://example.com/movie/x', '/uploads/x.webp', 'X')), null);
    assert.equal(featuredTitle(featuredCard('/movie/x', 'https://ridomovie.to.example.com/uploads/x.webp', 'X')), null);
    assert.equal(featuredTitle(featuredCard('/movie/x', 'javascript:alert(1)', 'X')), null);
    assert.equal(featuredTitle(featuredCard('/movie/x', '/api/player', 'X')), null);
});

test('catalog artwork upgrades only trusted thumbnails and restores the original if needed', () => {
    const { handlers, higherArtwork, upgradeArtwork } = catalogHelpers();
    const original = 'https://ridomovie.to/uploads/tv/series-backdrop-episode.webp';
    const image = fakeElement('img');
    image.src = original;
    upgradeArtwork(image);
    assert.equal(image.src, 'https://ridomovie.to/uploads/tv/series-backdrop-player-mobile.webp');
    assert.equal(image.loading, 'lazy');
    let suppressed = 0;
    handlers.get('error')({ target: image, stopImmediatePropagation() { suppressed++; } });
    assert.equal(image.src, original);
    upgradeArtwork(image);
    assert.equal(image.src, original);
    handlers.get('error')({ target: image, stopImmediatePropagation() { suppressed++; } });
    assert.equal(suppressed, 1);
    assert.equal(higherArtwork('/uploads/movies/example-poster-list.webp').improved,
        'https://ridomovie.to/uploads/movies/example-poster-detail.webp');
    const saved = fakeElement('img');
    saved.src = 'https://ridomovie.to/uploads/movies/example-poster-list.webp';
    upgradeArtwork(saved, true);
    assert.match(saved.src, /backdrop-player-mobile\.webp$/);
    handlers.get('error')({ target: saved, stopImmediatePropagation() {} });
    assert.match(saved.src, /poster-detail\.webp$/);
    handlers.get('error')({ target: saved, stopImmediatePropagation() {} });
    assert.match(saved.src, /poster-list\.webp$/);
    assert.equal(higherArtwork('https://other.example/uploads/tv/series-backdrop-episode.webp'), null);
    assert.equal(higherArtwork(original + '?signed=1'), null);
});

test('a catalog row marks the shared tile container while preserving native cards', () => {
    const { markCatalogRow } = catalogHelpers();
    const anchor = { matches: () => true };
    const second = { matches: () => true };
    const section = { querySelector: () => anchor };
    const row = { children: [anchor, second], dataset: {}, parentElement: section };
    anchor.parentElement = row;
    markCatalogRow(section, 'posters');
    assert.equal(row.dataset.ridoTvRow, 'posters');
    assert.deepEqual(row.children, [anchor, second]);
});

test('CAM quality hides native cards and duplicate saved entries while preserving other qualities', () => {
    const { filterCatalog } = catalogHelpers();
    const movie = titleCard('/movie/first', { quality: 'CAM' });
    const show = titleCard('/tv/series', { quality: ' cam ' });
    const episode = titleCard('/tv/series/season-1/episode-2');
    const featured = titleCard('https://ridomovie.to/movie/first', { kind: 'feature' });
    const hd = titleCard('/movie/camera', { quality: 'HD' });
    const similar = titleCard('/movie/second', { quality: 'HDCAM' });
    const main = { querySelectorAll: () => [episode, movie, show, featured, hd, similar] };
    const hidden = node => node.hasAttribute('data-rido-tv-hide-cam');
    filterCatalog(main);
    assert.deepEqual(main.querySelectorAll().map(hidden), [true, true, true, true, false, false]);
    movie.querySelector = selector => selector === '.badge-quality' ?
        { textContent: 'HD' } : { getAttribute: () => '/movie/first' };
    filterCatalog(main, [movie]);
    assert.equal(hidden(movie), false);
    assert.equal(hidden(featured), false);
});

function titleCard(path, { quality, rating, kind } = {}) {
    const card = fakeElement(kind === 'episode' || kind === 'feature' ? 'a' : 'article');
    const link = { getAttribute: () => path };
    card.setAttribute('href', path);
    card.matches = selector => selector === 'a[href]' ? card.tag === 'a'
        : (selector === '.tm-item' && kind === 'saved') || (selector === '.episode-card' && kind === 'episode');
    card.querySelector = selector => {
        if (selector === '.badge-quality') return { textContent: quality };
        if (selector === '.badge-rating, .highlight-rating') return { textContent: rating };
        if (selector === 'img') return null;
        return link;
    };
    return card;
}

test('the IMDb threshold covers catalog pages, featured titles, episodes and saved titles', () => {
    const storage = new Map();
    const { filterCatalog, ratings } = catalogHelpers('/channels/netflix', storage);
    const cards = [
        titleCard('/movie/weak', { rating: '★ 5.9' }),
        titleCard('/tv/show/season-1/episode-2', { kind: 'episode' }),
        titleCard('/movie/unrated'),
        titleCard('https://ridomovie.to/movie/weak', { kind: 'saved' }),
        titleCard('/movie/featured', { kind: 'feature', rating: 'IMDb 7.5' }),
        titleCard('/tv/show', { rating: '★ 6.0' }),
        titleCard('/tv/other-show/season-1/episode-2', { kind: 'episode' })
    ];
    const render = () => {
        filterCatalog({ querySelectorAll: () => cards });
        return cards.map(card => card.hasAttribute('data-rido-tv-hide-rating'));
    };
    assert.deepEqual(render(), [true, false, true, true, false, false, true]);
    ratings.remember('/tv/other-show', 6.1);
    assert.deepEqual(render(), [true, false, true, true, false, false, false]);
    assert.equal(catalogHelpers('/home-rd1', storage).ratings.passes('/tv/show'), true);
});

test('TV season links use the series IMDb rating in structured title metadata', () => {
    const { ratings } = catalogHelpers();
    const page = {
        querySelector: () => null,
        querySelectorAll: () => [
            { textContent: 'malformed JSON' },
            { textContent: '{"@type":"TVEpisode","aggregateRating":{"ratingValue":9.8}}' },
            { textContent: '{"@type":"TVSeries","aggregateRating":{"ratingValue":5.3}}' }
        ]
    };
    assert.equal(ratings.detailRating(page, '/tv/show'), 5.3);
    assert.equal(ratings.detailRating(page, '/movie/title'), undefined);
});

test('Load More records the existing response scores before rating-less cards are inserted', async () => {
    const { ratings, window } = catalogHelpers('/channels/netflix');
    const list = { movies: [
        { type: 'tv', slug: 'sandman', vote_average: '7.6' },
        { type: 'movie', slug: 'flood', vote_average: '5.4' },
        { type: 'tv', slug: 'unsafe', url: 'https://other.example/tv/unsafe', vote_average: 9 }
    ] };
    window.LoadMoreModule = {
        getConfig: () => ({ baseUrl: '/channels/netflix', pageSlug: 'page', contentType: 'movie' }),
        getCurrentPage: () => 1
    };
    let requests = 0;
    window.fetch = async () => { requests++; return { ok: true, json: async () => list }; };
    ratings.observeLoadMore();
    const options = { headers: { 'X-Requested-With': 'XMLHttpRequest' } };
    const unrelated = await window.fetch('/api/search', options);
    await unrelated.json();
    assert.equal(ratings.passes('/tv/sandman'), false);
    const response = await window.fetch('/channels/netflix/page-2', options);
    assert.equal(await response.json(), list);
    assert.equal(requests, 2);
    assert.equal(ratings.passes('/tv/sandman'), true);
    assert.equal(ratings.passes('/movie/flood'), false);
    assert.equal(ratings.passes('/tv/unsafe'), false);
});

test('Search filters CAM, unrated and low-rated titles and retains eligible titles and people', () => {
    const { searchEntries } = catalogHelpers();
    const camTitles = new Set(['/movie/known-cam']);
    const data = {
        data: [
            { type: 'movie', slug: 'cam-film', title: 'Film', quality: 'CAM', vote_average: 8 },
            { type: 'tv', slug: 'cam-show', title: 'Series', quality: ' cam ', vote_average: 8 },
            { type: 'movie', slug: 'camera', title: 'Camera', quality: 'HD', release_date: '2025-01-01', vote_average: '7.2' },
            { type: 'tv', slug: 'series', title: 'A show', vote_average: '6.0' },
            { type: 'movie', slug: 'known-cam', title: 'A saved result', vote_average: 8 },
            { type: 'tv', slug: 'low-rating', title: 'Another show', vote_average: 5.9 },
            { type: 'movie', slug: 'unrated', title: 'Unknown' },
            { type: 'movie', slug: '../unexpected', title: 'Invalid' },
            null
        ],
        cast: [{ slug: 'cam-person', name: 'Cam' }]
    };
    const result = searchEntries(data, camTitles);
    assert.equal(result.changed, true);
    assert.deepEqual(Array.from(result.entries, entry => entry.href), ['/movie/camera', '/tv/series', '/cast/cam-person']);
    assert.equal(result.entries[0].meta, 'Movie · 2025');
    assert.deepEqual([...camTitles], ['/movie/known-cam', '/movie/cam-film', '/tv/cam-show']);
});

test('the remote search keyboard types, deletes, clears, and caps a query', () => {
    const { searchKeyValue } = catalogHelpers();
    assert.equal(searchKeyValue('star', ' '), 'star ');
    assert.equal(searchKeyValue('star ', 'w'), 'star w');
    assert.equal(searchKeyValue('star w', 'delete'), 'star ');
    assert.equal(searchKeyValue('star wars', 'clear'), '');
    assert.equal(searchKeyValue('a'.repeat(120), 'z').length, 120);
});

test('search results mark movies and series for direct playback and leave people as browse links', () => {
    const { buildSearchResult } = catalogHelpers();
    const link = href => buildSearchResult({ href, label: 'Result' });
    assert.equal(link('/movie/example').dataset.ridoTvPlay, '');
    assert.equal(link('/tv/example').dataset.ridoTvPlay, '');
    assert.equal(link('/cast/example').dataset.ridoTvPlay, undefined);
    assert.equal(link('https://other.example/movie/example').dataset.ridoTvPlay, undefined);
});

test('the TV stylesheet covers the document before DOMContentLoaded and releases an empty page', () => {
    const { documentElement, handlers, inserted } = catalogHelpers();
    assert.equal(documentElement.hasAttribute('data-rido-tv-loading'), true);
    assert.equal(inserted[0].tag, 'style');
    assert.equal(inserted[0].dataset.testSkedpal, 'rido-tv-theme');
    handlers.get('DOMContentLoaded')();
    assert.equal(documentElement.hasAttribute('data-rido-tv-loading'), false);
});

test('genre and year routes retain their Movies or TV Shows navigation context', () => {
    const { pageRoute } = catalogHelpers();
    assert.equal(pageRoute('/genre/action/tv'), 'series');
    assert.equal(pageRoute('/genre/action'), 'movies');
    assert.equal(pageRoute('/year/2026/movies'), 'movies');
    assert.equal(pageRoute('/tv/show/season-1/episode-2'), 'detail');
    assert.equal(pageRoute('/discover'), 'browse');
});

test('the Channels route marks streaming service tiles for directional navigation', () => {
    const { markCatalogRow, pageRoute } = catalogHelpers('/channels');
    let wanted;
    const anchor = { matches: selector => selector.includes('a.channel-card') };
    const second = { matches: anchor.matches };
    const grid = { dataset: {}, children: [anchor, second], querySelector: selector => { wanted = selector; return anchor; } };
    anchor.parentElement = grid;
    assert.equal(pageRoute('/channels'), 'channels');
    assert.equal(pageRoute('/channels/netflix/page-2'), 'channels');
    markCatalogRow(grid, 'grid');
    assert.match(wanted, /a\.channel-card/);
    assert.equal(grid.dataset.ridoTvRow, 'grid');
});
