const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const test = require('node:test');
const vm = require('node:vm');

const filename = require.resolve('./src/main/assets/tv-catalog-discover.js');
const source = readFileSync(filename, 'utf8');
const watchedTitlesSource = readFileSync(require.resolve('./src/main/assets/tv-watched-titles.js'), 'utf8');
const ratingsSource = readFileSync(require.resolve('./src/main/assets/tv-catalog-ratings.js'), 'utf8');
const countryFilters = ['229', '118', '47', '76', '110'];
const discover = vm.runInNewContext(
    ratingsSource + '\n' + source + '\n({ tvDiscoverType, tvDiscoverRotation, tvDiscoverCandidates, tvDiscoverSelect, tvDiscoverLoadBatch, tvDiscoverFindShelf })',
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

test('cached shelves validate their age, title paths, artwork and pagination before reuse', () => {
    const now = Date.UTC(2026, 11, 24);
    const item = { id: 'tt1000001', href: '/movie/example', title: 'Example', score: 8.2,
        countries: ['USA', 'Unknown'], art: 'https://outside.example/uploads/movies/cover.webp' };
    const shelf = { year: 2026, seed: 'movie:12',
        items: [item, { ...item }, { ...item, href: '/tv/wrong-tab' }, { ...item, href: '//outside.example' }],
        pages: [['229', 2], ['118', -1], ['invalid', 2]] };
    let saved = { checkedAt: now - 1000, shelf };
    const read = vm.runInNewContext(ratingsSource + '\n' + source + '\ntvDiscoverReadShelf', {
        localStorage: { getItem: () => JSON.stringify(saved) }
    });
    const resolveArt = value => {
        const url = new URL(value, 'https://ridomovie.to');
        return url.origin === 'https://ridomovie.to' ? url : null;
    };
    const cached = read('movie', resolveArt, now);
    assert.equal(cached.shelf.items.length, 1);
    assert.equal(cached.shelf.items[0].href, '/movie/example');
    assert.equal(cached.shelf.items[0].art, '');
    assert.deepEqual([...cached.shelf.items[0].countries], ['USA']);
    assert.equal(cached.shelf.pages.size, 1);
    assert.equal(cached.shelf.pages.get('229'), 2);
    saved = { ...saved, checkedAt: now + 1 };
    assert.equal(read('movie', resolveArt, now), undefined);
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
        { ...base, slug: 'second-title', poster_path: 'https://outside.example/upload.webp' },
        { ...base, slug: 'rido-only', imdb_id: null, vote_average: '8.2' }
    ];
    const cards = discover.tvDiscoverCandidates(rows, 'tv', 2026, '2026-12-24', quality => quality === 'CAM', safeSiteUrl);
    assert.equal(cards.length, 3);
    assert.equal(cards[0].href, '/tv/a-show-2026');
    assert.equal(cards[0].title, 'A show');
    assert.equal(cards[0].art, 'https://ridomovie.to/uploads/tv/poster.webp');
    assert.equal(cards[1].art, '');
    assert.equal(cards[2].id, '/tv/rido-only');
    assert.equal(cards[2].ridoScore, 8.2);

    const old = discover.tvDiscoverCandidates([
        { ...base, release_date: '2005-12-31' }, { ...base, release_date: '2006-01-01' }
    ], 'tv', 'pre-2006', '2026-12-24', () => false, safeSiteUrl);
    assert.equal(old.length, 1);
    const nextYear = { ...base, release_date: '2027-02-23' };
    assert.equal(discover.tvDiscoverCandidates([nextYear], 'tv', 2027, '2026-12-24', () => false, safeSiteUrl).length, 0);
    assert.equal(discover.tvDiscoverCandidates([nextYear], 'tv', 2027, '2027-06-01', () => false, safeSiteUrl).length, 1);
});

