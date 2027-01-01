const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { DatabaseSync } = require('node:sqlite');
const { setImmediate: flush } = require('node:timers/promises');
const test = require('node:test');
const { runInNewContext } = require('node:vm');

const source = readFileSync(require.resolve('./ridomovie.user.js'), 'utf8').replace(/\r\n/g, '\n');
const tvFavoritesSource = readFileSync(require.resolve('./android-tv/src/main/assets/tv-catalog-favorites.js'), 'utf8');
const tvWatchedTitlesSource = readFileSync(require.resolve('./android-tv/src/main/assets/tv-watched-titles.js'), 'utf8');
const origin = 'https://closeload.top';
const start = 'https://ridomovie.to/tv/show/season-1/episode-1';
const next = new URL('episode-2', start);
const message = 'tm-rido-episode-navigation';
const hidden = 'tm-rido-preloaded-frame';

class Frame extends EventTarget {
    attributes = new Map();
    classes = new Set();
    dataset = {};
    style = {};
    childNodes = [];
    messages = [];
    contentWindow = { postMessage: (data, target) => this.messages.push({ data, target }) };
    classList = { add: name => this.classes.add(name), contains: name => this.classes.has(name), remove: name => this.classes.delete(name) };

    get isConnected() { return Boolean(this.parentElement); }
    get textContent() { return this.text ?? this.childNodes.map(node => node.textContent).join(''); }
    set textContent(value) { this.text = value; }
    get tabIndex() { return Number(this.getAttribute('tabindex')); }
    set tabIndex(value) { this.setAttribute('tabindex', String(value)); }

    setAttribute(name, value) { this.attributes.set(name, value); }
    getAttribute(name) { return this.attributes.get(name); }
    hasAttribute(name) { return this.attributes.has(name); }
    removeAttribute(name) { this.attributes.delete(name); }

    append(...children) {
        for (const child of children) {
            child.parentElement = this;
            this.childNodes.push(child);
        }
    }

    prepend(child) {
        this.insertBefore(child, this.childNodes[0]);
    }

    after(child) {
        const parent = this.parentElement;
        parent.insertBefore(child, parent.childNodes[parent.childNodes.indexOf(this) + 1]);
    }

    replaceWith(child) {
        this.parentElement.insertBefore(child, this);
        this.remove();
    }

    contains(node) {
        return this === node || this.childNodes.some(child => child.contains(node));
    }

    insertBefore(child, reference) {
        if (!reference) { this.append(child); return; }
        child.parentElement = this;
        this.childNodes.splice(this.childNodes.indexOf(reference), 0, child);
    }

    remove() {
        const parent = this.parentElement;
        if (!parent) return;
        parent.childNodes.splice(parent.childNodes.indexOf(this), 1);
        this.parentElement = null;
    }
}

const createTvHoldHint = runInNewContext(tvFavoritesSource + '\ncreateTvHoldHint;', {
    EventTarget, document: { createElement: () => new Frame(), createElementNS: () => new Frame() }
});

function makePlayerFixture() {
    const container = new Frame();
    container.replaceChildren = frame => {
        for (const child of [...container.childNodes]) child.remove();
        container.append(frame);
    };
    container.querySelector = () => container.childNodes.find(frame => !frame.classes.has(hidden));
    const wrapper = { querySelector: selector => selector.includes('#player-container') ? container : null };
    return { container, wrapper };
}

function fixture({
    failedFetch = false, video, playerSelector, tv = false, createElement = () => new Frame(),
    watchHistory = [], favorites = [], seriesPage, relay, tvDialog = false, fetchSeason, parseSeasonHtml, fetchPlayback, testWarmup = false,
    tvCatalogFavorites, verifySite, beforeEpisodeFetch, startUrl = start, timingsRequest, getTestMediaIdentity,
    tvSavedCardActions = new WeakMap(), tvConfirmSavedAction, requestFrame, prompt, alert, tvNativeMovie,
    savedArtImages = [], artworkActions, gmState
} = {}) {
    const original = new Frame();
    original.src = origin + '/first';
    const { container, wrapper } = makePlayerFixture();
    container.append(original);
    const navigations = [];
    const location = { href: startUrl, pathname: new URL(startUrl).pathname, origin: new URL(startUrl).origin,
        assign: fetchPlayback ? url => navigations.push(url) : () => assert.fail('Unexpected full navigation') };
    const handoff = new AbortController();
    const mediaListeners = new Map();
    const launches = [];
    const errors = [];
    const errorMessages = [];
    const reveals = [];
    const covers = [];
    const statuses = [];
    const verificationActions = [];
    const startupTimeouts = [];
    const warmTimers = new Map();
    const documentAttributes = new Set();
    const documentEvents = [];
    const warmShells = [];
    const fetchedUrls = [];
    const storage = new Map([
        ['tm_rido_continue_watching_v1', JSON.stringify(watchHistory)],
        ['tm_rido_favorites_v1', JSON.stringify(favorites)]
    ]);
    let requests = 0;
    const sessionStorage = new Map();
    const context = {
        URL, URLSearchParams, AbortController, EventTarget, Event, tvCatalogFavorites, tvNativeMovie, tvVerifySite: verifySite,
        console: { debug() {} },
        GM_xmlhttpRequest: timingsRequest, getTestMediaIdentity, prompt, alert,
        tvSavedCardActions, tvConfirmSavedAction, createTvHoldHint, requestAnimationFrame: requestFrame,
        tvWatchSync: async () => ({ status: 204 }),
        setTimeout: testWarmup ? (run, delay) => { warmTimers.set(run, delay); return run; } : setTimeout,
        clearTimeout: testWarmup ? run => warmTimers.delete(run) : clearTimeout,
        AbortSignal: { any: AbortSignal.any, timeout: () => handoff.signal },
        fetch: fetchPlayback || fetchSeason,
        fetchPlaybackFixture: Boolean(fetchPlayback),
        sessionStorage: {
            getItem: name => sessionStorage.get(name) || null,
            setItem: (name, value) => sessionStorage.set(name, value),
            removeItem: name => sessionStorage.delete(name)
        },
        DOMParser: class { parseFromString(html) { return parseSeasonHtml(html); } },
        HTMLMediaElement: { HAVE_FUTURE_DATA: 3 },
        document: {
            body: new Frame(),
            documentElement: {
                setAttribute: name => documentAttributes.add(name),
                hasAttribute: name => documentAttributes.has(name),
                removeAttribute: name => documentAttributes.delete(name),
                toggleAttribute: (name, force) => force ? documentAttributes.add(name) : documentAttributes.delete(name)
            },
            createElement, querySelectorAll: selector => selector === '#tm-history .tm-thumb img, #tm-favorites .tm-thumb img'
                ? savedArtImages : [],
            querySelector: selector => {
                if (selector === playerSelector) return wrapper;
                if (selector === '#tm-history .tm-history-actions') return artworkActions;
                if (selector === '#tm-history' || selector === '#tm-favorites') {
                    return context.document.body.childNodes.find(child => '#' + child.id === selector);
                }
                return (selector === '.jwplayer .jw-media video' ||
                    selector === '.jwplayer:not(.jw-flag-ads):not(.jw-state-error) video') &&
                    video?.isConnected !== false ? video : null;
            },
            addEventListener: (name, listener) => mediaListeners.set(name, listener)
        },
        HTMLVideoElement: EventTarget,
        location, navigator: { userAgent: '' }, matchMedia: () => ({ matches: false }),
        localStorage: {
            get length() { return storage.size; },
            key: index => [...storage.keys()][index],
            getItem: name => storage.get(name) || null,
            setItem: (name, value) => storage.set(name, value),
            removeItem: name => storage.delete(name)
        },
        Element: class {},
        window: { HTMLDialogElement: class { showModal() {} }, dispatchEvent: event => documentEvents.push(event.type) },
        history: { replaceState() {}, pushState: (_state, _title, url) => { location.href = url.href; } },
        wrapper, next, launches, tvDialog,
        makeWarmShell: testWarmup ? () => {
            const player = warmShells.length === 0 ? { wrapper, container } : makePlayerFixture();
            const dialog = Object.assign(new Frame(), {
                showModal() { this.open = true; },
                close() { this.open = false; this.dispatchEvent(new Event('close')); }
            });
            const shell = { ...player, dialog, closeForm: new Frame() };
            warmShells.push(shell);
            return shell;
        } : null,
        useTestWrapper: !playerSelector,
        fetchEpisode: async (url, signal) => {
            requests++;
            fetchedUrls.push(url);
            if (beforeEpisodeFetch) await beforeEpisodeFetch(url, signal);
            if (failedFetch && requests === 1) throw new Error('Temporary failure');
                if (seriesPage) return { page: seriesPage, pageUrl: new URL(url) };
                const page = { querySelector: selector => selector.endsWith('.player-nav') ? {} : null,
                    querySelectorAll: () => [] };
                if (testWarmup) return { page, pageUrl: new URL(url), actual: context.parseWatchUrl(url) };
                return { page, pageUrl: next,
                    actual: { type: 'tv', slug: 'show', season: 1, episode: 2, url: next.pathname } };
        },
        getFrames: async () => {
            const frame = new Frame();
            const url = new URL('/second', origin);
            return [{ frame, url }];
        }
    };
    if (tv) {
        context.tvActivatedClick = event => event.fromRemote === true;
        context.tvPlaybackTransition = { start: (_wrapper, _details, delay) => covers.push(delay), show() {}, setTitle() {},
            setStatus: (_wrapper, status) => statuses.push(status),
            setVerificationAction: (_wrapper, label, open) => verificationActions.push({ label, open }),
            reveal: wrapper => reveals.push(wrapper),
            dismiss(dialog) { dialog.close(); }, cancel() {},
            waitForFrame: (_wrapper, timeout) => startupTimeouts.push(timeout),
            fail: (_wrapper, _details, retry, message) => { errors.push(retry); errorMessages.push(message); } };
    }
    if (relay) {
        context.GM_getValue = (key, fallback) => key === 'rido-watch-sync-code' ? 'example.' + 'a'.repeat(43)
            : gmState?.get(key) ?? fallback;
        if (gmState) context.GM_setValue = (key, value) => gmState.set(key, value);
        context.GM_xmlhttpRequest = async request => {
            const response = await relay(new Request(request.url, {
                method: request.method, headers: request.headers, body: request.data
            }));
            request.onload({ status: response.status, responseText: await response.text(), finalUrl: request.url });
        };
        context.tvWatchSync = async (action, changes) => {
            assert.ok(['sync', 'sync-cno'].includes(action));
            const endpoint = 'https://rido-watch-sync.example.workers.dev/v1/watch' + (action === 'sync-cno' ? '/cno' : '');
            const response = await relay(new Request(endpoint, {
                method: 'POST', headers: { Authorization: 'Bearer ' + 'a'.repeat(43), 'Content-Type': 'application/json' },
                body: JSON.stringify(changes)
            }));
            return { status: response.status, data: await response.json() };
        };
    }
    context.window.parent = context.window;
    const entryPoint = source.indexOf('function startRidoMovie(');
    const bootstrap = source.indexOf("     document.addEventListener('click', e => {\n         const a = e.target.closest", entryPoint);
    assert.ok(bootstrap > entryPoint && entryPoint >= 0, 'Expected userscript entry point and browser bootstrap');
    const entry = source.slice(entryPoint, bootstrap);
    const script = `(${entry}
        if (useTestWrapper) playerWrapper = () => mobilePlayer?.wrapper || wrapper;
        if (tvDialog) mobilePlayer = { wrapper, links: {} };
        episodeLinks = () => ({ next: { url: next, target: { season: 1, episode: 2 } } });
        if (!fetchPlaybackFixture) {
            fetchEpisodePage = fetchEpisode;
            loadEpisodeFrames = getFrames;
        }
        mediaIdentity = getTestMediaIdentity || (() => null);
        updateEpisodeDetails = () => {};
        refresh = () => {};
        if (makeWarmShell) makeMobilePlayerDialog = makeWarmShell;
        globalThis.parseWatchUrl = fromLink;
        const launchPlayer = openMobilePlayer;
        const runSwitch = switchEpisode;
        let activeSwitch;
        switchEpisode = (...args) => activeSwitch = runSwitch(...args);
        openMobilePlayer = (url, trigger, source) => launches.push({ url, trigger, source });
        return { playerWrapper, activePlayerFrame, frameWatch, switchEpisode, onEpisodeHistory, onEmbeddedEpisodeNavigation,
            waitForPlaybackSeek, setupNextEpisodePrompt, onPagePlayerClick, tvPlaybackDetails, tvPlaybackMetadata, tvSeriesPlaybackUrl,
            watchEnglishCaptions, nativeCaptionTracks, playbackSegments, fetchSeasonPremiere, secondaryEpisodeTimings,
            episodePickerEntries, updateEpisodePickerCatalog,
            card, record, mergeWatchHistory, parseWatchSyncCode, approveTvPairing, favorite, remove, clearList, onTvPlayerFocus, render,
            cnoLibrary, cnoTitleInfo,
            onSavedArtworkChallenge,
            setHidden(hidden) {
                document.hidden = hidden;
                onWatchVisibility();
            },
            cancelPlayback: () => episodeRequest?.abort(),
            activateWarmup(url) {
                launchPlayer(new URL(url));
                return activeSwitch;
            },
            closePlayer: dismissTvPlayer,
            async sync() {
                syncWatchHistory(true);
                while (watchSyncRequest) await watchSyncRequest;
            } };
    })(() => {}, 'tm_rido_preload', 'rido-tv-start-')`;
    const api = runInNewContext(tvWatchedTitlesSource + '\n' + script, context);
    function send(frame, data, from = origin) {
        api.onEmbeddedEpisodeNavigation({ source: frame.contentWindow, origin: from, data: { type: message, ...data } });
    }
    return { ...api, send, original, container, location, handoff, mediaListeners, launches, errors, errorMessages, reveals, covers, statuses, verificationActions,
        startupTimeouts, navigations, sessionStorage, warmTimers, warmShells, fetchedUrls, documentAttributes, documentEvents,
        body: context.document.body,
        Element: context.Element, window: context.window, requests: () => requests,
        favorites: () => JSON.parse(storage.get('tm_rido_favorites_v1')),
        watchedTitles: () => JSON.parse(storage.get('rido_tv_watched_titles_v1') || '[]'),
        watchHistory: () => JSON.parse(storage.get('tm_rido_continue_watching_v1')) };
}

