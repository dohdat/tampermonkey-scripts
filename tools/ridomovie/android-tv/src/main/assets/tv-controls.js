const tvActivatedEvents = new WeakSet();
const tvActivatedClick = event => tvActivatedEvents.has(event);
function tvRemoteClick(element) {
    const click = new MouseEvent('click', { bubbles: true, cancelable: true, composed: true, view: window });
    tvActivatedEvents.add(click);
    try { element.dispatchEvent(click); } finally { tvActivatedEvents.delete(click); }
}
const GM_xmlhttpRequest = installTvIntroBridge(window.ridoTvIntro);
const tvSavedCardActions = new WeakMap();
const tvCnoContext = { library: null, play: null };
const tvConfirmSavedAction = installTvConfirmation(window.ridoTvConfirmation,
    typeof tvWatchCapability === 'string' ? tvWatchCapability : '');
const tvWatchSync = installTvWatchSync(window.ridoTvWatchSync,
    typeof tvWatchCapability === 'string' ? tvWatchCapability : '');
const tvNativeMovie = installTvNativeMovie(window.ridoTvNativeMovie,
    typeof tvWatchCapability === 'string' ? tvWatchCapability : '');
const tvVerifySite = installTvSiteVerification(window.ridoTvSiteVerification,
    typeof tvWatchCapability === 'string' ? tvWatchCapability : '');

function installTvConfirmation(bridge, capability) {
    if (!bridge || !capability) return async () => false;
    let nextId = 0;
    let pending;
    bridge.onmessage = function receiveConfirmation(event) {
        let result;
        try { result = JSON.parse(event.data); } catch { return; }
        if (!pending || result?.id !== pending.id) return;
        const { resolve, options } = pending;
        const value = options ? result.choice : result.confirmed;
        if (options ? value !== null && value !== 'favorite' && value !== 'played' : typeof value !== 'boolean') return;
        pending = undefined;
        resolve(value);
    };
    return (action, shelf, name = '', favorite = false) => new Promise(resolve => {
        const options = action === 'title-actions';
        const canceled = options ? null : false;
        if (pending) { resolve(canceled); return; }
        const id = ++nextId;
        pending = { id, resolve, options };
        try {
            const request = { id, capability, action, shelf, name: name.slice(0, 160) };
            if (options) request.favorite = favorite;
            bridge.postMessage(JSON.stringify(request));
        } catch {
            pending = undefined;
            resolve(canceled);
        }
    });
}

function installTvSiteVerification(bridge, capability) {
    if (!bridge || !capability) return undefined;
    const replyTimeoutMs = 56000;
    let nextId = 0;
    let pending;
    bridge.onmessage = function receiveVerification(event) {
        let result;
        try { result = JSON.parse(event.data); } catch { return; }
        if (!pending || pending.id !== result?.id) return;
        if (typeof result.ready === 'boolean') pending.finish(result.ready);
        else if (result.prompt === null || (Number.isSafeInteger(result.prompt) && result.prompt >= 0)) {
            pending.updatePrompt(result.prompt);
        }
    };
    return (url, signal, onPrompt) => new Promise(resolve => {
        if (pending || signal.aborted) return resolve(false);
        const id = ++nextId;
        const timer = setTimeout(abort, replyTimeoutMs);
        let offeredPage = null;
        pending = { id, finish, updatePrompt };
        signal.addEventListener('abort', abort, { once: true });
        try { bridge.postMessage(JSON.stringify({ id, capability, url })); }
        catch { finish(false); }

        function abort() {
            finish(false);
            try { bridge.postMessage(JSON.stringify({ id, capability, cancel: true })); }
            catch { /* The caller is already released. */ }
        }

        function finish(ready) {
            clearTimeout(timer);
            signal.removeEventListener('abort', abort);
            pending = undefined;
            updatePrompt(null);
            resolve(ready);
        }

        function updatePrompt(page) {
            if (offeredPage === page) return;
            offeredPage = page;
            onPrompt?.(page === null ? undefined : function openVerificationPrompt() {
                if (pending?.id !== id || offeredPage !== page || signal.aborted) return;
                updatePrompt(null);
                try { bridge.postMessage(JSON.stringify({ id, capability, openPrompt: page })); }
                catch { finish(false); }
            });
        }
    });
}

function installTvNativeMovie(bridge, capability) {
    if (!bridge || !capability) return null;
    const send = bridge.postMessage.bind(bridge);
    const encode = JSON.stringify.bind(JSON);
    const decode = JSON.parse.bind(JSON);
    let nextId = 0;
    const pending = new Map();
    bridge.onmessage = function receiveNativeVideo(event) {
        let update;
        try { update = decode(event.data); } catch { return; }
        const listener = pending.get(update?.id);
        if (!listener) return;
        if (update.state === 'closed' || update.state === 'failed') pending.delete(update.id);
        listener(update);
    };

    return (source, listener) => {
        const id = ++nextId;
        try {
            pending.set(id, listener);
            send(encode({ ...source, id, capability }));
        } catch {
            pending.delete(id);
            return null;
        }
        return () => {
            pending.delete(id);
            send(encode({ id, capability, stop: true }));
        };
    };
}

