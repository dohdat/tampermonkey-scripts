import assert from 'node:assert/strict';
import test from 'node:test';
import relay, { WatchHistory } from './worker.mjs';

const token = 'a'.repeat(43);
const endpoint = 'https://rido-watch-sync.example.workers.dev/v1/watch';

function clients() {
    const data = new Map();
    const storage = { transactionSync: action => action(), kv: { get: key => data.get(key), put: (key, row) => data.set(key, row) } };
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

test('only the owner can exchange watch data', async () => {
    const send = clients();
    assert.equal((await send([], 'b'.repeat(43))).status, 401);
    assert.equal((await send([])).status, 200);
});

test('two devices can exchange playback, while stale checkpoints cannot undo remove or clear', async () => {
    const send = clients();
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

test('relay discards mismatched paths and timestamps and strips untrusted artwork URLs', async () => {
    const send = clients();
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