test('TV saved cards remove from the requested shelf only after native confirmation', async () => {
    let focused;
    class SavedNode extends Frame {
        focus() { focused = this; }
    }
    const favorite = { type: 'tv', slug: 'show', url: '/tv/show', title: 'The Show' };
    const history = { type: 'tv', slug: 'show', season: 1, episode: 2, url: next.pathname, show: 'The Show' };
    const tvSavedCardActions = new WeakMap();
    let prompt;
    let respond;
    const app = fixture({ tv: true, favorites: [favorite], watchHistory: [history], createElement: () => new SavedNode(),
        requestFrame: run => run(), tvSavedCardActions, tvConfirmSavedAction(...request) {
            prompt = request;
            return new Promise(resolve => { respond = resolve; });
        } });
    const favoriteTile = app.card(favorite, 'favorite');
    const historyTile = app.card(history, 'history');
    assert.equal(favoriteTile.childNodes.length, 1);
    assert.equal(historyTile.childNodes.length, 1);
    const [favoriteLink] = favoriteTile.childNodes;
    const [historyLink] = historyTile.childNodes;
    assert.deepEqual(favoriteLink.childNodes[1].childNodes.map(node => node.textContent), ['The Show']);
    assert.equal(historyLink.childNodes[1].childNodes[1].textContent, 'Episode 2, Season 1');
    for (const link of [favoriteLink, historyLink]) {
        const hint = link.childNodes[0].childNodes.find(node => node.dataset.testSkedpal === 'rido-tv-saved-hold-hint');
        assert.equal(hint.className, 'rido-tv-hold-hint');
        assert.equal(hint.textContent, 'Hold OK to remove');
        assert.equal(hint.getAttribute('aria-hidden'), 'true');
        assert.equal(link.getAttribute('aria-description'), 'Hold OK to remove');
        const [, ring] = hint.childNodes;
        assert.equal(ring.dataset.testSkedpal, 'rido-tv-hold-ring');
        assert.equal(ring.childNodes.length, 2);
    }
    const removeFavorite = tvSavedCardActions.get(favoriteLink);
    const removeHistory = tvSavedCardActions.get(historyLink);

    const cancel = removeFavorite();
    assert.deepEqual(prompt, ['remove', 'favorite', 'The Show']);
    assert.deepEqual(app.favorites(), [favorite]);
    respond(false);
    await cancel;
    assert.equal(focused, favoriteLink);
    const confirmHistory = removeHistory();
    assert.deepEqual(prompt, ['remove', 'history', 'The Show']);
    assert.deepEqual(app.watchHistory(), [history]);
    respond(true);
    await confirmHistory;
    assert.deepEqual(app.watchHistory(), []);
    assert.deepEqual(app.favorites(), [favorite]);
    const confirmFavorite = removeFavorite();
    respond(true);
    await confirmFavorite;
    assert.deepEqual(app.favorites(), []);
});

test('TV Home reports an unavailable sync while retaining saved history', async () => {
    let finish;
    const saved = { type: 'tv', slug: 'show', season: 1, episode: 2, url: next.pathname, position: 120 };
    const home = fixture({ tv: true, watchHistory: [saved], startUrl: 'https://ridomovie.to/home-rd2',
        relay: () => new Promise(resolve => { finish = resolve; }) });
    const sync = home.sync();
    assert.ok(home.documentAttributes.has('data-rido-tv-home-sync-pending'));
    finish(Response.json({}, { status: 503 }));
    await sync;
    assert.equal(home.documentAttributes.has('data-rido-tv-home-sync-pending'), false);
    assert.ok(home.documentAttributes.has('data-rido-tv-home-sync-unavailable'));
    assert.ok(home.documentEvents.includes('rido-tv-home-sync-settled'));
    assert.deepEqual(home.watchHistory(), [saved]);
});

test('TV defaults to English when captions arrive and resets the default for each playlist item', () => {
    const { watchEnglishCaptions, window } = fixture({ tv: true });
    const lifecycle = new AbortController();
    const events = new Map();
    const changes = [];
    let active = 0;
    let tracks = [{ label: 'Off' }, { label: 'French', language: 'fr' }];
    window.jwplayer = () => api;
    const api = {
        getCaptionsList: () => tracks,
        getCurrentCaptions: () => active,
        setCurrentCaptions(index) { active = index; changes.push(index); },
        on: (name, handler) => events.set(name, handler),
        off: (name, handler) => { assert.equal(events.get(name), handler); events.delete(name); }
    };
    const apply = watchEnglishCaptions(lifecycle.signal);
    apply();
    assert.deepEqual(changes, []);
    tracks.push({ label: 'English (forced)' }, { label: 'English [SDH]' }, { label: 'US', language: 'en-US' });
    events.get('captionsList')({ tracks });
    assert.deepEqual(changes, [4]);
    active = 0;
    apply();
    events.get('captionsList')({ tracks });
    assert.deepEqual(changes, [4]);
    events.get('playlistItem')();
    tracks = [{ label: 'Off' }, { label: 'English (SDH)' }];
    events.get('captionsList')({ tracks });
    assert.deepEqual(changes, [4, 1]);
    lifecycle.abort();
    assert.equal(events.size, 0);
});

test('the native movie handoff keeps English tracks even beyond the subtitle limit', () => {
    const { nativeCaptionTracks } = fixture({ tv: true });
    const tracks = Array.from({ length: 15 }, (_, index) => ({ kind: 'captions', file: '/fr-' + index, label: 'French' }));
    tracks.push({ kind: 'captions', file: '/forced', label: 'English (Forced)' },
        { kind: 'captions', file: '/standard', label: 'ENG' });
    const stored = nativeCaptionTracks(tracks);
    assert.equal(stored.length, 12);
    assert.deepEqual(Array.from(stored.slice(0, 3), track => [track.url, track.language]),
        [['/standard', 'en'], ['/forced', 'en'], ['/fr-0', '']]);
});

test('playback checkpoints are accepted only from the active supported frame', () => {
    const player = fixture({ watchHistory: [{
        type: 'tv', slug: 'show', season: 1, episode: 1, url: '/tv/show/season-1/episode-1'
    }] });
    player.send(new Frame(), { watch: { seconds: 20, urgent: true } });
    player.send(player.original, { watch: { seconds: 20, urgent: true } }, 'https://other.example');
    assert.equal(player.watchHistory()[0].position, undefined);
    player.send(player.original, { watch: { seconds: 257.5, urgent: true } });
    assert.equal(player.watchHistory()[0].position, 257.5);
});

test('the TV playback dialog stays open when the embedded player exits browser fullscreen', () => {
    const player = fixture({ tv: true, tvDialog: true });
    player.send(player.original, { fullscreen: false });
    assert.equal(player.original.isConnected, true);
    assert.equal(player.original.messages.length, 0);
    assert.equal(player.location.href, start);
});

test('remote Continue Watching restores the exact episode and position and respects deletion', () => {
    const player = fixture();
    player.mergeWatchHistory({ clearedAt: 0, entries: [{
        id: 'tv:show', op: 'watch', path: '/tv/show/season-2/episode-3-rd2', seconds: 233.4, at: 10,
        show: 'Show', poster: 'https://other.example/tracker'
    }] });
    const [item] = player.watchHistory();
    assert.equal(item.url, '/tv/show/season-2/episode-3-rd2');
    assert.equal(item.position, 233.4);
    assert.equal(item.poster, '');
    player.mergeWatchHistory({ clearedAt: 0, entries: [{ id: 'tv:show', op: 'remove', at: 11 }] });
    assert.deepEqual(player.watchHistory(), []);
});

test('TV Discover history carries forward completed checkpoints and remembers a series across episodes', () => {
    const player = fixture({ tv: true, tvDialog: true, watchHistory: [
        { type: 'movie', slug: 'old-movie', position: 5400, duration: 6000 },
        { type: 'movie', slug: 'started', position: 540, duration: 6000 },
        { type: 'movie', slug: 'no-duration', position: 6000 },
        { type: 'tv', slug: 'episode-unknown', position: 1800, duration: 1800 },
        { type: 'movie', slug: 'invalid', position: 6000, duration: 600 }
    ] });
    assert.deepEqual(player.watchedTitles(), ['movie:old-movie']);
    player.frameWatch.set(player.original, { type: 'tv', slug: 'show', season: 1, episode: 1, url: new URL(start).pathname });
    player.send(player.original, { watch: { seconds: 899, duration: 1000 } });
    assert.deepEqual(player.watchedTitles(), ['movie:old-movie']);
    player.send(player.original, { watch: { seconds: 900, duration: 1000 } }, 'https://outside.example');
    assert.deepEqual(player.watchedTitles(), ['movie:old-movie']);
    player.send(player.original, { watch: { seconds: 900, duration: 1000 } });
    assert.deepEqual(player.watchedTitles(), ['movie:old-movie', 'tv:show']);
    player.frameWatch.set(player.original, { type: 'tv', slug: 'show', season: 1, episode: 2, url: next.pathname });
    player.send(player.original, { watch: { seconds: 10, duration: 1000 } });
    assert.equal(player.watchHistory()[0].episode, 2);
    assert.deepEqual(player.watchedTitles(), ['movie:old-movie', 'tv:show']);
});

