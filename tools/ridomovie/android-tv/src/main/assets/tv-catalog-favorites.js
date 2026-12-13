const tvCatalogFavorites = new EventTarget();
const tvFavoriteIconPath = 'M12 20.5 4.8 13.4a5 5 0 1 1 7.2-6.9 5 5 0 1 1 7.2 6.9Z';
const tvFavoriteButtonSelector = '.rido-tv-catalog-favorite';
let tvFavoriteButton;
let tvFavoriteCard;

function tvFavoriteButtonFor(card) {
    if (card === tvFavoriteCard && card?.isConnected && !tvFavoriteButton?.hidden) return tvFavoriteButton;
}

function tvFavoriteCardFor(button) {
    if (button === tvFavoriteButton && tvFavoriteCard?.isConnected) return tvFavoriteCard;
}

function installTvCatalogFavorites(main, events) {
    const store = tvCatalogFavorites.store;
    if (!store) return;

    const cards = '.catalog-grid .movie-card a[href], .movies-section .movie-card a[href], ' +
        '.episodes-section a.episode-card[href], a.rido-tv-feature-card[href], a.movie-card[href]';
    const svgNamespace = 'http://www.w3.org/2000/svg';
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
    button.append(icon);
    document.body.append(button);
    tvFavoriteButton = button;
    let positionFrame;

    function cardFor(node) {
        const card = node?.closest?.(cards);
        if (card && main.contains(card)) return card;
    }

    function titleFor(card) {
        return (card.querySelector('.movie-title, .episode-series-title, .rido-tv-feature-title')?.textContent ||
            card.querySelector('img')?.alt || '').trim();
    }

    function refreshFavorite() {
        const favorite = tvFavoriteCard ? store.has(tvFavoriteCard.href) : null;
        if (favorite === null) {
            tvFavoriteCard = undefined;
            if (positionFrame !== undefined) cancelAnimationFrame(positionFrame);
            positionFrame = undefined;
            button.hidden = true;
            return;
        }
        button.setAttribute('aria-pressed', String(favorite));
        button.title = favorite ? 'Remove from My Favorites' : 'Add to My Favorites';
        schedulePosition();
    }

    function positionButton() {
        positionFrame = undefined;
        const card = tvFavoriteCard;
        if (!card?.isConnected) {
            button.hidden = true;
            return;
        }
        const bounds = (card.querySelector('img') || card).getBoundingClientRect();
        const row = card.closest('[data-rido-tv-row]')?.getBoundingClientRect();
        const left = Math.max(bounds.left, row?.left ?? 0, 0);
        const right = Math.min(bounds.right, row?.right ?? innerWidth, innerWidth);
        const top = Math.max(bounds.top, 0);
        button.hidden = right - left < 48 || bounds.bottom - top < 48 || top + 48 > innerHeight;
        if (button.hidden) return;
        button.style.left = (right - 7) + 'px';
        button.style.top = (top + 7) + 'px';
    }

    function schedulePosition() {
        if (tvFavoriteCard) positionFrame ??= requestAnimationFrame(positionButton);
    }

    function selectCard(card) {
        if (card === tvFavoriteCard) return;
        tvFavoriteCard = card;
        button.hidden = true;
        refreshFavorite();
    }

    function onFocus(event) {
        if (event.target !== button) selectCard(cardFor(event.target));
    }

    function onPointerOver(event) {
        selectCard(cardFor(event.target) || cardFor(document.activeElement));
    }

    function onPointerOut(event) {
        if (button.contains(event.relatedTarget)) return;
        selectCard(cardFor(event.relatedTarget) || cardFor(document.activeElement));
    }

    function onToggle(event) {
        if (!event.isTrusted || button.hidden || !tvFavoriteCard?.isConnected) return;
        const card = tvFavoriteCard;
        const artwork = card.querySelector('img');
        store.toggle(card.href, titleFor(card), artwork?.getAttribute('data-src') || artwork?.getAttribute('src'));
    }

    function dispose() {
        if (positionFrame !== undefined) cancelAnimationFrame(positionFrame);
        button.remove();
        tvFavoriteButton = undefined;
        tvFavoriteCard = undefined;
    }

    document.addEventListener('focusin', onFocus, events);
    main.addEventListener('pointerover', onPointerOver, events);
    main.addEventListener('pointerout', onPointerOut, events);
    button.addEventListener('pointerout', onPointerOut, events);
    button.addEventListener('click', onToggle, events);
    document.addEventListener('scroll', schedulePosition, { ...events, capture: true, passive: true });
    window.addEventListener('resize', schedulePosition, events);
    tvCatalogFavorites.addEventListener('change', refreshFavorite, events);
    events.signal.addEventListener('abort', dispose, { once: true });
}
