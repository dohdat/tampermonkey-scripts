const tvWatchedTitles = (() => {
    const storageKey = 'rido_tv_watched_titles_v1';
    const titleId = /^(?:movie|tv):[a-z0-9][a-z0-9-]{0,159}$/;
    const completionRatio = 0.9;
    const maxDuration = 86400;
    const changes = new EventTarget();

    function snapshot() {
        try {
            const ids = JSON.parse(localStorage.getItem(storageKey));
            if (Array.isArray(ids)) return new Set(ids.filter(id => typeof id === 'string' && titleId.test(id)));
        } catch { /* Discover remains available when site storage cannot be read. */ }
        return new Set();
    }

    function remember(checkpoints) {
        const completed = checkpoints.flatMap(item => {
            const type = item?.type || 'tv';
            if (!item || typeof item.slug !== 'string' || !Number.isFinite(item.position) || !Number.isFinite(item.duration) ||
                item.duration <= 0 || item.duration > maxDuration || item.position < 1 ||
                item.position > item.duration + 1 || item.position < item.duration * completionRatio ||
                (type === 'tv' && (!Number.isInteger(item.episode) || item.episode < 1))) return [];
            const id = `${type}:${item.slug.toLowerCase()}`;
            return titleId.test(id) ? [id] : [];
        });
        addCompleted(completed);
    }

    function addCompleted(completed) {
        if (!completed.length) return;
        const ids = snapshot();
        const before = ids.size;
        for (const id of completed) ids.add(id);
        if (ids.size === before) return;
        try { localStorage.setItem(storageKey, JSON.stringify([...ids])); }
        catch { return; }
        changes.dispatchEvent(new Event('change'));
    }

    function subscribe(onChange, signal) {
        changes.addEventListener('change', onChange, { signal });
        window.addEventListener('storage', function onStorage(event) {
            if (event.key === storageKey || event.key === null) onChange();
        }, { signal });
    }

    function idForPath(path) {
        const match = /^\/(movie|tv)\/([a-z0-9][a-z0-9-]{0,159})\/?$/i.exec(path);
        return match ? `${match[1]}:${match[2]}`.toLowerCase() : '';
    }

    function canMark(path) {
        const id = idForPath(path);
        return Boolean(id) && !snapshot().has(id);
    }

    function mark(path) {
        const id = idForPath(path);
        if (id) addCompleted([id]);
    }

    function has(ids, href) {
        return ids.has(idForPath(href));
    }

    return { snapshot, remember, subscribe, canMark, mark, has };
})();