test('native TV movie playback can complete a Discover title', () => {
    const startUrl = 'https://ridomovie.to/movie/example';
    let onNativeUpdate;
    const player = fixture({ tv: true, tvDialog: true, startUrl, tvNativeMovie(_options, callback) {
        onNativeUpdate = callback;
        return () => {};
    } });
    player.frameWatch.set(player.original, { type: 'movie', slug: 'example', url: '/movie/example' });
    player.send(player.original, { nativeMovie: { url: origin + '/test-stream.m3u8' } });
    onNativeUpdate({ state: 'position', seconds: 4000, duration: 6000 });
    assert.deepEqual(player.watchedTitles(), []);
    onNativeUpdate({ state: 'position', seconds: 6000, duration: 6000, urgent: true });
    assert.deepEqual(player.watchedTitles(), ['movie:example']);
});

test('Continue Watching renders a progress line and minutes left from a valid playback checkpoint', () => {
    const player = fixture({ tv: true, tvDialog: true });
    const playbackProgress = thumb => thumb.childNodes.find(node => node.dataset.testSkedpal === 'rido-tv-resume-progress');
    player.frameWatch.set(player.original, { type: 'tv', slug: 'show', season: 1, episode: 1, url: new URL(start).pathname });
    const watch = { seconds: 300, duration: 1250 };
    player.send(player.original, { watch }, 'https://other.example');
    assert.deepEqual(player.watchHistory(), []);
    player.send(player.original, { watch: { ...watch, duration: Infinity } });
    const [legacy] = player.watchHistory();
    assert.equal(legacy.duration, undefined);
    assert.equal(playbackProgress(player.card(legacy, 'history').childNodes[0].childNodes[0]), undefined);

    player.send(player.original, { watch });
    player.record(legacy);
    player.send(player.original, { watch: { seconds: 300 } });
    const [item] = player.watchHistory();
    const [thumb, info] = player.card(item, 'history').childNodes[0].childNodes;
    const progress = playbackProgress(thumb);
    assert.equal(progress.max, 1250);
    assert.equal(progress.value, 300);
    assert.equal(progress.getAttribute('aria-valuetext'), '16 min left');
    assert.match(info.childNodes[1].textContent, /16 min left$/);
    assert.equal(playbackProgress(player.card(item, 'favorite').childNodes[0].childNodes[0]), undefined);
});

test('TV saved artwork recovers when the original backdrop fails to load', () => {
    const app = fixture({ tv: true });
    const poster = 'https://ridomovie.to/uploads/tv/show-backdrop-player-mobile.webp';
    const item = { type: 'tv', slug: 'show', season: 1, episode: 1, url: new URL(start).pathname, poster };
    const [link] = app.card(item, 'history', true).childNodes;
    const [artwork] = link.childNodes[0].childNodes;
    assert.equal(artwork.src, poster);
    assert.equal(artwork.fetchPriority, 'high');

    artwork.onerror();
    assert.equal(artwork.src, 'https://ridomovie.to/uploads/tv/show-poster-detail.webp');
    assert.equal(artwork.style.visibility, 'hidden');
    assert.equal(artwork.style.display, undefined);

    artwork.onload();
    assert.equal(artwork.style.visibility, '');
    assert.equal(artwork.onload, null);
    assert.equal(artwork.onerror, null);
});

test('TV saved artwork tries only one alternate and keeps signed or external URLs intact', () => {
    const app = fixture({ tv: true });
    const makeArtwork = poster => {
        const [link] = app.card({ type: 'movie', slug: 'film', url: '/movie/film', poster }, 'favorite').childNodes;
        return link.childNodes[0].childNodes[0];
    };
    const poster = 'https://ridomovie.to/uploads/movies/film-poster-detail.webp';
    const artwork = makeArtwork(poster);
    artwork.onerror();
    assert.equal(artwork.src, 'https://ridomovie.to/uploads/movies/film-poster-list.webp');
    artwork.onerror();
    assert.equal(artwork.style.visibility, 'hidden');
    assert.equal(artwork.onerror, null);

    for (const source of [poster + '?signature=test', poster.replace('ridomovie.to', 'images.example')]) {
        const image = makeArtwork(source);
        image.onerror();
        assert.equal(image.src, source);
        assert.equal(image.onerror, null);
    }
});

test('one Home artwork verification retries both saved shelves without opening a video', async () => {
    const images = [];
    const checks = [];
    let completeCheck;
    const app = fixture({ tv: true, startUrl: 'https://ridomovie.to/rd1', savedArtImages: images, verifySite: url => {
        checks.push(url);
        return new Promise(resolve => { completeCheck = resolve; });
    } });
    for (const type of ['history', 'favorite']) {
        const poster = `https://ridomovie.to/uploads/movies/${type}-poster-detail.webp`;
        const [link] = app.card({ type: 'movie', slug: type, url: '/movie/' + type, poster }, type).childNodes;
        const [img] = link.childNodes[0].childNodes;
        img.onerror();
        img.onerror();
        assert.equal(img.dataset.ridoTvArtworkState, 'failed');
        images.push(img);
    }
    await app.onSavedArtworkChallenge({ detail: 'https://ridomovie.to/uploads/movies/unsaved.webp' });
    const checking = app.onSavedArtworkChallenge({ detail: images[0].src });
    await app.onSavedArtworkChallenge({ detail: images[1].src });
    assert.deepEqual(checks, ['https://ridomovie.to/uploads/movies/history-poster-list.webp']);
    completeCheck(true);
    await checking;
    for (const img of images) {
        assert.match(img.src, /-poster-detail\.webp$/);
        assert.equal(img.dataset.ridoTvArtworkState, 'loading');
        img.onload();
        assert.equal(img.dataset.ridoTvArtworkState, undefined);
    }
    assert.deepEqual(app.launches, []);
    assert.equal(app.requests(), 0);
});

test('Load artwork stays available after the background check needs help', async () => {
    const actions = new Frame();
    actions.querySelector = () => actions.childNodes.find(button => button.dataset.testSkedpal === 'rido-load-artwork');
    const images = [];
    let checks = 0;
    let opened = 0;
    const app = fixture({ tv: true, startUrl: 'https://ridomovie.to/rd1', savedArtImages: images, artworkActions: actions,
        verifySite: async (_url, _signal, onPrompt) => {
            checks++;
            onPrompt(() => opened++);
            return false;
        }
    });
    const poster = 'https://ridomovie.to/uploads/movies/film-poster-detail.webp';
    const [link] = app.card({ type: 'movie', slug: 'film', url: '/movie/film', poster }, 'history').childNodes;
    images.push(link.childNodes[0].childNodes[0]);
    await app.onSavedArtworkChallenge({ detail: poster });
    assert.equal(opened, 0);
    assert.equal(actions.childNodes[0].textContent, 'Load artwork');
    actions.childNodes[0].onclick({ isTrusted: true });
    await flush();
    assert.equal(checks, 2);
    assert.equal(opened, 1);
    assert.equal(actions.childNodes[0].textContent, 'Load artwork');
});

test('synced checkpoints keep the known runtime only when they refer to the same episode', () => {
    const player = fixture({ watchHistory: [{ type: 'tv', slug: 'show', season: 1, episode: 1,
        url: new URL(start).pathname, position: 100, duration: 1200, positionAt: 1, watchedAt: 1 }] });
    const entry = { id: 'tv:show', op: 'watch', path: new URL(start).pathname, seconds: 320, at: 2 };
    player.mergeWatchHistory({ clearedAt: 0, entries: [entry] });
    assert.equal(player.watchHistory()[0].duration, 1200);
    assert.equal(player.watchHistory()[0].position, 320);

    player.mergeWatchHistory({ clearedAt: 0, entries: [{ ...entry, at: 3, path: next.pathname }] });
    assert.equal(player.watchHistory()[0].episode, 2);
    assert.equal(player.watchHistory()[0].duration, undefined);
});

test('sync codes only identify a worker subdomain and a random token', () => {
    const player = fixture();
    const token = 'a'.repeat(43);
    assert.equal(player.parseWatchSyncCode('private.' + token).host, 'private');
    assert.equal(player.parseWatchSyncCode('evil.test.' + token), null);
    assert.equal(player.parseWatchSyncCode('evil/path.' + token), null);
});

test('an already-connected browser approves a TV using the displayed pairing code', async () => {
    const requests = [];
    const messages = [];
    let code = 'not-a-pairing-code';
    const browser = fixture({ prompt: () => code, alert: message => messages.push(message), relay: async request => {
        requests.push(request);
        return new Response(null, { status: 204 });
    } });
    await browser.approveTvPairing();
    assert.equal(requests.length, 0);
    assert.match(messages.at(-1), /Check the pairing code/);

    code = ' a1234567ef ';
    await browser.approveTvPairing();
    assert.equal(requests.length, 1);
    assert.equal(requests[0].url, 'https://rido-watch-sync.example.workers.dev/v1/pair/A1234567EF/approve');
    assert.equal(requests[0].headers.get('Authorization'), 'Bearer ' + 'a'.repeat(43));
    assert.match(messages.at(-1), /Approved/);
});

async function makeWatchRelay(t) {
    const { default: worker, WatchHistory } = await import('./watch-sync/worker.mjs');
    const histories = new Map();
    function get(name) {
        if (histories.has(name)) return histories.get(name);
        const data = new Map();
        const db = new DatabaseSync(':memory:');
        t.after(() => db.close());
        const history = new WatchHistory({ storage: {
            transactionSync: action => action(),
            kv: { get: key => data.get(key), put: (key, row) => data.set(key, row) },
            sql: { exec(query, ...params) {
                const rows = db.prepare(query).all(...params);
                return { toArray: () => rows };
            } }
        } });
        const binding = { fetch: (url, init) => history.fetch(new Request(url, init)) };
        histories.set(name, binding);
        return binding;
    }
    return request => worker.fetch(request, {
        SYNC_TOKEN: 'a'.repeat(43),
        HISTORY: { idFromName: name => name, get }
    });
}

test('TV and browser import existing favorites across pages and exchange adds, removals and Clear All', async t => {
    const relay = await makeWatchRelay(t);
    const browser = fixture({ relay, favorites: [
        { type: 'movie', slug: 'old-film', url: '/movie/old-film', title: 'Old Film', addedAt: 10 },
        ...Array.from({ length: 109 }, (_, index) => ({
            type: 'movie', slug: 'film-' + index, url: '/movie/film-' + index, title: 'Film ' + index, addedAt: 11 + index
        }))
    ] });
    const tvCatalogFavorites = new EventTarget();
    let readyStore;
    tvCatalogFavorites.addEventListener('ready', () => { readyStore = tvCatalogFavorites.store; }, { once: true });
    const tv = fixture({ tv: true, relay, tvCatalogFavorites,
        favorites: [{ slug: 'old-show', url: '/tv/old-show', title: 'Old Show', addedAt: 150 }] });
    assert.equal(readyStore?.has('/tv/old-show'), true);

    await browser.sync();
    await tv.sync();
    assert.equal(tv.favorites().length, 111);
    assert.equal(tv.favorites().find(row => row.slug === 'old-film').addedAt, 10);
    await browser.sync();
    assert.equal(browser.favorites()[0].slug, 'old-show');

    browser.location.pathname = '/movie/new-film';
    browser.favorite();
    await browser.sync();
    await tv.sync();
    assert.equal(tv.favorites()[0].slug, 'new-film');
    assert.equal(tvCatalogFavorites.store.has('/movie/new-film'), true);

    const episode = '/tv/another-show/season-1/episode-2';
    const poster = '/uploads/tv/another-show-poster-list.webp';
    assert.equal(tvCatalogFavorites.store.has(episode), false);
    const before = tv.favorites().length;
    tvCatalogFavorites.store.toggle('https://elsewhere.example/movie/offsite', 'Offsite', poster);
    assert.equal(tv.favorites().length, before);
    tvCatalogFavorites.store.toggle(episode, 'Another Show', poster);
    assert.equal(tvCatalogFavorites.store.has('/tv/another-show'), true);
    await tv.sync();
    await browser.sync();
    const added = browser.favorites().find(row => row.slug === 'another-show');
    assert.equal(added?.url, '/tv/another-show');
    assert.equal(added?.title, 'Another Show');
    assert.equal(added?.poster, 'https://ridomovie.to' + poster);
    tvCatalogFavorites.store.toggle('/tv/another-show', 'Another Show', poster);
    await tv.sync();
    await browser.sync();
    assert.equal(browser.favorites().some(row => row.slug === 'another-show'), false);

    tv.remove(tv.favorites().find(row => row.slug === 'old-film'), 'favorite');
    await tv.sync();
    await browser.sync();
    assert.equal(browser.favorites().some(row => row.slug === 'old-film'), false);

    tv.clearList('favorite');
    await tv.sync();
    await browser.sync();
    assert.deepEqual(browser.favorites(), []);
});

