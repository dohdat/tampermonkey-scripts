const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const test = require('node:test');
const vm = require('node:vm');

const filename = require.resolve('./src/main/assets/tv-catalog-discover.js');
const source = readFileSync(filename, 'utf8');
const countryFilters = ['229', '118', '47', '76'];
const discover = vm.runInNewContext(
    source + '\n({ tvDiscoverType, tvDiscoverRotation, tvDiscoverCandidates, tvDiscoverSelect, tvDiscoverLoadBatch, tvDiscoverFindShelf })',
    {}, { filename }
);

function entry(id, extra = {}) {
    return { id: 'tt' + id, href: '/tv/title-' + id, title: 'Title ' + id, ...extra };
}

function countryPage(items, hasMore = false) {
    return { items, hasMore };
}

test('reopening either tab advances through the full shuffled year rotation on the same day', () => {
    const { tvDiscoverType, tvDiscoverRotation } = discover;
    const date = new Date(2026, 11, 24);
    const filters = Array.from({ length: 22 }, (_, index) => 2006 + index).concat('pre-2006');
    for (const type of ['movie', 'tv']) {
        let previous;
        const years = [];
        for (let i = 0; i < filters.length; i++) {
            const rotation = tvDiscoverRotation(date, type, previous, false, () => (i + 1) / 30);
            assert.notEqual(rotation.years[0], previous?.year);
            assert.notEqual(rotation.seed, previous?.seed);
            const year = rotation.years[0];
            years.push(year);
            previous = { year, seed: rotation.seed, remaining: rotation.remaining.filter(candidate => candidate !== year) };
        }
        assert.deepEqual(new Set(years), new Set(filters));
    }
    assert.equal(tvDiscoverType('/movies-rd1'), 'movie');
    assert.equal(tvDiscoverType('/tv-series-rd1'), 'tv');
    for (const path of ['/channels', '/home-rd1', '/year/2025/movie', '/tv/a-show', '/movies-rd1/page-2']) {
        assert.equal(tvDiscoverType(path), '');
    }
});

test('returning from a title keeps the prior year and poster order', () => {
    const first = discover.tvDiscoverRotation(new Date(2026, 11, 24), 'tv', null, false, () => 0.1);
    const year = first.years[0];
    const prior = { year, seed: first.seed, remaining: first.remaining.filter(candidate => candidate !== year) };
    const resume = discover.tvDiscoverRotation(new Date(2026, 11, 24), 'tv', prior, true, () => 0.8);
    const reopened = discover.tvDiscoverRotation(new Date(2026, 11, 24), 'tv', prior, false, () => 0.8);
    assert.deepEqual([...resume.years], [year]);
    assert.equal(resume.seed, first.seed);
    assert.notEqual(reopened.seed, first.seed);
    assert.notEqual(reopened.years[0], year);
    const entries = Array.from({ length: 16 }, (_, i) => entry(1000001 + i));
    const scores = Object.fromEntries(entries.map(item => [item.id, 8]));
    const order = seed => Array.from(discover.tvDiscoverSelect([entries], scores, seed), item => item.id);
    assert.deepEqual(order(first.seed), order(resume.seed));
    assert.notDeepEqual(order(first.seed), order(reopened.seed));
});

test('validates live catalog titles and artwork before constructing cards', () => {
    const base = {
        type: 'tv', status: 'published', title: ' A show ', slug: 'a-show-2026', quality: 'HD',
        imdb_id: 'tt1234567', release_date: '2026-12-01', poster_path: '/uploads/tv/poster.webp'
    };
    const safeSiteUrl = value => {
        const url = new URL(value, 'https://ridomovie.to');
        return url.origin === 'https://ridomovie.to' ? url : null;
    };
    const rows = [
        base, { ...base, type: 'movie' }, { ...base, status: 'draft' }, { ...base, quality: 'CAM' },
        { ...base, release_date: '2027-01-01' }, { ...base, release_date: '2026-12-31' },
        { ...base, slug: '../channels' }, { ...base, imdb_id: 'invalid' },
        { ...base, slug: 'second-title', poster_path: 'https://outside.example/upload.webp' }
    ];
    const cards = discover.tvDiscoverCandidates(rows, 'tv', 2026, '2026-12-24', quality => quality === 'CAM', safeSiteUrl);
    assert.equal(cards.length, 2);
    assert.equal(cards[0].href, '/tv/a-show-2026');
    assert.equal(cards[0].title, 'A show');
    assert.equal(cards[0].art, 'https://ridomovie.to/uploads/tv/poster.webp');
    assert.equal(cards[1].art, '');

    const old = discover.tvDiscoverCandidates([
        { ...base, release_date: '2005-12-31' }, { ...base, release_date: '2006-01-01' }
    ], 'tv', 'pre-2006', '2026-12-24', () => false, safeSiteUrl);
    assert.equal(old.length, 1);
    const nextYear = { ...base, release_date: '2027-02-23' };
    assert.equal(discover.tvDiscoverCandidates([nextYear], 'tv', 2027, '2026-12-24', () => false, safeSiteUrl).length, 0);
    assert.equal(discover.tvDiscoverCandidates([nextYear], 'tv', 2027, '2027-06-01', () => false, safeSiteUrl).length, 1);
});

