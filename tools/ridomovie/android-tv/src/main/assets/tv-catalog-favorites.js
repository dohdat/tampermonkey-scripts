const tvCatalogFavorites = new EventTarget();
const tvCatalogSvgNamespace = 'http://www.w3.org/2000/svg';
const tvFavoriteIconPath = 'M12 20.5 4.8 13.4a5 5 0 1 1 7.2-6.9 5 5 0 1 1 7.2 6.9Z';
const tvFavoriteButtonSelector = '.rido-tv-catalog-favorite';
let tvFavoriteButton;
let tvFavoriteCard;
let tvCatalogFavoriteHoldAction;

function createTvHoldHint(testId, text = '') {
    const hint = document.createElement('span');
    hint.className = 'rido-tv-hold-hint';
    hint.dataset.testSkedpal = testId;
    hint.setAttribute('aria-hidden', 'true');
    const label = document.createElement('span');
    label.className = 'rido-tv-hold-label';
    label.dataset.testSkedpal = 'rido-tv-hold-label';
    label.textContent = text;
    const ring = document.createElementNS(tvCatalogSvgNamespace, 'svg');
    ring.setAttribute('class', 'rido-tv-hold-ring');
    ring.dataset.testSkedpal = 'rido-tv-hold-ring';
    ring.setAttribute('viewBox', '0 0 20 20');
    for (const part of ['track', 'fill']) {
        const circle = document.createElementNS(tvCatalogSvgNamespace, 'circle');
        circle.setAttribute('class', 'rido-tv-hold-ring-' + part);
        circle.dataset.testSkedpal = 'rido-tv-hold-ring-' + part;
        circle.setAttribute('cx', '10');
        circle.setAttribute('cy', '10');
        circle.setAttribute('r', '7');
        circle.setAttribute('pathLength', '1');
        ring.append(circle);
    }
    hint.append(label, ring);
    return hint;
}

function tvFavoriteCardFor(button) {
    if (button === tvFavoriteButton && tvFavoriteCard?.isConnected) return tvFavoriteCard;
}

function installTvCatalogFavorites(main, header, events, showPlayedOption = false) {
    const store = tvCatalogFavorites.store;
    if (!store) {
        tvCatalogFavorites.addEventListener('ready', function onFavoritesReady() {
            installTvCatalogFavorites(main, header, events, showPlayedOption);
        }, { ...events, once: true });
        return;
    }

    const cards = '.catalog-grid .movie-card a[href], .movies-section .movie-card a[href], ' +
        '.episodes-section a.episode-card[href], a.rido-tv-feature-card[href], a.movie-card[href]';
    const actions = document.createElement('div');
    actions.className = 'rido-tv-title-actions';
    actions.dataset.testSkedpal = 'rido-tv-title-actions';
    actions.hidden = true;
    const selection = document.createElement('span');
    selection.className = 'rido-tv-action-title';
    selection.dataset.testSkedpal = 'rido-tv-action-title';
    const hint = createTvHoldHint('rido-tv-catalog-hold-hint');
    const hintLabel = hint.firstElementChild;
    const button = document.createElement('button');
    button.className = 'rido-tv-catalog-favorite';
    button.dataset.testSkedpal = 'rido-tv-catalog-favorite';
    button.type = 'button';
    button.hidden = true;
    button.setAttribute('aria-label', 'Favorite');
    const icon = document.createElementNS(tvCatalogSvgNamespace, 'svg');
    icon.dataset.testSkedpal = 'rido-tv-favorite-icon';
    icon.setAttribute('viewBox', '0 0 24 24');
    icon.setAttribute('aria-hidden', 'true');
    const path = document.createElementNS(tvCatalogSvgNamespace, 'path');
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
        const title = card.querySelector('.rido-tv-discover-name') ||
            card.querySelector('.movie-title, .episode-series-title, .rido-tv-feature-title');
        return (title?.textContent ||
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

    function refreshHoldHint() {
        const card = cardFor(document.activeElement);
        const favorite = card ? store.has(card.href) : null;
        if (favorite === null) {
            hint.remove();
            return;
        }
        const poster = card.querySelector('.movie-poster, .episode-thumb') || card;
        hintLabel.textContent = showPlayedOption ? 'Hold OK for options' : favorite ? 'Hold OK to remove' : 'Hold OK to add';
        if (hint.parentElement !== poster) poster.append(hint);
    }

    function selectCard(card) {
        if (card === tvFavoriteCard) return;
        tvFavoriteCard?.removeAttribute('data-rido-tv-favorite-target');
        tvFavoriteCard = card;
        refreshFavorite();
    }

    function onFocus(event) {
        refreshHoldHint();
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
        if (event.isTrusted && !button.hidden && tvFavoriteCard?.isConnected) return confirmCardFavorite(tvFavoriteCard);
    }

    async function confirmCardFavorite(card, offerPlayed = false) {
        const href = card.href;
        const favorite = store.has(href);
        if (favorite === null) return;
        const title = titleFor(card);
        const artwork = card.querySelector('img');
        const poster = artwork?.getAttribute('data-src') || artwork?.getAttribute('src');
        selectCard(card);
        const path = offerPlayed ? new URL(href).pathname : '';
        const options = offerPlayed && tvWatchedTitles.canMark(path);
        const choice = options
            ? await tvConfirmSavedAction('title-actions', 'favorite', title, favorite)
            : await tvConfirmSavedAction(favorite ? 'remove' : 'add', 'favorite', title);
        if (events.signal.aborted || !card.isConnected || card.href !== href) return;
        if (options && choice === 'played') tvWatchedTitles.mark(path);
        else if ((options ? choice === 'favorite' : choice === true) && store.has(href) === favorite) {
            store.toggle(href, title, poster);
        }
    }

    tvCatalogFavoriteHoldAction = function favoriteHoldAction(card) {
        if (card && cardFor(card) === card && store.has(card.href) !== null) {
            return { hint, onHold: () => confirmCardFavorite(card, showPlayedOption) };
        }
    };

    function onFavoritesChange() {
        refreshFavorite();
        refreshHoldHint();
    }

    function dispose() {
        tvFavoriteCard?.removeAttribute('data-rido-tv-favorite-target');
        actions.remove();
        hint.remove();
        tvFavoriteButton = undefined;
        tvFavoriteCard = undefined;
        tvCatalogFavoriteHoldAction = undefined;
    }

    document.addEventListener('focusin', onFocus, events);
    main.addEventListener('pointerover', onPointerOver, events);
    button.addEventListener('click', onToggle, events);
    tvCatalogFavorites.addEventListener('change', onFavoritesChange, events);
    events.signal.addEventListener('abort', dispose, { once: true });
    refreshHoldHint();
    selectCard(cardFor(document.activeElement));
}
