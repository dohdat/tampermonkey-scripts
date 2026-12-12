import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import relay, { WatchHistory } from './worker.mjs';

const token = 'a'.repeat(43);
const endpoint = 'https://rido-watch-sync.example.workers.dev/v1/watch';

function clients(t) {
    const data = new Map();
    const db = new DatabaseSync(':memory:');
    t.after(() => db.close());
    const storage = {
        transactionSync: action => action(),
        kv: { get: key => data.get(key), put: (key, row) => data.set(key, row) },
        sql: { exec(query, ...params) {
            const rows = db.prepare(query).all(...params);
            return { toArray: () => rows };
        } }
    };
    const history = new WatchHistory({ storage });
    const env = {
        SYNC_TOKEN: token,
        HISTORY: { idFromName: name => name, get: () => ({ fetch: (url, init) => history.fetch(new Request(url, init)) }) }
    };
    return (changes = [], credential = token) => relay.fetch(new Request(endpoint, {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + credential, 'Content-Type': 'application/json' },
        body: JSON.stringify(changes)
    }), env);
}

test('only the owner can exchange watch data', async t => {
    const send = clients(t);
    assert.equal((await send([], 'b'.repeat(43))).status, 401);
    assert.equal((await send([])).status, 200);
});

test('two devices can exchange playback, while stale checkpoints cannot undo remove or clear', async t => {
    const send = clients(t);
    const at = Date.now() - 1000;
    const watch = { at, op: 'watch', id: 'tv:show', path: '/tv/show/season-1/episode-2-rd2', seconds: 90.5 };
    await send([watch]);
    assert.equal((await (await send()).json()).entries[0].seconds, 90.5);
    await send([{ at: at + 10, op: 'remove', id: watch.id }]);
    await send([watch]);
    assert.equal((await (await send()).json()).entries[0].op, 'remove');
    await send([{ ...watch, seconds: 5, at: at + 20 }]);
    await send([{ at: at + 30, op: 'clear' }]);
    await send([{ ...watch, at: at + 25 }]);
    assert.deepEqual(await (await send()).json(), { clearedAt: at + 30, entries: [] });
});

test('relay discards mismatched paths and timestamps and strips untrusted artwork URLs', async t => {
    const send = clients(t);
    const at = Date.now() - 1000;
    const watch = { at, op: 'watch', id: 'movie:film', path: '/movie/film', seconds: 90 };
    const response = await send([
        { ...watch, path: 'https://other.example/movie/film' },
        { ...watch, id: 'movie:wrong', path: '/movie/film' },
        { ...watch, at: at + 10 * 60_000 },
        { ...watch, poster: 'https://other.example/track.jpg' }
    ]);
    assert.equal(response.status, 200);
    const { entries } = await response.json();
    assert.equal(entries.length, 1);
    assert.equal(entries[0].poster, '');
});

test('favorites merge across devices and stay separate from playback for older clients', async t => {
    const send = clients(t);
    const at = Date.now() - 1000;
    const optIn = { op: 'favorites-sync' };
    const first = { op: 'favorite', id: 'movie:film', path: '/movie/film/', at: 1, title: 'Film' };
    const second = { op: 'favorite', id: 'tv:show', path: '/tv/show', at, title: 'Show' };
    const watch = { op: 'watch', id: first.id, path: '/movie/film', at, seconds: 50 };
    await send([optIn, first, watch]);
    const state = await (await send([optIn, second])).json();
    assert.deepEqual(state.favorites.entries.map(row => row.path), ['/movie/film', '/tv/show']);
    assert.equal(state.entries[0].seconds, 50);
    assert.equal((await (await send()).json()).favorites, undefined);

    await send([optIn, { op: 'unfavorite', id: first.id, at: at + 1 }]);
    await send([optIn, first, { ...first, at: at + 1 }]);
    assert.equal((await (await send([optIn])).json()).favorites.entries.find(row => row.id === first.id).op, 'unfavorite');
    await send([optIn, { op: 'clear-favorites', at: at + 2 }, second]);
    assert.deepEqual((await (await send([optIn])).json()).favorites, { clearedAt: at + 2, entries: [], next: '' });
    assert.equal((await (await send()).json()).entries[0].seconds, 50);
});

test('favorites use the same authentication and accept only title paths and trusted artwork', async t => {
    const send = clients(t);
    const optIn = { op: 'favorites-sync' };
    const favorite = { op: 'favorite', id: 'tv:show', path: '/tv/show', at: Date.now() - 10 };
    assert.equal((await send([optIn, favorite], 'b'.repeat(43))).status, 401);
    await send([favorite]);
    assert.deepEqual((await (await send([optIn])).json()).favorites.entries, []);
    const state = await (await send([optIn,
        { ...favorite, path: '/tv/show/season-1/episode-1' },
        { ...favorite, path: 'https://other.example/tv/show' },
        { ...favorite, id: 'tv:other' },
        { ...favorite, poster: 'https://other.example/track.jpg' }
    ])).json();
    assert.deepEqual(state.favorites.entries.map(row => [row.path, row.poster]), [['/tv/show', '']]);
    assert.deepEqual(state.entries, []);
});
