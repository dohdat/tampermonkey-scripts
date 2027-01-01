import { handlePairing, isPairingPath, updatePairing } from './pairing.mjs';

const PATH = '/v1/watch';
const CNO_PATH = '/v1/watch/cno';
const MAX_BODY = 32 * 1024;
const RETENTION_MS = 30 * 86400_000;
const MAX_CLOCK_SKEW_MS = 120_000;
const TOKEN = /^[A-Za-z0-9_-]{43}$/;
const TITLE_KEY = /^(movie|tv):([a-z\d][a-z\d-]{0,159})$/;
const EPISODE_PATH = /^\/tv\/([a-z\d-]+)\/season-\d+(?:-rd\d+)?\/episode-\d+(?:-rd\d+)?\/?$/;
const CNO_ID = /^(movie|tv):([1-9]\d{0,9})$/;
const CNO_EPISODE = /^\/watch\/show\/([1-9]\d{0,9})\/(?:0|[1-9]\d{0,3})\/[1-9]\d{0,4}$/;
const FAVORITE_OPERATIONS = new Set(['favorite', 'unfavorite', 'clear-favorites']);
const FAVORITE_PAGE_SIZE = 100;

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

function artwork(poster, cno) {
    if (typeof poster !== 'string' || poster.length > 500) return '';
    try {
        const url = new URL(poster);
        if (cno) return url.origin === 'https://image.tmdb.org' && !url.username && !url.password &&
            /^\/t\/p\/(?:w185|w342|w500|original)\/[a-z\d_-]{1,80}\.(?:jpg|jpeg|png|webp)$/i.test(url.pathname)
            ? url.origin + url.pathname : '';
        if (url.protocol === 'https:' && !url.username && !url.password &&
            ['ridomovie.to', 'www.ridomovie.to'].includes(url.hostname) && url.pathname.startsWith('/uploads/')) {
            const image = url.origin + url.pathname;
            if (image.length <= 500) return image;
        }
    } catch { /* A title can display without artwork. */ }
    return '';
}

function normalize(change, now, includeFavorites, cno) {
    const { at, op, id, path, seconds, duration, show, title, poster } = change || {};
    if (!Number.isSafeInteger(at) || at <= 0 || at > now + MAX_CLOCK_SKEW_MS) return null;
    const favorite = FAVORITE_OPERATIONS.has(op);
    if (favorite ? !includeFavorites : at < now - RETENTION_MS) return null;
    if (op === 'clear-favorites') return { at, op };
    if (op === 'clear') return { at, op };
    const key = typeof id === 'string' && (cno ? CNO_ID : TITLE_KEY).exec(id);
    if (!key) return null;
    if (op === 'remove' || op === 'unfavorite') return { at, op, id };
    if (op === 'favorite') {
        const titlePath = '/' + (cno && key[1] === 'tv' ? 'show' : key[1]) + '/' + key[2];
        if (path !== titlePath && path !== titlePath + '/') return null;
        return { at, op, id, path: titlePath, title: typeof title === 'string' ? title.slice(0, 150) : '', poster: artwork(poster, cno) };
    }
    if (op !== 'watch' || typeof path !== 'string' || path.length > 240 ||
        !watchPathMatches(path, key, cno) ||
        !Number.isFinite(seconds) || seconds < 1 || seconds > 86400) return null;
    return { at, op, id, path, seconds, ...(cno && Number.isFinite(duration) && duration > 0 && duration <= 86400 ? { duration } : {}),
        show: typeof show === 'string' ? show.slice(0, 150) : '',
        title: typeof title === 'string' ? title.slice(0, 150) : '', poster: artwork(poster, cno) };
}

function watchPathMatches(path, key, cno) {
    if (cno) return key[1] === 'movie' ? path === '/watch/' + key[2] : CNO_EPISODE.exec(path)?.[1] === key[2];
    return key[1] === 'movie' ? path.replace(/\/$/, '') === '/movie/' + key[2] : EPISODE_PATH.exec(path)?.[1] === key[2];
}

