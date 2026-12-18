function updateTvHomeShelves(main, ratingPending, create) {
    const root = document.documentElement;
    const syncing = root.hasAttribute('data-rido-tv-home-sync-pending');
    const syncUnavailable = root.hasAttribute('data-rido-tv-home-sync-unavailable');
    for (const shelf of main.querySelectorAll('#tm-history, #tm-favorites')) {
        const items = [...shelf.querySelectorAll('.tm-item')];
        const visible = items.filter(item => !item.hasAttribute('data-rido-tv-hide-cam') &&
            !item.hasAttribute('data-rido-tv-hide-rating'));
        const waiting = !visible.length && (syncing || items.some(ratingPending));
        const syncError = !waiting && !items.length && syncUnavailable;
        shelf.toggleAttribute('data-rido-tv-shelf-sync-error', syncError);
        const placeholder = shelf.querySelector('.rido-tv-shelf-placeholder');
        const unavailable = shelf.querySelector('.rido-tv-shelf-unavailable');
        if (waiting) {
            unavailable?.remove();
            shelf.setAttribute('aria-busy', 'true');
            if (!placeholder) {
                const row = create('div', 'shelf-placeholder');
                row.classList.add('tm-grid');
                row.setAttribute('aria-hidden', 'true');
                for (let i = 0; i < 3; i++) row.append(create('div', 'shelf-placeholder-card'));
                shelf.append(row);
            }
        } else {
            shelf.removeAttribute('aria-busy');
            if (placeholder && visible.length) shelf.setAttribute('data-rido-tv-shelf-reveal', '');
            placeholder?.remove();
            if (syncError || (items.length && !visible.length)) {
                const notice = syncError ? 'Sync unavailable. Rido will try again automatically.' : 'No titles available.';
                if (!unavailable) shelf.append(create('p', 'shelf-unavailable', notice));
                else if (unavailable.textContent !== notice) unavailable.textContent = notice;
            } else unavailable?.remove();
        }
    }
}