test('CNO playback and favorites sync from TV to the phone userscript with exact episode resume', async t => {
    const relay = await makeWatchRelay(t);
    const gmState = new Map();
    const tv = fixture({ tv: true, relay });
    const phone = fixture({ relay, gmState });
    const episode = tv.cnoTitleInfo('/watch/show/70440-tunnel/1/2');
    const poster = 'https://image.tmdb.org/t/p/w185/tunnel.jpg';
    tv.cnoLibrary.receive({ kind: 'watch', path: episode.watchPath, title: 'Tunnel', poster, seconds: 2.5, duration: 2900 });
    tv.cnoLibrary.receive({ kind: 'favorite', path: episode.watchPath, title: 'Tunnel', poster, favorite: true });
    await tv.cnoLibrary.sync(true);
    await phone.cnoLibrary.sync(true);
    const [favorite] = phone.cnoLibrary.rows('favorite');
    assert.equal(favorite.title, 'Tunnel');
    const resume = phone.cnoLibrary.playback(favorite);
    assert.equal(resume.watchPath, '/watch/show/70440/1/2');
    assert.equal(resume.position, 2.5);
    assert.equal(resume.duration, 2900);
    assert.equal(resume.poster, poster);
    assert.equal(phone.watchHistory().length, 0);
    assert.equal(fixture({ relay, gmState }).cnoLibrary.rows('watch')[0].position, 2.5);
    phone.cnoLibrary.remove(favorite, 'favorite');
    await phone.cnoLibrary.sync(true);
    await tv.cnoLibrary.sync(true);
    assert.equal(tv.cnoLibrary.rows('favorite').length, 0);
    assert.equal(tv.cnoLibrary.rows('watch').length, 1);
});

test('an older relay does not acknowledge pending favorite changes', async () => {
    let supported = false;
    const writes = [];
    const relay = async request => {
        const changes = await request.json();
        const favorite = changes.find(change => change.op === 'favorite');
        if (favorite) writes.push(favorite.id);
        return Response.json({ clearedAt: 0, entries: [],
            ...(supported && { favorites: { clearedAt: 0, entries: favorite ? [favorite] : [] } }) });
    };
    const browser = fixture({ relay });
    browser.location.pathname = '/movie/new-film';
    browser.favorite();
    await browser.sync();
    assert.equal(browser.favorites()[0].synced, undefined);
    supported = true;
    await browser.sync();
    assert.equal(browser.favorites()[0].synced, true);
    assert.ok(writes.length >= 2);
    assert.ok(writes.every(id => id === 'movie:new-film'));
});

test('Continue Watching launches the TV overlay with a fine pointer and rejects off-site titles', () => {
    const player = fixture({ tv: true });
    const trigger = new player.Element();
    trigger.href = 'https://ridomovie.to/movie/example';
    trigger.closest = selector => selector.includes('#tm-history .tm-card') ? trigger : null;
    let handled = false;
    const event = { button: 0, target: trigger, fromRemote: true, preventDefault() { handled = true; }, stopImmediatePropagation() {} };
    player.onPagePlayerClick(event);
    assert.equal(handled, true);
    assert.equal(player.launches[0].url.href, trigger.href);
    assert.equal(player.launches[0].trigger, trigger);

    trigger.href = 'https://other.example/movie/example';
    player.onPagePlayerClick(event);
    assert.equal(player.launches.length, 1);
});

test('catalog movies, shows, and episode tiles open the TV player from one remote press', () => {
    const player = fixture({ tv: true });
    const trigger = new player.Element();
    trigger.closest = selector => selector.includes('[data-rido-tv-page="series"]') ? trigger : null;
    const event = { button: 0, fromRemote: true, target: trigger, preventDefault() {}, stopImmediatePropagation() {} };
    const paths = ['/movie/example', '/tv/show', '/tv/show/season-1/episode-3'];
    for (const path of paths) {
        trigger.href = new URL(path, start).href;
        player.onPagePlayerClick(event);
    }
    trigger.href = 'https://other.example/tv/show';
    player.onPagePlayerClick(event);
    trigger.href = 'https://guest@ridomovie.to/tv/show';
    player.onPagePlayerClick(event);
    trigger.href = new URL('/tv/show/cast', start).href;
    player.onPagePlayerClick(event);
    assert.deepEqual(player.launches.map(launch => launch.url.pathname), paths);
});

test('the Play cover on a TV detail page opens the dialog with the current page as its source', () => {
    const player = fixture({ tv: true });
    const cover = new player.Element();
    cover.closest = selector => selector === '#player-cover' ? cover : null;
    const intercepted = [];
    const press = { button: 0, target: cover, fromRemote: true,
        preventDefault() { intercepted.push('prevented'); }, stopImmediatePropagation() { intercepted.push('stopped'); } };

    for (const path of ['/movie/example', '/tv/show/season-1/episode-1-rd2', '/tv/show']) {
        player.location.href = new URL(path, start).href;
        player.location.pathname = path;
        player.onPagePlayerClick(press);
        const launch = player.launches.at(-1);
        assert.equal(launch.url.pathname, path);
        assert.equal(launch.trigger, cover);
        assert.equal(launch.source?.actual.url, path === '/tv/show' ? undefined : path);
    }
    assert.equal(intercepted.length, 6);
});

test('episode navigation links on a TV detail page open the full screen player', () => {
    const player = fixture({ tv: true });
    const link = new player.Element();
    link.href = next.href;
    link.closest = selector => selector === '#video-ui-container .player-nav a.episode-link[href]' ? link : null;
    player.onPagePlayerClick({ button: 0, target: link, fromRemote: true, preventDefault() {}, stopImmediatePropagation() {} });
    assert.equal(player.launches[0].url.href, next.href);
});

test('a failed TV playback request keeps the dialog open and retries the same episode', async () => {
    const player = fixture({ tv: true, tvDialog: true, failedFetch: true });
    await player.switchEpisode(next.href, true);
    assert.equal(player.requests(), 1);
    assert.equal(player.location.href, start);
    assert.deepEqual(player.container.childNodes, [player.original]);
    assert.equal(player.errors.length, 1);
    player.errors[0]();
    await flush();
    assert.equal(player.requests(), 2);
    assert.equal(player.location.href, start);
    assert.equal(player.watchHistory()[0].url, next.pathname);
    assert.notEqual(player.container.childNodes[0], player.original);
});

test('TV focus warms one paused player at the saved position and reuses it on Play', async () => {
    const saved = { type: 'tv', slug: 'show', season: 1, episode: 2, url: next.pathname, position: 720 };
    const player = fixture({ tv: true, testWarmup: true, watchHistory: [saved] });
    player.original.remove();
    const focusTitle = () => player.onTvPlayerFocus({ target: { closest: selector => selector === '#player-cover' ? null : { href: next.href } } });
    focusTitle();
    assert.equal(player.requests(), 0);
    const [warm] = [...player.warmTimers].find(([, delay]) => delay === 400);
    player.warmTimers.delete(warm);
    warm();
    await flush();
    focusTitle();
    const [stage] = player.container.childNodes;
    assert.equal(stage.classes.has(hidden), true);
    assert.equal(player.warmShells[0].dialog.inert, true);
    assert.equal(player.watchHistory()[0].position, 720);
    player.send(stage, { ready: true }, 'https://ridorapid.closeload.top');
    assert.deepEqual(stage.messages, []);
    player.send(stage, { ready: true });
    assert.equal(stage.messages[0].data.stagedPosition, 720);
    await player.activateWarmup(next.href);
    assert.equal(player.requests(), 1);
    assert.deepEqual(player.container.childNodes, [stage]);
    assert.equal(stage.classes.has(hidden), false);
    assert.ok(stage.messages.some(({ data }) => data.resume === true));
    assert.deepEqual(player.covers, [650]);
});

test('TV cold playback passes only a verified resume position into the new frame', async () => {
    const saved = { type: 'tv', slug: 'show', season: 1, episode: 2, url: next.pathname, position: 720 };
    for (const [duration, expected] of [[1200, 'rido-tv-start-720'], [722, undefined], [undefined, undefined]]) {
        const player = fixture({ tv: true, tvDialog: true, watchHistory: [{ ...saved, duration }] });
        player.original.remove();
        await player.switchEpisode(next.href);
        const [frame] = player.container.childNodes;
        assert.equal(frame.name, expected);
        assert.equal(new URL(frame.src).search, '?tm_rido_resume=1');
    }
});

test('changing TV focus cancels a pending warmup before it fetches the title', async () => {
    const player = fixture({ tv: true, testWarmup: true });
    player.onTvPlayerFocus({ target: { closest: selector => selector === '#player-cover' ? null : { href: next.href } } });
    assert.equal(player.warmTimers.size, 2);
    player.onTvPlayerFocus({ target: { closest: () => null } });
    await flush();
    assert.equal(player.warmTimers.size, 0);
    assert.equal(player.requests(), 0);
});

test('Discover focus makes no playback requests and OK starts a fresh launch', async () => {
    const player = fixture({ tv: true, testWarmup: true });
    player.original.remove();
    const link = { href: next.href, matches: selector => selector === '.rido-tv-discover-card' };
    player.onTvPlayerFocus({ target: { closest: selector => selector === '#player-cover' ? null : link } });
    assert.equal(player.warmTimers.size, 0);
    assert.equal(player.requests(), 0);
    await player.activateWarmup(next.href);
    assert.equal(player.requests(), 1);
    assert.equal(player.warmShells.length, 1);
    assert.equal(player.container.childNodes[0].classes.has(hidden), false);
    assert.equal(new URL(player.container.childNodes[0].src).searchParams.get('tm_rido_resume'), '1');
});

const continueWatching = [2, 3, 4].map(episode => ({
    type: 'tv', slug: 'show', season: 1, episode, url: new URL('episode-' + episode, start).pathname,
    position: episode * 120, duration: 1200
}));

test('TV Home renders saved titles and leaves video preparation idle until Play', async () => {
    const player = fixture({ tv: true, testWarmup: true, watchHistory: continueWatching, startUrl: 'https://ridomovie.to/' });
    player.original.remove();
    player.render();
    const [history, favorites] = player.body.childNodes;
    assert.equal(history.id, 'tm-history');
    assert.equal(history.childNodes[1].childNodes.length, continueWatching.length);
    player.render();
    assert.deepEqual(player.body.childNodes, [history, favorites]);

    const url = new URL(continueWatching[0].url, start).href;
    player.onTvPlayerFocus({ target: { closest: () => ({ href: url }) } });
    await flush();
    assert.equal(player.warmTimers.size, 0);
    assert.deepEqual(player.fetchedUrls, []);
    assert.equal(player.warmShells.length, 0);

    await player.activateWarmup(url);
    assert.deepEqual(player.fetchedUrls, [url]);
    assert.equal(player.container.childNodes[0].name, 'rido-tv-start-240');
});

test('synced progress replaces only the changed TV shelf', () => {
    const [saved] = continueWatching;
    const player = fixture({ tv: true, watchHistory: [saved], startUrl: 'https://ridomovie.to/' });
    player.render();
    const [history, favorites] = player.body.childNodes;
    player.mergeWatchHistory({ clearedAt: 0, entries: [{ id: 'tv:show', op: 'watch', path: saved.url,
        at: 1234, seconds: 450 }] });
    assert.notEqual(player.body.childNodes[0], history);
    assert.equal(player.body.childNodes[1], favorites);
    assert.equal(player.watchHistory()[0].position, 450);
});

