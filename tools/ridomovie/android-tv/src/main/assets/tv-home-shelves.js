function updateTvHomeShelves(main, ratingPending, create) {
    const syncing = document.documentElement.hasAttribute('data-rido-tv-home-sync-pending');
    for (const shelf of main.querySelectorAll('#tm-history, #tm-favorites')) {
        const items = [...shelf.querySelectorAll('.tm-item')];
        const visible = items.filter(item => !item.hasAttribute('data-rido-tv-hide-cam') &&
            !item.hasAttribute('data-rido-tv-hide-rating'));
        const waiting = !visible.length && (syncing || items.some(ratingPending));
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
            if (items.length && !visible.length) {
                if (!unavailable) shelf.append(create('p', 'shelf-unavailable', 'No titles available.'));
            } else unavailable?.remove();
        }
    }
}
