import assert from 'node:assert/strict';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import relay, { WatchHistory } from './worker.mjs';
import { pairingScript } from './pair-page.mjs';

const account = 'example';
const secret = 'a'.repeat(43);
const base = 'https://rido-watch-sync.' + account + '.workers.dev';

function fixture() {
    const records = new Map();
    const storage = {
        transactionSync: callback => callback(),
        kv: { get: key => records.get(key), put: (key, value) => records.set(key, value) }
    };
    const object = new WatchHistory({ storage });
    const env = { SYNC_TOKEN: secret, HISTORY: {
        idFromName: name => name,
        get(name) {
            assert.equal(name, 'pairing');
            return { fetch: (url, options) => object.fetch(new Request(url, options)) };
        }
    } };
    function request(path, bearer, method = 'POST') {
        const headers = new Headers();
        if (bearer) headers.set('Authorization', 'Bearer ' + bearer);
        return relay.fetch(new Request(base + path, { method, headers }), env);
    }
    return { records, request, start: () => request('/v1/pair/start') };
}

test('the public pairing page carries neither the saved credential nor the TV claim proof', async () => {
    const { request, start } = fixture();
    const { id, proof } = await (await start()).json();
    assert.match(id, /^[A-F0-9]{10}$/);
    assert.match(proof, /^[A-Za-z0-9_-]{43}$/);
    const page = await request('/pair', null, 'GET');
    const html = await page.text();
    assert.equal(page.status, 200);
    assert.equal(page.headers.get('cache-control'), 'no-store');
    assert.match(page.headers.get('content-security-policy'), /frame-ancestors 'none'/);
    assert.match(html, /Reconnect Rido TV/);
    for (const value of [secret, proof]) {
        assert.equal(html.includes(value), false);
        assert.equal(pairingScript.includes(value), false);
    }
    assert.doesNotThrow(() => new Function(pairingScript));
});

test('the phone can fill a saved password and still needs an explicit pairing approval', async () => {
    const { request, start } = fixture();
    const { id, proof } = await (await start()).json();
    const page = await request('/pair', null, 'GET');
    const html = await page.text();
    assert.match(page.headers.get('content-security-policy'), /form-action 'none'/);
    assert.match(html, /name="username"[^>]+autocomplete="username"/);
    assert.match(html, /name="password" type="password" autocomplete="current-password"/);

    const code = { value: account + '.' + secret };
    const status = { textContent: '' };
    const submit = { disabled: false };
    let approve;
    let removed = false;
    let attempts = 0;
    const form = {
        hidden: true,
        querySelector: () => submit,
        addEventListener: (_event, listener) => { approve = listener; },
        removeEventListener: () => { approve = null; },
        remove() { removed = true; }
    };
    const elements = { 'pair-id': {}, 'sync-code': code, 'pair-form': form, status };
    runInNewContext(pairingScript, {
        location: new URL(base + '/pair#' + id),
        document: { getElementById: name => elements[name] },
        window: new EventTarget(), AbortController, AbortSignal,
        fetch(path, options) {
            attempts++;
            assert.equal(options.credentials, 'omit');
            assert.equal(path, '/v1/pair/' + id + '/approve');
            return request(path, options.headers.Authorization.slice('Bearer '.length));
        }
    });
    assert.equal(form.hidden, false);
    assert.equal(attempts, 0);
    await approve({ preventDefault() {} });
    assert.equal(attempts, 1);
    assert.equal(removed, true);
    assert.equal(approve, null);
    assert.equal(code.value, '');
    assert.match(status.textContent, /Approved/);
    assert.equal((await request('/v1/pair/' + id + '/claim', proof)).status, 200);
});

test('approval requires the saved code and only the TV can claim it', async () => {
    const { records, request, start } = fixture();
    const response = await start();
    assert.equal(response.headers.get('cache-control'), 'no-store');
    const { id, proof, expiresIn } = await response.json();
    const route = '/v1/pair/' + id;
    assert.equal(expiresIn, 300);
    assert.equal(JSON.stringify(records.get('attempts')).includes(proof), false);
    assert.equal((await request(route + '/approve')).status, 401);
    assert.equal((await request(route + '/approve', 'b'.repeat(43))).status, 401);
    const waiting = await request(route + '/claim', proof);
    assert.equal(waiting.status, 202);
    assert.equal(await waiting.text(), '');
    assert.equal((await request(route + '/approve', secret)).status, 204);
    assert.equal((await request(route + '/claim', secret)).status, 401);
    const claims = await Promise.all([request(route + '/claim', proof), request(route + '/claim', proof)]);
    assert.deepEqual(claims.map(claim => claim.status).sort(), [200, 410]);
    const successful = claims.find(claim => claim.ok);
    assert.equal(successful.headers.get('cache-control'), 'no-store');
    assert.deepEqual(await successful.json(), { code: account + '.' + secret });
    assert.equal((await request(route + '/approve', secret)).status, 410);
});

test('expired and canceled requests cannot be approved or claimed', async () => {
    const { records, request, start } = fixture();
    const expired = await (await start()).json();
    const canceled = await (await start()).json();
    const first = '/v1/pair/' + expired.id;
    const second = '/v1/pair/' + canceled.id;
    records.get('attempts').find(row => row.id === expired.id).expires = Date.now() - 1;
    assert.equal((await request(first + '/approve', secret)).status, 410);
    assert.equal((await request(first + '/claim', expired.proof)).status, 410);
    assert.equal((await request(second + '/cancel', expired.proof)).status, 401);
    assert.equal((await request(second + '/cancel', canceled.proof)).status, 204);
    assert.equal((await request(second + '/approve', secret)).status, 410);
    assert.equal((await request(second + '/claim', canceled.proof)).status, 410);
});

test('anonymous requests have a bounded number of outstanding codes', async () => {
    const { request, start } = fixture();
    let first;
    for (let attempt = 0; attempt < 6; attempt++) {
        const response = await start();
        assert.equal(response.status, 200);
        const code = await response.json();
        first ??= code;
    }
    assert.equal((await start()).status, 429);
    await request('/v1/pair/' + first.id + '/cancel', first.proof);
    assert.equal((await start()).status, 200);
});
