const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const test = require('node:test');
const vm = require('node:vm');

const origin = 'https://ridomovie.to';
const source = readFileSync(require.resolve('./src/main/assets/tv-catalog-snapshots.js'), 'utf8');

const path = '/channels';
const channel = { selector: '.channel-card', href: '/channels/a-channel', title: 'A Channel' };

function card(href, title, art) {
    return {
        dataset: {}, matches: () => true,
        getAttribute(name) { return name === 'href' ? href : null; },
        querySelector(selector) {
            if (selector === 'img') return { getAttribute: name => name === 'src' ? art : null };
            if (selector.includes('.channel-title')) return { textContent: title };
            return null;
        }
    };
}

function page(entries) {
    return { querySelectorAll: selector => entries[selector] || [] };
}

function fixture({ disk = new Map(), session = new Map(), now = 4_000_000, response } = {}) {
    const requests = [];
    const lifecycle = new AbortController();
    const events = { signal: lifecycle.signal };
    function safeSiteUrl(value) {
        try {
            const url = new URL(value, origin);
            return url.origin === origin && !url.username && !url.password ? url : null;
        } catch { return null; }
    }
    function create(tag, kind, label) {
        return { tag, kind, label, dataset: {}, children: [], handlers: new Map(), classList: { add() {} },
            append(...nodes) { this.children.push(...nodes); }, addEventListener(name, callback) { this.handlers.set(name, callback); } };
    }
    const store = values => ({ getItem: key => values.get(key) ?? null,
        setItem: (key, value) => values.set(key, value), removeItem: key => values.delete(key) });
    const snapshots = vm.runInNewContext(source + '\n({ ...createTvCatalogSnapshots({ safeSiteUrl, create, events }), clearRetiredTvCatalogCaches, retiredTvSavedCatalogPath, isTvSavedCatalogUrl });', {
        URL, location: { origin }, Date: { now: () => now }, AbortSignal, events, safeSiteUrl, create,
        localStorage: store(disk), sessionStorage: store(session),
        DOMParser: class { parseFromString(value) { return value; } },
        async fetch(path) { requests.push(path); return response(path); }
    });
    return { ...snapshots, disk, requests, lifecycle, advance: ms => { now += ms; } };
}

function catalog(title = channel.title) {
    return page({ [channel.selector]: [card(channel.href, title, '/uploads/poster.webp')] });
}

function htmlResponse(content, { ok = true, challenge = false } = {}) {
    return { ok, headers: { get: name => name === 'content-type' ? 'text/html'
        : name === 'cf-mitigated' && challenge ? 'challenge' : null }, text: async () => content };
}

test('Channels enters locally after a valid live visit and its data survives a new session', () => {
    const first = fixture();
    assert.equal(first.destination(path), origin + path);
    first.rememberLive(catalog(), path);
    assert.equal(first.destination(path), origin + path + '?rido-saved=1');
    const reopened = fixture({ disk: first.disk });
    const snapshot = reopened.read(path);
    assert.equal(snapshot.items[0].title, channel.title);
    assert.equal(snapshot.items[0].href, channel.href);
    assert.equal(snapshot.items[0].art, origin + '/uploads/poster.webp');
    const main = { children: [], append(node) { this.children.push(node); } };
    reopened.render(main, snapshot);
    const renderedCard = main.children[0].children[1].children[0];
    assert.equal(renderedCard.href, channel.href);
    assert.equal(renderedCard.children[0].kind, 'art');
    assert.equal(first.destination(channel.href), origin + channel.href);
});