export default {
    async fetch(request, env) {
        const url = new URL(request.url);
        if (isPairingPath(url.pathname)) return handlePairing(request, env, authorized);
        const cno = url.pathname === CNO_PATH;
        if ((!cno && url.pathname !== PATH) || url.search || request.method !== 'POST') return json({}, 404);
        if (!await authorized(request, env.SYNC_TOKEN)) return json({}, 401);
        const raw = await readChanges(request);
        if (!raw) return json({}, 400);
        const now = Date.now();
        const favoriteRequest = raw.find(change => change?.op === 'favorites-sync');
        const includeFavorites = Boolean(favoriteRequest);
        const after = typeof favoriteRequest?.after === 'string' && (cno ? CNO_ID : TITLE_KEY).test(favoriteRequest.after) ? favoriteRequest.after : '';
        // An expired offline entry cannot turn a whole batch into a permanent retry.
        const changes = raw.map(change => normalize(change, now, includeFavorites, cno)).filter(Boolean);
        return env.HISTORY.get(env.HISTORY.idFromName(cno ? 'personal-cno' : 'personal')).fetch('https://history.internal/', {
            method: 'POST', body: JSON.stringify({ changes, includeFavorites, after })
        });
    }
};

export class WatchHistory {
    constructor(state) {
        this.storage = state.storage;
    }

    async fetch(request) {
        const payload = await request.json();
        if (new URL(request.url).pathname === '/pairing') return updatePairing(this.storage, payload);
        const { changes, includeFavorites, after } = Array.isArray(payload) ? { changes: payload } : payload;
        const state = this.storage.transactionSync(() => {
            const store = this.storage.kv;
            const watch = updateWatchHistory(store, changes.filter(change => !FAVORITE_OPERATIONS.has(change.op)));
            if (!includeFavorites) return watch;
            const favorites = updateFavorites(this.storage.sql, store,
                changes.filter(change => FAVORITE_OPERATIONS.has(change.op)), after);
            return { ...watch, favorites };
        });
        return json(state);
    }
}

function updateWatchHistory(store, changes) {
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
        if (change.at > clearedAt && (!old || change.at > old.at || (change.at === old.at && change.op === 'remove'))) {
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
}

function updateFavorites(sql, store, changes, after) {
    sql.exec(`CREATE TABLE IF NOT EXISTS favorite_entries (
        id TEXT PRIMARY KEY, changed_at INTEGER NOT NULL, change_json TEXT NOT NULL
    )`);
    let clearedAt = store.get('favorites-cleared-at') || 0;
    for (const change of changes) {
        if (change.op === 'clear-favorites') {
            if (change.at <= clearedAt) continue;
            clearedAt = change.at;
            store.put('favorites-cleared-at', clearedAt);
            sql.exec('DELETE FROM favorite_entries WHERE changed_at <= ?', clearedAt);
        } else if (change.at > clearedAt) {
            sql.exec(`INSERT INTO favorite_entries (id, changed_at, change_json) VALUES (?, ?, ?)
                ON CONFLICT (id) DO UPDATE SET changed_at = excluded.changed_at, change_json = excluded.change_json
                WHERE excluded.changed_at > favorite_entries.changed_at
                    OR (excluded.changed_at = favorite_entries.changed_at AND ?)`,
                change.id, change.at, JSON.stringify(change), change.op === 'unfavorite' ? 1 : 0);
        }
    }
    const rows = sql.exec('SELECT id, change_json FROM favorite_entries WHERE id > ? ORDER BY id LIMIT ?',
        after, FAVORITE_PAGE_SIZE + 1).toArray();
    const entries = rows.slice(0, FAVORITE_PAGE_SIZE).map(row => JSON.parse(row.change_json));
    const next = rows.length > FAVORITE_PAGE_SIZE ? entries.at(-1).id : '';
    return { clearedAt, entries, next };
}
