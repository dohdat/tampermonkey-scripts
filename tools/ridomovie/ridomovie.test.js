const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { setImmediate: flush } = require('node:timers/promises');
const test = require('node:test');
const { runInNewContext } = require('node:vm');

const source = readFileSync(require.resolve('./ridomovie.user.js'), 'utf8').replace(/\r\n/g, '\n');
const origin = 'https://closeload.top';
const start = 'https://ridomovie.to/tv/show/season-1/episode-1';
const next = new URL('episode-2', start);
const message = 'tm-rido-episode-navigation';
const hidden = 'tm-rido-preloaded-frame';

class Frame {
    attributes = new Map();
    classes = new Set();
    dataset = {};
    style = {};
    childNodes = [];
    messages = [];
    contentWindow = { postMessage: (data, target) => this.messages.push({ data, target }) };
    classList = { add: name => this.classes.add(name), contains: name => this.classes.has(name), remove: name => this.classes.delete(name) };

    get isConnected() { return Boolean(this.parentElement); }
    get tabIndex() { return Number(this.getAttribute('tabindex')); }
    set tabIndex(value) { this.setAttribute('tabindex', String(value)); }

    setAttribute(name, value) { this.attributes.set(name, value); }
    getAttribute(name) { return this.attributes.get(name); }
    hasAttribute(name) { return this.attributes.has(name); }
    removeAttribute(name) { this.attributes.delete(name); }

    append(child) {
        child.parentElement = this;
        this.childNodes.push(child);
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

function fixture({ failedFetch = false, video, createElement = () => new Frame() } = {}) {
    const original = new Frame();
    original.src = origin + '/first';
    const container = {
        childNodes: [], dataset: {}, style: {},
        append(frame) {
            frame.parentElement = this;
            this.childNodes.push(frame);
        },
        replaceChildren(frame) {
            for (const child of [...this.childNodes]) child.remove();
            this.append(frame);
        },
        querySelector() { return this.childNodes.find(frame => !frame.classes.has(hidden)); }
    };
    container.append(original);
    const wrapper = {
        querySelector(selector) { return selector.includes('#player-container') ? container : null; }
    };
    const location = { href: start, pathname: new URL(start).pathname, assign: () => assert.fail('Unexpected full navigation') };
    const handoff = new AbortController();
    const mediaListeners = new Map();
    let requests = 0;
    const context = {
        URL, AbortController, console: { debug() {} }, setTimeout, clearTimeout,
        AbortSignal: { any: AbortSignal.any, timeout: () => handoff.signal },
        HTMLMediaElement: { HAVE_FUTURE_DATA: 3 },
        document: {
            createElement, querySelectorAll: () => [],
            querySelector: selector => selector === '.jwplayer .jw-media video' ? video : null,
            addEventListener: (name, listener) => mediaListeners.set(name, listener)
        },
        HTMLVideoElement: EventTarget,
        location, navigator: { userAgent: '' }, matchMedia: () => ({ matches: false }),
        window: {},
        history: { replaceState() {}, pushState: (_state, _title, url) => { location.href = url.href; } },
        wrapper, next,
        fetchEpisode: async () => {
            requests++;
            if (failedFetch && requests === 1) throw new Error('Temporary failure');
            return { page: { querySelector: () => ({}) }, pageUrl: next, actual: {} };
        },
        getFrames: async () => {
            const frame = new Frame();
            const url = new URL('/second', origin);
            return [{ frame, url }];
        }
    };
    context.window.parent = context.window;
    const entryPoint = source.indexOf('function startRidoMovie(');
    const bootstrap = source.indexOf("     document.addEventListener('click', e => {\n         const a = e.target.closest", entryPoint);
    assert.ok(bootstrap > entryPoint && entryPoint >= 0, 'Expected userscript entry point and browser bootstrap');
    const entry = source.slice(entryPoint, bootstrap);
    const script = `(${entry}
        playerWrapper = () => wrapper;
        episodeLinks = () => ({ next: { url: next } });
        fetchEpisodePage = fetchEpisode;
        loadEpisodeFrames = getFrames;
        mediaIdentity = () => null;
        updateEpisodeDetails = () => {};
        refresh = () => {};
        return { switchEpisode, onEpisodeHistory, onEmbeddedEpisodeNavigation, waitForPlaybackSeek, setupNextEpisodePrompt };
    })(() => {}, 'tm_rido_preload')`;
    const api = runInNewContext(script, context);
    function send(frame, data, from = origin) {
        api.onEmbeddedEpisodeNavigation({ source: frame.contentWindow, origin: from, data: { type: message, ...data } });
    }
    return { ...api, send, original, container, location, handoff, mediaListeners, requests: () => requests };
}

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

test('the embed preloads media without autostarting', () => {
    const bootstrap = source.indexOf("     if (['https://ridomovie.to', 'https://www.ridomovie.to'].includes(location.origin)) {");
    assert.ok(bootstrap > 0, 'Expected provider bootstrap');
    const options = { preload: 'metadata', autostart: true };
    for (const staged of [false, true]) {
        const player = { setup: config => config };
        const window = Object.assign(new EventTarget(), { jwplayer: () => player, Object, Reflect, Proxy });
        const script = source.slice(0, bootstrap) + '     preparePlayerBuffer();\n })();';
        const location = new URL('/second' + (staged ? '?tm_rido_preload=1' : ''), origin);
        runInNewContext(script, { window, location, document: new EventTarget(), URL, Symbol, AbortController });
        const config = window.jwplayer().setup(options);
        assert.equal(config.preload, staged ? 'auto' : 'metadata');
        assert.equal(config.autostart, !staged);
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
