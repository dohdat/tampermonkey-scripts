import { pairingPage, pairingScript } from './pair-page.mjs';

const TTL_MS = 5 * 60_000;
const MAX_ATTEMPTS = 128;
const MAX_PER_CLIENT = 6;
const TOKEN = /^[A-Za-z0-9_-]{43}$/;
const WORKER_HOST = /^rido-watch-sync\.([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)\.workers\.dev$/;
const ACTION = /^\/v1\/pair\/([A-F0-9]{10})\/(approve|claim|cancel)$/;
const HEADERS = {
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'Content-Security-Policy': "default-src 'none'; script-src 'self'; connect-src 'self'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"
};

function json(body, status = 200) {
    return Response.json(body, { status, headers: HEADERS });
}

function empty(status) {
    return new Response(null, { status, headers: HEADERS });
}

function randomProof() {
    const bytes = crypto.getRandomValues(new Uint8Array(32));
    return btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

async function digest(text) {
    const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
    return btoa(String.fromCharCode(...new Uint8Array(bytes)));
}

function exchange(env, message) {
    return env.HISTORY.get(env.HISTORY.idFromName('pairing')).fetch('https://history.internal/pairing', {
        method: 'POST', body: JSON.stringify(message)
    });
}

export function isPairingPath(path) {
    return path === '/pair' || path === '/pair.js' || path.startsWith('/v1/pair/');
}

export async function handlePairing(request, env, authorized) {
    const url = new URL(request.url);
    const host = WORKER_HOST.exec(url.hostname)?.[1];
    if (!host || url.protocol !== 'https:' || url.port || url.search || !TOKEN.test(env.SYNC_TOKEN || '')) return empty(404);
    if (request.method === 'GET' && (url.pathname === '/pair' || url.pathname === '/pair.js')) {
        const page = url.pathname === '/pair';
        return new Response(page ? pairingPage : pairingScript, {
            headers: { ...HEADERS, 'Content-Type': page ? 'text/html; charset=utf-8' : 'text/javascript; charset=utf-8' }
        });
    }
    if (request.method !== 'POST') return empty(404);
    if (url.pathname === '/v1/pair/start') {
        const id = crypto.randomUUID().replaceAll('-', '').slice(0, 10).toUpperCase();
        const proof = randomProof();
        const result = await exchange(env, { action: 'start', id, proof: await digest(proof),
            client: await digest(request.headers.get('CF-Connecting-IP') || 'unknown') });
        return result.status === 204 ? json({ id, proof, expiresIn: TTL_MS / 1000 }) : result;
    }
    const [, id, action] = ACTION.exec(url.pathname) || [];
    if (!id) return empty(404);
    if (action === 'approve') {
        if (!await authorized(request, env.SYNC_TOKEN)) return empty(401);
        return exchange(env, { action, id });
    }
    const proof = /^Bearer ([A-Za-z0-9_-]{43})$/.exec(request.headers.get('Authorization') || '')?.[1];
    if (!proof) return empty(401);
    const result = await exchange(env, { action, id, proof: await digest(proof) });
    return action === 'claim' && result.status === 204 ? json({ code: host + '.' + env.SYNC_TOKEN }) : result;
}

export function updatePairing(storage, message, now = Date.now()) {
    return storage.transactionSync(() => {
        const store = storage.kv;
        const entries = (store.get('attempts') || []).filter(attempt => attempt.expires > now);
        const active = entries.find(attempt => attempt.id === message.id);
        if (message.action === 'start') {
            if (active) return empty(409);
            if (entries.length >= MAX_ATTEMPTS ||
                entries.filter(attempt => attempt.client === message.client).length >= MAX_PER_CLIENT) {
                return empty(429);
            }
            entries.push({ id: message.id, proof: message.proof, client: message.client,
                expires: now + TTL_MS, state: 'pending' });
        } else {
            if (!active) return empty(410);
            if (message.action !== 'approve' && active.proof !== message.proof) return empty(401);
            if (message.action === 'approve') active.state = 'approved';
            else if (message.action === 'claim' && active.state !== 'approved') return empty(202);
            else entries.splice(entries.indexOf(active), 1);
        }
        store.put('attempts', entries);
        return empty(204);
    });
}