test('Movies and TV Shows use live URLs and remove old snapshots without clearing other storage', () => {
    const prefix = 'rido_tv_catalog_snapshot_v1:';
    const disk = new Map([[prefix + 'movies', 'old movies'], [prefix + 'series', 'old series'], [prefix + 'channels', 'channels'],
        ['tm_rido_continue_watching_v1', 'history']]);
    const session = new Map([['rido_tv_featured_movies_v1', 'old featured'], [prefix + 'attempt:movies', 'old movies'],
        [prefix + 'attempt:series', 'old series'], [prefix + 'attempt:channels', 'channels']]);
    const f = fixture({ disk, session });
    for (const tab of ['/movies-rd1', '/tv-series-rd1']) {
        assert.equal(f.destination(tab), origin + tab);
        const savedUrl = new URL(tab + '?rido-saved=1', origin);
        assert.equal(f.isTvSavedCatalogUrl(savedUrl), false);
        assert.equal(f.retiredTvSavedCatalogPath(savedUrl), tab);
    }
    assert.equal(f.retiredTvSavedCatalogPath(new URL('/tv-series-rd1?rido-saved=1&page=2', origin)), '');
    assert.equal(f.retiredTvSavedCatalogPath(new URL('https://example.test/movies-rd1?rido-saved=1')), '');
    assert.equal(f.retiredTvSavedCatalogPath(new URL('/channels?rido-saved=1', origin)), '');
    f.clearRetiredTvCatalogCaches();
    f.rememberLive(catalog(), '/movies-rd1');
    f.rememberLive(catalog(), '/tv-series-rd1');
    assert.deepEqual([...disk], [[prefix + 'channels', 'channels'], ['tm_rido_continue_watching_v1', 'history']]);
    assert.deepEqual([...session], [[prefix + 'attempt:channels', 'channels']]);
});

test('only normalized public card data is saved, and invalid storage falls back to the live page', () => {
    const f = fixture();
    f.rememberLive(page({ [channel.selector]: [
        card('https://example.test/channels/outside', 'Outside', '/uploads/art.png'),
        card(channel.href + '?private=example#hash', '<img onerror=example>', 'javascript:example'),
        card(channel.href, 'Duplicate', '/uploads/duplicate.webp'),
        card('/api/search', 'Invalid', '/uploads/invalid.webp')
    ] }), path);
    const serialized = [...f.disk.values()][0];
    assert.doesNotMatch(serialized, /outside|javascript:|private=|Duplicate|\/api\/search/);
    const main = { children: [], append(node) { this.children.push(node); } };
    f.render(main, f.read(path));
    const renderedCard = main.children[0].children[1].children[0];
    assert.equal(renderedCard.children[1].label, '<img onerror=example>');
    assert.equal(renderedCard.children[0].hidden, true);
    const key = [...f.disk.keys()][0];
    f.disk.set(key, '{broken');
    assert.equal(fixture({ disk: f.disk }).destination(path), origin + path);
});

test('fresh saved data makes no fetch and an hour-old list refreshes for the next visit', async () => {
    const f = fixture({ response: () => htmlResponse(catalog('A New Channel')) });
    f.rememberLive(catalog(), path);
    await f.refresh(f.read(path));
    assert.deepEqual(f.requests, []);
    const previous = f.read(path);
    f.advance(3_600_000);
    await f.refresh(previous);
    assert.deepEqual(f.requests, [path]);
    assert.equal(previous.items[0].title, channel.title);
    assert.equal(f.read(path).items[0].title, 'A New Channel');
    await f.refresh(f.read(path));
    assert.deepEqual(f.requests, [path]);
});

test('a challenge or an empty refresh keeps the saved list and throttles attempts', async () => {
    for (const response of [htmlResponse(catalog('Invalid'), { challenge: true }), htmlResponse(page({}))]) {
        const f = fixture({ response: () => response });
        f.rememberLive(catalog(), path);
        const before = f.read(path);
        f.advance(3_600_000);
        await f.refresh(before);
        await f.refresh(before);
        assert.equal(f.read(path), before);
        assert.deepEqual(f.requests, [path]);
    }
});

test('a changed poster can use the previous URL and failed artwork stays hidden until an image loads', async () => {
    const { selector, href, title } = channel;
    const updated = page({ [selector]: [card(href, title, '/uploads/replacement.webp')] });
    const f = fixture({ response: () => htmlResponse(updated) });
    f.rememberLive(catalog(), path);
    f.advance(3_600_000);
    await f.refresh(f.read(path));
    const reopened = fixture({ disk: f.disk, now: 7_600_000 });
    const main = { children: [], append(node) { this.children.push(node); } };
    reopened.render(main, reopened.read(path));
    const image = main.children[0].children[1].children[0].children[0];
    assert.equal(image.src, origin + '/uploads/replacement.webp');
    image.handlers.get('error')();
    assert.equal(image.src, origin + '/uploads/poster.webp');
    assert.equal(image.dataset.ridoTvArtworkUnavailable, '');
    image.handlers.get('error')();
    assert.equal(image.src, origin + '/uploads/poster.webp');
    assert.equal(image.dataset.ridoTvArtworkUnavailable, '');
    image.handlers.get('load')();
    assert.equal(image.dataset.ridoTvArtworkUnavailable, undefined);
});