function installTvWatchSync(bridge, capability) {
    if (!bridge || !capability) return async () => ({ status: 204 });
    const send = bridge.postMessage.bind(bridge);
    const encode = JSON.stringify.bind(JSON);
    const decode = JSON.parse.bind(JSON);
    const pending = new Map();
    let nextId = 0;
    bridge.onmessage = function receiveWatchSync(event) {
        let result;
        try { result = decode(event.data); } catch { return; }
        pending.get(result?.id)?.(result);
    };

    return (action, changes) => new Promise(resolve => {
        const id = ++nextId;
        const timer = (action === 'sync' || action === 'sync-cno') ? setTimeout(() => finish({ status: 0 }), 9000) : undefined;
        pending.set(id, finish);
        try { send(encode({ id, action, changes, capability })); }
        catch { finish({ status: 0 }); }

        function finish(result) {
            clearTimeout(timer);
            pending.delete(id);
            resolve(result);
        }
    });
}
const tvPlaybackTransition = (() => {
    const firstFrameTimeoutMs = 18000;
    const cleanupMs = 850;
    const exitFallbackMs = 480;
    const minimumArtworkWidth = 960;
    const decodedFrameCheckMs = 150;
    const closingClass = 'rido-tv-player-dialog--closing';
    const openingStatus = 'Loading video…';
    const failureStatus = 'Couldn’t play this video.';
    let cover;

    function cancel(wrapper) {
        if (!cover || (wrapper && wrapper !== cover.wrapper)) return;
        clearTimeout(cover.timer);
        clearTimeout(cover.delay);
        cover.artworkEvents?.abort();
        clearVerificationAction();
        if (cover.retry) cover.retry.onclick = null;
        cover.element.remove();
        cover = undefined;
    }

    function reveal(wrapper) {
        if (!cover || wrapper !== cover.wrapper || cover.revealing || cover.retry) return;
        if (cover.info.hidden) {
            cancel(wrapper);
            return;
        }
        cover.revealing = true;
        clearTimeout(cover.timer);
        cover.element.classList.add('rido-tv-playback-cover--revealing');
        cover.timer = setTimeout(() => cancel(wrapper), cleanupMs);
    }

    function setTitle(wrapper, { title = '', detail = '', artwork = '' } = {}) {
        if (cover?.wrapper !== wrapper) return;
        cover.title.textContent = title;
        cover.detail.textContent = detail;
        if (artwork && cover.artwork?.src !== artwork && cover.loadingArtwork?.src !== artwork) {
            if (cover.info.hidden) cover.queuedArtwork = artwork;
            else setArtwork(cover, artwork);
        }
    }

    function setArtwork(current, url) {
        current.artworkEvents?.abort();
        current.loadingArtwork?.remove();
        const artwork = part('img', 'artwork');
        const events = new AbortController();
        current.loadingArtwork = artwork;
        current.artworkEvents = events;
        artwork.alt = '';
        artwork.decoding = 'async';
        artwork.addEventListener('load', onArtworkLoad, { signal: events.signal });
        artwork.addEventListener('error', onArtworkError, { signal: events.signal });
        current.element.append(artwork);
        artwork.src = url;

        function onArtworkLoad() {
            events.abort();
            current.loadingArtwork = undefined;
            if (!current.revealing && artwork.naturalWidth >= minimumArtworkWidth &&
                artwork.naturalWidth >= artwork.naturalHeight * 1.4) {
                if (current.artwork) artwork.classList.add('rido-tv-playback-artwork--replace');
                artwork.classList.add('rido-tv-playback-artwork--ready');
                current.artwork?.remove();
                current.artwork = artwork;
            } else artwork.remove();
        }

        function onArtworkError() {
            events.abort();
            current.loadingArtwork = undefined;
            artwork.remove();
        }
    }

    function part(tag, name) {
        const node = document.createElement(tag);
        node.className = 'rido-tv-playback-' + name;
        node.dataset.testSkedpal = node.className;
        return node;
    }

    function start(wrapper, metadata, delay = 0, keepCurrentFrame = false) {
        cancel();
        const element = part('div', 'cover');
        const info = part('div', 'info');
        const title = part('div', 'title');
        const detail = part('div', 'detail');
        const status = part('div', 'status');
        status.setAttribute('role', 'status');
        status.textContent = openingStatus;
        info.append(title, detail, status);
        element.append(info);
        info.hidden = delay > 0;
        element.hidden = info.hidden && keepCurrentFrame;
        wrapper.append(element);
        cover = { wrapper, element, info, title, detail, status };
        if (delay > 0) cover.delay = setTimeout(() => show(wrapper), delay);
        setTitle(wrapper, metadata);
    }

    function show(wrapper) {
        if (cover?.wrapper !== wrapper || !cover.info.hidden) return;
        clearTimeout(cover.delay);
        cover.delay = undefined;
        cover.element.hidden = false;
        cover.info.hidden = false;
        if (cover.queuedArtwork) {
            setArtwork(cover, cover.queuedArtwork);
            cover.queuedArtwork = undefined;
        }
    }

    function setStatus(wrapper, message, showNow = false) {
        if (cover?.wrapper !== wrapper || cover.revealing || cover.retry) return;
        clearVerificationAction();
        if (cover.status.textContent !== message) cover.status.textContent = message;
        if (showNow) show(wrapper);
    }

    function clearVerificationAction() {
        if (!cover?.verificationAction) return;
        cover.verificationAction.onclick = null;
        cover.verificationAction.remove();
        cover.verificationAction = undefined;
    }

    function setVerificationAction(wrapper, label, open) {
        if (cover?.wrapper !== wrapper || cover.revealing || cover.retry) return;
        clearVerificationAction();
        show(wrapper);
        const button = part('button', 'verification-action');
        button.type = 'button';
        button.textContent = label;
        button.onclick = function openSitePrompt(event) {
            if (event.isTrusted || tvActivatedClick(event)) open();
        };
        cover.status.textContent = '';
        cover.status.append(button);
        cover.verificationAction = button;
        button.focus({ preventScroll: true });
    }

    function waitForFrame(wrapper, onTimeout) {
        if (cover?.wrapper !== wrapper || cover.revealing || cover.retry) return;
        clearTimeout(cover.timer);
        cover.timer = setTimeout(onTimeout, firstFrameTimeoutMs);
    }

    function fail(wrapper, metadata, retry, message = failureStatus) {
        if (cover?.wrapper === wrapper && cover.retry) return;
        if (cover?.wrapper !== wrapper || cover.revealing) start(wrapper, metadata);
        else setTitle(wrapper, metadata);
        show(wrapper);
        clearVerificationAction();
        clearTimeout(cover.timer);
        cover.element.classList.add('rido-tv-playback-cover--failed');
        cover.status.textContent = message;
        const button = part('button', 'retry');
        button.type = 'button';
        button.textContent = 'Try again';
        button.onclick = function retryPlayback() {
            if (cover?.retry !== button || !button.onclick) return;
            button.onclick = null;
            retry();
        };
        cover.retry = button;
        cover.status.append(button);
        button.focus({ preventScroll: true });
    }

    function afterFirstFrame(video, signal, report) {
        if (signal.aborted) return;
        const frame = video.requestVideoFrameCallback?.(finish);
        let timeout = setTimeout(checkDecodedFrame, decodedFrameCheckMs);
        signal.addEventListener('abort', cleanup, { once: true });

        function checkDecodedFrame() {
            if (!video.isConnected || signal.aborted) return cleanup();
            const quality = video.getVideoPlaybackQuality?.();
            const decoded = quality ? quality.totalVideoFrames > quality.droppedVideoFrames : video.currentTime > 0;
            if (decoded && !video.seeking && video.readyState >= 2) finish();
            else timeout = setTimeout(checkDecodedFrame, decodedFrameCheckMs);
        }

        function cleanup() {
            clearTimeout(timeout);
            if (frame !== undefined) video.cancelVideoFrameCallback(frame);
            signal.removeEventListener('abort', cleanup);
        }

        function finish() {
            if (!video.isConnected || signal.aborted) return cleanup();
            if (video.seeking || video.readyState < 2) return;
            cleanup();
            report();
        }
    }

    function dismiss(dialog) {
        if (!dialog.open || dialog.classList.contains(closingClass)) return;
        if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
            dialog.close();
            return;
        }

        const exit = new AbortController();
        const timer = setTimeout(finish, exitFallbackMs);
        dialog.addEventListener('animationend', onAnimationEnd, { signal: exit.signal });
        dialog.addEventListener('close', cleanup, { signal: exit.signal, once: true });
        dialog.style.setProperty('--rido-tv-player-exit-opacity', getComputedStyle(dialog).opacity);
        dialog.classList.add(closingClass);

        function onAnimationEnd(event) {
            if (event.target === dialog && !event.pseudoElement && event.animationName === 'rido-tv-player-out') finish();
        }

        function cleanup() {
            clearTimeout(timer);
            exit.abort();
        }

        function finish() {
            cleanup();
            if (dialog.open) dialog.close();
        }
    }

    return { start, show, setTitle, setStatus, setVerificationAction, waitForFrame, reveal, cancel, afterFirstFrame, dismiss, fail };
})();

function installTvIntroBridge(bridge) {
    if (!bridge) return undefined;
    const pending = new Map();
    let nextId = 0;
    bridge.onmessage = function onIntroReply(event) {
        let response;
        try { response = JSON.parse(event.data); } catch { return; }
        const callbacks = pending.get(response?.id);
        if (!callbacks) return;
        pending.delete(response.id);
        if (response.status === 0) callbacks.onerror?.();
        else callbacks.onload?.(response);
    };
    return function requestIntro(options) {
        const url = new URL(options.url);
        const alternate = url.origin === 'https://api.theintrodb.org' && url.pathname === '/v4/media';
        const primary = url.origin === 'https://api.introdb.app' && url.pathname === '/segments';
        if (options.method !== 'GET' || !(primary || alternate) || url.username || url.password) {
            throw new TypeError('Unsupported IntroDB request');
        }
        const id = ++nextId;
        const query = url.searchParams;
        pending.set(id, options);
        try {
            bridge.postMessage(JSON.stringify({
                id,
                imdb: query.get('imdb_id'),
                movie: query.get('is_movie') === 'true',
                season: query.get('season') || '',
                episode: query.get('episode') || '',
                ...(alternate ? { alternate: true, duration: query.get('duration_ms') || '' } : {})
            }));
        } catch (error) {
            pending.delete(id);
            throw error;
        }
        return { abort() { if (pending.delete(id)) options.onabort?.(); } };
    };
}

