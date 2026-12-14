const tvCatalogFavorites = new EventTarget();
const tvFavoriteIconPath = 'M12 20.5 4.8 13.4a5 5 0 1 1 7.2-6.9 5 5 0 1 1 7.2 6.9Z';
const tvFavoriteButtonSelector = '.rido-tv-catalog-favorite';
let tvFavoriteButton;
let tvFavoriteCard;

function tvFavoriteCardFor(button) {
    if (button === tvFavoriteButton && tvFavoriteCard?.isConnected) return tvFavoriteCard;
}

function installTvCatalogFavorites(main, header, events) {
    const store = tvCatalogFavorites.store;
    if (!store) return;

    const cards = '.catalog-grid .movie-card a[href], .movies-section .movie-card a[href], ' +
        '.episodes-section a.episode-card[href], a.rido-tv-feature-card[href], a.movie-card[href]';
    const holdFavoriteMs = 500;
    const svgNamespace = 'http://www.w3.org/2000/svg';
    let enterPress;
    const actions = document.createElement('div');
    actions.className = 'rido-tv-title-actions';
    actions.dataset.testSkedpal = 'rido-tv-title-actions';
    actions.hidden = true;
    const selection = document.createElement('span');
    selection.className = 'rido-tv-action-title';
    selection.dataset.testSkedpal = 'rido-tv-action-title';
    const button = document.createElement('button');
    button.className = 'rido-tv-catalog-favorite';
    button.dataset.testSkedpal = 'rido-tv-catalog-favorite';
    button.type = 'button';
    button.hidden = true;
    button.setAttribute('aria-label', 'Favorite');
    const icon = document.createElementNS(svgNamespace, 'svg');
    icon.dataset.testSkedpal = 'rido-tv-favorite-icon';
    icon.setAttribute('viewBox', '0 0 24 24');
    icon.setAttribute('aria-hidden', 'true');
    const path = document.createElementNS(svgNamespace, 'path');
    path.dataset.testSkedpal = 'rido-tv-favorite-icon-path';
    path.setAttribute('d', tvFavoriteIconPath);
    icon.append(path);
    const label = document.createElement('span');
    label.dataset.testSkedpal = 'rido-tv-favorite-label';
    label.textContent = 'Favorite';
    button.append(icon, label);
    actions.append(selection, button);
    header.append(actions);
    tvFavoriteButton = button;

    function cardFor(node) {
        const card = node?.closest?.(cards);
        if (card && main.contains(card)) return card;
    }

    function titleFor(card) {
        return (card.querySelector('.movie-title, .episode-series-title, .rido-tv-feature-title')?.textContent ||
            card.querySelector('img')?.alt || '').trim();
    }

    function refreshFavorite() {
        const favorite = tvFavoriteCard?.isConnected ? store.has(tvFavoriteCard.href) : null;
        actions.hidden = button.hidden = favorite === null;
        if (favorite === null) {
            tvFavoriteCard?.removeAttribute('data-rido-tv-favorite-target');
            tvFavoriteCard = undefined;
            return;
        }
        selection.textContent = titleFor(tvFavoriteCard);
        button.setAttribute('aria-pressed', String(favorite));
        button.title = favorite ? 'Hold OK to remove from My Favorites' : 'Hold OK to add to My Favorites';
    }

    function selectCard(card) {
        if (card === tvFavoriteCard) return;
        tvFavoriteCard?.removeAttribute('data-rido-tv-favorite-target');
        tvFavoriteCard = card;
        refreshFavorite();
    }

    function onFocus(event) {
        if (enterPress && event.target !== enterPress.card) enterPress.card = undefined;
        if (event.target === button && tvFavoriteCard) {
            tvFavoriteCard.dataset.testSkedpal ||= 'rido-tv-favorite-target';
            tvFavoriteCard.setAttribute('data-rido-tv-favorite-target', '');
            return;
        }
        tvFavoriteCard?.removeAttribute('data-rido-tv-favorite-target');
        selectCard(cardFor(event.target));
    }

    function onPointerOver(event) {
        const card = cardFor(event.target);
        if (!card || card === tvFavoriteCard) return;
        if (document.activeElement === button) card.focus({ preventScroll: true });
        selectCard(card);
    }

    function onToggle(event) {
        if (event.isTrusted && !button.hidden && tvFavoriteCard?.isConnected) toggleCardFavorite(tvFavoriteCard);
    }

    function toggleCardFavorite(card) {
        const artwork = card.querySelector('img');
        store.toggle(card.href, titleFor(card), artwork?.getAttribute('data-src') || artwork?.getAttribute('src'));
    }

    function onTitleKeyDown(event) {
        if (!event.isTrusted) return;
        if (event.key !== 'Enter') {
            if (enterPress) enterPress.card = undefined;
            return;
        }
        if (!enterPress) {
            if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.isComposing || document.hidden) return;
            const card = cardFor(document.activeElement);
            if (!card || store.has(card.href) === null) return;
            if (!event.repeat) enterPress = { card, started: event.timeStamp };
        } else if (event.repeat) enterPress.held = true;
        event.preventDefault();
        event.stopImmediatePropagation();
    }

    function onTitleKeyUp(event) {
        if (!enterPress || !event.isTrusted || event.key !== 'Enter') return;
        const { card, started, held } = enterPress;
        enterPress = undefined;
        event.preventDefault();
        event.stopImmediatePropagation();
        if (!card?.isConnected || card !== document.activeElement || document.hidden) return;
        if (held || event.timeStamp - started >= holdFavoriteMs) {
            selectCard(card);
            toggleCardFavorite(card);
        } else tvRemoteClick(card);
    }

    function cancelTitlePress() {
        enterPress = undefined;
    }

    function dispose() {
        tvFavoriteCard?.removeAttribute('data-rido-tv-favorite-target');
        actions.remove();
        tvFavoriteButton = undefined;
        tvFavoriteCard = undefined;
    }

    document.addEventListener('focusin', onFocus, events);
    window.addEventListener('keydown', onTitleKeyDown, { ...events, capture: true });
    window.addEventListener('keyup', onTitleKeyUp, { ...events, capture: true });
    window.addEventListener('blur', cancelTitlePress, events);
    window.addEventListener('pagehide', cancelTitlePress, events);
    main.addEventListener('pointerover', onPointerOver, events);
    button.addEventListener('click', onToggle, events);
    tvCatalogFavorites.addEventListener('change', refreshFavorite, events);
    events.signal.addEventListener('abort', dispose, { once: true });
}
