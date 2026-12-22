const tvSidebarFocusKey = 'rido_tv_sidebar_focus';
const tvSidebarFocusMaxAgeMs = 15_000;
const tvSidebarOpeningAttribute = 'data-rido-tv-tab-opening';
const tvSidebarOpenDelayMs = 750;

function rememberTvSidebarFocus(link) {
    try {
        sessionStorage.setItem(tvSidebarFocusKey, JSON.stringify({ href: link.href, time: Date.now() }));
    } catch { /* The tab can still open when storage is unavailable. */ }
}

function hasTvSidebarFocusIntent() {
    try {
        const selected = JSON.parse(sessionStorage.getItem(tvSidebarFocusKey) || 'null');
        return selected?.href === location.href && Number.isFinite(selected.time) &&
            Date.now() - selected.time <= tvSidebarFocusMaxAgeMs;
    } catch {
        return false;
    }
}

function restoreTvSidebarFocus(rail, events) {
    const intended = hasTvSidebarFocusIntent();
    try { sessionStorage.removeItem(tvSidebarFocusKey); } catch { /* Storage is optional. */ }
    if (!intended) return false;
    const link = rail.querySelector('[aria-current="page"]');
    if (!link) return false;
    link.focus({ preventScroll: true });
    if (location.hash && document.readyState !== 'complete') {
        const destination = location.href;
        window.addEventListener('load', function onFragmentLoad() {
            // The browser can move focus again when it finishes navigating to the fragment.
            requestAnimationFrame(function retainSidebarFocus() {
                if (events.signal.aborted || location.href !== destination || !link.isConnected) return;
                const active = document.activeElement;
                const fragment = document.getElementById(location.hash.slice(1));
                if (active === document.body || active === fragment) link.focus({ preventScroll: true });
            });
        }, { ...events, once: true });
    }
    return true;
}

function installTvSidebarNavigation(rail, links, events) {
    let openingLink;
    let openTimer;

    function destinationLink(target) {
        const link = target?.closest?.('a[data-rido-tv-nav]');
        const href = links.get(link);
        if (href && link.href === href && href !== location.href && link.getAttribute('aria-current') !== 'page') return link;
    }

    function cancelTabOpen() {
        clearTimeout(openTimer);
        openTimer = undefined;
    }

    function onTabFocus(event) {
        cancelTabOpen();
        const link = destinationLink(event.target);
        if (!link || document.hidden) return;
        openTimer = setTimeout(function openFocusedTab() {
            openTimer = undefined;
            if (!document.hidden && link.isConnected && destinationLink(document.activeElement) === link) link.click();
        }, tvSidebarOpenDelayMs);
    }

    function onTabClick(event) {
        if (event.defaultPrevented || event.button || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
        cancelTabOpen();
        const link = destinationLink(event.target);
        if (!link) return;
        if (link === openingLink) {
            event.preventDefault();
            return;
        }
        rememberTvSidebarFocus(link);
        const href = link.href;
        if (!href.includes('#') && href !== location.href.split('#')[0]) {
            document.documentElement.toggleAttribute(tvSidebarOpeningAttribute, !isTvSavedCatalogUrl(new URL(href)));
            openingLink?.removeAttribute(tvSidebarOpeningAttribute);
            openingLink = link;
            link.setAttribute(tvSidebarOpeningAttribute, '');
        }
    }

    function onPageShow(event) {
        if (!event.persisted) return;
        document.documentElement.removeAttribute(tvSidebarOpeningAttribute);
        openingLink?.removeAttribute(tvSidebarOpeningAttribute);
        openingLink = undefined;
    }

    rail.addEventListener('focusin', onTabFocus, events);
    rail.addEventListener('focusout', cancelTabOpen, events);
    rail.addEventListener('click', onTabClick, { ...events, capture: true });
    document.addEventListener('visibilitychange', cancelTabOpen, events);
    window.addEventListener('blur', cancelTabOpen, events);
    window.addEventListener('pagehide', cancelTabOpen, events);
    window.addEventListener('pageshow', onPageShow, events);
    events.signal.addEventListener('abort', cancelTabOpen, { once: true });
}