test('TV Back releases the player and Play opens a fresh frame at the saved position', async () => {
    const [saved] = continueWatching;
    const url = new URL(saved.url, start).href;
    const player = fixture({ tv: true, testWarmup: true, watchHistory: [saved], startUrl: 'https://ridomovie.to/' });
    player.original.remove();
    await player.activateWarmup(url);
    const [shell] = player.warmShells;
    const [frame] = shell.container.childNodes;
    player.send(frame, { frameReady: true });
    player.send(frame, { watch: { seconds: 315, duration: saved.duration, urgent: true } });
    player.closePlayer();
    assert.ok(frame.messages.some(({ data }) => data.checkpoint && data.pauseForClose));
    assert.equal(shell.dialog.isConnected, false);
    assert.equal(player.warmTimers.size, 0);

    await player.activateWarmup(url);
    assert.deepEqual(player.fetchedUrls, [url, url]);
    const [replacement] = player.warmShells[1].container.childNodes;
    assert.notEqual(replacement, frame);
    assert.equal(replacement.name, 'rido-tv-start-315');
});

test('sleeping or leaving Rido TV releases the open player and keeps the saved position', async () => {
    const [saved] = continueWatching;
    const player = fixture({ tv: true, testWarmup: true, watchHistory: [saved], startUrl: 'https://ridomovie.to/' });
    const url = new URL(saved.url, start).href;
    player.original.remove();
    await player.activateWarmup(url);
    const [shell] = player.warmShells;
    const [frame] = shell.container.childNodes;
    player.send(frame, { frameReady: true });
    player.send(frame, { watch: { seconds: 335, duration: saved.duration, urgent: true } });

    player.setHidden(true);
    assert.equal(player.warmTimers.size, 0);
    assert.equal(shell.dialog.isConnected, false);
    assert.equal(frame.isConnected, false);
    assert.equal(player.watchHistory()[0].position, 335);
    player.setHidden(false);
    await flush();
    assert.deepEqual(player.fetchedUrls, [url]);
    assert.equal(player.warmShells.length, 1);
});

test('leaving Rido TV aborts a pending focused title request before it can attach a player', async () => {
    let finish;
    const pending = new Promise(resolve => { finish = resolve; });
    const signals = [];
    const player = fixture({ tv: true, testWarmup: true,
        beforeEpisodeFetch(_url, signal) { signals.push(signal); return pending; } });
    player.onTvPlayerFocus({ target: { closest: selector => selector === '#player-cover' ? null : { href: next.href } } });
    const [warm] = [...player.warmTimers].find(([, delay]) => delay === 400);
    warm();
    await flush();
    assert.equal(signals.length, 1);
    player.setHidden(true);
    assert.ok(signals[0].aborted);
    finish();
    await flush();
    assert.equal(player.warmShells.length, 0);
});

const verificationResponse = () => new Response('', { status: 403, headers: { 'CF-Mitigated': 'challenge' } });

test('verification retries the same episode in its existing player with live startup stages', async () => {
    let finishVerification;
    let showAction;
    const verification = new Promise(resolve => { finishVerification = resolve; });
    const requests = [];
    const player = fixture({ tv: true, tvDialog: true,
        verifySite(url, _signal, onPrompt) {
            assert.equal(url, next.href);
            showAction = onPrompt;
            return verification;
        },
        parseSeasonHtml: () => ({
            querySelector: selector => selector === '#player-cover' ? { dataset: { oynatici: 'episode=2' } } : null,
            querySelectorAll: () => []
        }),
        fetchPlayback: async url => {
            requests.push(new URL(url).pathname);
            if (requests.length === 1) return verificationResponse();
            if (requests.length === 2) return new Response('Episode document');
            return Response.json({ ok: true, servers: [{ url: origin + '/second' }] });
        }
    });
    player.original.remove();
    const opening = player.switchEpisode(next.href);
    await flush();
    assert.deepEqual(player.statuses, ['Checking verification…']);
    assert.deepEqual(player.navigations, []);
    const open = () => {};
    showAction(open);
    assert.deepEqual(player.verificationActions, [{ label: 'Continue verification…', open }]);
    finishVerification(true);
    await opening;
    assert.deepEqual(requests, [next.pathname, next.pathname, '/api/player']);
    assert.deepEqual(player.navigations, []);
    assert.deepEqual(player.errors, []);
    const [frame] = player.container.childNodes;
    player.send(frame, { ready: true });
    player.send(frame, { playbackStarted: true });
    player.send(frame, { frameReady: true });
    assert.deepEqual(player.statuses, ['Checking verification…', 'Retrying playback…',
        'Connecting to the video server…', 'Starting playback…']);
    showAction(() => assert.fail('Completed verification offered another prompt'));
    assert.deepEqual(player.verificationActions, [{ label: 'Continue verification…', open }]);
    assert.equal(player.covers.length, 1);
    assert.equal(player.reveals.length, 1);
    assert.equal(frame.src, origin + '/second?tm_rido_resume=1');
});

test('autoplay stays in the player and offers Retry once when verification cannot finish', async () => {
    let checks = 0, requests = 0;
    const player = fixture({ tv: true, tvDialog: true, verifySite: async () => { checks++; return false; },
        fetchPlayback: async () => { requests++; return verificationResponse(); } });
    player.send(player.original, { direction: 'next', automatic: true });
    await flush();
    assert.equal(checks, 1);
    assert.equal(requests, 1);
    assert.deepEqual(player.navigations, []);
    assert.deepEqual(player.container.childNodes, [player.original]);
    assert.deepEqual(player.errorMessages, ['Verification didn’t finish.']);
});

test('leaving the player during verification cancels the retry and preserves the current episode', async () => {
    let requests = 0;
    let aborted = false;
    const player = fixture({ tv: true, tvDialog: true,
        verifySite: (_url, signal) => new Promise(resolve => {
            signal.addEventListener('abort', function onAbort() { aborted = true; resolve(false); }, { once: true });
        }),
        fetchPlayback: async () => { requests++; return verificationResponse(); } });
    const opening = player.switchEpisode(next.href);
    await flush();
    assert.deepEqual(player.statuses, ['Checking verification…']);
    player.cancelPlayback();
    await opening;
    assert.equal(requests, 1);
    assert.equal(aborted, true);
    assert.deepEqual(player.navigations, []);
    assert.deepEqual(player.container.childNodes, [player.original]);
    assert.deepEqual(player.errors, []);
});

test('the worker checks the challenged API URL and a plain 403 stays a playback error', async () => {
    const page = { querySelector: selector => selector === '#player-cover' ? { dataset: { oynatici: 'episode=2' } } : null,
        querySelectorAll: () => [] };
    for (const challenged of [true, false]) {
        const requests = [];
        const checks = [];
        const player = fixture({ tv: true, tvDialog: true, parseSeasonHtml: () => page,
            verifySite: async url => { checks.push(url); return true; },
            fetchPlayback: async url => {
                const path = new URL(url).pathname;
                requests.push(path);
                return path === next.pathname ? new Response('Episode document') :
                    new Response('', { status: 403, headers: challenged ? { 'cf-mitigated': 'challenge' } : {} });
            } });
        player.original.remove();
        await player.switchEpisode(next.href);
        assert.deepEqual(requests, Array.from({ length: challenged ? 2 : 1 }, () => [next.pathname, '/api/player']).flat());
        assert.deepEqual(checks, challenged ? ['https://ridomovie.to/api/player?episode=2'] : []);
        assert.deepEqual(player.navigations, []);
        assert.equal(player.errors.length, 1);
        assert.deepEqual(player.errorMessages, [challenged ? 'Verification didn’t finish.' : 'Rido didn’t allow this video request.']);
    }
});

test('a rate-limited title explains the failure without retrying automatically', async () => {
    const player = fixture({ tv: true, tvDialog: true, fetchPlayback: async () => new Response('', { status: 429 }) });
    await player.switchEpisode(next.href);
    assert.deepEqual(player.errorMessages, ['Too many video requests. Wait a moment before trying again.']);
    assert.equal(player.errors.length, 1);
    assert.deepEqual(player.container.childNodes, [player.original]);
});

test('TV playback explains connection problems, timeouts, and unavailable titles separately', async () => {
    const failures = [
        [new TypeError('Failed to fetch'), 'Couldn’t reach Rido. Check your internet connection.'],
        [new DOMException('Request timed out', 'TimeoutError'), 'Rido took too long to respond.'],
        [new Response('', { status: 404 }), 'This title isn’t available on Rido.'],
        [new Response('', { status: 503 }), 'Rido’s video service is temporarily unavailable.'],
        [new Response('', { status: 504 }), 'Rido took too long to respond.']
    ];
    for (const [failure, message] of failures) {
        const player = fixture({ tv: true, tvDialog: true,
            fetchPlayback: async () => {
                if (failure instanceof Error) throw failure;
                return failure;
            } });
        await player.switchEpisode(next.href);
        assert.deepEqual(player.errorMessages, [message]);
        assert.equal(player.errors.length, 1);
        assert.deepEqual(player.verificationActions, []);
    }
});

test('a preload challenge that clears before the next episode never shows a verification message', async () => {
    const page = { querySelector: selector => selector === '#player-cover' ? { dataset: { oynatici: 'episode=2' } } : null,
        querySelectorAll: () => [] };
    const requests = [];
    const player = fixture({ tv: true, tvDialog: true, parseSeasonHtml: () => page,
        verifySite: async () => assert.fail('The active download should not need verification'),
        fetchPlayback: async url => {
            const path = new URL(url).pathname;
            requests.push(path);
            if (requests.length === 1) return verificationResponse();
            if (path === next.pathname) return new Response('Episode document');
            return Response.json({ ok: true, servers: [{ url: origin + '/second' }] });
        } });
    player.send(player.original, { preloadNext: true });
    await flush();
    assert.deepEqual(requests, [next.pathname]);
    assert.deepEqual(player.statuses, []);
    await player.switchEpisode(next.href);
    assert.deepEqual(requests, [next.pathname, next.pathname, '/api/player']);
    assert.deepEqual(player.statuses, ['Connecting to the video server…']);
    assert.deepEqual(player.verificationActions, []);
    assert.deepEqual(player.errors, []);
});

test('Play checks the current response after a focused title warmup hits verification', async () => {
    const requests = [];
    const page = { querySelector: selector => selector === '#player-cover' ? { dataset: { oynatici: 'episode=2' } } : null,
        querySelectorAll: () => [] };
    const player = fixture({ tv: true, testWarmup: true, parseSeasonHtml: () => page,
        verifySite: async () => assert.fail('The active server lookup should not need verification'),
        fetchPlayback: async url => {
            const path = new URL(url).pathname;
            requests.push(path);
            if (path === next.pathname) return new Response('Episode document');
            if (requests.length === 2) return verificationResponse();
            return Response.json({ ok: true, servers: [{ url: origin + '/second' }] });
        } });
    player.original.remove();
    player.onTvPlayerFocus({ target: { closest: selector => selector === '#player-cover' ? null : { href: next.href } } });
    const [warm] = [...player.warmTimers].find(([, delay]) => delay === 400);
    player.warmTimers.delete(warm);
    warm();
    await flush();
    assert.deepEqual(requests, [next.pathname, '/api/player']);
    assert.deepEqual(player.statuses, []);

    await player.activateWarmup(next.href);
    assert.deepEqual(requests, [next.pathname, '/api/player', next.pathname, '/api/player']);
    assert.deepEqual(player.statuses, ['Connecting to the video server…']);
    assert.deepEqual(player.errors, []);
});

