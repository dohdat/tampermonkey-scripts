const tvSidebarFocusKey = 'rido_tv_sidebar_focus';
const tvSidebarFocusMaxAgeMs = 15_000;
const tvSidebarOpeningAttribute = 'data-rido-tv-tab-opening';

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
    const canPrefetch = HTMLScriptElement.supports?.('speculationrules');
    const prefetchDelayMs = 220;
    const openDelayMs = 600;
    let selected;
    let prefetchTimer;
    let openTimer;
    let rules;
    let openingLink;

    function cancelTimers() {
        clearTimeout(prefetchTimer);
        prefetchTimer = undefined;
        clearTimeout(openTimer);
        openTimer = undefined;
    }

    function clearSelection() {
        cancelTimers();
        selected = undefined;
        rules?.remove();
        rules = undefined;
    }

    function selectableLink(node) {
        const link = node?.closest?.('a[data-rido-tv-nav]');
        const href = links.get(link);
        if (href && link.href === href && href !== location.href && link.getAttribute('aria-current') !== 'page') return link;
    }

    function setSelection(link) {
        if (link === selected) return;
        clearSelection();
        if (!link || document.hidden) return;
        selected = link;

        const url = links.get(link).split('#')[0];
        if (canPrefetch && url !== location.href.split('#')[0]) {
            prefetchTimer = setTimeout(function prefetchTab() {
                prefetchTimer = undefined;
                rules = document.createElement('script');
                rules.type = 'speculationrules';
                rules.dataset.testSkedpal = 'rido-tv-catalog-prefetch';
                rules.textContent = JSON.stringify({ prefetch: [{ urls: [url] }] });
                document.head.append(rules);
            }, prefetchDelayMs);
        }
        openTimer = setTimeout(function openSelectedTab() {
            openTimer = undefined;
            if (link.isConnected && !document.hidden && selectableLink(link)) link.click();
        }, openDelayMs);
    }

    function onLinkEnter(event) {
        setSelection(selectableLink(event.target));
    }

    function onLinkLeave(event) {
        const next = selectableLink(event.relatedTarget);
        setSelection(next ?? (event.type === 'pointerout' ? selectableLink(document.activeElement) : undefined));
    }

    function onVisibilityChange() {
        if (document.hidden) clearSelection();
    }

    function onTabClick(event) {
        cancelTimers();
        if (event.defaultPrevented || event.button || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
        const link = selectableLink(event.target);
        if (!link) return;
        rememberTvSidebarFocus(link);
        if (!link.href.includes('#') && link.href !== location.href.split('#')[0]) {
            document.documentElement.setAttribute(tvSidebarOpeningAttribute, '');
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

    rail.addEventListener('focusin', onLinkEnter, events);
    rail.addEventListener('focusout', onLinkLeave, events);
    rail.addEventListener('pointerover', onLinkEnter, events);
    rail.addEventListener('pointerout', onLinkLeave, events);
    rail.addEventListener('click', onTabClick, { ...events, capture: true });
    document.addEventListener('visibilitychange', onVisibilityChange, events);
    window.addEventListener('pagehide', clearSelection, events);
    window.addEventListener('pageshow', onPageShow, events);
    events.signal.addEventListener('abort', clearSelection, { once: true });
}
