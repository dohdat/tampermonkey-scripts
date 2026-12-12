const PATH = '/v1/watch';
const MAX_BODY = 32 * 1024;
const RETENTION_MS = 30 * 86400_000;
const MAX_CLOCK_SKEW_MS = 120_000;
const TOKEN = /^[A-Za-z0-9_-]{43}$/;
const TITLE_KEY = /^(movie|tv):([a-z\d][a-z\d-]{0,159})$/;
const EPISODE_PATH = /^\/tv\/([a-z\d-]+)\/season-\d+(?:-rd\d+)?\/episode-\d+(?:-rd\d+)?\/?$/;

function json(body, status = 200) {
    return Response.json(body, {
        status,
        headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }
    });
}

async function authorized(request, secret) {
    if (typeof secret !== 'string' || !TOKEN.test(secret)) return false;
    const match = /^Bearer ([A-Za-z0-9_-]{43})$/.exec(request.headers.get('Authorization') || '');
    if (!match) return false;
    const encoder = new TextEncoder();
    const key = await crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
    const signature = await crypto.subtle.sign('HMAC', key, encoder.encode(match[1]));
    return crypto.subtle.verify('HMAC', key, signature, encoder.encode(secret));
}

async function readChanges(request) {
    if (!request.body || !/^application\/json(?:;|$)/i.test(request.headers.get('Content-Type') || '')) return null;
    const reader = request.body.getReader();
    const decoder = new TextDecoder('utf-8', { fatal: true });
    let size = 0, body = '';
    try {
        while (true) {
            const chunk = await reader.read();
            if (chunk.done) break;
            size += chunk.value.byteLength;
            if (size > MAX_BODY) {
                await reader.cancel();
                return null;
            }
            body += decoder.decode(chunk.value, { stream: true });
        }
        const changes = JSON.parse(body + decoder.decode());
        return Array.isArray(changes) && changes.length <= 16 ? changes : null;
    } catch {
        return null;
    }
}

function normalize(change, now) {
    const { at, op, id, path, seconds, show, title, poster } = change || {};
    if (!Number.isSafeInteger(at) || at < now - RETENTION_MS || at > now + MAX_CLOCK_SKEW_MS) return null;
    if (op === 'clear') return { at, op };
    const key = typeof id === 'string' && TITLE_KEY.exec(id);
    if (!key) return null;
    if (op === 'remove') return { at, op, id };
    if (op !== 'watch' || typeof path !== 'string' || path.length > 240 ||
        (key[1] === 'movie' ? path.replace(/\/$/, '') !== '/movie/' + key[2] : EPISODE_PATH.exec(path)?.[1] !== key[2]) ||
        !Number.isFinite(seconds) || seconds < 1 || seconds > 86400) return null;
    let image = '';
    if (typeof poster === 'string' && poster.length <= 500) {
        try {
            const url = new URL(poster);
            if (url.protocol === 'https:' && !url.username && !url.password &&
                ['ridomovie.to', 'www.ridomovie.to'].includes(url.hostname) && url.pathname.startsWith('/uploads/')) {
                image = url.origin + url.pathname;
            }
        } catch { /* The watch entry can display without artwork. */ }
    }
    return { at, op, id, path, seconds,
        show: typeof show === 'string' ? show.slice(0, 150) : '',
        title: typeof title === 'string' ? title.slice(0, 150) : '', poster: image };
}

export default {
    async fetch(request, env) {
        const url = new URL(request.url);
        if (url.pathname !== PATH || url.search || request.method !== 'POST') return json({}, 404);
        if (!await authorized(request, env.SYNC_TOKEN)) return json({}, 401);
        const raw = await readChanges(request);
        if (!raw) return json({}, 400);
        const now = Date.now();
        // An expired offline entry cannot turn a whole batch into a permanent retry.
        const changes = raw.map(change => normalize(change, now)).filter(Boolean);
        return env.HISTORY.get(env.HISTORY.idFromName('personal')).fetch('https://history.internal/', {
            method: 'POST', body: JSON.stringify(changes)
        });
    }
};

export class WatchHistory {
    constructor(state) {
        this.storage = state.storage;
    }

    async fetch(request) {
        const changes = await request.json();
        const state = this.storage.transactionSync(() => {
            const store = this.storage.kv;
            const previous = store.get('watch') || { clearedAt: 0, entries: [] };
            if (!changes.length) return previous;
            let { clearedAt } = previous;
            const entries = new Map(previous.entries.map(row => [row.id, row]));
            for (const change of changes) {
                if (change.op === 'clear') {
                    clearedAt = Math.max(clearedAt, change.at);
                    continue;
                }
                const old = entries.get(change.id);
                if (change.at > clearedAt &&
                    (!old || change.at > old.at || (change.at === old.at && change.op === 'remove'))) {
                    entries.set(change.id, change);
                }
            }
            const recent = [...entries.values()].filter(row => row.at > clearedAt).sort((a, b) => b.at - a.at);
            const saved = {
                clearedAt,
                entries: [...recent.filter(row => row.op === 'watch').slice(0, 50),
                    ...recent.filter(row => row.op === 'remove').slice(0, 250)]
            };
            store.put('watch', saved);
            return saved;
        });
        return json(state);
    }
}