test('selects only IMDb scores strictly above seven and gives both countries room', () => {
    const us = [entry(1000001), entry(1000002), entry(1000003), entry(1000004), entry(1000005)];
    const korea = [entry(1000003), entry(1000006), entry(1000007), entry(1000008)];
    const scores = { tt1000001: 7, tt1000002: 6.9, tt1000003: 8, tt1000004: 7.1,
        tt1000005: 10, tt1000006: 9, tt1000007: 7.5 };
    const selected = discover.tvDiscoverSelect([us, korea], scores, 'movie:100:2026');
    assert.equal(selected.length, 5);
    assert.equal(new Set(selected.map(item => item.id)).size, 5);
    assert.ok(selected.every(item => item.score > 7));
    assert.equal(selected.some(item => item.id === 'tt1000008'), false);
    assert.ok(selected.slice(0, 3).some(item => ['tt1000006', 'tt1000007'].includes(item.id)));
    assert.deepEqual(selected, discover.tvDiscoverSelect([us, korea], scores, 'movie:100:2026'));
});

test('skips empty years and keeps a verified year even when one country is sparse or unavailable', async () => {
    const title = entry(1000001);
    const requests = [];
    const signals = new AbortController();
    const shelf = await discover.tvDiscoverFindShelf({
        rotation: { seed: 'tv:100', years: [2027, 2026, 2025] },
        signal: signals.signal,
        loadCountry: async (year, country) => {
            requests.push([year, country]);
            if (year === 2027) return countryPage([]);
            if (year === 2026 && country === '229') throw new Error('Temporary failure');
            return countryPage(year === 2026 ? [title] : []);
        },
        lookupRatings: async () => ({ [title.id]: 7.2 })
    });
    assert.deepEqual(requests, [2027, 2026].flatMap(year => countryFilters.map(country => [year, country])));
    assert.equal(shelf.year, 2026);
    assert.equal(shelf.items[0].score, 7.2);
    assert.deepEqual([...shelf.tried], [2027, 2026]);
});

test('uses the previous year only after alternatives run out and changes its leading poster', async () => {
    const entries = [entry(1000001), entry(1000002), entry(1000003)];
    const scores = Object.fromEntries(entries.map(item => [item.id, 8]));
    const seed = 'tv:100';
    const previousLead = discover.tvDiscoverSelect([entries, []], scores, seed + ':2026')[0].id;
    const shelf = await discover.tvDiscoverFindShelf({
        rotation: { seed, years: [2027, 2010, 2026], previousYear: 2026, previousLead },
        signal: new AbortController().signal,
        loadCountry: async (year, country) => countryPage(year === 2026 && country === '229' ? entries : []),
        lookupRatings: async () => scores
    });
    assert.deepEqual([...shelf.tried], [2027, 2010, 2026]);
    assert.equal(shelf.year, 2026);
    assert.notEqual(shelf.items[0].id, previousLead);
});

test('verifies and interleaves a full page from all four countries in one ratings request', async () => {
    let countryRequests = 0;
    const ratingRequests = [];
    const options = {
        rotation: { seed: 'tv:100', years: [2026, 2025, 2024] },
        signal: new AbortController().signal,
        loadCountry: async (_year, country) => {
            countryRequests++;
            const start = 1000001 + countryFilters.indexOf(country) * 32;
            return countryPage(Array.from({ length: 32 }, (_, index) => entry(start + index)));
        }
    };
    const ready = await discover.tvDiscoverFindShelf({ ...options, lookupRatings: async ids => {
        ratingRequests.push(ids.length);
        return Object.fromEntries(ids.map(id => [id, 8]));
    } });
    assert.deepEqual(ratingRequests, [128]);
    assert.equal(ready.items.length, 128);
    assert.equal(new Set(ready.items.slice(0, 4).map(item => Math.floor((Number(item.id.slice(2)) - 1000001) / 32))).size, 4);
    assert.equal(countryRequests, 4);
    const unavailable = await discover.tvDiscoverFindShelf({ ...options, lookupRatings: async () => null });
    assert.equal(unavailable, undefined);
    assert.equal(countryRequests, 8);
});

