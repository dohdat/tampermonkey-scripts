function installTvCatalogPaging(main, titleLinks, events) {
    const button = main.querySelector('#loadMoreBtn');
    const grid = main.querySelector('.catalog-grid, #seriesGrid');
    if (!button || !grid) return;

    const preloadDistance = 360;
    const maxEmptyBatches = 3;
    const footer = document.createElement('div');
    footer.className = 'rido-tv-paging-footer';
    footer.dataset.testSkedpal = 'rido-tv-paging-footer';
    const status = document.createElement('span');
    status.setAttribute('role', 'status');
    status.dataset.testSkedpal = 'rido-tv-paging-status';
    const retry = document.createElement('button');
    retry.type = 'button';
    retry.className = 'rido-tv-paging-retry';
    retry.dataset.testSkedpal = 'rido-tv-paging-retry';
    retry.hidden = true;
    footer.append(status, retry);
    button.before(footer);
    button.dataset.ridoTvAutoPage = '';
    button.dataset.testSkedpal ||= 'rido-tv-provider-paging';
    grid.dataset.ridoTvInfiniteGrid = '';
    grid.dataset.ridoTvRow ||= 'grid';
    grid.dataset.testSkedpal ||= 'rido-tv-catalog-grid';

    let request;
    let emptyBatches = 0;
    let frame;
    const dialogs = '.rido-tv-player-dialog[open], .rido-tv-search-dialog[open]';
    const viewport = typeof IntersectionObserver === 'function'
        ? new IntersectionObserver(scheduleCheck, { rootMargin: `0px 0px ${preloadDistance}px 0px` })
        : null;
    const buttonChanges = new MutationObserver(scheduleCheck);

    function scheduleCheck() {
        if (!events.signal.aborted && !footer.hidden && frame === undefined) {
            frame = requestAnimationFrame(check);
        }
    }

    function lastVisibleTitle() {
        return [...grid.querySelectorAll(titleLinks)].findLast(link => link.getClientRects().length);
    }

    function check() {
        frame = undefined;
        if (!button.isConnected || button.hidden || button.style.display === 'none') {
            grid.dataset.ridoTvPagingEnd = '';
            footer.hidden = true;
            viewport?.disconnect();
            buttonChanges.disconnect();
            return;
        }
        if (request && !button.disabled) {
            const advanced = window.LoadMoreModule?.getCurrentPage?.() > request.page;
            emptyBatches = advanced && lastVisibleTitle() === request.lastTitle ? emptyBatches + 1 : 0;
            request = undefined;
            if (!advanced || emptyBatches >= maxEmptyBatches) {
                status.textContent = advanced ? '' : 'Could not load more titles.';
                retry.textContent = advanced ? 'Keep browsing' : 'Try again';
                retry.hidden = false;
                return;
            }
            status.textContent = '';
        }

        if (document.hidden || request || !retry.hidden || document.querySelector(dialogs)) return;
        const bounds = footer.getBoundingClientRect();
        if (bounds.bottom >= 0 && bounds.top < innerHeight + preloadDistance) loadNextPage();
    }

    function loadNextPage() {
        const loader = window.LoadMoreModule;
        const page = loader?.getCurrentPage?.();
        if (request || button.disabled || !Number.isFinite(page)) return;
        request = { page, lastTitle: lastVisibleTitle() };
        status.textContent = 'Loading more titles…';
        button.click();
        if (!button.disabled) {
            request = undefined;
            status.textContent = '';
        }
    }

    function onRetry(event) {
        if (!event.isTrusted && !tvActivatedClick(event)) return;
        const target = lastVisibleTitle() || main.closest('body')?.querySelector('.rido-tv-rail [aria-current="page"]');
        target?.focus({ preventScroll: true });
        retry.hidden = true;
        emptyBatches = 0;
        loadNextPage();
    }

    buttonChanges.observe(button, { attributes: true, attributeFilter: ['disabled', 'hidden', 'style'] });
    viewport?.observe(footer);
    retry.addEventListener('click', onRetry, events);
    window.addEventListener('load', scheduleCheck, { ...events, once: true });
    window.addEventListener('pageshow', scheduleCheck, events);
    document.addEventListener('visibilitychange', scheduleCheck, events);
    document.addEventListener('close', scheduleCheck, { ...events, capture: true });
    if (!viewport) {
        window.addEventListener('scroll', scheduleCheck, { ...events, passive: true });
        window.addEventListener('resize', scheduleCheck, events);
        scheduleCheck();
    }
    events.signal.addEventListener('abort', function stopPaging() {
        buttonChanges.disconnect();
        viewport?.disconnect();
        if (frame !== undefined) cancelAnimationFrame(frame);
        footer.remove();
        delete button.dataset.ridoTvAutoPage;
        delete grid.dataset.ridoTvInfiniteGrid;
        delete grid.dataset.ridoTvPagingEnd;
    }, { once: true });
}