test('autoplay uses normal episode-page caching and a fresh player lookup during verification', async () => {
    const page = { querySelector: selector => selector === '#player-cover' ? { dataset: { oynatici: 'episode=2' } } : null,
        querySelectorAll: () => [] };
    const api = new URL('/api/player?episode=2', next);
    const checks = [], requests = [];
    const player = fixture({ tv: true, tvDialog: true, parseSeasonHtml: () => page,
        verifySite: async url => { checks.push(url); return true; },
        fetchPlayback: async (url, options) => {
            const href = new URL(url).href;
            requests.push({ href, cache: options.cache });
            if (!checks.includes(href)) return verificationResponse();
            return href === next.href ? new Response('Episode document') :
                Response.json({ ok: true, servers: [{ url: origin + '/second' }] });
        } });
    player.send(player.original, { preloadNext: true });
    await flush();
    const titleRequest = { href: next.href, cache: 'default' };
    const playerRequest = { href: api.href, cache: 'no-store' };
    assert.deepEqual(requests, [titleRequest]);
    await player.switchEpisode(next.href);
    assert.deepEqual(requests, [titleRequest, titleRequest, titleRequest, playerRequest, titleRequest, playerRequest]);
    assert.deepEqual(checks, [next.href, api.href]);
    assert.deepEqual(player.errors, []);
    assert.deepEqual(player.navigations, []);
    const [frame] = player.container.childNodes;
    assert.equal(frame.src, origin + '/second?tm_rido_resume=1');
    player.send(frame, { frameReady: true });
    assert.equal(player.reveals.length, 1);
});

test('a server failure during autoplay tries one alternate and can still reveal the next episode', async () => {
    const page = { querySelector: selector => selector === '#player-cover' ? { dataset: { oynatici: 'episode=2' } } : null,
        querySelectorAll: () => [] };
    const backup = 'https://ridorapid.closeload.top';
    const player = fixture({ tv: true, tvDialog: true, parseSeasonHtml: () => page,
        fetchPlayback: async url => new URL(url).pathname === next.pathname ? new Response('Episode document') :
            Response.json({ ok: true, servers: [{ url: origin + '/second' }, { url: origin + '/second' },
                { url: backup + '/second' }] }) });
    await player.switchEpisode(next.href);
    const [first] = player.container.childNodes;
    player.send(first, { videoUnavailable: true });
    const [second] = player.container.childNodes;
    assert.notEqual(second, first);
    assert.equal(second.src, backup + '/second?tm_rido_resume=1');
    player.send(first, { ready: true });
    player.send(first, { frameReady: true });
    assert.deepEqual(player.statuses, ['Connecting to the video server…', 'Trying another video server…']);
    assert.deepEqual(player.reveals, []);
    player.send(second, { playbackStarted: true }, backup);
    player.send(second, { ready: true }, backup);
    assert.equal(player.statuses.filter(message => message === 'Starting playback…').length, 1);
    player.send(second, { frameReady: true }, backup);
    assert.equal(player.reveals.length, 1);
    assert.deepEqual(player.errors, []);
    second.remove();
    await player.switchEpisode(next.href);
    assert.equal(player.container.childNodes[0].src, backup + '/second?tm_rido_resume=1');
});

test('only the incoming TV frame can reveal the player and a stalled frame can be retried', async () => {
    const player = fixture({ tv: true, tvDialog: true });
    const switching = player.switchEpisode(next.href);
    player.send(player.original, { frameReady: true });
    await switching;
    const [firstAttempt] = player.container.childNodes;
    player.send(firstAttempt, { frameReady: true }, 'https://ridorapid.closeload.top');
    assert.deepEqual(player.reveals, []);
    player.startupTimeouts[0]();
    assert.deepEqual(player.errorMessages, ['The video took too long to start.']);
    assert.deepEqual(player.container.childNodes, []);
    assert.equal(player.location.href, start);
    player.errors[0]();
    await flush();
    const [retry] = player.container.childNodes;
    assert.ok(retry);
    player.send(firstAttempt, { frameReady: true });
    assert.deepEqual(player.reveals, []);
    player.send(retry, { frameReady: true });
    assert.deepEqual(player.reveals, [player.playerWrapper()]);
    player.startupTimeouts[1]();
    assert.deepEqual(player.container.childNodes, [retry]);
});

test('the active playback server can report an unavailable video without waiting for the startup timeout', async () => {
    const player = fixture({ tv: true, tvDialog: true });
    await player.switchEpisode(next.href);
    const [frame] = player.container.childNodes;
    player.send(player.original, { videoUnavailable: true });
    player.send(frame, { videoUnavailable: true }, 'https://ridorapid.closeload.top');
    assert.deepEqual(player.errorMessages, []);
    player.send(frame, { videoUnavailable: true });
    assert.deepEqual(player.errorMessages, ['This video is unavailable right now.']);
    assert.deepEqual(player.container.childNodes, []);
    player.startupTimeouts[0]();
    assert.equal(player.errors.length, 1);
});

test('a TV series tile uses the saved episode URL including its provider suffix', async () => {
    const saved = '/tv/show/season-2/episode-5-rd3';
    const player = fixture({ tv: true, watchHistory: [{ slug: 'show', url: saved }] });
    const url = await player.tvSeriesPlaybackUrl(new URL('/tv/show', start).href,
        { type: 'tv', slug: 'show' }, new AbortController().signal);
    assert.equal(new URL(url).pathname, saved);
    assert.equal(player.requests(), 0);
});

test('a new TV series starts its earliest listed regular episode on the same site', async () => {
    const listed = [
        '/tv/show/season-0/episode-1', '/tv/show/season-2/episode-1',
        '/tv/show/season-1/episode-2', 'https://other.example/tv/show/season-1/episode-1',
        '/tv/another-show/season-1/episode-1', '/tv/show/season-1/episode-1-rd2'
    ];
    const seriesPage = { querySelectorAll: selector => selector.includes('a.episode-link') ?
        listed.map(href => ({ getAttribute: () => href })) : [{ dataset: { seasonNumber: '1' } }] };
    const watchHistory = [{ type: 'tv', slug: 'show', url: '/tv/another-show/season-1/episode-2' }];
    const player = fixture({ tv: true, watchHistory, seriesPage });
    const url = await player.tvSeriesPlaybackUrl(new URL('/tv/show', start).href,
        { type: 'tv', slug: 'show' }, new AbortController().signal);
    assert.equal(new URL(url).pathname, '/tv/show/season-1/episode-1-rd2');
    assert.equal(await player.tvSeriesPlaybackUrl(new URL('/tv/show', start).href,
        { type: 'tv', slug: 'show' }, new AbortController().signal), url);
    assert.equal(player.requests(), 1);
});

test('the TV loading title avoids repeating season and episode metadata', () => {
    const { tvPlaybackDetails } = fixture({ tv: true });
    const page = { querySelector: () => ({ textContent: 'Watch Lanterns Season 1 Episode 3' }) };
    const { title, detail } = tvPlaybackDetails({ slug: 'lanterns', season: 1, episode: 3 }, page);
    assert.equal(title, 'Lanterns');
    assert.equal(detail, 'Season 1 · Episode 3');
});

test('TV playback metadata prefers the wide site backdrop and upgrades saved landscape artwork', () => {
    const info = { type: 'tv', slug: 'show', season: 1, episode: 2 };
    const stem = '/uploads/tv/2026/01/show';
    const { tvPlaybackMetadata } = fixture({ tv: true, watchHistory: [{ ...info, poster: stem + '-backdrop-player-mobile.webp' }] });
    const wide = stem + '-backdrop-player.webp';
    assert.equal(tvPlaybackMetadata(info).artwork, new URL(wide, start).href);
    const official = '/uploads/tv/2026/01/canonical-backdrop-player.webp';
    const page = { querySelector: selector => selector.startsWith('link[rel=') ? { getAttribute: () => official } : null };
    assert.equal(tvPlaybackMetadata(info, page, start, stem + '-poster-list.webp').artwork, new URL(official, start).href);

    const movie = { type: 'movie', slug: 'film' };
    assert.equal(tvPlaybackMetadata(movie, undefined, start, '/uploads/movies/film-poster-list.webp').artwork,
        'https://ridomovie.to/uploads/movies/film-backdrop-player.webp');
    assert.equal(tvPlaybackMetadata(movie, undefined, start, 'https://other.example/uploads/movies/film-backdrop-player.webp').artwork, '');
    assert.equal(tvPlaybackMetadata(movie, undefined, start, '/search/film-backdrop-player.webp').artwork, '');
    assert.equal(tvPlaybackMetadata(movie, undefined, start, 'javascript:alert(1)').artwork, '');
});

test('preloads once, keeps the old frame visible until playback starts, then reuses the new frame in place', async () => {
    const player = fixture();
    player.send(player.original, { preloadNext: true });
    player.send(player.original, { preloadNext: true });
    await flush();
    const staged = player.container.childNodes[1];
    assert.equal(player.requests(), 1);
    assert.equal(staged.classes.has(hidden), true);
    assert.equal(staged.getAttribute('aria-hidden'), 'true');
    assert.equal(new URL(staged.src).search, '?tm_rido_preload=1');
    assert.deepEqual(staged.messages, []);

    const switching = player.switchEpisode(next.href);
    await flush();
    assert.equal(staged.messages[0].data.resume, true);
    player.send(staged, { ready: true });
    player.send(staged, { playbackStarted: true }, 'https://ridorapid.closeload.top');
    player.send(player.original, { playbackStarted: true });
    await flush();
    assert.equal(player.location.href, start);
    assert.deepEqual(player.container.childNodes, [player.original, staged]);

    player.send(staged, { playbackStarted: true });
    await switching;
    assert.equal(player.requests(), 1);
    assert.equal(player.location.href, next.href);
    assert.deepEqual(player.container.childNodes, [staged]);
    assert.equal(staged.classes.has(hidden), false);
    assert.equal(staged.hasAttribute('aria-hidden'), false);
});

test('TV autoplays the staged player in place after its first decoded frame', async () => {
    const player = fixture({ tv: true, tvDialog: true });
    player.send(player.original, { preloadNext: true });
    player.send(player.original, { preloadNext: true });
    await flush();

    assert.equal(player.requests(), 1);
    const staged = player.container.childNodes[1];
    assert.equal(staged.classes.has(hidden), true);
    assert.equal(new URL(staged.src).search, '?tm_rido_preload=1');
    assert.deepEqual(staged.messages, []);
    assert.equal(player.location.href, start);

    const switching = player.switchEpisode(next.href);
    await flush();
    assert.equal(player.original.messages.at(-1).data.handoff, true);
    assert.equal(staged.messages[0].data.resume, true);
    assert.deepEqual(player.covers, [650]);
    player.send(staged, { playbackStarted: true });
    player.send(staged, { frameReady: true }, 'https://ridorapid.closeload.top');
    await flush();
    assert.deepEqual(player.container.childNodes, [player.original, staged]);
    assert.deepEqual(player.reveals, []);
    player.send(staged, { frameReady: true });
    await switching;
    assert.equal(player.requests(), 1);
    assert.equal(player.location.href, start);
    assert.equal(player.watchHistory()[0].url, next.pathname);
    assert.deepEqual(player.container.childNodes, [staged]);
    assert.equal(staged.classes.has(hidden), false);
    assert.deepEqual(player.reveals, [player.playerWrapper()]);
    assert.deepEqual(player.startupTimeouts, []);
});

test('a preloaded episode keeps its runtime for the timing lookup after autoplay', async () => {
    const imdb = 'tt8688814';
    const runtime = 1570674;
    const queries = [];
    const player = fixture({ tv: true, tvDialog: true,
        getTestMediaIdentity: (_page, info) => ({ imdb, movie: false, season: info.season, episode: info.episode }),
        timingsRequest(options) {
            const url = new URL(options.url);
            const data = url.pathname === '/segments' ? { imdb_id: imdb, is_movie: false, season: 1, episode: 2 } :
                { tvdb_id: 350123, type: 'tv', season: 1, episode: 2, group_duration_ms: 1582000,
                    intro: [{ start_ms: 70716, end_ms: 103820 }] };
            queries.push(url);
            queueMicrotask(() => options.onload({ status: 200, responseText: JSON.stringify(data) }));
            return { abort() {} };
        } });

    player.send(player.original, { preloadNext: true });
    await flush();
    const staged = player.container.childNodes[1];
    player.send(staged, { durationMs: 1500000 }, 'https://ridorapid.closeload.top');
    player.send(staged, { durationMs: runtime });
    assert.deepEqual(queries, []);

    const switching = player.switchEpisode(next.href);
    await flush();
    player.send(staged, { frameReady: true });
    await switching;
    await flush();

    assert.deepEqual(queries.map(url => url.pathname), ['/segments', '/v4/media']);
    assert.equal(queries[1].searchParams.get('duration_ms'), String(runtime));
    const { intro } = staged.messages.at(-1).data.segments.fallback;
    assert.deepEqual([intro.start, intro.end], [70.716, 103.82]);
});