test('does not apply a shelf after navigation aborts an outstanding lookup', async () => {
    const controller = new AbortController();
    const title = entry(1000001);
    const shelf = await discover.tvDiscoverFindShelf({
        rotation: { seed: 'tv:100', years: [2026] },
        signal: controller.signal,
        loadCountry: async () => countryPage([title]),
        lookupRatings: async () => {
            controller.abort();
            return { [title.id]: 9 };
        }
    });
    assert.equal(shelf, undefined);
});

test('paginates countries independently and keeps every verified title while removing duplicates', async () => {
    const usa = Array.from({ length: 16 }, (_, i) => entry(1000001 + i));
    const korea = [entry(1000016), entry(1000017)];
    const first = await discover.tvDiscoverLoadBatch({
        year: 2010, pages: new Map([['229', 1], ['118', 1]]), seed: '2010',
        signal: new AbortController().signal,
        loadCountry: async (_year, country) => country === '229' ? countryPage(usa, true) : countryPage(korea),
        lookupRatings: async ids => Object.fromEntries(ids.map(id => [id, 8]))
    });
    assert.equal(first.items.length, 17);
    assert.equal(new Set(first.items.map(item => item.id)).size, 17);
    assert.deepEqual([...first.pages.keys()], ['229']);
    assert.equal(first.pages.get('229'), 2);

    const next = await discover.tvDiscoverLoadBatch({
        year: 2010, pages: first.pages, shown: first.items, seed: '2010',
        signal: new AbortController().signal,
        loadCountry: async (_year, country, page) => {
            assert.equal(country, '229');
            assert.equal(page, 2);
            return countryPage([entry(1000001), entry(1000018)]);
        },
        lookupRatings: async ids => Object.fromEntries(ids.map(id => [id, 8]))
    });
    assert.deepEqual(Array.from(next.items, item => item.id), ['tt1000018']);
    assert.equal(next.pages.size, 0);
});