(() => {
    const PLAYERS = new Set(['https://closeload.top', 'https://ridorapid.closeload.top']);
    const SITES = new Set(['https://ridomovie.to', 'https://www.ridomovie.to']);
    const embedded = PLAYERS.has(location.origin);
    if (!embedded && window.parent !== window) return;
    const lifetime = new AbortController();
    const listener = { signal: lifetime.signal };
    const stableVolume = embedded && typeof installTvStableVolume === 'function' ? installTvStableVolume(
        window.ridoTvPlayerAudio, typeof tvWatchCapability === 'string' ? tvWatchCapability : '',
        tvActivatedClick, lifetime.signal) : null;
    const directions = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    const buttons = '[role="button"], [data-action], #player-cover';
    const focusable = 'a[href], button, input:not([type="hidden"]), select, textarea, ' + buttons +
        ', [tabindex]:not([tabindex="-1"]), #player-container iframe, .tm-rido-mobile-player-container iframe';
    const messageType = 'rido-tv-controls';
    const mediaCommands = ['toggle', 'play', 'pause', 'rewind', 'forward'];
    const tapSeekSeconds = 10;
    const heldSeekSteps = [
        { afterMs: 2400, seconds: 120 },
        { afterMs: 1400, seconds: 60 },
        { afterMs: 700, seconds: 30 }
    ];
    const seekFeedbackMs = 1250;
    const seekCommitMs = 300;
    const seekRingDelayMs = 180;
    const seekCompleteFeedbackMs = 220;
    const controlsVisibleMs = 3000;
    const browseGroups = '[data-rido-tv-row], .rido-tv-main .tm-grid';
    const loadingSidebar = '.rido-tv-loading-rail[data-rido-tv-interactive] > .rido-tv-rail';
    const discoverRefresh = '.rido-tv-discover-refresh';
    const homeFavoritesShelf = '.rido-tv-main[data-rido-tv-page="home"] #tm-favorites';
    const savedShelves = ':is(#tm-history, #tm-favorites)';
    const savedShelfActions = savedShelves + ' .tm-clear';
    const cardHoldFeedbackDelayMs = 250;
    const cardHoldMs = 500;
    const clearShelfButton = '.tm-clear:not([data-test-skedpal="rido-watch-sync"])';
    const homeClearShelfButton = '.rido-tv-main[data-rido-tv-page="home"] ' + savedShelves + ' ' + clearShelfButton;
    const episodePickerDialog = '.rido-tv-episodes-dialog[open]';
    const settingsTab = '.jw-settings-topbar [role="button"]';
    const settingsOption = '.jw-settings-submenu[aria-expanded="true"] .jw-settings-content-item, .rido-tv-stable-volume';
    const playbackDockSelector = '.jw-controlbar .jw-button-container';
    const gridRowTolerance = 8;
    const reducedMotion = !embedded && matchMedia('(prefers-reduced-motion: reduce)');
    let catalogFocus;
    let catalogScrollFrame;
    let catalogScrollTarget;
    let cardPress;
    let fullscreenObserver;
    let fullscreenFrame;
    let controlsTimer;
    let browsingPlayerControls = false;
    let playerControlsOpen = false;
    let playerControlsRequested = false;
    let openingControlsWithOk = false;
    let reportedControlsOpen = false;
    let controlsFrame;
    let controlsParentOrigin;
    let playerTitle = '';
    let settingsTrigger;
    let seekFeedback;
    let seekBuffering;
    let seekTimer;
    let seekCommitTimer;
    let pendingSeek;
    let seekPlayhead;
    let seekHold;

    function visibleBounds(element) {
        if (element.matches(':disabled, [aria-disabled="true"], .tm-rido-preloaded-frame') ||
            element.closest('[hidden], [inert], [aria-hidden="true"], .jw-display-icon-container')) return null;
        const bounds = element.getBoundingClientRect();
        if (!bounds.width || !bounds.height || getComputedStyle(element).visibility !== 'visible') return null;
        return bounds;
    }

    function focusControl(element, reveal = true) {
        if (!element.matches('a[href], button, input, select, textarea, iframe, [tabindex]')) {
            element.tabIndex = -1;
            element.dataset.testSkedpal ||= 'rido-tv-remote-control';
        }
        element.focus({ preventScroll: true });
        const inCatalog = !embedded && element.closest('.rido-tv-main');
        if (inCatalog) catalogFocus = element;
        if (reveal && inCatalog && !reducedMotion.matches) {
            catalogScrollTarget = element;
            catalogScrollFrame ??= requestAnimationFrame(revealCatalogFocus);
        } else if (reveal) {
            element.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
        }
        if (element.tagName === 'IFRAME') {
            sendFrameCommand(element, 'focus');
        }
    }

    function revealCatalogFocus() {
        const target = catalogScrollTarget;
        catalogScrollFrame = undefined;
        catalogScrollTarget = undefined;
        if (target?.isConnected && target === document.activeElement) {
            const behavior = reducedMotion.matches ? 'instant' : 'smooth';
            target.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior });
        }
    }

    function initialControl(scope, candidates) {
        const preferred = scope.querySelectorAll(embedded
            ? '.jw-icon-playback'
            : '[data-rido-tv-entry], #player-cover[data-action], .tm-card[href]');
        return [...preferred].find(element => candidates.some(candidate => candidate.element === element)) ||
            candidates.find(({ bounds }) => bounds.bottom > 0 && bounds.top < innerHeight)?.element;
    }

    function chooseControl(candidates, origin, dx, dy) {
        const x = origin.left + origin.width / 2;
        const y = origin.top + origin.height / 2;
        let best;
        let bestScore = Infinity;
        for (const { element, bounds } of candidates) {
            const moveX = bounds.left + bounds.width / 2 - x;
            const moveY = bounds.top + bounds.height / 2 - y;
            const forward = dx * moveX + dy * moveY;
            if (forward < 2) continue;
            const sideways = Math.abs(dy * moveX + dx * moveY);
            const gap = dx ? Math.max(0, origin.top - bounds.bottom, bounds.top - origin.bottom)
                : Math.max(0, origin.left - bounds.right, bounds.left - origin.right);
            const score = forward + sideways * 1.5 + gap * 3;
            if (score < bestScore) {
                best = element;
                bestScore = score;
            }
        }
        return best;
    }

    function controlScope() {
        return document.fullscreenElement || document.querySelector(episodePickerDialog) ||
            document.querySelector('.rido-tv-player-dialog[open]') ||
            document.querySelector('dialog[open]') || document;
    }

    function controls(scope) {
        const result = [];
        for (const element of scope.querySelectorAll(focusable)) {
            if (typeof tvFavoriteButtonSelector === 'string' && element.matches(tvFavoriteButtonSelector)) continue;
            if (element.matches('[data-action]') && element.closest('a[href], button') !== null &&
                !element.matches('a[href], button')) continue;
            const bounds = visibleBounds(element);
            if (bounds) result.push({ element, bounds });
        }
        return result;
    }

    function activate(element) {
        if (element.tagName === 'IFRAME') {
            sendFrameCommand(element, 'focus');
            return;
        }
        tvRemoteClick(element);
    }

    function selectCaptionTrack(target) {
        const submenu = target.closest('.jw-settings-submenu-captions');
        if (!submenu || !target.matches('[role="menuitemradio"]')) return false;
        const player = submenu.closest('.jwplayer');
        if (!player?.id || typeof window.jwplayer !== 'function') return false;
        try {
            const api = window.jwplayer(player.id);
            const tracks = api?.getCaptionsList?.();
            if (!Array.isArray(tracks) || typeof api.setCurrentCaptions !== 'function') return false;
            const label = (target.getAttribute('aria-label') || target.textContent).trim();
            const position = [...submenu.querySelectorAll('[role="menuitemradio"]')].indexOf(target);
            const track = tracks[position]?.label === label ? position : tracks.findIndex(item => item?.label === label);
            if (!label || track < 0) return false;
            api.setCurrentCaptions(track);
            return true;
        } catch {
            return false;
        }
    }

    function reportControls(open) {
        if (reportedControlsOpen === open) return;
        const origin = controlsParentOrigin || (document.referrer && new URL(document.referrer).origin);
        if (!SITES.has(origin)) return;
        reportedControlsOpen = open;
        window.parent.postMessage({ type: messageType, controlsOpen: open }, origin);
    }

    function revealPlayerControls(requested = false) {
        const player = document.querySelector('.jwplayer');
        if (!player) return;
        stableVolume?.mount(player.querySelector?.('.jw-settings-menu'));
        player.dataset.testSkedpal ||= 'rido-tv-player';
        player.classList.add('rido-tv-player-managed', 'rido-tv-remote');
        const toolbar = player.querySelector?.('.jw-controlbar');
        if (toolbar && playerTitle) {
            let label = toolbar.querySelector('.rido-tv-player-title');
            if (!label) {
                label = document.createElement('div');
                label.className = 'rido-tv-player-title';
                label.dataset.testSkedpal = 'rido-tv-player-title';
                toolbar.prepend(label);
            }
            if (label.textContent !== playerTitle) label.textContent = playerTitle;
        }
        playerControlsOpen = true;
        playerControlsRequested ||= requested;
        reportControls(true);
        clearTimeout(controlsTimer);
        controlsTimer = setTimeout(function hidePlayerControls() {
            controlsTimer = undefined;
            if (!seekBuffering && !visiblePlayerMenu()) hidePlaybackOverlay(player);
        }, controlsVisibleMs);
    }

    function hidePlaybackOverlay(player = document.querySelector('.jwplayer')) {
        playerControlsOpen = false;
        playerControlsRequested = false;
        player?.classList.remove('rido-tv-remote');
        clearTimeout(controlsTimer);
        clearTimeout(seekTimer);
        clearSeekFeedback();
        clearSeekPlayhead();
        leavePlayerControls(player);
        reportControls(false);
    }

    function dismissPlaybackControls() {
        commitSeek();
        hidePlaybackOverlay();
    }

    function visiblePlayerMenu() {
        const menu = document.querySelector('.jw-settings-menu');
        if (!menu || !visibleBounds(menu)) return null;
        stableVolume?.mount(menu);
        return menu;
    }

    function preferredSettingsOption(options) {
        return options.find(option => option.matches('[aria-checked="true"]:not(.rido-tv-stable-volume)')) || options[0];
    }

    function focusSettingsMenu(menu) {
        const option = preferredSettingsOption([...menu.querySelectorAll(settingsOption)].filter(visibleBounds));
        const target = option || [...menu.querySelectorAll(settingsTab)].find(visibleBounds);
        if (target) focusControl(target);
    }

    function moveInSettings(menu, active, [horizontal, vertical]) {
        const tabs = [...menu.querySelectorAll(settingsTab)].filter(visibleBounds);
        const options = [...menu.querySelectorAll(settingsOption)].filter(visibleBounds);
        const tab = tabs.indexOf(active);
        const row = options.indexOf(active);
        let next;
        if (tab >= 0) {
            if (horizontal) next = tabs[tab + horizontal];
            if (vertical > 0) next = preferredSettingsOption(options);
        } else if (row >= 0 && vertical) {
            next = options[row + vertical];
            if (!next && vertical < 0) next = tabs.find(button => button.matches('[aria-expanded="true"]')) || tabs[0];
        } else if (row < 0) {
            next = preferredSettingsOption(options) || tabs[0];
        }
        if (next) focusControl(next);
    }

    function restoreSettingsFocus() {
        const trigger = settingsTrigger;
        settingsTrigger = undefined;
        if (!trigger?.isConnected) return openPlayerControls();
        revealPlayerControls(true);
        if (!visibleBounds(trigger)) return openPlayerControls();
        browsingPlayerControls = true;
        document.querySelector('.jwplayer')?.classList.add('rido-tv-toolbar-focus');
        focusControl(trigger, false);
    }

    function leavePlayerControls(player = document.querySelector('.jwplayer')) {
        browsingPlayerControls = false;
        player?.classList.remove('rido-tv-toolbar-focus');
        const active = document.activeElement;
        if (active?.closest('.jw-controlbar, .jw-settings-menu, .tm-rido-next-up, .jw-slider-time')) active.blur();
    }

    function openTimeline(requested = true) {
        if (browsingPlayerControls) leavePlayerControls();
        revealPlayerControls(requested);
        const timeline = document.querySelector('.jw-controlbar .jw-slider-time');
        if (timeline && timeline !== document.activeElement && visibleBounds(timeline)) focusControl(timeline, false);
    }

    function dockControls(row) {
        return [...row.querySelectorAll(':scope > :is([role="button"], button)')]
            .map(element => ({ element, bounds: visibleBounds(element) })).filter(item => item.bounds)
            .sort(({ bounds: a }, { bounds: b }) => {
                const vertical = (a.top + a.height / 2) - (b.top + b.height / 2);
                return Math.abs(vertical) > gridRowTolerance ? vertical :
                    (a.left + a.width / 2) - (b.left + b.width / 2);
            })
            .map(item => item.element);
    }

    function moveWithinPlayerToolbar(active, [horizontal, vertical]) {
        const row = active?.closest(playbackDockSelector);
        if (!row) return false;
        if (vertical < 0) {
            const prompt = [...document.querySelectorAll('.tm-rido-next-up button')].find(visibleBounds);
            if (prompt) {
                revealPlayerControls();
                focusControl(prompt, false);
            } else openTimeline();
        } else if (horizontal) {
            const buttons = dockControls(row);
            const next = buttons[buttons.indexOf(active) + horizontal];
            if (next) focusControl(next, false);
        }
        return true;
    }

    function moveFocus(active, direction) {
        const scope = controlScope();
        if (embedded) revealPlayerControls();
        if (embedded && browsingPlayerControls && moveWithinPlayerToolbar(active, direction)) return true;
        if (!embedded && active && scope === document) {
            const favoriteCard = typeof tvFavoriteCardFor === 'function' && tvFavoriteCardFor(active);
            if (favoriteCard && direction[1] > 0) {
                focusControl(favoriteCard);
                return true;
            }
            if (favoriteCard) active = favoriteCard;
            if (active.matches('a[href]') && active.closest('.rido-tv-main')) catalogFocus = active;
            const neighbor = savedShelfNeighbor(active, direction) || catalogNeighbor(active, direction);
            if (neighbor) {
                if (neighbor !== active || favoriteCard) focusControl(neighbor);
                return true;
            }
            if (favoriteCard) {
                focusControl(favoriteCard);
                return true;
            }
        }
        const candidates = controls(scope);
        const bounds = active && scope.contains(active) && visibleBounds(active);
        const next = bounds ? chooseControl(candidates.filter(({ element }) => element !== active), bounds, ...direction)
            : initialControl(scope, candidates);
        if (!next) return Boolean(scope === document && direction[1] < 0 && active?.matches(homeClearShelfButton));
        focusControl(next);
        return true;
    }

    function savedShelfNeighbor(active, direction) {
        const [horizontal, vertical] = direction;
        const shelf = active.closest(savedShelves);
        if (!shelf) return null;
        const homeFavorites = Boolean(active.closest(homeFavoritesShelf));
        if (active.matches('.tm-clear')) {
            if (vertical > 0) return [...shelf.querySelectorAll('.tm-card')].find(visibleBounds);
            if (horizontal < 0) {
                const last = homeFavorites && [...shelf.querySelectorAll('.tm-card')].findLast(visibleBounds);
                return last || currentRailTab();
            }
        }
        if (!active.matches('.tm-card')) return null;
        if (homeFavorites && horizontal > 0) {
            const next = catalogNeighbor(active, direction);
            return next && next !== active ? next : visibleClearButton(shelf) || active;
        }
        if (!vertical) return null;
        return catalogNeighbor(active, direction) || (vertical < 0 ? shelf.querySelector(clearShelfButton) : active);
    }

    function currentRailTab(rail = document.querySelector('.rido-tv-rail')) {
        return rail?.querySelector('[aria-current="page"]') || rail?.querySelector('a[href]');
    }

    function sidebarNeighbor(rail, active, step) {
        const tabs = [...rail.querySelectorAll('[data-rido-tv-nav]')].filter(item => !item.disabled);
        return tabs[tabs.indexOf(active) + step] || active;
    }

    function catalogNeighbor(active, [step, vertical]) {
        const rail = document.querySelector('.rido-tv-rail');
        if (!rail) return null;
        if (rail.contains(active)) {
            if (vertical) return sidebarNeighbor(rail, active, vertical);
            if (step < 0) return active;
            const main = document.querySelector('.rido-tv-main');
            if (catalogFocus?.isConnected && visibleBounds(catalogFocus)) return catalogFocus;
            if (!main) return null;
            return [...main.querySelectorAll('#tm-history .tm-card')].find(visibleBounds) ||
                [...main.querySelectorAll('#player-cover[data-action], [data-rido-tv-row] a[href], .tm-card[href]')].find(visibleBounds) ||
                [...main.querySelectorAll(focusable)].find(visibleBounds);
        }
        if (active.matches(discoverRefresh) && vertical > 0) {
            return [...active.closest('.rido-tv-discover').querySelectorAll('.rido-tv-discover-card')].find(visibleBounds);
        }
        const row = active.closest(browseGroups);
        if (!row || !active.matches('a[href]')) return null;
        const cards = [...row.querySelectorAll('a[href]')];
        const index = cards.indexOf(active);
        if (index < 0) return null;
        const grid = row.dataset.ridoTvRow === 'grid';
        const bounds = visibleBounds(active);
        if (!bounds) return null;
        if (vertical) {
            if (grid) {
                const nextInGrid = gridNeighbor(cards, index, bounds, vertical);
                if (nextInGrid) return nextInGrid;
                if (vertical < 0 && row.matches('.rido-tv-discover-grid')) {
                    const refresh = row.closest('.rido-tv-discover')?.querySelector(discoverRefresh);
                    if (refresh && visibleBounds(refresh)) return refresh;
                }
            }
            const loadingBelow = vertical > 0 && row.dataset.ridoTvInfiniteGrid !== undefined;
            if (loadingBelow && row.dataset.ridoTvPagingEnd === undefined) {
                return row.closest('.rido-tv-main').querySelector('.rido-tv-paging-retry:not([hidden])') || active;
            }
            return adjacentBrowseGroup(row, bounds, vertical) || (loadingBelow ? active : null);
        }
        for (let neighbor = index + step; cards[neighbor]; neighbor += step) {
            const next = cards[neighbor];
            const nextBounds = visibleBounds(next);
            if (!nextBounds) continue;
            if (!grid || Math.abs(nextBounds.top - bounds.top) < gridRowTolerance) return next;
            break;
        }
        if (step < 0) return currentRailTab(rail);
        return active;
    }

    function gridNeighbor(cards, index, origin, direction) {
        let nearestRow = Infinity;
        let bestColumn = Infinity;
        let best;
        const center = origin.left + origin.width / 2;
        for (let i = index + direction; cards[i]; i += direction) {
            const bounds = visibleBounds(cards[i]);
            if (!bounds) continue;
            const gap = direction * (bounds.top - origin.top);
            if (gap < gridRowTolerance) continue;
            if (gap > nearestRow + gridRowTolerance) break;
            const column = Math.abs(bounds.left + bounds.width / 2 - center);
            if (gap < nearestRow - gridRowTolerance || column < bestColumn) {
                best = cards[i];
                bestColumn = column;
            }
            nearestRow = Math.min(nearestRow, gap);
        }
        return best;
    }

    function adjacentBrowseGroup(row, origin, direction) {
        const top = row.getBoundingClientRect().top;
        let nearest;
        let distance = Infinity;
        for (const group of row.closest('.rido-tv-main').querySelectorAll(browseGroups)) {
            const bounds = visibleBounds(group);
            const gap = bounds && (bounds.top - top) * direction;
            if (!gap || gap <= 0 || gap >= distance) continue;
            const candidates = [...group.querySelectorAll('a[href]')].map(element => ({ element, bounds: visibleBounds(element) }))
                .filter(card => card.bounds && card.bounds.right > bounds.left && card.bounds.left < bounds.right);
            const next = chooseControl(candidates, origin, 0, direction);
            if (!next) continue;
            nearest = next;
            distance = gap;
        }
        return nearest;
    }

    function clearCardHoldFeedback(press) {
        clearTimeout(press?.timer);
        if (press?.hint) delete press.hint.dataset.ridoTvHoldProgress;
    }

    function clearCardPress() {
        clearCardHoldFeedback(cardPress);
        cardPress = undefined;
    }

    function cancelCardHold() {
        if (!cardPress) return;
        cardPress.canceled = true;
        clearCardHoldFeedback(cardPress);
    }

    function onCardFocus(event) {
        if (cardPress && event.target !== cardPress.target) cancelCardHold();
    }

    function isActiveCardPress(press) {
        return press === cardPress && !press.canceled && press.target === document.activeElement &&
            !document.hidden && controlScope() === document;
    }

    function showCardHoldProgress(press) {
        if (!isActiveCardPress(press)) return;
        const remainingMs = cardHoldMs - cardHoldFeedbackDelayMs;
        press.hint.style.setProperty('--tv-hold-duration', remainingMs + 'ms');
        press.hint.dataset.ridoTvHoldProgress = 'holding';
        press.timer = setTimeout(function finishCardHoldProgress() {
            if (isActiveCardPress(press)) press.hint.dataset.ridoTvHoldProgress = 'complete';
        }, remainingMs);
    }

    function onCardVisibilityChange() {
        if (document.hidden) clearCardPress();
    }

    function visibleClearButton(shelf) {
        const button = shelf?.querySelector(clearShelfButton);
        return button && visibleBounds(button) ? button : null;
    }

    function onFavoritesMenuKey(event) {
        if (!['F10', 'ContextMenu'].includes(event.key) || event.altKey || event.ctrlKey || event.metaKey ||
            event.shiftKey || document.hidden || controlScope() !== document) return false;
        const shelf = document.activeElement?.closest(homeFavoritesShelf);
        const clear = visibleClearButton(shelf);
        if (!clear) return false;
        event.preventDefault();
        event.stopImmediatePropagation();
        if (event.type === 'keyup') activate(clear);
        return true;
    }

    function onCardDown(event, active) {
        if (event.key !== 'Enter') {
            cancelCardHold();
            return false;
        }
        if (!cardPress) {
            if (event.repeat || event.shiftKey || document.hidden || controlScope() !== document) return false;
            const savedAction = tvSavedCardActions.get(active);
            const action = savedAction ? { onHold: savedAction, hint: active.querySelector('.rido-tv-hold-hint') }
                : typeof tvCatalogFavoriteHoldAction === 'function' ? tvCatalogFavoriteHoldAction(active) : undefined;
            if (!action) return false;
            const press = cardPress = { ...action, target: active, startedAt: event.timeStamp, receivedAt: performance.now() };
            if (press.hint) {
                press.timer = setTimeout(function onCardHoldFeedback() { showCardHoldProgress(press); }, cardHoldFeedbackDelayMs);
            }
        }
        // Remotes can send duplicate key-downs without marking them as repeats.
        event.preventDefault();
        event.stopImmediatePropagation();
        return true;
    }

    function onCardUp(event) {
        if (!event.isTrusted || onFavoritesMenuKey(event) || event.key !== 'Enter') return;
        if (document.activeElement?.matches?.(discoverRefresh)) {
            event.preventDefault();
            event.stopImmediatePropagation();
            return;
        }
        if (!cardPress) return;
        const { target, onHold, startedAt, receivedAt } = cardPress;
        const active = isActiveCardPress(cardPress);
        clearCardPress();
        event.preventDefault();
        event.stopImmediatePropagation();
        if (!active) return;
        // Wait for release before handing focus to the native dialog.
        const eventDuration = event.timeStamp - startedAt;
        // Some remote inputs reuse the down timestamp when they release the key.
        const heldMs = eventDuration > 0 ? eventDuration : performance.now() - receivedAt;
        if (heldMs >= cardHoldMs) onHold();
        else activate(target);
    }

    function onRemoteKey(event) {
        if (!event.isTrusted || event.altKey || event.ctrlKey || event.metaKey || event.isComposing) return;
        const root = document.documentElement;
        const loading = root?.hasAttribute('data-rido-tv-loading');
        if (loading || root?.hasAttribute('data-rido-tv-tab-opening')) {
            const rail = document.querySelector(loading ? loadingSidebar : '.rido-tv-rail');
            const direction = directions[event.key];
            if (!rail || (!direction && event.key !== 'Enter')) return;
            const focused = document.activeElement;
            const tab = focused && rail.contains(focused) ? focused : currentRailTab(rail);
            event.preventDefault();
            event.stopImmediatePropagation();
            if (!tab) return;
            if (direction?.[1]) focusControl(sidebarNeighbor(rail, tab, direction[1]), false);
            else if (event.key === 'Enter' && !event.repeat) activate(tab);
            return;
        }
        const active = document.activeElement?.closest(focusable);
        if (!embedded && event.key === 'Enter' && active?.matches?.(discoverRefresh)) {
            event.preventDefault();
            event.stopImmediatePropagation();
            if (!event.repeat) activate(active);
            return;
        }
        if (!embedded && (onCardDown(event, active) || onFavoritesMenuKey(event))) return;
        const editing = active?.matches('input:not([type="button"]), textarea, select, [contenteditable="true"]');
        const direction = directions[event.key];
        const menu = embedded && visiblePlayerMenu();
        if (menu && direction && !editing) {
            event.preventDefault();
            event.stopImmediatePropagation();
            moveInSettings(menu, active, direction);
            return;
        }
        if (embedded && !editing && !menu && event.key === 'ArrowUp' && document.querySelector('.jwplayer')) {
            event.preventDefault();
            event.stopImmediatePropagation();
            if (event.repeat) return;
            if (!playerControlsOpen && openPlayerControls()) return;
            if (browsingPlayerControls && moveWithinPlayerToolbar(active, direction)) return;
            if (playerControlsRequested && document.activeElement?.closest('.jw-slider-time')) dismissPlaybackControls();
            else openTimeline();
            return;
        }
        const searchDialog = editing && event.key === 'ArrowDown' && active.closest('.rido-tv-search-dialog');
        const searchResult = searchDialog && [...searchDialog.querySelectorAll('#menuSearchDropdown a[href]')].find(visibleBounds);
        if (searchResult) {
            event.preventDefault();
            event.stopImmediatePropagation();
            focusControl(searchResult);
            return;
        }
        if (!editing && direction?.[0] && !menu && !browsingPlayerControls &&
            seekFromRemote(direction[0], active, event)) {
            event.preventDefault();
            event.stopImmediatePropagation();
            return;
        }
        if (embedded && !editing && !menu && event.key === 'ArrowDown' &&
            (!browsingPlayerControls || active?.closest('.tm-rido-next-up')) && openPlayerControls()) {
            event.preventDefault();
            event.stopImmediatePropagation();
            return;
        }
        if (direction && !editing && moveFocus(active, direction)) {
            event.preventDefault();
            event.stopImmediatePropagation();
            return;
        }
        if (event.key !== 'Enter' || editing) return;
        // Android WebView can deliver a held OK as another non-repeating Enter.
        if (openingControlsWithOk) {
            event.preventDefault();
            event.stopImmediatePropagation();
            return;
        }
        if (event.repeat) return;
        if (!embedded && active?.matches('a[href], button, input, textarea, select') &&
            !active.matches(savedShelfActions)) return;
        const skipAction = embedded && active?.matches('.tm-rido-skip-panel [data-test-skedpal="rido-skip-segment"]');
        if (embedded && !skipAction) {
            const video = document.querySelector('video');
            if (!browsingPlayerControls && !menu && !active?.closest('.tm-rido-next-up') &&
                video?.readyState >= 1 && !video.closest('.jw-flag-ads, .jw-state-error')) {
                event.preventDefault();
                event.stopImmediatePropagation();
                commitSeek();
                if (playerControlsOpen) {
                    revealPlayerControls(true);
                    handleMedia('toggle', true);
                } else {
                    openingControlsWithOk = true;
                    if (!video.paused) video.pause();
                    if (!openPlayerControls()) openTimeline();
                }
                return;
            }
            revealPlayerControls();
        }
        const scope = menu || controlScope();
        const target = active && scope.contains(active) ? active : initialControl(scope, controls(scope));
        if (!target) return;
        event.preventDefault();
        event.stopImmediatePropagation();
        if (embedded && target.matches('.jw-icon-playback')) commitSeek();
        if (!menu || !selectCaptionTrack(target)) activate(target);
        if (embedded && !menu && target.matches('.jw-icon-settings, .jw-icon-cc')) {
            const opened = visiblePlayerMenu();
            if (opened) {
                settingsTrigger = target;
                focusSettingsMenu(opened);
            }
        } else if (menu && (target.matches('[aria-controls], .jw-settings-back') || target.matches('.jw-settings-close'))) {
            const opened = visiblePlayerMenu();
            if (opened) focusSettingsMenu(opened);
            else restoreSettingsFocus();
        }
        if (skipAction && target === active && playerControlsOpen && !playerControlsRequested) hidePlaybackOverlay();
    }

    function sendFrameCommand(frame, command, heldMs) {
        if (!frame?.contentWindow || frame.classList.contains('tm-rido-preloaded-frame')) return false;
        try {
            const origin = new URL(frame.src, location.href).origin;
            if (!PLAYERS.has(origin)) return false;
            frame.contentWindow.postMessage({ type: messageType, command, heldMs }, origin);
            return true;
        } catch { /* The page provided an invalid frame URL. */ }
        return false;
    }

    function seekFromRemote(direction, active, event) {
        const command = direction < 0 ? 'rewind' : 'forward';
        if (!embedded && document.querySelector(episodePickerDialog)) return false;
        const frame = !embedded && (fullscreenSurface()?.querySelector(activePlayerFrameSelector) ||
            (active?.matches(activePlayerFrameSelector) ? active : null));
        if (!embedded && !frame) return false;
        if (!event.repeat || seekHold?.key !== event.key || seekHold.frame !== frame) {
            seekHold = { key: event.key, frame, start: event.timeStamp };
        }
        const heldMs = event.timeStamp - seekHold.start;
        return embedded ? handleMedia(command, false, heldMs) : sendFrameCommand(frame, command, heldMs);
    }

    function resetSeekHold() {
        seekHold = undefined;
    }

    function onRemoteKeyUp(event) {
        if (!event.isTrusted) return;
        if (event.key === 'Enter') openingControlsWithOk = false;
        if (event.key === seekHold?.key) resetSeekHold();
    }

    function resetRemoteHolds() {
        openingControlsWithOk = false;
        resetSeekHold();
    }

    function openPlayerControls() {
        const playback = document.querySelector('.jw-controlbar .jw-icon-playback');
        const row = document.querySelector(playbackDockSelector);
        if (!playback && !row) return false;
        revealPlayerControls(true);
        const target = playback && visibleBounds(playback) ? playback : row && dockControls(row)[0];
        if (!target) return false;
        browsingPlayerControls = true;
        document.querySelector('.jwplayer')?.classList.add('rido-tv-toolbar-focus');
        if (target === playback && target.dataset) target.dataset.testSkedpal ||= 'rido-tv-dock-playback';
        focusControl(target, false);
        return true;
    }

    function clearSeekFeedback() {
        clearTimeout(seekTimer);
        clearSeekBuffering();
        seekFeedback?.remove();
        seekFeedback = undefined;
    }

    function clearSeekBuffering() {
        if (!seekBuffering) return;
        clearTimeout(seekBuffering.timer);
        seekBuffering.player.classList.remove('rido-tv-seek-buffering');
        seekFeedback?.classList.remove('rido-tv-seek-feedback--buffering');
        seekBuffering = undefined;
    }

    function waitingForSeek(video) {
        return video.seeking || video.readyState < (video.paused ? 2 : 3);
    }

    function showSeekBuffering(video) {
        const player = video.closest('.jwplayer');
        if (!player || !seekFeedback || !waitingForSeek(video)) return;
        if (seekBuffering?.video === video) return;
        clearSeekBuffering();
        player.classList.add('rido-tv-seek-buffering');
        seekBuffering = { player, video, timer: setTimeout(function showSeekRing() {
            if (!waitingForSeek(video)) {
                finishSeekBuffering(video);
                return;
            }
            clearTimeout(seekTimer);
            seekFeedback?.classList.add('rido-tv-seek-feedback--buffering');
        }, seekRingDelayMs) };
    }

    function finishSeekBuffering(video) {
        if (seekBuffering?.video !== video || waitingForSeek(video)) return;
        const ringVisible = seekFeedback?.classList.contains('rido-tv-seek-feedback--buffering');
        clearSeekBuffering();
        if (ringVisible) {
            clearTimeout(seekTimer);
            seekTimer = setTimeout(clearSeekFeedback, pendingSeek ? seekFeedbackMs : seekCompleteFeedbackMs);
        }
        if (playerControlsOpen && controlsTimer === undefined) revealPlayerControls();
    }

    function clearSeekPlayhead() {
        if (!seekPlayhead) return;
        seekPlayhead.observer?.disconnect();
        clearTimeout(seekPlayhead.timer);
        seekPlayhead.timeline.classList.remove('rido-tv-seek-preview');
        seekPlayhead.timeline.style.removeProperty('--rido-seek-preview-position');
        seekPlayhead = undefined;
    }

    function previewSeekPlayhead(player, video, target) {
        const timeline = player?.querySelector?.('.jw-slider-time');
        const knob = timeline?.querySelector('.jw-knob');
        if (!knob) return;
        if (seekPlayhead?.knob !== knob || seekPlayhead.video !== video) {
            clearSeekPlayhead();
            seekPlayhead = { timeline, knob, video };
        } else {
            seekPlayhead.observer?.disconnect();
            seekPlayhead.observer = undefined;
            clearTimeout(seekPlayhead.timer);
        }
        timeline.dataset.testSkedpal ||= 'rido-tv-seek-timeline';
        timeline.style.setProperty('--rido-seek-preview-position', (target / video.duration * 100) + '%');
        timeline.classList.add('rido-tv-seek-preview');
    }

    function syncSeekPlayhead() {
        if (!seekPlayhead?.observer || pendingSeek || seekPlayhead.video.seeking) return;
        const { knob, video } = seekPlayhead;
        const left = knob.style.left;
        if (left.endsWith('%') && Math.abs(parseFloat(left) - video.currentTime / video.duration * 100) < .08) {
            clearSeekPlayhead();
        } else {
            seekPlayhead.timer ??= setTimeout(clearSeekPlayhead, seekFeedbackMs);
        }
    }

    function formatSeekTime(seconds) {
        const total = Math.floor(seconds);
        const minutes = Math.floor(total / 60);
        const clock = String(minutes % 60).padStart(2, '0') + ':' + String(total % 60).padStart(2, '0');
        return minutes >= 60 ? Math.floor(minutes / 60) + ':' + clock : clock;
    }

    function showSeekFeedback(player, target, duration, offset) {
        if (!player) return;
        const surface = player.querySelector?.('.jw-controlbar') || player;
        if (seekFeedback?.parentElement !== surface) {
            clearSeekFeedback();
            seekFeedback = document.createElement('div');
            seekFeedback.className = 'rido-tv-seek-feedback';
            seekFeedback.dataset.testSkedpal = 'rido-tv-seek-feedback';
            seekFeedback.setAttribute('role', 'status');
            surface.append(seekFeedback);
        }
        seekFeedback.style.setProperty('--rido-seek-fraction', target / duration);
        seekFeedback.textContent = formatSeekTime(target) + ' · ' + (offset < 0 ? '−' : '+') + Math.round(Math.abs(offset)) + ' s';
        clearTimeout(seekTimer);
        if (!seekFeedback.classList.contains('rido-tv-seek-feedback--buffering')) {
            seekTimer = setTimeout(clearSeekFeedback, seekFeedbackMs);
        }
    }

    function commitSeek() {
        clearTimeout(seekCommitTimer);
        seekCommitTimer = undefined;
        if (!pendingSeek) return;
        const { video, start, target } = pendingSeek;
        const active = document.querySelector('video') === video;
        if (active && video.seeking) return;
        pendingSeek = undefined;
        if (!active || target === start || Math.abs(video.currentTime - target) < .05) {
            clearSeekPlayhead();
            return;
        }
        video.currentTime = target;
        showSeekBuffering(video);
        if (seekPlayhead?.video === video) {
            seekPlayhead.observer = new MutationObserver(syncSeekPlayhead);
            seekPlayhead.observer.observe(seekPlayhead.knob, { attributes: true, attributeFilter: ['style'] });
            syncSeekPlayhead();
        }
    }

    function onSeekSettled(event) {
        if (pendingSeek?.video === event.target && seekCommitTimer === undefined) commitSeek();
        if (seekPlayhead?.video === event.target) syncSeekPlayhead();
        finishSeekBuffering(event.target);
    }

    function onSeekSourceChanged(event) {
        if (pendingSeek?.video === event.target) {
            clearTimeout(seekCommitTimer);
            seekCommitTimer = undefined;
            pendingSeek = undefined;
        }
        if (event.target === document.querySelector('video')) resetSeekHold();
        if (seekPlayhead?.video === event.target) clearSeekPlayhead();
        if (seekBuffering?.video === event.target) clearSeekFeedback();
    }

    function handleMedia(command, contentOnly = false, heldMs = 0) {
        const video = document.querySelector('video');
        if (!video || (contentOnly && (video.readyState < 1 || video.closest('.jw-flag-ads, .jw-state-error')))) return false;
        if (command === 'toggle') command = video.paused ? 'play' : 'pause';
        if (command === 'play') video.play().catch(() => {});
        if (command === 'pause') video.pause();
        if (command === 'rewind' || command === 'forward') {
            const player = video.closest('.jwplayer');
            if (player?.classList.contains('jw-flag-ads') || video.readyState < 1 ||
                !Number.isFinite(video.duration) || video.duration <= 0) return false;
            const heldStep = Number.isFinite(heldMs) ? heldSeekSteps.find(step => heldMs >= step.afterMs) : undefined;
            const seconds = heldStep?.seconds ?? tapSeekSeconds;
            const step = command === 'rewind' ? -seconds : seconds;
            const current = pendingSeek?.video === video ? pendingSeek.target : video.currentTime;
            const target = Math.min(video.duration, Math.max(0, current + step));
            if (target !== current) {
                const start = pendingSeek?.video === video ? pendingSeek.start : current;
                pendingSeek = { video, start, target };
                clearTimeout(seekCommitTimer);
                seekCommitTimer = setTimeout(commitSeek, seekCommitMs);
                if (browsingPlayerControls) revealPlayerControls();
                else openTimeline(false);
                previewSeekPlayhead(player, video, target);
                showSeekFeedback(player, target, video.duration, target - start);
            }
        }
        return true;
    }

    function onParentCommand(event) {
        if (window.parent === window || event.source !== window.parent || !SITES.has(event.origin)) return;
        controlsParentOrigin = event.origin;
        if (event.data?.type === 'tm-rido-episode-navigation') {
            const title = event.data.watch?.title;
            if (typeof title === 'string') playerTitle = title.slice(0, 160);
            return;
        }
        if (event.data?.type !== messageType) return;
        if (event.data.command === 'focus') {
            document.querySelector('.jwplayer')?.classList.add('rido-tv-player-managed');
        } else if (event.data.command === 'back') {
            const menu = visiblePlayerMenu();
            if (menu) {
                const back = menu.querySelector('.jw-settings-back');
                const close = menu.querySelector('.jw-settings-close');
                if (back && visibleBounds(back)) activate(back);
                else if (close) activate(close);
                const open = visiblePlayerMenu();
                if (open) focusSettingsMenu(open);
                else restoreSettingsFocus();
            } else {
                dismissPlaybackControls();
            }
        } else if (mediaCommands.includes(event.data.command)) {
            handleMedia(event.data.command, false, event.data.heldMs);
        }
    }

    const activePlayerFrameSelector =
        ':is(#player-container, .tm-rido-mobile-player-container) iframe[src]:not(.tm-rido-preloaded-frame)';

    function onMediaCommand(event) {
        const command = event.type.slice('rido-tv-'.length);
        const frame = (fullscreenSurface() || controlScope()).querySelector(activePlayerFrameSelector);
        if (frame) sendFrameCommand(frame, command);
        else handleMedia(command);
    }

    function fullscreenSurface() {
        return document.fullscreenElement || document.querySelector('dialog.rido-tv-player-dialog[open]');
    }

    function onPlaybackControlsState(event) {
        if (event.data?.type !== messageType || typeof event.data.controlsOpen !== 'boolean') return;
        const frame = fullscreenSurface()?.querySelector(activePlayerFrameSelector);
        if (!frame || frame.contentWindow !== event.source || !PLAYERS.has(event.origin) ||
            new URL(frame.src).origin !== event.origin) return;
        controlsFrame = event.data.controlsOpen ? frame : undefined;
    }

    function onPlaybackBack(event) {
        const surface = fullscreenSurface();
        if (surface?.querySelector('.rido-tv-playback-cover:not(.rido-tv-playback-cover--revealing)')) return;
        const frame = surface?.querySelector(activePlayerFrameSelector);
        if (frame && frame === controlsFrame && sendFrameCommand(frame, 'back')) event.preventDefault();
    }

    function focusFullscreenFrame() {
        const frame = fullscreenSurface()?.querySelector('iframe[src]:not(.tm-rido-preloaded-frame)');
        if (frame === fullscreenFrame) return;
        fullscreenFrame = frame;
        if (frame) focusControl(frame, false);
    }

    function onPlayerFrameLoad(event) {
        if (event.target === fullscreenFrame) sendFrameCommand(fullscreenFrame, 'focus');
        else if (event.target.tagName === 'IFRAME' && fullscreenSurface()?.contains(event.target)) onFullscreenChange();
    }

    function onFullscreenChange() {
        fullscreenObserver?.disconnect();
        focusFullscreenFrame();
        const surface = fullscreenSurface();
        if (surface) {
            fullscreenObserver ??= new MutationObserver(focusFullscreenFrame);
            fullscreenObserver.observe(surface,
                { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
        }
    }

    function onDialogClose(event) {
        if (event.target.matches?.('.rido-tv-player-dialog')) onFullscreenChange();
    }

    function onPlaybackStarted(event) {
        if (event.target.tagName !== 'VIDEO') return;
        event.target.closest('.jwplayer')?.classList.add('rido-tv-player-managed');
        stableVolume?.attach(event.target);
    }

    function setupRemoteStyles() {
        const style = document.createElement('style');
        style.dataset.testSkedpal = 'rido-tv-focus-style';
        style.textContent = `
            :focus-visible, [data-test-skedpal="rido-tv-remote-control"]:focus {
                outline: 1px solid rgb(210 228 245 / 58%) !important;
                outline-offset: 2px !important;
            }
            ins.adsbygoogle, [id^="google_ads_iframe_"] { display: none !important; }
        `;
        if (embedded) style.textContent += ridoTvPlayerStyles;
        (document.head || document.documentElement).append(style);
    }

    function onPageHide(event) {
        resetRemoteHolds();
        clearCardPress();
        if (catalogScrollFrame !== undefined) {
            cancelAnimationFrame(catalogScrollFrame);
            catalogScrollFrame = undefined;
            catalogScrollTarget = undefined;
        }
        if (!event.persisted) {
            fullscreenObserver?.disconnect();
            clearTimeout(controlsTimer);
            clearTimeout(seekTimer);
            clearTimeout(seekCommitTimer);
            pendingSeek = undefined;
            clearSeekFeedback();
            clearSeekPlayhead();
            tvPlaybackTransition.cancel();
            lifetime.abort();
        }
    }

    document.addEventListener('keydown', onRemoteKey, { ...listener, capture: true });
    document.addEventListener('keyup', onRemoteKeyUp, { ...listener, capture: true });
    window.addEventListener('blur', resetRemoteHolds, listener);
    if (embedded) {
        window.addEventListener('message', onParentCommand, listener);
        window.addEventListener('rido-tv-hide-player-controls', dismissPlaybackControls, listener);
        document.addEventListener('playing', onPlaybackStarted, { ...listener, capture: true });
        document.addEventListener('seeked', onSeekSettled, { ...listener, capture: true });
        document.addEventListener('canplay', onSeekSettled, { ...listener, capture: true });
        document.addEventListener('emptied', onSeekSourceChanged, { ...listener, capture: true });
        document.addEventListener('error', onSeekSourceChanged, { ...listener, capture: true });
    }
    else {
        document.addEventListener('keyup', onCardUp, { ...listener, capture: true });
        document.addEventListener('focusin', onCardFocus, listener);
        document.addEventListener('visibilitychange', onCardVisibilityChange, listener);
        window.addEventListener('blur', clearCardPress, listener);
        window.addEventListener('message', onPlaybackControlsState, listener);
        window.addEventListener('rido-tv-playback-back', onPlaybackBack, listener);
        document.addEventListener('load', onPlayerFrameLoad, { ...listener, capture: true });
        document.addEventListener('fullscreenchange', onFullscreenChange, listener);
        document.addEventListener('close', onDialogClose, { ...listener, capture: true });
    }
    for (const command of mediaCommands) window.addEventListener('rido-tv-' + command, onMediaCommand, listener);
    document.addEventListener('DOMContentLoaded', setupRemoteStyles, { ...listener, once: true });
    window.addEventListener('pagehide', onPageHide, listener);
})();