test('a manual Next loads alternate timings during a slow primary lookup and retries a transient failure', async () => {
    const requests = [];
    const imdb = 'tt8688814';
    const player = fixture({ tv: true, tvDialog: true,
        getTestMediaIdentity: (_page, info) => ({ imdb, movie: false, season: info.season, episode: info.episode }),
        timingsRequest(options) { requests.push(options); return { abort() {} }; }
    });
    const settle = (index, data, status = 200) => requests[index].onload({ status, responseText: JSON.stringify(data) });
    const primary = { imdb_id: imdb, is_movie: false, season: 1, episode: 2 };
    const fallback = { tvdb_id: 350123, type: 'tv', season: 1, episode: 2, group_duration_ms: 1586000,
        intro: [{ start_ms: 70681, end_ms: 103793 }], credits: [{ start_ms: 1491474, end_ms: null }] };

    player.send(player.original, { direction: 'next' });
    await flush();
    const [incoming] = player.container.childNodes;
    assert.notEqual(incoming, player.original);
    player.send(incoming, { durationMs: 1490000 });
    assert.deepEqual(requests.map(request => new URL(request.url).pathname), ['/segments', '/v4/media']);
    settle(1, {}, 503);
    assert.equal(requests[2].url, requests[1].url);
    settle(2, fallback);
    assert.equal(incoming.messages.at(-1).data.segments.fallback.intro, undefined);

    player.send(incoming, { durationMs: 1574678 });
    assert.equal(new URL(requests[3].url).searchParams.get('duration_ms'), '1574678');
    settle(3, fallback);
    const playback = incoming.messages.at(-1).data;
    assert.equal(playback.next, true);
    assert.equal(playback.segments.fallback.intro.start, 70.681);
    assert.equal(playback.segments.fallback.outro.start, 1491.474);

    settle(0, { ...primary, no_intro: true });
    assert.equal(incoming.messages.at(-1).data.segments.fallback.intro, undefined);
    assert.equal(incoming.messages.at(-1).data.segments.fallback.outro.start, 1491.474);
    assert.equal(requests.length, 4);
});

test('TV discards an unavailable staged player and keeps the cover until cold playback has a frame', async () => {
    const player = fixture({ tv: true, tvDialog: true });
    player.send(player.original, { preloadNext: true });
    await flush();
    const staged = player.container.childNodes[1];
    const switching = player.switchEpisode(next.href);
    await flush();
    player.send(staged, { videoUnavailable: true });
    await switching;
    const [replacement] = player.container.childNodes;
    assert.notEqual(replacement, staged);
    assert.equal(new URL(replacement.src).search, '?tm_rido_resume=1');
    assert.deepEqual(player.reveals, []);
    player.send(replacement, { frameReady: true });
    assert.equal(player.reveals.length, 1);
});

test('finds the active player frame on both movie and episode pages', () => {
    for (const playerSelector of ['#backdrop-player', '#video-ui-container .player-frame-wrapper']) {
        const player = fixture({ playerSelector });
        assert.equal(player.activePlayerFrame(player.playerWrapper()), player.original);
    }
});

test('timeout exposes the next player for manual playback', async () => {
    const player = fixture();
    const switching = player.switchEpisode(next.href);
    await flush();
    const staged = player.container.childNodes[1];
    player.handoff.abort();
    await switching;
    assert.deepEqual(player.container.childNodes, [staged]);
    assert.equal(staged.classes.has(hidden), false);
});

test('browser history cancels a pending handoff and removes its hidden frame', async () => {
    const player = fixture();
    const switching = player.switchEpisode(next.href);
    await flush();
    player.onEpisodeHistory({ state: null });
    await switching;
    assert.deepEqual(player.container.childNodes, [player.original]);
    assert.equal(player.location.href, start);
});

test('a failed speculative request falls back to loading on demand', async () => {
    const player = fixture({ failedFetch: true });
    player.send(player.original, { preloadNext: true });
    await flush();
    await player.switchEpisode(next.href);
    assert.equal(player.requests(), 2);
    assert.equal(player.location.href, next.href);
    assert.equal(new URL(player.container.childNodes[0].src).search, '?tm_rido_resume=1');
});

test('requests preload once when playback reaches the minute before trailing credits', () => {
    const video = Object.assign(new EventTarget(), {
        duration: 120, currentTime: 44, playbackRate: 1, paused: false,
        closest: () => ({ matches: () => false, querySelector: selector => selector === '.jw-media video' ? video : null })
    });
    const player = fixture({ video });
    let preloads = 0;
    const prompt = player.setupNextEpisodePrompt(() => {}, () => { preloads++; }, { signal: new AbortController().signal });
    prompt.setPlayback('Episode 2', { outro: { start: 105, end: 120 } });
    assert.equal(preloads, 0);
    video.currentTime = 45;
    player.mediaListeners.get('timeupdate')({ target: video, type: 'timeupdate' });
    player.mediaListeners.get('timeupdate')({ target: video, type: 'timeupdate' });
    assert.equal(preloads, 1);
});

test('recognizes a film-to-PAL stream and aligns intro and credits with its runtime', () => {
    const { playbackSegments } = fixture();
    const community = { intro: { start: 126, end: 228 }, outro: { start: 3232, end: 3285 } };
    const video = { duration: 3144.44, textTracks: [] };
    const timings = playbackSegments(video, community);
    assert.equal(Math.round(timings.intro.start), 121);
    assert.equal(Math.round(timings.intro.end), 219);
    assert.equal(Math.round(timings.outro.start), 3100);
    assert.equal(timings.outro.end, video.duration);
    assert.equal(playbackSegments({ ...video, duration: 2830 }, community).intro, undefined);
    assert.equal(playbackSegments({ ...video, duration: 3285 }, community).intro.end, 228);
});

test('autoplay advances once when the video has ended even if the ended event was missed', () => {
    const video = Object.assign(new EventTarget(), {
        duration: 120, currentTime: 10, playbackRate: 1,
        closest: () => ({ matches: () => false, querySelector: () => video })
    });
    const { setupNextEpisodePrompt, mediaListeners } = fixture({ video });
    const advances = [];
    setupNextEpisodePrompt(automatic => advances.push(automatic), () => {}, { signal: new AbortController().signal })
        .setPlayback('Episode 2');
    video.ended = true;
    mediaListeners.get('timeupdate')({ type: 'timeupdate', target: video });
    mediaListeners.get('ended')({ type: 'ended', target: video });
    assert.deepEqual(advances, [true]);
});

test('a provider completion advances after its video is removed without chapter data or an ended event', () => {
    const video = Object.assign(new EventTarget(), {
        duration: 120, currentTime: 10, playbackRate: 1, ended: false,
        closest: () => ({ matches: () => false, querySelector: () => video })
    });
    const { setupNextEpisodePrompt, window, mediaListeners } = fixture({ video });
    const events = new Map();
    const api = { on: (type, handler) => events.set(type, handler), off: type => events.delete(type) };
    window.jwplayer = () => api;
    const advances = [];
    const prompt = setupNextEpisodePrompt(automatic => advances.push(automatic), () => {},
        { signal: new AbortController().signal });
    prompt.setPlayback('Episode 4');
    video.isConnected = false;
    video.closest = () => null;
    events.get('complete')();
    video.ended = true;
    mediaListeners.get('ended')({ type: 'ended', target: video });
    assert.deepEqual(advances, [true]);
    prompt.remove();
    assert.equal(events.size, 0);
});

test('alternate episode markers use matching release runtimes and fill gaps in the main dataset', () => {
    const { secondaryEpisodeTimings, playbackSegments } = fixture();
    const media = { season: 1, episode: 3 };
    const data = { type: 'tv', tvdb_id: 75760, season: 1, episode: 3, group_duration_ms: 1281000,
        intro: [{ start_ms: null, end_ms: 13921 }], credits: [{ start_ms: 1255956, end_ms: null }] };
    const duration = 1281.657;
    const fallback = secondaryEpisodeTimings(data, media, 1281657);
    assert.deepEqual([fallback.intro.start, fallback.intro.end], [0, 13.921]);
    assert.equal(fallback.outro.end, duration);
    const video = { duration, textTracks: [] };
    assert.equal(playbackSegments(video, { fallback }).intro.end, 13.921);
    assert.equal(playbackSegments(video, { intro: { start: 0, end: 12 }, fallback }).intro.end, 12);
    assert.equal(secondaryEpisodeTimings(data, media, 1400000), undefined);
    assert.equal(secondaryEpisodeTimings(data, { ...media, episode: 4 }, 1281657), undefined);
});

test('The Dragon Prince S2E2 accepts a small release runtime difference without stretching the intro', () => {
    const { secondaryEpisodeTimings, playbackSegments } = fixture();
    const media = { season: 2, episode: 2 };
    const data = { type: 'tv', tvdb_id: 350123, ...media, group_duration_ms: 1657000,
        intro: [{ start_ms: 103610, end_ms: 136679 }], credits: [{ start_ms: 1563562, end_ms: null }] };
    const duration = 1644.739;
    const fallback = secondaryEpisodeTimings(data, media, duration * 1000);
    const timings = playbackSegments({ duration, textTracks: [] }, { fallback });
    assert.deepEqual([timings.intro.start, timings.intro.end], [103.61, 136.679]);
    assert.equal(timings.outro.end, duration);
    assert.equal(secondaryEpisodeTimings(data, media, 1636000), undefined);
});

test('the season endpoint resolves the canonical premiere without navigating or clicking season tabs', async () => {
    const path = '/tv/show/season-2/episode-1-rd3';
    const { fetchSeasonPremiere } = fixture({
        fetchSeason: async (url, options) => {
            assert.equal(url.href, 'https://ridomovie.to/tv/show/season-2');
            assert.equal(options.headers['X-Content-Mode'], 'episodes_only');
            assert.equal(options.redirect, 'error');
            return { ok: true, json: async () => ({ success: true, episodesHtml: 'season markup' }) };
        },
        parseSeasonHtml: html => {
            assert.equal(html, 'season markup');
            return { querySelectorAll: () => ['https://other.example' + path, '/tv/other/season-2/episode-1', path]
                .map(href => ({ getAttribute: () => href, querySelector: () => null })) };
        }
    });
    const premiere = await fetchSeasonPremiere(start, { showUrl: '/tv/show', slug: 'show', season: 2, episode: 1 },
        new AbortController().signal);
    assert.equal(premiere.url.pathname, path);
});

test('the picker keeps canonical episodes from the current series and season in episode order', () => {
    const { episodePickerEntries, updateEpisodePickerCatalog } = fixture();
    const cards = [
        ['/tv/show/season-2/episode-3-rd2', ' Third '], ['/tv/other/season-2/episode-1', 'Other show'],
        ['https://other.example/tv/show/season-2/episode-2', 'External'], ['/tv/show/season-1/episode-2', 'Other season'],
        ['/tv/show/season-2/episode-1', 'First'], ['/tv/show/season-2/episode-1-rd2', 'Duplicate']
    ].map(([href, title]) => ({ getAttribute: () => href, querySelector: () => ({ textContent: title }) }));
    const page = {
        querySelectorAll(selector) {
            return selector.includes('[data-season-number]') ? [3, 1, 3].map(seasonNumber => ({ dataset: { seasonNumber } })) : cards;
        }
    };
    const active = { type: 'tv', slug: 'show', showUrl: '/tv/show', season: 2, episode: 3 };
    const listing = episodePickerEntries(page, start, active);
    assert.deepEqual(Array.from(listing, item => [item.number, item.name, item.url.pathname]), [
        [1, 'First', '/tv/show/season-2/episode-1'], [3, 'Third', '/tv/show/season-2/episode-3-rd2']
    ]);
    const launch = {};
    updateEpisodePickerCatalog(launch, page, start, active);
    assert.deepEqual(Array.from(launch.episodeCatalog.seasons), [1, 2, 3]);
    assert.equal(launch.episodeCatalog.episodes.get(2).length, 2);
});