test('Discover only pages near the grid end and stops on challenges or rate limits', async () => {
    const origin = 'https://ridomovie.to';
    const pending = [];
    const frames = new Map();
    const queries = [];
    const storage = new Map();
    let releaseNextPage;
    const nextPage = new Promise(resolve => { releaseNextPage = resolve; });
    let repeatPage = false;
    let blockedBy;
    let bottom = 2200;
    let dialogOpen = false;
    let nextFrame = 0;
    const window = new EventTarget();
    const document = Object.assign(new EventTarget(), { querySelector: () => dialogOpen ? {} : null });
    const context = {
        AbortSignal, AbortController, URL, URLSearchParams, location: { origin }, document, window, innerHeight: 720,
        Date: class extends Date { constructor(...args) { super(...(args.length ? args : [2027, 11, 24])); } },
        localStorage: { getItem: key => storage.get(key), setItem: (key, value) => storage.set(key, value) },
        setTimeout: callback => pending.push(callback),
        clearTimeout() {},
        requestAnimationFrame(callback) { frames.set(++nextFrame, callback); return nextFrame; },
        cancelAnimationFrame(id) { frames.delete(id); },
        fetch: async url => {
            queries.push(url);
            const year = url.searchParams.get('years');
            const country = url.searchParams.get('country');
            const page = Number(url.searchParams.get('page'));
            if (page > 1) await nextPage;
            if (page > 1 && blockedBy) {
                return { ok: false, status: blockedBy === 'rate limit' ? 429 : 403,
                    headers: { get: name => name === 'cf-mitigated' && blockedBy === 'challenge' ? 'challenge' : null } };
            }
            const usa = Array.from({ length: 32 }, (_, i) => 1000001 + i);
            const countryTitles = {
                '229': usa,
                '118': Array.from({ length: 13 }, (_, i) => 1000040 + i),
                '47': [1000060, 1000061, 1000062],
                '76': [1000070, 1000071, 1000072]
            };
            const ids = page === 2 && !repeatPage ? [1000001, ...Array.from({ length: 31 }, (_, i) => 1000100 + i)]
                : countryTitles[country];
            return { ok: true, text: async () => JSON.stringify({ success: true, page, data: ids.map(number => ({
                type: 'movie', status: 'published', title: 'Title ' + number, slug: 'title-' + number,
                release_date: (year === 'pre-2006' ? '2005' : year) + '-01-01',
                imdb_id: 'tt' + number, vote_average: 10
            })) }) };
        }
    };
    const mount = vm.runInNewContext(source + '\nmountTvDiscover', context, { filename });
    function create(tag, type, textContent) {
        const attributes = new Map();
        return Object.assign(new EventTarget(), { tag, type, textContent, dataset: {}, children: [], isConnected: true, classList: { add() {} },
            getAttribute: name => attributes.get(name),
            setAttribute: (name, value) => attributes.set(name, value),
            hasAttribute: name => attributes.has(name),
            removeAttribute: name => attributes.delete(name),
            contains(node) { return this.children.includes(node); },
            getBoundingClientRect: () => ({ bottom }),
            append(...children) { this.children.push(...children); },
            prepend(...children) { this.children.unshift(...children); },
            replaceChildren(...children) { this.children = children; }
        });
    }
    function runFrame() {
        const [id, callback] = frames.entries().next().value;
        frames.delete(id);
        return callback();
    }
    const main = create('main');
    const currentPage = new AbortController();
    const bridge = {
        postMessage(raw) {
            const request = JSON.parse(raw);
            const scores = { tt1000001: 7, tt1000002: 6.9 };
            this.onmessage({ data: JSON.stringify({ id: request.id,
                ratings: Object.fromEntries(request.titles.map(id => [id, scores[id] ?? 8.2])) }) });
        }
    };
    mount(main, { type: 'movie', create, safeSiteUrl: path => new URL(path, origin), isCam: () => false,
        signal: currentPage.signal, bridge, showScoreBadge: (card, score) => { card.score = score; },
        onReady() {} });
    const [section] = main.children;
    const [header, grid] = section.children;
    const [heading, count] = header.children;
    assert.equal(section.getAttribute('aria-busy'), 'true');
    assert.equal(grid.getAttribute('aria-hidden'), 'true');
    assert.ok(grid.children.every(card => card.tag === 'div'));
    await pending[0]();
    assert.equal(grid.dataset.ridoTvRow, 'grid');
    assert.equal(grid.hasAttribute('aria-hidden'), false);
    assert.equal(section.hasAttribute('aria-busy'), false);
    assert.equal(count.textContent, '49 titles');
    assert.match(heading.textContent, /^Discover · (?:Pre-)?\d{4}$/);
    assert.deepEqual([...new Set(queries.map(url => url.searchParams.get('country')))], countryFilters);
    assert.equal(queries.length, 4);
    assert.equal(frames.size, 0);
    window.dispatchEvent(new Event('scroll'));
    await runFrame();
    assert.equal(queries.length, 4);
    bottom = 900;
    dialogOpen = true;
    grid.dispatchEvent(new Event('focusin'));
    await runFrame();
    assert.equal(queries.length, 4);
    dialogOpen = false;
    document.dispatchEvent(new Event('close'));
    const loading = runFrame();
    assert.equal(queries.length, 5);
    assert.equal(count.textContent, '49 titles');
    releaseNextPage();
    await loading;
    assert.equal(bridge.onmessage, null);
    assert.ok(queries.every(url => url.pathname === '/api/discover/filter' && url.searchParams.get('min_rating') === '0'));
    assert.equal(queries.at(-1).searchParams.get('country'), '229');
    assert.equal(queries.at(-1).searchParams.get('page'), '2');
    assert.equal(count.textContent, '50 titles');
    assert.equal(grid.children.length, 50);
    assert.ok(grid.children.every(card => card.tag === 'a' && card.score > 7));
    assert.equal(new Set(grid.children.map(card => card.href)).size, 50);
    const firstYear = queries[0].searchParams.get('years');
    currentPage.abort();
    repeatPage = true;
    for (const block of [undefined, 'challenge', 'rate limit']) {
        blockedBy = block;
        const next = new AbortController();
        const newMain = create('main');
        const start = queries.length;
        mount(newMain, { type: 'movie', create, safeSiteUrl: path => new URL(path, origin), isCam: () => false,
            signal: next.signal, bridge, showScoreBadge() {}, onReady() {} });
        await pending.at(-1)();
        const newGrid = newMain.children[0].children[1];
        assert.equal(queries.length, start + 4);
        newGrid.dispatchEvent(new Event('focusin'));
        await runFrame();
        assert.equal(queries.length, start + 5);
        assert.equal(newGrid.children.length, 49);
        window.dispatchEvent(new Event('scroll'));
        assert.equal(frames.size, 0);
        next.abort();
    }
    assert.notEqual(queries[5].searchParams.get('years'), firstYear);
    const stored = JSON.parse(storage.get('rido_tv_discover_rotation_v1:movie'));
    assert.deepEqual(Object.keys(stored).sort(), ['lead', 'remaining', 'seed', 'year']);
});