test('uses the preferred score above seven and gives both countries room', () => {
    const us = [entry(1000001), entry(1000002, { ridoScore: 10 }), entry(1000003, { ridoScore: 10 }),
        entry(1000004), entry(1000005)];
    const korea = [entry(1000003), entry(1000006), entry(1000007), entry(1000008),
        entry(1000009, { ridoScore: 8.4 }), entry(1000010, { ridoScore: 7 }),
        entry(1000011, { imdbScore: 6.8, ridoScore: 9 })];
    const scores = { tt1000001: 7, tt1000002: 6.9, tt1000003: 8, tt1000004: 7.1,
        tt1000005: 10, tt1000006: 9, tt1000007: 7.5 };
    const selected = discover.tvDiscoverSelect([us, korea], scores, 'movie:100:2026');
    assert.equal(selected.length, 6);
    assert.equal(new Set(selected.map(item => item.id)).size, 6);
    assert.ok(selected.every(item => item.score > 7));
    assert.equal(selected.some(item => item.id === 'tt1000008'), false);
    assert.equal(selected.find(item => item.id === 'tt1000003').score, 8);
    assert.equal(selected.find(item => item.id === 'tt1000009').score, 8.4);
    assert.equal(selected.find(item => item.id === 'tt1000009').imdbScore, undefined);
    assert.ok(!selected.some(item => ['tt1000002', 'tt1000010', 'tt1000011'].includes(item.id)));
    assert.ok(selected.slice(0, 3).some(item => ['tt1000006', 'tt1000007', 'tt1000009'].includes(item.id)));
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

test('verifies and interleaves a full page from all five countries in one ratings request', async () => {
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
    assert.deepEqual(ratingRequests, [160]);
    assert.equal(ready.items.length, 160);
    assert.deepEqual(new Set(ready.items.slice(0, 5).map(item => item.countries[0])),
        new Set(['USA', 'South Korea', 'China', 'UK', 'Japan']));
    assert.equal(countryRequests, 5);
});

test('can build a shelf from cached IMDb and Rido ratings during an IMDb outage', async () => {
    const fallback = entry(1000001, { ridoScore: 8.2 });
    const noId = { id: '/tv/no-id', href: '/tv/no-id', ridoScore: 8.6 };
    const cached = entry(1000002, { imdbScore: 8.5, ridoScore: 6.9 });
    const shelf = await discover.tvDiscoverFindShelf({
        rotation: { seed: 'tv:100', years: [2026] },
        signal: new AbortController().signal,
        loadCountry: async () => countryPage([fallback, noId, cached]),
        lookupRatings: async ids => {
            assert.deepEqual([...ids], [fallback.id]);
            return null;
        }
    });
    const scores = new Map(shelf.items.map(item => [item.id, item.score]));
    assert.equal(scores.get(fallback.id), 8.2);
    assert.equal(scores.get(noId.id), 8.6);
    assert.equal(scores.get(cached.id), 8.5);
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

test('Discover skips watched titles before rating lookup and checks later pages of the same year', async () => {
    const watched = entry(1000001);
    const unwatched = entry(1000002);
    const requested = [];
    const shelf = await discover.tvDiscoverFindShelf({
        rotation: { seed: 'tv:100', years: [2026, 2025] },
        signal: new AbortController().signal,
        isUnwatched: item => item.href !== watched.href,
        loadCountry: async (year, country, page) => {
            assert.equal(year, 2026);
            if (country !== '229') return countryPage([]);
            return page === 1 ? countryPage([watched], true) : countryPage([watched, unwatched]);
        },
        lookupRatings: async ids => {
            requested.push(...ids);
            return { [unwatched.id]: 8 };
        }
    });
    assert.equal(shelf.year, 2026);
    assert.deepEqual(requested, [unwatched.id]);
    assert.deepEqual(Array.from(shelf.items, item => item.id), [unwatched.id]);
});

test('Discover reuses its shelf for an hour, pages near the end, and backs off on failures', async () => {
    const origin = 'https://ridomovie.to';
    const pending = [];
    const frames = new Map();
    const queries = [];
    const pageSignals = [];
    const storage = new Map([['rido_tv_watched_titles_v1', '["movie:title-1000003"]']]);
    let releaseNextPage;
    const nextPage = new Promise(resolve => { releaseNextPage = resolve; });
    let repeatPage = false;
    let blockedBy;
    let failRefresh = false;
    let bottom = 2200;
    let dialogOpen = false;
    let nextFrame = 0;
    let now = new Date(2027, 11, 24).getTime();
    const hour = 60 * 60 * 1000;
    const remoteClick = new Event('click');
    const window = new EventTarget();
    const document = Object.assign(new EventTarget(), { querySelector: () => dialogOpen ? {} : null });
    const context = {
        AbortSignal, AbortController, EventTarget, Event, URL, URLSearchParams, location: { origin }, document, window, innerHeight: 720,
        Date: class extends Date {
            constructor(...args) { super(...(args.length ? args : [now])); }
            static now() { return now; }
        },
        localStorage: { getItem: key => storage.get(key), setItem: (key, value) => storage.set(key, value) },
        tvActivatedClick: event => event === remoteClick,
        setTimeout: callback => pending.push(callback),
        clearTimeout() {},
        requestAnimationFrame(callback) { frames.set(++nextFrame, callback); return nextFrame; },
        cancelAnimationFrame(id) { frames.delete(id); },
        fetch: async (url, { signal }) => {
            queries.push(url);
            const year = url.searchParams.get('years');
            const country = url.searchParams.get('country');
            const page = Number(url.searchParams.get('page'));
            if (page > 1) {
                pageSignals.push(signal);
                await nextPage;
            }
            if (failRefresh || (page > 1 && blockedBy)) {
                return { ok: false, status: blockedBy === 'rate limit' ? 429 : 403,
                    headers: { get: name => name === 'cf-mitigated' && (failRefresh || blockedBy === 'challenge') ? 'challenge' : null } };
            }
            const usa = Array.from({ length: 32 }, (_, i) => 1000001 + i);
            const countryTitles = {
                '229': usa,
                '118': Array.from({ length: 13 }, (_, i) => 1000040 + i),
                '47': [1000060, 1000061, 1000062],
                '76': [1000070, 1000071],
                '110': [1000071, 1000072]
            };
            const ids = page === 2 && !repeatPage ? [1000001, ...Array.from({ length: 31 }, (_, i) => 1000100 + i)]
                : countryTitles[country];
            return { ok: true, text: async () => JSON.stringify({ success: true, page, data: ids.map(number => ({
                type: url.searchParams.get('type'), status: 'published', title: 'Title ' + number, slug: 'title-' + number,
                release_date: (year === 'pre-2006' ? '2005' : year) + '-01-01',
                imdb_id: 'tt' + number, vote_average: 10
            })) }) };
        }
    };
    const { mountTvDiscover: mount, tvWatchedTitles, createTvImdbLookup } = vm.runInNewContext(
        watchedTitlesSource + '\n' + ratingsSource + '\n' + source + '\n({ mountTvDiscover, tvWatchedTitles, createTvImdbLookup })',
        context, { filename }
    );
    function create(tag, type, textContent) {
        const attributes = new Map();
        return Object.assign(new EventTarget(), { tag, type, textContent, dataset: {}, children: [], isConnected: true, classList: { add() {} },
            getAttribute: name => attributes.get(name),
            setAttribute: (name, value) => attributes.set(name, value),
            hasAttribute: name => attributes.has(name),
            removeAttribute: name => attributes.delete(name),
            contains(node) { return this.children.includes(node); },
            getBoundingClientRect: () => ({ bottom }),
            append(...children) {
                for (const child of children) child.parent = this;
                this.children.push(...children);
            },
            focus() { document.activeElement = this; },
            remove() { this.parent.children = this.parent.children.filter(child => child !== this); },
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
    let ratingRequests = 0;
    const bridge = {
        postMessage(raw) {
            ratingRequests++;
            const request = JSON.parse(raw);
            const scores = { tt1000001: 7, tt1000002: 6.9 };
            this.onmessage({ data: JSON.stringify({ id: request.id,
                ratings: Object.fromEntries(request.titles.map(id => [id, scores[id] ?? 8.2])) }) });
        }
    };
    const lookupImdb = createTvImdbLookup(bridge);
    mount(main, { type: 'movie', create, safeSiteUrl: path => new URL(path, origin), isCam: () => false,
        signal: currentPage.signal, lookupImdb, showScoreBadge: (card, score) => { card.score = score; },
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
    assert.equal(count.textContent, '48 titles');
    const countryLabel = id => grid.children.find(card => card.href === '/movie/title-' + id)?.children[1]?.children[1];
    assert.equal(countryLabel(1000072).type, 'discover-country');
    assert.equal(countryLabel(1000072).textContent, 'Japan');
    assert.equal(countryLabel(1000071).textContent, 'UK · Japan');
    assert.equal(grid.children.some(card => card.href === '/movie/title-1000003'), false);
    assert.match(heading.textContent, /^Discover · (?:Pre-)?\d{4}$/);
    assert.deepEqual([...new Set(queries.map(url => url.searchParams.get('country')))], countryFilters);
    assert.equal(queries.length, 5);
    assert.equal(frames.size, 0);
    window.dispatchEvent(new Event('scroll'));
    await runFrame();
    assert.equal(queries.length, 5);
    bottom = 900;
    dialogOpen = true;
    grid.dispatchEvent(new Event('focusin'));
    await runFrame();
    assert.equal(queries.length, 5);
    dialogOpen = false;
    document.dispatchEvent(new Event('close'));
    const loading = runFrame();
    assert.equal(queries.length, 6);
    assert.equal(count.textContent, '48 titles');
    dialogOpen = true;
    window.dispatchEvent(new Event('rido-tv-playback-opening'));
    assert.equal(pageSignals[0].aborted, true);
    releaseNextPage();
    await loading;
    assert.equal(count.textContent, '48 titles');
    assert.equal(frames.size, 0);
    dialogOpen = false;
    document.dispatchEvent(new Event('close'));
    await runFrame();
    assert.equal(queries.length, 7);
    assert.equal(bridge.onmessage, null);
    assert.ok(queries.every(url => url.pathname === '/api/discover/filter' && url.searchParams.get('min_rating') === '0'));
    assert.equal(queries.at(-1).searchParams.get('country'), '229');
    assert.equal(queries.at(-1).searchParams.get('page'), '2');
    assert.equal(count.textContent, '50 titles');
    assert.equal(grid.children.length, 50);
    assert.ok(grid.children.every(card => card.tag === 'a' && card.score > 7));
    assert.equal(new Set(grid.children.map(card => card.href)).size, 50);
    bottom = 2200;
    const focused = grid.children[0];
    const neighbor = grid.children[1];
    focused.focus();
    dialogOpen = true;
    tvWatchedTitles.mark(focused.href);
    await runFrame();
    assert.equal(grid.children.includes(focused), true);
    dialogOpen = false;
    document.dispatchEvent(new Event('close'));
    await runFrame();
    assert.equal(grid.children.includes(focused), false);
    assert.equal(count.textContent, '49 titles');
    assert.equal(document.activeElement, neighbor);
    if (frames.size) await runFrame();
    bottom = 900;
    currentPage.abort();
    async function revisit(type = 'movie') {
        const lifecycle = new AbortController();
        const newMain = create('main');
        mount(newMain, { type, create, safeSiteUrl: path => new URL(path, origin), isCam: () => false,
            signal: lifecycle.signal, lookupImdb, showScoreBadge() {}, onReady() {} });
        await pending.at(-1)();
        const [newSection] = newMain.children;
        const [newHeader, newGrid] = newSection.children;
        const [newHeading, , refresh] = newHeader.children;
        return { lifecycle, grid: newGrid, heading: newHeading, refresh };
    }

    const downloaded = queries.length;
    const checkedRatings = ratingRequests;
    now += hour - 1;
    const cached = await revisit();
    assert.deepEqual(cached.grid.children.map(card => card.href), grid.children.map(card => card.href));
    assert.equal(cached.heading.textContent, heading.textContent);
    assert.equal(queries.length, downloaded);
    assert.equal(ratingRequests, checkedRatings);
    window.dispatchEvent(new Event('scroll'));
    assert.equal(frames.size, 0);
    const shows = await revisit('tv');
    assert.equal(queries.length, downloaded + 5);
    assert.ok(shows.grid.children.every(card => card.href.startsWith('/tv/')));

    for (const [type, shelf] of [['movie', cached], ['tv', shows]]) {
        const start = queries.length;
        const key = 'rido_tv_discover_shelf_v1:' + type;
        const previous = JSON.parse(storage.get(key)).shelf.year;
        const before = shelf.grid.children[0];
        assert.equal(shelf.refresh.getAttribute('aria-label'), 'Discover a different year');
        shelf.refresh.dispatchEvent(new Event('click'));
        assert.equal(queries.length, start);
        shelf.refresh.focus();
        shelf.refresh.dispatchEvent(remoteClick);
        shelf.refresh.dispatchEvent(remoteClick);
        assert.equal(shelf.refresh.getAttribute('aria-busy'), 'true');
        assert.equal(queries.length, start + 5);
        assert.equal(shelf.grid.children[0], before);
        await new Promise(setImmediate);
        const refreshed = JSON.parse(storage.get(key)).shelf;
        assert.notEqual(refreshed.year, previous);
        assert.ok(queries.slice(start).every(url => url.searchParams.get('years') !== String(previous)));
        assert.equal(shelf.refresh.hasAttribute('aria-busy'), false);
        assert.notEqual(shelf.grid.children[0], before);
        assert.equal(document.activeElement, shelf.refresh);
    }
    cached.lifecycle.abort();
    shows.lifecycle.abort();

    now += hour;
    repeatPage = true;
    for (const block of [undefined, 'challenge', 'rate limit']) {
        blockedBy = block;
        const start = queries.length;
        const { lifecycle, grid: newGrid } = await revisit();
        assert.equal(queries.length, start + 5);
        assert.equal(queries[start].searchParams.get('type'), 'movie');
        newGrid.dispatchEvent(new Event('focusin'));
        await runFrame();
        assert.equal(queries.length, start + 6);
        assert.equal(newGrid.children.length, 47);
        assert.equal(newGrid.children.some(card => card.href === focused.href), false);
        window.dispatchEvent(new Event('scroll'));
        assert.equal(frames.size, 0);
        lifecycle.abort();
        now += hour;
    }
    failRefresh = true;
    const start = queries.length;
    const stale = await revisit();
    assert.equal(queries.length, start + 5);
    assert.equal(stale.grid.children.length, 47);
    stale.lifecycle.abort();
    const retained = await revisit();
    assert.equal(queries.length, start + 5);
    assert.deepEqual(retained.grid.children.map(card => card.href), stale.grid.children.map(card => card.href));
    retained.refresh.dispatchEvent(remoteClick);
    await new Promise(setImmediate);
    assert.equal(queries.length, start + 10);
    assert.deepEqual(retained.grid.children.map(card => card.href), stale.grid.children.map(card => card.href));
    retained.refresh.dispatchEvent(remoteClick);
    assert.equal(queries.length, start + 10);
    retained.lifecycle.abort();
    const stored = JSON.parse(storage.get('rido_tv_discover_rotation_v1:movie'));
    assert.deepEqual(Object.keys(stored).sort(), ['lead', 'remaining', 'seed', 'year']);
});
