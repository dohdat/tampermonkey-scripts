const tvCnoOrigin = 'https://cno.to';
const tvCnoArtwork = 'https://image.tmdb.org/t/p/w185';
const tvCnoSearchTimeoutMs = 6500;
const tvCnoResultLimit = 8;

function tvCnoWatchPath(type, id) {
    if (!Number.isSafeInteger(id) || id < 1 || id > 2147483647) return null;
    if (type === 'movie') return '/watch/' + id;
    if (type === 'tv') return '/watch/show/' + id + '/1/1';
    return null;
}

function tvCnoSearchEntries(results) {
    const entries = [];
    const seen = new Set();
    for (const item of results) {
        if (!item || item.playable !== true || typeof item.title !== 'string') continue;
        const path = tvCnoWatchPath(item.type, item.id);
        const label = item.title.trim().slice(0, 160);
        if (!path || !label || seen.has(path)) continue;
        seen.add(path);
        const image = typeof item.poster === 'string' && /^\/[a-z0-9_-]{1,80}\.(?:jpg|jpeg|png|webp)$/i.test(item.poster)
            ? tvCnoArtwork + item.poster : undefined;
        const year = Number.isInteger(item.year) && item.year >= 1800 && item.year <= 2200 ? item.year : undefined;
        entries.push({ href: tvCnoOrigin + path, label, image,
            meta: [item.type === 'tv' ? 'TV Series' : 'Movie', year, 'CNO'].filter(Boolean).join(' · '),
            cno: { type: item.type, titleId: item.id } });
        if (entries.length === tvCnoResultLimit) break;
    }
    return entries;
}

function createTvCnoSearch(bridge, capability, lifecycle, onPlayback) {
    if (!bridge || !capability) return null;
    let nextId = 0;
    const pending = new Map();
    bridge.onmessage = function receiveCnoResults(event) {
        let result;
        try { result = JSON.parse(event.data); } catch { return; }
        if (result?.channel === 'playback') {
            onPlayback?.(result);
            return;
        }
        pending.get(result?.id)?.(Array.isArray(result.results) ? tvCnoSearchEntries(result.results) : null);
    };
    lifecycle.addEventListener('abort', function closeCnoSearch() {
        bridge.onmessage = null;
        for (const finish of pending.values()) finish(null);
    }, { once: true });

    return {
        search(query, signal) {
            return new Promise(resolve => {
                if (signal.aborted || lifecycle.aborted) return resolve(null);
                const id = ++nextId;
                const timeout = setTimeout(cancel, tvCnoSearchTimeoutMs);
                pending.set(id, finish);
                signal.addEventListener('abort', cancel, { once: true });
                try { bridge.postMessage(JSON.stringify({ action: 'search', id, query, capability })); }
                catch { finish(null); }

                function cancel() { finish(null); }

                function finish(entries) {
                    pending.delete(id);
                    clearTimeout(timeout);
                    signal.removeEventListener('abort', cancel);
                    resolve(entries);
                }
            });
        },
        play(type, titleId, options) {
            if (lifecycle.aborted || !tvCnoWatchPath(type, titleId)) return;
            bridge.postMessage(JSON.stringify({ action: 'play', type, titleId, capability, ...options }));
        }
    };
}

async function searchTvProviders(sources, signal, onResults) {
    const pending = new Set(sources.map(([name]) => name));
    const unavailable = [];
    let hasResults = false;
    await Promise.all(sources.map(async ([name, search]) => {
        let entries;
        try { entries = await search(); } catch { /* The other provider can still respond. */ }
        if (signal.aborted) return;
        pending.delete(name);
        if (!entries) unavailable.push(name);
        if (entries?.length) hasResults = true;
        onResults(entries || [], { pending: [...pending], unavailable: [...unavailable], hasResults,
            providers: sources.map(([provider]) => provider) });
    }));
}

function tvSearchStatus({ pending, unavailable, hasResults, providers }) {
    if (pending.length) return hasResults ? 'Searching ' + pending[0] + '…' : 'Searching…';
    if (unavailable.length === providers.length) return 'Search is temporarily unavailable.';
    if (!unavailable.length) return hasResults ? '' : 'No results found.';
    const offline = unavailable[0];
    const available = providers.find(name => name !== offline);
    return (hasResults ? '' : 'No results from ' + available + '. ') + offline + ' search is unavailable.';
}
