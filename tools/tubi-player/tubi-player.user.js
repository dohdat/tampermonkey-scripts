// ==UserScript==
// @name         Tubi Player Controls
// @namespace    https://tubitv.com/
// @version      1.0.1
// @description  10-second remote seeking and a cinematic Tubi loading screen.
// @match        https://tubitv.com/*
// @match        https://www.tubitv.com/*
// @run-at       document-start
// @grant        none
// ==/UserScript==

(() => {
    'use strict';

    const instance = Symbol.for('tubi-player-controls');
    if (window[instance]) return;

    const routes = /^\/(?:movies|tv-shows)\/\d+(?:\/|$)/;
    const backwards = 'button[aria-label^="Rewind " i]';
    const forwards = 'button[aria-label^="Forward " i]';
    const fineSeekSeconds = 10;
    const loadingDelay = 180;
    const feedbackDuration = 780;
    const lifetime = new AbortController();
    const events = { signal: lifetime.signal };
    let player;
    let observer;
    let frame;
    let style;

    const styles = `
        [data-tubi-ux="position"] { position: relative; }
        [data-tubi-ux="skip-slot"] { display: none !important; }
        [data-tubi-ux="seek-strip"] { margin-bottom: 4px; }
        [data-tubi-ux="seek-hit"] { min-height: 32px; cursor: pointer; }
        [data-tubi-ux="seek-track"] {
            height: 7px !important;
            overflow: hidden;
            border-radius: 10px;
            background: rgb(237 240 245 / .25) !important;
        }
        [data-tubi-ux="seek-hit"]:hover [data-tubi-ux="seek-track"] { height: 10px !important; }
        [data-tubi-ux="seek-played"] { background: #ffe071 !important; }
        [data-tubi-ux="seek-handle"] { background: #fff7d9 !important; }
        [data-tubi-ux="loading"], [data-tubi-ux="feedback"] {
            font-family: system-ui, sans-serif;
            color: #fbf7ea;
            pointer-events: none;
        }
        [data-tubi-ux="loading"] {
            position: absolute;
            z-index: 3;
            inset: 0;
            display: flex;
            align-items: center;
            justify-content: center;
            overflow: hidden;
            opacity: 0;
            visibility: hidden;
        }
        [data-tubi-ux="loading"][data-tubi-visible] { opacity: 1; visibility: visible; }
        [data-tubi-ux="loading"][data-tubi-mode="startup"] { justify-content: flex-start; background: #141924; }
        [data-tubi-ux="loading"][data-tubi-mode="startup"]::after {
            position: absolute;
            inset: 0;
            background: linear-gradient(90deg, #141924 5%, rgb(20 25 36 / .95) 30%, rgb(20 25 36 / .25) 75%),
                linear-gradient(0deg, #141924, transparent 44%);
            content: '';
        }
        [data-tubi-ux="loading-art"] {
            position: absolute;
            inset: 0 0 0 auto;
            width: 74%;
            height: 100%;
            object-fit: cover;
            object-position: center;
        }
        [data-tubi-ux="loading"]:not([data-tubi-mode="startup"]) [data-tubi-ux="loading-art"],
        [data-tubi-ux="loading"]:not([data-tubi-mode="startup"]) [data-tubi-ux="loading-title"] { display: none; }
        [data-tubi-ux="loading-card"] {
            z-index: 1;
            box-sizing: border-box;
            min-width: min(152px, 75%);
            padding: 16px 20px;
            border: 1px solid rgb(255 245 210 / .24);
            border-radius: 12px;
            background: #151921;
            text-align: center;
        }
        [data-tubi-mode="startup"] [data-tubi-ux="loading-card"] {
            width: min(500px, 65%);
            margin-left: clamp(22px, 5vw, 80px);
            padding: 0;
            border: 0;
            background: transparent;
            text-align: left;
        }
        [data-tubi-ux="loading-title"] {
            display: block;
            margin: 0 0 17px;
            font-size: clamp(26px, 4.4vw, 62px);
            font-weight: 760;
            line-height: 1.03;
            letter-spacing: -.045em;
        }
        [data-tubi-ux="loading-status"] { display: block; color: #fbe5a1; font-size: 13px; font-weight: 650; }
        [data-tubi-ux="loading-line"] {
            width: 128px;
            max-width: 100%;
            height: 2px;
            margin: 10px auto 0;
            overflow: hidden;
            border-radius: 12px;
            background: rgb(255 245 210 / .22);
        }
        [data-tubi-mode="startup"] [data-tubi-ux="loading-line"] { margin-inline: 0; }
        [data-tubi-ux="loading-line"]::after { display: block; width: 32%; height: 100%; background: #ffe071; content: ''; }
        [data-tubi-ux="feedback"] {
            position: absolute;
            z-index: 4;
            inset: 26px 22px auto auto;
            padding: 7px 12px;
            border: 1px solid rgb(255 245 210 / .28);
            border-radius: 6px;
            background: #191f27;
            font-size: 13px;
            font-weight: 720;
            opacity: 0;
        }
        [data-tubi-ux="feedback"][data-tubi-visible] { opacity: 1; }
        @media (prefers-reduced-motion: no-preference) {
            [data-tubi-ux="loading"] { transition: opacity 280ms ease, visibility 280ms; }
            [data-tubi-ux="feedback"] { transition: opacity 135ms ease; }
            [data-tubi-mode][data-tubi-visible] [data-tubi-ux="loading-line"]::after {
                animation: tubi-ux-load 1.35s ease-in-out infinite;
            }
        }
        @keyframes tubi-ux-load { from { transform: translateX(-100%); } to { transform: translateX(320%); } }
    `;

    function make(tag, purpose) {
        const element = document.createElement(tag);
        element.dataset.tubiUx = purpose;
        element.dataset.testSkedpal = 'tubi-player-' + purpose;
        return element;
    }

    function attribute(changes, element, name, value) {
        changes.push([element, name, element.getAttribute(name)]);
        element.setAttribute(name, value);
    }

    function mark(changes, element, purpose) {
        attribute(changes, element, 'data-tubi-ux', purpose);
        if (!element.hasAttribute('data-test-skedpal')) {
            attribute(changes, element, 'data-test-skedpal', 'tubi-player-' + purpose);
        }
    }

    function artworkUrl(value) {
        if (!value) return '';
        try {
            const url = new URL(value);
            const site = url.hostname === 'tubitv.com' || url.hostname.endsWith('.tubitv.com');
            return url.protocol === 'https:' && site && !url.username && !url.password && !url.port ? url.href : '';
        } catch {
            return '';
        }
    }

    function loadingMode(video, firstFrame, waiting) {
        if (video.error || video.ended) return '';
        if (video.seeking) return 'seek';
        if (!firstFrame && video.readyState < 2 && (!video.paused || video.networkState === 2)) return 'startup';
        if (waiting && !video.paused && video.readyState < 3) return 'buffer';
        return '';
    }

    function seekPosition(ranges, time, delta) {
        if (!Number.isFinite(time) || !Number.isFinite(delta)) return null;
        for (let i = 0; i < ranges.length; i++) {
            const start = ranges.start(i);
            const end = ranges.end(i);
            if (time >= start && time <= end) return Math.max(start, Math.min(time + delta, end));
        }
        return null;
    }

    function canUseSkip(button) {
        return Boolean(button?.isConnected && getComputedStyle(button).visibility === 'visible' &&
            !button.matches(':disabled, [aria-disabled="true"]'));
    }

    function findLayout(video) {
        const surface = video.parentElement?.parentElement?.parentElement || video.parentElement;
        const boundary = video.closest('section') || surface;
        const back = boundary.querySelector(backwards);
        const next = boundary.querySelector(forwards);
        if (!back || !next) return { surface, back, next };

        let group = back.parentElement;
        while (group && group !== surface && !group.contains(next)) group = group.parentElement;
        const row = group && group !== surface ? group.parentElement : null;
        const strip = row?.previousElementSibling;
        const hit = strip?.lastElementChild;
        const track = hit?.firstElementChild;
        const played = track?.children[1];
        const handle = hit?.lastElementChild;
        const timeline = hit?.children.length === 2 && played?.style.width && handle?.style.left
            ? { strip, hit, track, played, handle } : null;
        return { surface, back, next, group, timeline };
    }

    function buildLoading() {
        const cover = make('div', 'loading');
        cover.setAttribute('role', 'status');
        const art = make('img', 'loading-art');
        art.alt = '';
        art.decoding = 'async';
        art.hidden = true;
        const card = make('div', 'loading-card');
        const title = make('strong', 'loading-title');
        const status = make('span', 'loading-status');
        const line = make('div', 'loading-line');
        line.setAttribute('aria-hidden', 'true');
        card.append(title, status, line);
        cover.append(art, card);
        return { cover, art, title, status };
    }

    function decorateControls(state, layout) {
        if (state.back === layout.back && state.next === layout.next && state.track === layout.timeline?.track) return;
        restore(state.controlAttributes);
        state.back = layout.back;
        state.next = layout.next;
        state.track = layout.timeline?.track;
        if (!state.back || !state.next) return;
        const changes = state.controlAttributes;
        for (const [part, element] of Object.entries(layout.timeline || {})) mark(changes, element, 'seek-' + part);
        for (const button of [state.back, state.next]) {
            const slot = [...(layout.group?.children || [])].find(child => child.contains(button));
            mark(changes, slot?.querySelectorAll('button').length === 1 ? slot : button, 'skip-slot');
        }
    }

    function restore(changes) {
        for (const [element, name, value] of changes.reverse()) {
            if (value === null) element.removeAttribute(name);
            else element.setAttribute(name, value);
        }
        changes.length = 0;
    }

    function attach(video, layout) {
        const { surface } = layout;
        const lifecycle = new AbortController();
        const options = { signal: lifecycle.signal };
        const loading = buildLoading();
        const feedback = make('div', 'feedback');
        feedback.setAttribute('aria-hidden', 'true');
        const positioned = [];
        if (getComputedStyle(surface).position === 'static') mark(positioned, surface, 'position');
        surface.append(loading.cover, feedback);

        const state = { video, surface, controlAttributes: [] };
        let firstFrame = video.readyState >= 2;
        let waiting = false;
        let pendingMode;
        let loadingTimer;
        let feedbackTimer;

        function showLoading(mode) {
            const title = document.querySelector('h1')?.textContent.trim() || document.title.split(' | ')[0];
            const poster = artworkUrl(document.querySelector('meta[property="og:image"]')?.content);
            if (mode === 'startup') {
                loading.title.textContent = title;
                if (poster && loading.art.getAttribute('src') !== poster) loading.art.src = poster;
                loading.art.hidden = !poster;
            }
            loading.status.textContent = mode === 'startup' ? 'Starting playback…' : mode === 'seek' ? 'Seeking…' : 'Buffering…';
            loading.cover.dataset.tubiMode = mode;
            loading.cover.dataset.tubiVisible = '';
        }

        function syncLoading() {
            const mode = loadingMode(video, firstFrame, waiting);
            if (mode === pendingMode) return;
            pendingMode = mode;
            clearTimeout(loadingTimer);
            if (!mode) delete loading.cover.dataset.tubiVisible;
            else if (mode === 'startup' || loading.cover.hasAttribute('data-tubi-visible')) showLoading(mode);
            else loadingTimer = setTimeout(function showIfStillLoading() { showLoading(mode); }, loadingDelay);
        }

        function onMediaEvent(event) {
            if (event.type === 'emptied' || event.type === 'loadstart') {
                firstFrame = false;
                waiting = false;
            } else if (event.type === 'waiting' || event.type === 'stalled') {
                waiting = true;
            } else if (video.readyState >= 2) {
                firstFrame = true;
                if (video.readyState >= 3 || event.type === 'playing') waiting = false;
            }
            syncLoading();
        }

        function flash(seconds) {
            clearTimeout(feedbackTimer);
            feedback.textContent = `${seconds < 0 ? '−' : '+'}${Math.abs(seconds)}s`;
            feedback.dataset.tubiVisible = '';
            feedbackTimer = setTimeout(function hideFeedback() { delete feedback.dataset.tubiVisible; }, feedbackDuration);
        }

        state.seek = function onSeekKey(event) {
            if (!event.isTrusted || event.defaultPrevented || event.isComposing || event.ctrlKey || event.metaKey ||
                event.altKey || event.shiftKey || (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight')) return;
            const target = event.target;
            if (target.closest?.('input, textarea, select, [contenteditable], [role="slider"], [role="dialog"], [role="menu"]')) return;
            const bounds = surface.getBoundingClientRect();
            const visibleHeight = Math.min(bounds.bottom, innerHeight) - Math.max(bounds.top, 0);
            const inPlayer = surface.contains(target) || document.fullscreenElement?.contains(surface) ||
                (target === document.body && bounds.width > 0 && bounds.height > 0 && visibleHeight >= Math.min(bounds.height / 2, 250));
            if (!inPlayer || !canUseSkip(state.back) || !canUseSkip(state.next) || !Number.isFinite(video.duration)) return;
            const delta = event.key === 'ArrowLeft' ? -fineSeekSeconds : fineSeekSeconds;
            const time = seekPosition(video.seekable, video.currentTime, delta);
            if (time === null) return;
            event.preventDefault();
            event.stopImmediatePropagation();
            if (time === video.currentTime) return;
            video.currentTime = time;
            flash(delta);
        };

        for (const event of ['loadstart', 'emptied', 'loadeddata', 'canplay', 'playing', 'play', 'pause', 'seeking', 'seeked', 'waiting', 'stalled', 'ended', 'error']) {
            video.addEventListener(event, onMediaEvent, options);
        }
        state.dispose = function disposePlayer() {
            lifecycle.abort();
            clearTimeout(loadingTimer);
            clearTimeout(feedbackTimer);
            loading.cover.remove();
            feedback.remove();
            restore(state.controlAttributes);
            restore(positioned);
        };
        syncLoading();
        return state;
    }

    function sync() {
        frame = undefined;
        const video = routes.test(location.pathname) ? document.querySelector('video') : null;
        if (video !== player?.video) {
            player?.dispose();
            player = undefined;
            if (video?.parentElement) {
                const layout = findLayout(video);
                player = attach(video, layout);
                decorateControls(player, layout);
            }
            return;
        }
        if (player) decorateControls(player, findLayout(video));
    }

    function schedule() {
        if (frame === undefined) frame = requestAnimationFrame(sync);
    }

    function dispose() {
        lifetime.abort();
        cancelAnimationFrame(frame);
        observer?.disconnect();
        player?.dispose();
        style?.remove();
        delete window[instance];
    }

    function onPageHide(event) {
        if (!event.persisted) dispose();
    }

    function onRemoteKey(event) {
        player?.seek(event);
    }

    function start() {
        style = make('style', 'style');
        style.textContent = styles;
        (document.head || document.documentElement).append(style);
        observer = new MutationObserver(schedule);
        observer.observe(document.documentElement, { childList: true, subtree: true });
        sync();
    }

    window[instance] = { dispose };
    window.addEventListener('keydown', onRemoteKey, { ...events, capture: true });
    window.addEventListener('popstate', schedule, events);
    window.addEventListener('pagehide', onPageHide, events);
    if (document.documentElement) start();
    else document.addEventListener('DOMContentLoaded', start, { ...events, once: true });
})();
