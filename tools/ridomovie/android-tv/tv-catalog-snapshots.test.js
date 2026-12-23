const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const test = require('node:test');
const vm = require('node:vm');

const origin = 'https://ridomovie.to';
const source = readFileSync(require.resolve('./src/main/assets/tv-catalog-snapshots.js'), 'utf8');

function card(href, title, art) {
    return {
        dataset: {}, matches: () => true,
        getAttribute(name) { return name === 'href' ? href : null; },
        querySelector(selector) {
            if (selector === 'img') return { getAttribute: name => name === 'src' ? art : null };
            if (selector.includes('.movie-title')) return { textContent: title };
            return null;
        }
    };
}

function page(entries) {
    return { querySelectorAll: selector => entries[selector] || [] };
}

function fixture({ disk = new Map(), now = 4_000_000, response } = {}) {
    const requests = [];
    const session = new Map();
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
    const snapshots = vm.runInNewContext(source + '\ncreateTvCatalogSnapshots({ safeSiteUrl, create, events });', {
        URL, location: { origin }, Date: { now: () => now }, AbortSignal, events, safeSiteUrl, create,
        localStorage: store(disk), sessionStorage: store(session),
        DOMParser: class { parseFromString(value) { return value; } },
        async fetch(path) { requests.push(path); return response(path); }
    });
    return { ...snapshots, disk, requests, lifecycle, advance: ms => { now += ms; } };
}

const sample = {
    '/movies-rd1': { selector: '.catalog-grid .movie-card', href: '/movie/a-movie', title: 'A Movie' },
    '/tv-series-rd1': { selector: '.movies-section .movie-card, #seriesGrid .movie-card', href: '/tv/a-show', title: 'A Show' },
    '/channels': { selector: '.channel-card', href: '/channels/a-channel', title: 'A Channel' }
};

function catalog(path, title) {
    const entry = sample[path];
    return page({ [entry.selector]: [card(entry.href, title || entry.title, '/uploads/poster.webp')] });
}

function htmlResponse(content, { ok = true, challenge = false } = {}) {
    return { ok, headers: { get: name => name === 'content-type' ? 'text/html'
        : name === 'cf-mitigated' && challenge ? 'challenge' : null }, text: async () => content };
}

test('each catalog enters locally after a valid live visit and its title data survives a new session', () => {
    const first = fixture();
    for (const [path, entry] of Object.entries(sample)) {
        assert.equal(first.destination(path), origin + path);
        first.rememberLive(catalog(path), path);
        assert.equal(first.destination(path), origin + path + '?rido-saved=1');
        const reopened = fixture({ disk: first.disk });
        const row = reopened.read(path).sections.find(section => section.items.length);
        assert.equal(row.items[0].title, entry.title);
        assert.equal(row.items[0].href, entry.href);
        assert.equal(row.items[0].art, origin + '/uploads/poster.webp');
        const main = { children: [], append(node) { this.children.push(node); } };
        reopened.render(main, path, reopened.read(path));
        const renderedCard = main.children[0].children[1].children[0];
        assert.equal(renderedCard.href, entry.href);
        assert.equal(renderedCard.children[0].kind, path === '/channels' ? 'art' : 'saved-thumbnail');
    }
    assert.equal(first.destination('/channels/a-channel'), origin + '/channels/a-channel');
});

test('only normalized public card data is saved, and invalid storage falls back to the live page', () => {
    const f = fixture();
    const path = '/movies-rd1';
    f.rememberLive(page({ '.catalog-grid .movie-card': [
        card('https://example.test/movie/outside', 'Outside', '/uploads/art.png'),
        card('/movie/a-movie?private=example#hash', '<img onerror=example>', 'javascript:example'),
        card('/movie/a-movie', 'Duplicate', '/uploads/duplicate.webp'),
        card('/api/search', 'Invalid', '/uploads/invalid.webp')
    ] }), path);
    const serialized = [...f.disk.values()][0];
    assert.doesNotMatch(serialized, /outside|javascript:|private=|Duplicate|\/api\/search/);
    const main = { children: [], append(node) { this.children.push(node); } };
    f.render(main, path, f.read(path));
    const renderedCard = main.children[0].children[1].children[0];
    assert.equal(renderedCard.children[1].children[0].label, '<img onerror=example>');
    assert.equal(renderedCard.children[0].children[0].hidden, true);
    const key = [...f.disk.keys()][0];
    f.disk.set(key, '{broken');
    assert.equal(fixture({ disk: f.disk }).destination(path), origin + path);
});

test('fresh saved data makes no fetch and an hour-old list refreshes for the next visit', async () => {
    const path = '/tv-series-rd1';
    const f = fixture({ response: () => htmlResponse(catalog(path, 'A New Show')) });
    f.rememberLive(catalog(path), path);
    await f.refresh(path, f.read(path));
    assert.deepEqual(f.requests, []);
    const previous = f.read(path);
    f.advance(3_600_000);
    await f.refresh(path, previous);
    assert.deepEqual(f.requests, [path]);
    assert.equal(previous.sections.find(row => row.kind === 'series').items[0].title, 'A Show');
    assert.equal(f.read(path).sections.find(row => row.kind === 'series').items[0].title, 'A New Show');
    await f.refresh(path, f.read(path));
    assert.deepEqual(f.requests, [path]);
});

test('a challenge or an empty refresh keeps the saved list and throttles attempts', async () => {
    const path = '/channels';
    for (const response of [htmlResponse(catalog(path, 'Invalid'), { challenge: true }), htmlResponse(page({}))]) {
        const f = fixture({ response: () => response });
        f.rememberLive(catalog(path), path);
        const before = f.read(path);
        f.advance(3_600_000);
        await f.refresh(path, before);
        await f.refresh(path, before);
        assert.equal(f.read(path), before);
        assert.deepEqual(f.requests, [path]);
    }
});

test('a changed poster can use the previous URL and failed artwork stays hidden until an image loads', async () => {
    const path = '/tv-series-rd1';
    const { selector, href, title } = sample[path];
    const updated = page({ [selector]: [card(href, title, '/uploads/replacement.webp')] });
    const f = fixture({ response: () => htmlResponse(updated) });
    f.rememberLive(catalog(path), path);
    f.advance(3_600_000);
    await f.refresh(path, f.read(path));
    const reopened = fixture({ disk: f.disk, now: 7_600_000 });
    const main = { children: [], append(node) { this.children.push(node); } };
    reopened.render(main, path, reopened.read(path));
    const image = main.children[0].children[1].children[0].children[0].children[0];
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