test('seek markers show the skip ranges and end the Outro before any post-credits scene', () => {
    const slider = new Frame();
    const knob = new Frame();
    slider.append(knob);
    slider.querySelector = selector => selector === ':scope > .jw-knob' ? knob : null;
    const player = {
        matches: () => false,
        querySelector(selector) {
            return selector === '.jw-slider-time .jw-slider-container' ? slider : video;
        }
    };
    const video = Object.assign(new EventTarget(), {
        duration: 100, currentTime: 40, playbackRate: 1, closest: () => player
    });
    const { setupNextEpisodePrompt, mediaListeners } = fixture({ video });
    const prompt = setupNextEpisodePrompt(() => {}, () => {}, { signal: new AbortController().signal });
    prompt.setPlayback('', { intro: { start: 5, end: 12 }, outro: { start: 85, end: 100 }, post_credits: { start: 95, end: 100 } });
    const [track] = slider.childNodes;
    assert.deepEqual(track.childNodes.map(band => [band.getAttribute('aria-label'), band.style.left, band.style.width]), [
        ['Intro', '5%', '7%'], ['Outro', '85%', '10%']
    ]);
    assert.ok(track.childNodes.every(band => band.childNodes.length === 0));
    mediaListeners.get('timeupdate')({ type: 'timeupdate', target: video });
    assert.deepEqual(slider.childNodes, [track, knob]);
    mediaListeners.get('emptied')({ type: 'emptied', target: video });
    assert.deepEqual(slider.childNodes, [knob]);
});

function embeddedPlayback({ staged = false, resumed = false, frameName = '', tv = false, indexedDB, video, timers = {} } = {}) {
    const bootstrap = source.indexOf("     if (['https://ridomovie.to', 'https://www.ridomovie.to'].includes(location.origin)) {");
    assert.ok(bootstrap > 0, 'Expected provider bootstrap');
    const player = { setup: config => config };
    const window = Object.assign(new EventTarget(), { jwplayer: () => player, Object, Reflect, Proxy, ArrayBuffer, name: frameName });
    const document = Object.assign(new EventTarget(), { querySelector: () => video });
    const script = source.slice(0, bootstrap) + '     preparePlayerBuffer();\n })();';
    const location = new URL('/second' + (staged ? '?tm_rido_preload=1' : resumed ? '?tm_rido_resume=1' : ''), origin);
    const context = { window, location, document, URL, Symbol, AbortController, performance, indexedDB, ...timers,
        crypto: { randomUUID: () => 'cache-test' } };
    if (tv) context.tvActivatedClick = () => false;
    runInNewContext(script, context);
    return { document, window, setup: options => window.jwplayer().setup(options) };
}

test('the embed preloads media without autostarting', () => {
    const options = { preload: 'metadata', autostart: true };
    for (const staged of [false, true]) {
        const config = embeddedPlayback({ staged }).setup(options);
        assert.equal(config.preload, staged ? 'auto' : 'metadata');
        assert.equal(config.autostart, !staged);
    }
});

test('the TV embed starts an activated video at the saved time with its original media sources and tracks', () => {
    const options = { autostart: false, sources: [{ file: '/video.m3u8' }], tracks: [{ kind: 'captions', file: '/captions.vtt' }] };
    const frameName = 'rido-tv-start-720.01';
    const tv = embeddedPlayback({ tv: true, resumed: true, frameName });
    const { playlist, autostart } = tv.setup(options);
    assert.equal(autostart, true);
    assert.equal(playlist[0].starttime, 720.01);
    assert.equal(playlist[0].sources, options.sources);
    assert.equal(playlist[0].tracks, options.tracks);
    assert.equal(tv.window.name, '');
    assert.equal(options.playlist, undefined);
    const staged = embeddedPlayback({ tv: true, staged: true, frameName }).setup(options);
    assert.equal(staged.autostart, false);
    assert.equal(staged.playlist[0].starttime, 720.01);
    assert.equal(staged.hlsjsConfig.maxBufferLength, 8);
    assert.equal(embeddedPlayback({ tv: true, resumed: true, frameName: 'rido-tv-start-Infinity' }).setup(options).playlist, undefined);
    assert.equal(embeddedPlayback({ resumed: true, frameName }).setup(options).autostart, false);
});

test('TV VOD buffers two minutes without opening disk storage during startup', () => {
    const url = origin + '/test-video.m3u8';
    const playlist = '#EXTM3U\n#EXTINF:5,\nsegment.ts\n#EXT-X-ENDLIST';
    class Loader {
        load(_context, _policy, callbacks) { callbacks.onSuccess({ data: playlist, url }); }
    }
    for (const staged of [false, true]) {
        let diskOpens = 0;
        const indexedDB = { open() { diskOpens++; throw new Error('Video storage unavailable'); } };
        const { document, setup } = embeddedPlayback({ tv: true, staged, indexedDB });
        const config = setup({
            hlsjsConfig: { loader: Loader, maxBufferLength: 30, maxMaxBufferLength: 90, backBufferLength: 90 }
        }).hlsjsConfig;
        let returned;
        new config.pLoader(config).load({ type: 'manifest', url }, {}, { onSuccess: response => { returned = response.data; } });
        assert.equal(returned, playlist);
        if (staged) {
            assert.equal(config.maxBufferLength, 8);
            assert.equal(config.maxMaxBufferLength, 8);
            new config.fLoader(config);
            document.matches = selector => selector.includes('.jwplayer');
            document.dispatchEvent(new Event('playing'));
        }
        assert.equal(config.maxBufferLength, 120);
        assert.equal(config.maxMaxBufferLength, 120);
        assert.equal(config.backBufferLength, 15);
        config.maxMaxBufferLength = staged ? 8 : 90;
        new config.fLoader(config);
        assert.equal(config.maxMaxBufferLength, 120);
        assert.equal(diskOpens, 0);
    }
});

test('TV playback skips the disk cache when paused and desktop VOD can still use it', async () => {
    const url = origin + '/test-video.m3u8';
    const playlist = '#EXTM3U\n#EXTINF:5,\nsegment.ts\n#EXT-X-ENDLIST';
    const video = { paused: true, currentTime: 1, duration: 360, readyState: 4, closest: () => null };
    class Loader {
        load(_context, _policy, callbacks) { callbacks.onSuccess({ data: playlist, url }); }
    }

    for (const tv of [true, false]) {
        let opens = 0;
        const indexedDB = { open() { opens++; throw new Error('Cache unavailable in this fixture'); } };
        const player = embeddedPlayback({ tv, video, indexedDB });
        const config = player.setup({ hlsjsConfig: { loader: Loader, backBufferLength: 30 } }).hlsjsConfig;
        new config.pLoader(config).load({ type: 'manifest', url }, {}, { onSuccess() {} });
        player.document.dispatchEvent(Object.defineProperty(new Event('pause'), 'target', { value: video }));
        await flush();
        assert.equal(opens, tv ? 0 : 1);
    }
});

test('an intro seek waits for playable media even after seeked', async () => {
    const { waitForPlaybackSeek } = fixture();
    const video = Object.assign(new EventTarget(), { seeking: true, readyState: 2 });
    let finished = false;
    const waiting = waitForPlaybackSeek(video, new AbortController().signal).then(() => { finished = true; });
    video.seeking = false;
    video.dispatchEvent(new Event('seeked'));
    await flush();
    assert.equal(finished, false);
    video.readyState = 3;
    video.dispatchEvent(new Event('canplay'));
    await waiting;
    assert.equal(finished, true);
});

function introPrompt() {
    const skipButton = {};
    const player = {
        matches: () => false,
        querySelector: selector => selector === '.jw-media video' ? video : null,
        append(panel) { panel.parentElement = this; }
    };
    const video = Object.assign(new EventTarget(), {
        duration: 120, currentTime: 6, playbackRate: 1, paused: false, isConnected: true,
        dataset: {},
        getAttribute: () => video.dataset.testSkedpal ?? null,
        removeAttribute: () => { delete video.dataset.testSkedpal; },
        closest: () => player
    });
    const createElement = () => ({
        dataset: {},
        setAttribute() {},
        querySelector(selector) {
            if (selector.includes('rido-skip-segment')) return skipButton;
            return { parentElement: {} };
        }
    });
    const { setupNextEpisodePrompt } = fixture({ video, createElement });
    const lifecycle = new AbortController();
    const prompt = setupNextEpisodePrompt(() => {}, () => {}, { signal: lifecycle.signal });
    prompt.setPlayback('', { intro: { start: 5, end: 15 } });
    return { lifecycle, video, clickSkip: () => skipButton.onclick({ stopPropagation() {} }) };
}

test('the intro skip marks the video before seeking and clears the spinner suppression when it is playable', async () => {
    const { video, clickSkip } = introPrompt();
    let position = video.currentTime;
    Object.defineProperty(video, 'currentTime', {
        get() { return position; },
        set(time) {
            assert.equal(time, 15);
            assert.equal(video.dataset.testSkedpal, 'rido-intro-seek');
            position = time;
            video.seeking = true;
            video.readyState = 2;
        }
    });
    clickSkip();
    await flush();
    assert.equal(video.seeking, true);
    video.seeking = false;
    video.dispatchEvent(new Event('seeked'));
    await flush();
    assert.equal(video.dataset.testSkedpal, 'rido-intro-seek');

    video.readyState = 3;
    video.dispatchEvent(new Event('canplay'));
    await flush();
    assert.equal(video.dataset.testSkedpal, undefined);
});

test('an interrupted intro skip restores any existing test selector', async () => {
    const { lifecycle, video, clickSkip } = introPrompt();
    video.dataset.testSkedpal = 'original-video';
    clickSkip();
    await flush();
    assert.equal(video.dataset.testSkedpal, 'rido-intro-seek');
    lifecycle.abort();
    await flush();
    assert.equal(video.dataset.testSkedpal, 'original-video');
});

test('intro navigation stays hidden until a post-seek frame and the longer fade-in complete', async () => {
    const { video, clickSkip } = introPrompt();
    const animations = [];
    let presentFrame;
    video.readyState = 3;
    video.animate = (frames, options) => {
        const { promise: finished, resolve: finish } = Promise.withResolvers();
        const animation = { frames, options, finished, finish, cancel() { this.cancelled = true; } };
        animations.push(animation);
        return animation;
    };
    video.requestVideoFrameCallback = callback => { presentFrame = callback; return 1; };
    video.cancelVideoFrameCallback = id => { assert.equal(id, 1); };

    clickSkip();
    const [fadeOut] = animations;
    assert.equal(video.dataset.testSkedpal, 'rido-intro-seek');
    assert.equal(video.currentTime, 6);
    fadeOut.finish();
    await flush();
    assert.equal(video.currentTime, 15);
    assert.equal(animations.length, 1);
    assert.equal(fadeOut.cancelled, undefined);

    presentFrame();
    await flush();
    const fadeIn = animations[1];
    assert.equal(fadeIn.frames[0].filter, 'brightness(0)');
    assert.equal(fadeIn.currentTime, 0);
    assert.ok(fadeIn.options.duration > fadeOut.options.duration);
    assert.equal(fadeOut.cancelled, true);
    assert.equal(video.dataset.testSkedpal, 'rido-intro-seek');

    fadeIn.finish();
    await flush();
    assert.equal(video.dataset.testSkedpal, undefined);
});
