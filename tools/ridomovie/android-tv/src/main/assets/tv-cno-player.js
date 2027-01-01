(() => {
    'use strict';
    if (window !== window.top || location.origin !== 'https://cno.to') return;

    const lifecycle = new AbortController();
    const controls = 'a[href], button, input, select, textarea, summary, [contenteditable], ' +
        '[role="button"], [role="slider"], [role="menuitem"], [role="option"], [role="checkbox"], [role="switch"]';
    window.addEventListener('keydown', onRemoteOk, { capture: true, signal: lifecycle.signal });
    window.addEventListener('pagehide', closeControls, { signal: lifecycle.signal });
    if (typeof ridoCnoStyles === 'string') {
        if (document.documentElement) installStyle();
        else document.addEventListener('DOMContentLoaded', installStyle, { once: true, signal: lifecycle.signal });
    }

    function installStyle() {
        const style = document.createElement('style');
        style.dataset.testSkedpal = 'rido-cno-player-style';
        style.textContent = ridoCnoStyles;
        (document.head || document.documentElement).append(style);
    }

    function onRemoteOk(event) {
        if (!event.isTrusted || event.defaultPrevented || event.key !== 'Enter' ||
            event.altKey || event.ctrlKey || event.metaKey || event.target?.closest?.(controls)) return;
        if (!location.pathname.startsWith('/watch/')) return;
        const video = document.querySelector('video');
        if (!video) return;
        event.preventDefault();
        event.stopImmediatePropagation();
        if (event.repeat) return;
        if (video.paused) video.play().catch(() => {});
        else video.pause();
    }

    function closeControls(event) {
        if (!event.persisted) lifecycle.abort();
    }
})();
