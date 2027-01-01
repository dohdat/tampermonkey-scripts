const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { setImmediate: flush } = require('node:timers/promises');
const test = require('node:test');
const vm = require('node:vm');

const source = readFileSync(require.resolve('./src/main/assets/tv-search-providers.js'), 'utf8');
const { tvCnoSearchEntries, createTvCnoSearch, searchTvProviders, tvSearchStatus } = vm.runInNewContext(
    source + '\n({ tvCnoSearchEntries, createTvCnoSearch, searchTvProviders, tvSearchStatus })', { setTimeout, clearTimeout });
const tunnel = { type: 'tv', id: 70440, title: 'Tunnel', year: 2017, playable: true, poster: '/tunnel.jpg' };

test('CNO results retain separate versions, reject unavailable titles, and use fixed playback and artwork hosts', () => {
    const [show, movie, other] = tvCnoSearchEntries([tunnel,
        { ...tunnel, type: 'movie', year: 2016, poster: '//elsewhere.invalid/poster.jpg' },
        { ...tunnel, id: 95851, year: 2019 }, tunnel,
        { ...tunnel, id: 123, playable: false }, { ...tunnel, id: '1/../../other' }]);
    assert.equal(show.href, 'https://cno.to/watch/show/70440/1/1');
    assert.equal(show.meta, 'TV Series · 2017 · CNO');
    assert.equal(show.image, 'https://image.tmdb.org/t/p/w185/tunnel.jpg');
    assert.equal(movie.href, 'https://cno.to/watch/70440');
    assert.equal(movie.image, undefined);
    assert.equal(other.meta, 'TV Series · 2019 · CNO');
    assert.equal(tvCnoSearchEntries([tunnel, tunnel, { ...tunnel, id: -5 }]).length, 1);
});

test('search reports the first provider independently and keeps its results if the other provider is unavailable', async () => {
    let finishCno;
    const cno = new Promise(resolve => { finishCno = resolve; });
    const updates = [];
    const request = searchTvProviders([['Rido', async () => [{ label: 'Rido result' }]], ['CNO', () => cno]],
        new AbortController().signal, (entries, state) => updates.push([entries[0]?.label, tvSearchStatus(state)]));
    await flush();
    assert.deepEqual(updates, [['Rido result', 'Searching CNO…']]);
    finishCno(null);
    await request;
    assert.deepEqual(updates, [['Rido result', 'Searching CNO…'], [undefined, 'CNO search is unavailable.']]);
});

test('a canceled query ignores both providers and a CNO result sends only its type and title ID to Play', async () => {
    const lifecycle = new AbortController();
    const oldQuery = new AbortController();
    const messages = [];
    const bridge = { postMessage: message => messages.push(JSON.parse(message)) };
    const cno = createTvCnoSearch(bridge, 'capability', lifecycle.signal);
    const outdated = searchTvProviders([['Rido', async () => [tunnel]], ['CNO', () => cno.search('Tu', oldQuery.signal)]],
        oldQuery.signal, () => assert.fail('Canceled searches cannot publish results'));
    oldQuery.abort();
    await outdated;

    const current = cno.search('Tunnel', new AbortController().signal);
    bridge.onmessage({ data: JSON.stringify({ id: messages[0].id, results: [] }) });
    bridge.onmessage({ data: JSON.stringify({ id: messages[1].id, results: [tunnel] }) });
    const [result] = await current;
    cno.play(result.cno.type, result.cno.titleId);
    assert.deepEqual(messages.at(-1), { action: 'play', type: 'tv', titleId: 70440, capability: 'capability' });
    lifecycle.abort();
    assert.equal(bridge.onmessage, null);
});

test('OK toggles the CNO video while preserving its focused controls and ignoring repeats', () => {
    const handlers = new Map();
    const window = {
        addEventListener(name, handler, { signal }) {
            handlers.set(name, handler);
            signal.addEventListener('abort', () => handlers.delete(name), { once: true });
        }
    };
    window.top = window;
    const video = {
        paused: false,
        pause() { this.paused = true; },
        async play() { this.paused = false; }
    };
    const player = readFileSync(require.resolve('./src/main/assets/tv-cno-player.js'), 'utf8');
    vm.runInNewContext(player, { window, AbortController, location: { origin: 'https://cno.to', pathname: '/watch/123' },
        document: { querySelector: () => video } });
    const ok = { key: 'Enter', isTrusted: true, preventDefault() {}, stopImmediatePropagation() {} };
    handlers.get('keydown')({ ...ok, target: { closest: () => ({}) } });
    assert.equal(video.paused, false);
    handlers.get('keydown')(ok);
    assert.equal(video.paused, true);
    handlers.get('keydown')({ ...ok, repeat: true });
    assert.equal(video.paused, true);
    handlers.get('keydown')(ok);
    assert.equal(video.paused, false);
    handlers.get('pagehide')({ persisted: false });
    assert.equal(handlers.size, 0);
});
