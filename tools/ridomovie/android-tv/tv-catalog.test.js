const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const test = require('node:test');
const vm = require('node:vm');

const source = readFileSync(require.resolve('./src/main/assets/tv-catalog.js'), 'utf8');

function catalogHelpers(pathname = '/home-rd1') {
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
    vm.runInNewContext(source.replace(/\}\)\(\);\s*$/, 'publish({ featuredTitle, markCatalogRow, pageRoute, filterCatalog, searchEntries, searchKeyValue, mountCatalog, setPageFocus });\n})();'), {
        window, document: { documentElement, createElement: tag => ({
            tag, dataset: {}, classList: { add() {} }, append() {}
        }),
            addEventListener: (name, handler) => handlers.set(name, handler) }, AbortController, URL,
        location: { origin: 'https://ridomovie.to', href: 'https://ridomovie.to' + pathname, pathname, hash: '' },
        MutationObserver: class { observe() {} },
        performance: { getEntriesByType: () => [] },
        ridoTvCatalogStyles: '.rido-tv-layout { color: white; }',
        publish: module => { helpers = module; }
    });
    return { ...helpers, documentElement, handlers, inserted };
}

test('Home hides the large featured banner and gives Continue Watching initial focus', () => {
    const { mountCatalog, setPageFocus } = catalogHelpers();
    const highlights = { dataset: {}, querySelectorAll: () => [
        featuredCard('/movie/clayface', '/uploads/movies/clayface.webp', 'Clayface'),
        featuredCard('/movie/another', '/uploads/movies/another.webp', 'Another')
    ] };
    const focused = [];
    const historyCard = { getClientRects: () => [{}], focus: () => focused.push('history'), scrollIntoView() {} };
    const appended = [];
    const main = {
        querySelector: () => highlights,
        querySelectorAll: selector => selector === '#tm-history .tm-card' ? [historyCard] : [],
        prepend: () => assert.fail('Home created a featured banner'),
        append: section => appended.push(section.className)
    };
    mountCatalog(main);
    setPageFocus(main);
    assert.equal(highlights.hidden, true);
    assert.deepEqual(appended, ['rido-tv-featured']);
    assert.deepEqual(focused, ['history']);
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
    function card(path, quality, anchor = false) {
        const attributes = new Set();
        const link = { getAttribute: () => path };
        return {
            ...link,
            dataset: {},
            matches: () => anchor,
            querySelector: selector => selector === '.badge-quality' ? { textContent: quality } : link,
            hasAttribute: name => attributes.has(name),
            toggleAttribute: (name, force) => force ? attributes.add(name) : attributes.delete(name)
        };
    }
    const movie = card('/movie/first', 'CAM');
    const show = card('/tv/series', ' cam ');
    const episode = card('/tv/series/season-1/episode-2');
    const featured = card('https://ridomovie.to/movie/first', undefined, true);
    const hd = card('/movie/camera', 'HD');
    const similar = card('/movie/second', 'HDCAM');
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

test('Search filters CAM movies and shows and retains HD titles, people, and titles with no tag', () => {
    const { searchEntries } = catalogHelpers();
    const camTitles = new Set(['/movie/known-cam']);
    const data = {
        data: [
            { type: 'movie', slug: 'cam-film', title: 'Film', quality: 'CAM' },
            { type: 'tv', slug: 'cam-show', title: 'Series', quality: ' cam ' },
            { type: 'movie', slug: 'camera', title: 'Camera', quality: 'HD', release_date: '2025-01-01' },
            { type: 'tv', slug: 'series', title: 'A show' },
            { type: 'movie', slug: 'known-cam', title: 'A saved result' },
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
