function installTvCatalogPaging(main, titleLinks, events) {
    const button = main.querySelector('#loadMoreBtn');
    const grid = main.querySelector('.catalog-grid, #seriesGrid');
    if (!button || !grid) return null;

    const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
    let previous;
    let settleFrame;

    function cancelPagingFocus() {
        previous = undefined;
        if (settleFrame !== undefined) cancelAnimationFrame(settleFrame);
        settleFrame = undefined;
    }

    function focusTitle(target) {
        if (!target) return;
        target.focus({ preventScroll: true });
        target.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: reducedMotion.matches ? 'instant' : 'smooth' });
    }

    function lastVisibleTitle() {
        return [...grid.querySelectorAll(titleLinks)].findLast(link => link.getClientRects().length);
    }

    function onTitlesChanged() {
        if (!previous || document.hidden) return;
        const first = [...grid.querySelectorAll(titleLinks)].find(link => !previous.has(link.href) && link.getClientRects().length);
        if (!first) {
            if (!button.isConnected) scheduleSettle();
            return;
        }
        cancelPagingFocus();
        focusTitle(first);
    }

    function settlePagingFocus() {
        settleFrame = undefined;
        if (!previous || document.hidden || (button.disabled && button.getClientRects().length)) return;
        onTitlesChanged();
        if (!previous) return;
        cancelPagingFocus();
        if (button.getClientRects().length) button.focus({ preventScroll: true });
        else focusTitle(lastVisibleTitle());
    }

    function scheduleSettle() {
        if (previous) settleFrame ??= requestAnimationFrame(settlePagingFocus);
    }

    function onLoadMore(event) {
        if ((!event.isTrusted && !tvActivatedClick(event)) || button.disabled || previous) return;
        previous = new Set([...grid.querySelectorAll(titleLinks)].map(link => link.href));
        scheduleSettle();
    }

    function onPagingKey(event) {
        if (!event.isTrusted || event.altKey || event.ctrlKey || event.metaKey || event.isComposing) return;
        const onButton = document.activeElement === button;
        const down = event.key === 'ArrowDown' && (previous || onButton);
        const up = event.key === 'ArrowUp' && (previous || onButton);
        if (!down && !up) return;
        event.preventDefault();
        event.stopImmediatePropagation();
        if (up) {
            cancelPagingFocus();
            focusTitle(lastVisibleTitle());
        }
    }

    function onFocusChange(event) {
        if (previous && event.target !== button && event.target !== document.body) cancelPagingFocus();
    }

    function onVisibilityChange() {
        if (document.hidden) cancelPagingFocus();
    }

    const observer = new MutationObserver(scheduleSettle);
    observer.observe(button, { attributes: true, attributeFilter: ['disabled', 'hidden', 'style'] });
    button.addEventListener('click', onLoadMore, { ...events, capture: true });
    window.addEventListener('keydown', onPagingKey, { ...events, capture: true });
    document.addEventListener('focusin', onFocusChange, events);
    document.addEventListener('visibilitychange', onVisibilityChange, events);
    window.addEventListener('pagehide', cancelPagingFocus, events);
    events.signal.addEventListener('abort', function stopPagingFocus() {
        observer.disconnect();
        cancelPagingFocus();
    }, { once: true });
    return { onTitlesChanged };
}
