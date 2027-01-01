const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const test = require('node:test');
const vm = require('node:vm');

const source = readFileSync(require.resolve('./src/main/assets/tv-controls.js'), 'utf8');

function setup(origin = 'https://ridomovie.to', options = {}) {
    const handlers = new Map();
    const sent = [];
    const timers = new Map();
    const frames = new Map();
    let nextFrame = 0;
    const bridge = { postMessage: data => sent.push(JSON.parse(data)) };
    const nativeBridge = { postMessage: data => sent.push(JSON.parse(data)) };
    const checkBridge = { postMessage: data => sent.push(JSON.parse(data)) };
    const confirmationBridge = { postMessage: data => sent.push(JSON.parse(data)) };
    const window = { ridoTvIntro: bridge, ridoTvNativeMovie: nativeBridge, ridoTvSiteVerification: checkBridge,
        ridoTvConfirmation: confirmationBridge,
        addEventListener(type, callback) { handlers.set('window:' + type, callback); } };
    window.parent = window;
    const document = {
        activeElement: null,
        fullscreenElement: null,
        contains(element) { return element === this.activeElement; },
        querySelector: () => null,
        querySelectorAll: () => [],
        addEventListener: (type, callback) => handlers.set(type, callback)
    };
    const context = {
        window, document, location: { origin, href: origin + '/' }, URL, AbortController, MouseEvent: class {},
        performance: options.performance || performance,
        MutationObserver: options.MutationObserver,
        tvWatchCapability: 'mock-native-capability',
        tvFavoriteCardFor: options.tvFavoriteCardFor, tvCatalogFavoriteHoldAction: options.tvCatalogFavoriteHoldAction,
        getComputedStyle: () => ({ visibility: 'visible', opacity: '1' }),
        matchMedia: () => ({ matches: options.reducedMotion ?? false }),
        requestAnimationFrame(callback) { frames.set(++nextFrame, callback); return nextFrame; },
        cancelAnimationFrame(id) { frames.delete(id); },
        setTimeout(callback, delay) { timers.set(callback, delay); return callback; },
        clearTimeout(callback) { timers.delete(callback); }
    };
    const { request, tvActivatedClick, tvPlaybackTransition, tvNativeMovie, tvVerifySite, tvSavedCardActions, tvConfirmSavedAction } =
        vm.runInNewContext(`${source}\n({ request: GM_xmlhttpRequest, tvActivatedClick, tvPlaybackTransition, tvNativeMovie,
            tvVerifySite, tvSavedCardActions, tvConfirmSavedAction })`, context);
    return { request, tvActivatedClick, tvPlaybackTransition, tvNativeMovie, tvVerifySite, checkBridge,
        nativeBridge, sent, bridge, handlers, document, window, timers, frames, tvSavedCardActions,
        confirmationBridge, tvConfirmSavedAction };
}

test('native movie bridge routes playback updates to their session and drops updates after cancellation', () => {
    const { tvNativeMovie, nativeBridge, sent } = setup();
    const updates = [];
    const cancel = tvNativeMovie({ url: 'https://srv9.cdnimages1740.shop/manifest', seconds: 17 }, data => updates.push(data.state));
    const [start] = sent;
    assert.equal(start.seconds, 17);
    assert.equal(start.capability, 'mock-native-capability');
    const receive = (id, state) => nativeBridge.onmessage({ data: JSON.stringify({ id, state }) });
    receive(start.id + 1, 'started');
    receive(start.id, 'started');
    receive(start.id, 'position');
    cancel();
    receive(start.id, 'closed');
    assert.deepEqual(updates, ['started', 'position']);
    assert.equal(sent[1].id, start.id);
    assert.equal(sent[1].stop, true);
});

test('the verification bridge accepts one check, clears it on Back, and ignores stale replies', async () => {
    const { tvVerifySite, checkBridge, sent, timers } = setup();
    const exit = new AbortController();
    const url = 'https://ridomovie.to/tv/show/season-1/episode-2';
    const first = tvVerifySite(url, exit.signal);
    assert.equal(sent[0].url, url);
    assert.equal(sent[0].capability, 'mock-native-capability');
    assert.equal(await tvVerifySite(url, exit.signal), false);
    exit.abort();
    assert.equal(await first, false);
    assert.equal(sent[1].cancel, true);
    assert.equal(sent[1].id, sent[0].id);
    assert.equal(timers.size, 0);
    const next = tvVerifySite(url, new AbortController().signal);
    checkBridge.onmessage({ data: JSON.stringify({ id: sent[0].id, ready: false }) });
    checkBridge.onmessage({ data: JSON.stringify({ id: sent[2].id, ready: true }) });
    assert.equal(await next, true);
    assert.equal(timers.size, 0);
});

test('verification offers a narrow, single-use action for the current request and page', async () => {
    const { tvVerifySite, checkBridge, sent, timers } = setup();
    const offers = [];
    const check = tvVerifySite('https://ridomovie.to/movie/example', new AbortController().signal, open => offers.push(open));
    const [{ id }] = sent;
    const receive = update => checkBridge.onmessage({ data: JSON.stringify(update) });
    receive({ id: id + 1, prompt: 1 });
    receive({ id, prompt: '1' });
    assert.deepEqual(offers, []);
    receive({ id, prompt: 2 });
    const [stale] = offers;
    receive({ id, prompt: null });
    stale();
    assert.equal(sent.length, 1);

    receive({ id, prompt: 3 });
    const open = offers.at(-1);
    open();
    open();
    assert.deepEqual(sent[1], { id, capability: 'mock-native-capability', openPrompt: 3 });
    assert.equal(sent.length, 2);
    assert.equal(offers.at(-1), undefined);
    receive({ id, ready: true });
    assert.equal(await check, true);
    assert.equal(timers.size, 0);
});

test('verification completes automatically even when the user leaves the optional action alone', async () => {
    const { tvVerifySite, checkBridge, sent, timers } = setup();
    const offers = [];
    const check = tvVerifySite('https://ridomovie.to/movie/example', new AbortController().signal, action => offers.push(action));
    const [{ id }] = sent;
    checkBridge.onmessage({ data: JSON.stringify({ id, prompt: 1 }) });
    const [open] = offers;
    checkBridge.onmessage({ data: JSON.stringify({ id, ready: true }) });

    assert.equal(await check, true);
    assert.equal(offers.at(-1), undefined);
    open();
    assert.equal(sent.length, 1);
    assert.equal(timers.size, 0);
});

function element() {
    const classes = new Set();
    return {
        dataset: {}, attributes: {}, children: [], classes, style: { setProperty() {} },
        classList: { add: (...names) => names.forEach(name => classes.add(name)), contains: name => classes.has(name), remove: name => classes.delete(name) },
        setAttribute(name, value) { this.attributes[name] = value; },
        append(...nodes) {
            for (const node of nodes) node.parentElement = this;
            this.children.push(...nodes);
        },
        remove() { this.removed = true; }
    };
}

function remotePress(handlers, key, repeat = false, timeStamp = 0) {
    let handled = false;
    handlers.get('keydown')({ key, repeat, timeStamp, isTrusted: true,
        preventDefault() { handled = true; }, stopImmediatePropagation() {} });
    return handled;
}

test('a playback error stays on screen, focuses Retry, and cleans up the action when dismissed', () => {
    const { tvPlaybackTransition, document, timers } = setup();
    document.createElement = () => Object.assign(element(), { focus() { document.activeElement = this; } });
    const wrapper = element();
    let retries = 0;
    tvPlaybackTransition.fail(wrapper, { title: 'Example' }, () => { retries++; });
    const [cover] = wrapper.children;
    const retry = document.activeElement;
    assert.equal(retry.textContent, 'Try again');
    tvPlaybackTransition.fail(wrapper, { title: 'Example' }, () => { retries++; }, 'A late failure');
    assert.equal(document.activeElement, retry);
    assert.equal(timers.size, 0);
    tvPlaybackTransition.reveal(wrapper);
    assert.ok(cover.classes.has('rido-tv-playback-cover--failed'));
    assert.equal(cover.classes.has('rido-tv-playback-cover--revealing'), false);
    const click = retry.onclick;
    click();
    click();
    assert.equal(retries, 1);
    tvPlaybackTransition.cancel(wrapper);
    assert.equal(retry.onclick, null);
    assert.equal(cover.removed, true);
});

test('verification updates and shows the existing loading cover without offering Retry', () => {
    const { tvPlaybackTransition, document, timers } = setup();
    document.createElement = element;
    const wrapper = element();
    tvPlaybackTransition.start(wrapper, { title: 'Example' }, 300);
    const [cover] = wrapper.children;
    const [info] = cover.children;
    const [, , status] = info.children;
    assert.equal(info.hidden, true);
    tvPlaybackTransition.setStatus(wrapper, 'Connecting to the video server…');
    assert.equal(info.hidden, true);
    tvPlaybackTransition.setStatus(wrapper, 'Checking verification…', true);
    assert.equal(info.hidden, false);
    assert.equal(status.textContent, 'Checking verification…');
    assert.equal(status.children.length, 0);
    assert.equal(timers.size, 0);
    tvPlaybackTransition.setStatus(wrapper, 'Retrying playback…');
    assert.equal(status.textContent, 'Retrying playback…');
});

test('the manual verification action replaces the existing status line and clears before playback', () => {
    const { tvPlaybackTransition, document } = setup();
    document.createElement = () => Object.assign(element(), { focus() { document.activeElement = this; } });
    const wrapper = element();
    let opened = 0;
    tvPlaybackTransition.start(wrapper, { title: 'Example' });
    tvPlaybackTransition.setStatus(wrapper, 'Checking verification…', true);
    const [cover] = wrapper.children;
    const [, , status] = cover.children[0].children;
    tvPlaybackTransition.setVerificationAction(wrapper, 'Continue verification…', () => opened++);
    const [action] = status.children;
    assert.equal(status.textContent, '');
    assert.equal(action.parentElement, status);
    assert.equal(action.textContent, 'Continue verification…');
    assert.equal(document.activeElement, action);
    action.onclick({ isTrusted: false });
    assert.equal(opened, 0);
    action.onclick({ isTrusted: true });
    assert.equal(opened, 1);
    tvPlaybackTransition.setStatus(wrapper, 'Retrying playback…');
    assert.equal(status.textContent, 'Retrying playback…');
    assert.equal(action.removed, true);
    assert.equal(action.onclick, null);
});

test('player cover waits for its own frame, then fades and clears its timer on close', () => {
    const { tvPlaybackTransition, timers, document } = setup();
    document.createElement = element;
    const wrapper = element();
    tvPlaybackTransition.start(wrapper, { title: 'A show', detail: 'Season 1 · Episode 2' });
    const [cover] = wrapper.children;
    const [title, detail, status] = cover.children[0].children;
    assert.equal(title.textContent, 'A show');
    assert.equal(detail.textContent, 'Season 1 · Episode 2');
    assert.equal(status.attributes.role, 'status');
    assert.equal(status.textContent, 'Loading video…');
    tvPlaybackTransition.setTitle({}, { title: 'Stale response' });
    assert.equal(title.textContent, 'A show');
    tvPlaybackTransition.setTitle(wrapper, { title: 'The show' });
    assert.equal(title.textContent, 'The show');
    assert.equal(detail.textContent, '');
    assert.equal(timers.size, 0);
    tvPlaybackTransition.waitForFrame(wrapper, () => assert.fail('Playback started before the timeout'));
    const [coverWait] = timers.values();
    assert.equal(coverWait, 18000);
    tvPlaybackTransition.reveal({});
    assert.equal(cover.classes.size, 0);
    tvPlaybackTransition.reveal(wrapper);
    assert.ok(cover.classes.has('rido-tv-playback-cover--revealing'));
    tvPlaybackTransition.setStatus(wrapper, 'Late status');
    assert.equal(status.textContent, 'Loading video…');
    assert.deepEqual([...timers.values()], [850]);
    tvPlaybackTransition.cancel(wrapper);
    assert.equal(cover.removed, true);
    assert.equal(timers.size, 0);
});

test('a fast episode handoff cancels its deferred cover before the artwork can flash', () => {
    const { tvPlaybackTransition, document, timers } = setup();
    document.createElement = () => Object.assign(new EventTarget(), element());
    const wrapper = element();
    const artwork = 'https://ridomovie.to/uploads/tv/show-backdrop-player.webp';
    tvPlaybackTransition.start(wrapper, { title: 'Next episode', artwork }, 300, true);
    const [cover] = wrapper.children;
    assert.equal(cover.hidden, true);
    assert.equal(cover.children.length, 1);
    assert.deepEqual([...timers.values()], [300]);
    tvPlaybackTransition.reveal(wrapper);
    assert.equal(cover.removed, true);
    assert.equal(timers.size, 0);

    tvPlaybackTransition.start(wrapper, { title: 'Slow connection', artwork }, 300);
    const current = wrapper.children.at(-1);
    [...timers.keys()][0]();
    assert.equal(current.hidden, false);
    assert.equal(current.children[1].src, artwork);
    assert.equal(timers.size, 0);
});

test('opening a preloaded player keeps it covered while loading details are deferred', () => {
    const { tvPlaybackTransition, document, timers } = setup();
    document.createElement = element;
    const wrapper = element();
    tvPlaybackTransition.start(wrapper, { title: 'Quick resume' }, 650);
    const [cover] = wrapper.children;
    const [info] = cover.children;
    assert.equal(cover.hidden, false);
    assert.equal(info.hidden, true);
    tvPlaybackTransition.reveal(wrapper);
    assert.equal(cover.removed, true);
    assert.equal(timers.size, 0);

    tvPlaybackTransition.start(wrapper, { title: 'Slower resume' }, 650);
    const pending = wrapper.children.at(-1);
    const [show] = timers.keys();
    show();
    assert.equal(pending.hidden, false);
    assert.equal(pending.children[0].hidden, false);
    assert.equal(timers.size, 0);
});

test('a TV frame fallback waits for decoded video and ignores a pending seek', () => {
    const { tvPlaybackTransition, timers } = setup();
    const lifetime = new AbortController();
    let reported = 0;
    let quality = { totalVideoFrames: 0, droppedVideoFrames: 0 };
    const video = {
        isConnected: true, readyState: 3, seeking: false, currentTime: 0,
        getVideoPlaybackQuality: () => quality
    };
    tvPlaybackTransition.afterFirstFrame(video, lifetime.signal, () => reported++);
    const tick = () => {
        const [timer] = timers.keys();
        timers.delete(timer);
        timer();
    };
    tick();
    assert.equal(reported, 0);
    quality = { totalVideoFrames: 3, droppedVideoFrames: 1 };
    video.seeking = true;
    tick();
    assert.equal(reported, 0);
    video.seeking = false;
    tick();
    assert.equal(reported, 1);
    assert.equal(timers.size, 0);
});

test('the playback loading bar grows once and holds while waiting for video', () => {
    const styles = readFileSync(require.resolve('./src/main/assets/tv-overlays.css'), 'utf8');
    const animation = styles.match(/\.rido-tv-playback-status::after\s*\{\s*animation:\s*([^;]+);/)[1];
    assert.doesNotMatch(animation, /\b(?:reverse|alternate(?:-reverse)?|infinite)\b/);
    assert.match(animation, /\b(?:both|forwards)\b/);
    const animationName = animation.split(/\s+/)[0];
    const keyframes = styles.slice(styles.indexOf('@keyframes ' + animationName)).split('@media')[0];
    const scales = [...keyframes.matchAll(/scaleX\(([\d.]+)\)/g)].map(([, scale]) => Number(scale));
    assert.equal(scales.length, 2);
    assert.ok(scales[0] > 0 && scales[0] < scales[1] && scales[1] < 1);
});

test('playback artwork appears only after a wide, high-resolution backdrop loads', () => {
    const { tvPlaybackTransition, document } = setup();
    document.createElement = () => Object.assign(new EventTarget(), element());
    const wrapper = element();
    const remoteArtwork = 'https://ridomovie.to/uploads/tv/show-backdrop-player.webp';
    tvPlaybackTransition.start(wrapper, { title: 'Show', artwork: remoteArtwork });
    const [cover] = wrapper.children;
    const artwork = cover.children[1];
    const ready = 'rido-tv-playback-artwork--ready';
    assert.equal(artwork.src, remoteArtwork);
    assert.equal(artwork.alt, '');
    assert.equal(artwork.classes.has(ready), false);
    Object.assign(artwork, { naturalWidth: 1300, naturalHeight: 731 });
    artwork.dispatchEvent(new Event('load'));
    assert.equal(artwork.classes.has(ready), true);
    tvPlaybackTransition.setTitle(wrapper, { title: 'Show', artwork: remoteArtwork });
    assert.equal(cover.children.length, 2);

    tvPlaybackTransition.setTitle(wrapper, { artwork: remoteArtwork.replace('show', 'another') });
    const small = cover.children.at(-1);
    Object.assign(small, { naturalWidth: 768, naturalHeight: 432 });
    small.dispatchEvent(new Event('load'));
    assert.equal(small.removed, true);
    assert.equal(small.classes.has(ready), false);

    tvPlaybackTransition.setTitle(wrapper, { artwork: remoteArtwork });
    const dismissed = cover.children.at(-1);
    tvPlaybackTransition.cancel(wrapper);
    Object.assign(dismissed, { naturalWidth: 1300, naturalHeight: 731 });
    dismissed.dispatchEvent(new Event('load'));
    assert.equal(dismissed.classes.has(ready), false);
});

test('verification retains the displayed artwork while replacement artwork is unavailable', () => {
    const { tvPlaybackTransition, document } = setup();
    document.createElement = () => Object.assign(new EventTarget(), element(), { focus() {} });
    const wrapper = element();
    const metadata = { title: 'Show', artwork: 'https://ridomovie.to/uploads/tv/show-backdrop-player.webp' };
    tvPlaybackTransition.start(wrapper, metadata);
    const [cover] = wrapper.children;
    const artwork = cover.children[1];
    Object.assign(artwork, { naturalWidth: 1280, naturalHeight: 720 });
    artwork.dispatchEvent(new Event('load'));
    tvPlaybackTransition.setStatus(wrapper, 'Checking verification…', true);
    const alternative = { ...metadata, artwork: 'https://ridomovie.to/uploads/tv/episode-backdrop-player.webp' };
    tvPlaybackTransition.setTitle(wrapper, alternative);
    cover.children[2].dispatchEvent(new Event('error'));
    assert.ok(!artwork.removed);
    tvPlaybackTransition.fail(wrapper, metadata, () => {}, 'Verification didn’t finish.');
    assert.equal(wrapper.children.length, 1);
    assert.ok(!artwork.removed);
});

test('both timelines use a larger red playhead that grows on focus', () => {
    const styles = readFileSync(require.resolve('./src/main/assets/tv-player.css'), 'utf8');
    assert.match(styles, /\.jw-slider-time:focus\s*\{\s*outline:\s*none\s*!important/);
    const knob = styles.match(/\.jwplayer:not\(\.jw-flag-ads\) \.jw-slider-time \.jw-knob\s*\{([^}]+)\}/);
    assert.ok(knob);
    assert.match(knob[1], /width: 16px;\s*height: 16px;/);
    assert.match(knob[1], /background-color: var\(--rido-player-accent\) !important;/);
    assert.match(knob[1], /transform: translate\(-50%, -50%\) !important;/);
    const focusedKnob = styles.match(/\.jw-slider-time:focus \.jw-knob\s*\{([^}]+)\}/);
    assert.ok(focusedKnob);
    assert.match(focusedKnob[1], /width: 22px;\s*height: 22px;/);

    const controls = readFileSync(require.resolve('./src/main/res/layout/native_movie_controls.xml'), 'utf8');
    const timeBar = controls.match(/<io\.github\.dohdat\.ridotv\.SeekPreviewTimeBar\b[^>]*>/);
    assert.ok(timeBar);
    assert.match(timeBar[0], /android:defaultFocusHighlightEnabled="false"/);
    assert.match(timeBar[0], /app:scrubber_color="@color\/rido_accent"/);
    assert.match(timeBar[0], /app:scrubber_enabled_size="16dp"/);
    const nativeDimensions = readFileSync(require.resolve('./src/main/res/values/player_dimens.xml'), 'utf8');
    assert.match(timeBar[0], /app:scrubber_dragged_size="@dimen\/rido_player_scrubber_dragged_size"/);
    assert.match(nativeDimensions, /<dimen name="rido_player_scrubber_dragged_size">22dp<\/dimen>/);
});

test('the center overlay hides provider transport buttons and keeps buffering feedback', () => {
    const styles = readFileSync(require.resolve('./src/main/assets/tv-player.css'), 'utf8');
    assert.match(styles, /\.jwplayer:not\(\.jw-state-buffering\) \.jw-display-icon-display,\s*\.jwplayer \.jw-display-icon-display \.jw-svg-icon:not\(\.jw-svg-icon-buffer\)\s*\{ display: none !important; \}/);
    assert.match(styles, /\.jwplayer \.jw-display-icon-display\s*\{ pointer-events: none !important; \}/);
    const glass = styles.match(/\.jw-state-buffering:not\(\.jw-flag-ads\) \.jw-display-icon-display \.jw-icon\s*\{([^}]+)\}/);
    assert.ok(glass);
    assert.match(glass[1], /backdrop-filter: var\(--rido-player-glass-blur\)/);
    assert.match(styles, /\.rido-tv-seek-buffering:not\(\.jw-flag-ads\) \.jw-display-icon-container \{ display: none !important; \}/);

    const nativeRing = readFileSync(require.resolve('./src/main/res/drawable/player_buffering_ring.xml'), 'utf8');
    assert.match(nativeRing, /<animated-vector[\s\S]+android:drawable="@drawable\/player_seek_ring"/);
    assert.match(nativeRing, /android:repeatCount="infinite"/);
});

test('Play/Pause lives inside the control dock in both playback layouts', () => {
    const styles = readFileSync(require.resolve('./src/main/assets/tv-player.css'), 'utf8');
    const dock = styles.match(/\.jwplayer:not\(\.jw-flag-ads\) \.jw-controlbar\s*\{([^}]+)\}/)?.[1];
    const playback = styles.match(/\.jw-button-container > \.jw-icon-playback\s*\{([^}]+)\}/)?.[1];
    assert.match(dock, /background: var\(--rido-player-glass\)/);
    assert.match(styles, /backdrop-filter: var\(--rido-player-glass-blur\)/);
    const transport = styles.match(/\.jw-button-container > :is\(\.jw-icon-playback, \.tm-rido-toolbar-button\[data-direction\]\)\s*\{([^}]+)\}/)?.[1];
    assert.match(transport, /position: absolute;[\s\S]*left: calc\(50% \+ var\(--rido-player-transport-offset, 0px\)\);/);
    assert.match(styles, /\[data-direction="previous"\]\s*\{\s*--rido-player-transport-offset: calc\(-1 \* var\(--rido-player-transport-step\)\);/);
    assert.match(styles, /\[data-direction="next"\]\s*\{\s*--rido-player-transport-offset: var\(--rido-player-transport-step\);/);
    assert.match(styles, /\.jw-icon:not\(\.jw-text, \.jw-icon-playback, \.tm-rido-toolbar-button\[data-direction\]\)\s*\{\s*order: 2;/);
    assert.doesNotMatch(playback, /position: (absolute|fixed)|display: none/);
    assert.doesNotMatch(styles + source, /rido-tv-playback-center/);

    const layout = readFileSync(require.resolve('./src/main/res/layout/native_movie_controls.xml'), 'utf8');
    const nativeDock = layout.slice(layout.indexOf('android:background="@drawable/player_controls_dock"'));
    assert.match(nativeDock, /<ImageButton\s+android:id="@id\/exo_play_pause"\s+style="@style\/RidoPlayerButton"\s+android:layout_gravity="center"/);
    assert.equal([...layout.matchAll(/android:id="@id\/exo_play_pause"/g)].length, 1);
});

test('enabled captions keep their fill while both players reserve the focus treatment for the remote', () => {
    const styles = readFileSync(require.resolve('./src/main/assets/tv-player.css'), 'utf8');
    const enabled = styles.match(/\.jw-icon-cc:not\(\.jw-off\)\s*\{([^}]+)\}/);
    const focus = styles.match(/\.rido-tv-toolbar-focus \.jw-button-container > \.jw-icon:focus\s*\{([^}]+)\}/);
    assert.match(enabled?.[1] ?? '', /background: var\(--rido-player-caption-active\)/);
    assert.doesNotMatch(enabled[1], /outline:/);
    assert.match(focus?.[1] ?? '', /outline: none !important;[\s\S]*box-shadow: inset 0 1px var\(--rido-player-glass-focus-edge\)/);
    assert.ok(focus.index > enabled.index);
    assert.doesNotMatch(styles, /\.jw-icon-cc[^\n{]*:focus/);

    const nativeButton = readFileSync(require.resolve('./src/main/res/drawable/player_subtitle_button.xml'), 'utf8');
    const nativeTint = readFileSync(require.resolve('./src/main/res/color/player_subtitle_foreground.xml'), 'utf8');
    assert.match(nativeButton, /<selector[^>]*>\s*<item android:state_focused="true" android:drawable="@drawable\/player_control_focus" \/>\s*<item android:state_activated="true">/);
    assert.match(nativeTint, /<selector[^>]*>\s*<item android:state_focused="true"[^>]*>\s*<item android:state_activated="true"/);
});

test('a stalled frame triggers the app retry without revealing the embedded player', () => {
    const { tvPlaybackTransition, timers, document } = setup();
    document.createElement = () => Object.assign(element(), { focus() {} });
    const wrapper = element();
    const metadata = { title: 'Next episode' };
    tvPlaybackTransition.start(wrapper, metadata);
    const [cover] = wrapper.children;
    tvPlaybackTransition.waitForFrame(wrapper, () => tvPlaybackTransition.fail(wrapper, metadata, () => {}));
    const [timeout] = timers.keys();
    timeout();
    const retry = wrapper.children.at(-1);
    assert.equal(retry, cover);
    assert.ok(retry.classes.has('rido-tv-playback-cover--failed'));
    tvPlaybackTransition.reveal(wrapper);
    assert.equal(retry.classes.has('rido-tv-playback-cover--revealing'), false);
});

test('Back is handed to the active player only when its controls are open', () => {
    const { handlers, document } = setup();
    const commands = [];
    const frame = { src: 'https://closeload.top/embed', classList: element().classList,
        contentWindow: { postMessage: data => commands.push(data.command) } };
    let loading = false;
    const surface = { querySelector: selector => selector.includes('playback-cover') ? loading : frame };
    document.querySelector = selector => selector.includes('dialog.rido-tv-player-dialog') ? surface : null;
    const onMessage = handlers.get('window:message');
    const back = () => {
        const event = new Event('rido-tv-playback-back', { cancelable: true });
        handlers.get('window:rido-tv-playback-back')(event);
        return event.defaultPrevented;
    };
    const state = (source, controlsOpen) => onMessage({ source, origin: 'https://closeload.top',
        data: { type: 'rido-tv-controls', controlsOpen } });
    state({}, true);
    assert.equal(back(), false);
    state(frame.contentWindow, true);
    loading = true;
    assert.equal(back(), false);
    loading = false;
    assert.equal(back(), true);
    assert.deepEqual(commands, ['back']);
    state(frame.contentWindow, false);
    assert.equal(back(), false);
});

function playerDialog() {
    return Object.assign(new EventTarget(), element(), {
        open: true,
        style: { setProperty() {} },
        close() {
            this.open = false;
            this.dispatchEvent(new Event('close'));
        }
    });
}

test('Back keeps the player open until its exit animation ends and ignores repeat presses', () => {
    const { tvPlaybackTransition, timers } = setup();
    const dialog = playerDialog();
    tvPlaybackTransition.dismiss(dialog);
    tvPlaybackTransition.dismiss(dialog);
    assert.equal(dialog.open, true);
    assert.ok(dialog.classes.has('rido-tv-player-dialog--closing'));
    assert.equal(timers.size, 1);
    dialog.dispatchEvent(Object.assign(new Event('animationend'), {
        animationName: 'rido-tv-player-out', pseudoElement: '::backdrop'
    }));
    assert.equal(dialog.open, true);
    dialog.dispatchEvent(Object.assign(new Event('animationend'), { animationName: 'rido-tv-player-out' }));
    assert.equal(dialog.open, false);
    assert.equal(timers.size, 0);
});

test('Back closes immediately with reduced motion and has a fallback for a missing animation event', () => {
    const reduced = setup(undefined, { reducedMotion: true });
    const instant = playerDialog();
    reduced.tvPlaybackTransition.dismiss(instant);
    assert.equal(instant.open, false);
    assert.equal(reduced.timers.size, 0);

    const normal = setup();
    const pending = playerDialog();
    normal.tvPlaybackTransition.dismiss(pending);
    const [finish] = normal.timers.keys();
    finish();
    assert.equal(pending.open, false);
    assert.equal(normal.timers.size, 0);
});

test('the IntroDB shim sends identifiers and matches replies to the requesting episode', () => {
    const { request, sent, bridge } = setup();
    const results = [];
    request({ method: 'GET', url: 'https://api.introdb.app/segments?imdb_id=tt0944947&season=2&episode=3',
        onload: response => results.push(response.responseText) });
    request({ method: 'GET', url: 'https://api.introdb.app/segments?imdb_id=tt0133093&is_movie=true',
        onload: response => results.push(response.responseText) });
    assert.deepEqual(sent, [
        { id: 1, imdb: 'tt0944947', movie: false, season: '2', episode: '3' },
        { id: 2, imdb: 'tt0133093', movie: true, season: '', episode: '' }
    ]);
    bridge.onmessage({ data: JSON.stringify({ id: 2, status: 200, responseText: 'movie' }) });
    bridge.onmessage({ data: JSON.stringify({ id: 1, status: 200, responseText: 'episode' }) });
    assert.deepEqual(results, ['movie', 'episode']);
});

test('aborting suppresses a late reply and the shim rejects other destinations', () => {
    const { request, bridge } = setup();
    let aborted = 0;
    const handle = request({ method: 'GET', url: 'https://api.introdb.app/segments?imdb_id=tt0133093&is_movie=true',
        onabort: () => aborted++, onload: () => assert.fail('Aborted request was delivered') });
    handle.abort();
    bridge.onmessage({ data: JSON.stringify({ id: 1, status: 200 }) });
    assert.equal(aborted, 1);
    assert.throws(() => request({ method: 'GET', url: 'https://other.example/segments' }), /Unsupported/);
});

test('only a real remote key makes a custom play-control click eligible for userscript handling', () => {
    const { handlers, document, tvActivatedClick } = setup();
    let dispatched;
    const cover = {
        tagName: 'DIV',
        closest: () => cover,
        matches: () => false,
        dispatchEvent(event) {
            dispatched = event;
            assert.equal(tvActivatedClick(event), true);
        }
    };
    document.activeElement = cover;
    const key = { key: 'Enter', preventDefault() {}, stopImmediatePropagation() {} };
    handlers.get('keydown')({ ...key, isTrusted: false });
    assert.equal(dispatched, undefined);
    handlers.get('keydown')({ ...key, isTrusted: true });
    assert.ok(dispatched);
    assert.equal(tvActivatedClick(dispatched), false);
});

test('Center activates the embedded player buttons even when the WebView skips their default click', () => {
    const { handlers, document } = setup('https://closeload.top');
    let clicked = false;
    const next = {
        tagName: 'BUTTON',
        closest: () => next,
        matches: selector => selector.includes('button') && !selector.includes(':not'),
        dispatchEvent: () => { clicked = true; }
    };
    document.activeElement = next;
    handlers.get('keydown')({ key: 'Enter', isTrusted: true, preventDefault() {}, stopImmediatePropagation() {} });
    assert.equal(clicked, true);
});

test('hold hints keep muted text and show progress in an upper-right ring', () => {
    const styles = readFileSync(require.resolve('./src/main/assets/tv-catalog.css'), 'utf8');
    const label = styles.match(/\.rido-tv-hold-label\s*\{([^}]+)\}/)?.[1];
    const ring = styles.match(/\.rido-tv-hold-ring\s*\{([^}]+)\}/)?.[1];
    assert.match(label, /background: color-mix\(in srgb, var\(--tv-bg\) 52%, transparent\)/);
    assert.match(label, /color: color-mix\(in srgb, var\(--tv-text\) 48%, transparent\)/);
    assert.match(ring, /display: none/);
    assert.match(ring, /inset-block-start: 7px;\s*inset-inline-end: 7px/);
    assert.match(styles, /\.rido-tv-hold-hint\[data-rido-tv-hold-progress\] > \.rido-tv-hold-ring \{ display: block; \}/);
    assert.match(styles, /@keyframes rido-tv-hold-sweep \{ to \{ stroke-dashoffset: 0; \} \}/);
});

test('saved and catalog cards show progress only after a hold and confirm only on a long release', () => {
    const actions = [];
    const catalogHint = { ...element(), textContent: 'Hold OK to add' };
    const catalog = { closest: () => catalog, dispatchEvent() { actions.push('open catalog'); } };
    const { handlers, document, timers, tvSavedCardActions } = setup(undefined, {
        tvCatalogFavoriteHoldAction: card => card === catalog ? { hint: catalogHint, onHold: () => actions.push('confirm catalog') } : undefined
    });
    const press = (timeStamp, repeat = false) => remotePress(handlers, 'Enter', repeat, timeStamp);
    const release = timeStamp => handlers.get('keyup')({ key: 'Enter', timeStamp, isTrusted: true,
        preventDefault() {}, stopImmediatePropagation() {} });
    const runHoldTimer = () => {
        const [callback, delay] = timers.entries().next().value;
        assert.equal(delay, 250);
        timers.delete(callback);
        callback();
    };
    for (const shelf of ['history', 'favorite', 'catalog']) {
        const hint = shelf === 'catalog' ? catalogHint : { ...element(), textContent: 'Hold OK to remove' };
        const label = hint.textContent;
        const saved = { closest: () => saved, querySelector: () => hint, dispatchEvent() { actions.push(`open ${shelf}`); } };
        const card = shelf === 'catalog' ? catalog : saved;
        if (card === saved) tvSavedCardActions.set(card, () => actions.push(`confirm ${shelf}`));
        document.activeElement = card;
        const start = actions.length;
        assert.equal(press(1000), true);
        assert.equal(press(1020), true);
        assert.equal(press(1030, true), true);
        assert.equal(hint.dataset.ridoTvHoldProgress, undefined);
        release(1060);
        assert.deepEqual(actions.slice(start), [`open ${shelf}`]);
        assert.equal(timers.size, 0);
        assert.equal(hint.dataset.ridoTvHoldProgress, undefined);

        assert.equal(press(2000), true);
        assert.equal(hint.dataset.ridoTvHoldProgress, undefined);
        runHoldTimer();
        assert.equal(hint.dataset.ridoTvHoldProgress, 'holding');
        runHoldTimer();
        assert.equal(hint.dataset.ridoTvHoldProgress, 'complete');
        // A queued short key-up can arrive after the animation timers.
        release(2090);
        assert.deepEqual(actions.slice(start), [`open ${shelf}`, `open ${shelf}`]);

        assert.equal(press(3000), true);
        runHoldTimer();
        if (shelf !== 'history') assert.equal(press(3310, shelf === 'catalog'), true);
        assert.equal(hint.dataset.ridoTvHoldProgress, 'holding');
        runHoldTimer();
        assert.equal(hint.dataset.ridoTvHoldProgress, 'complete');
        assert.equal(hint.textContent, label);
        assert.deepEqual(actions.slice(start), [`open ${shelf}`, `open ${shelf}`]);
        release(3660);
        assert.equal(timers.size, 0);
        const expected = [`open ${shelf}`, `open ${shelf}`, `confirm ${shelf}`];
        assert.deepEqual(actions.slice(start), expected);
        assert.equal(hint.dataset.ridoTvHoldProgress, undefined);

        assert.equal(press(4000), true);
        runHoldTimer();
        handlers.get('window:blur')();
        assert.equal(timers.size, 0);
        assert.equal(hint.dataset.ridoTvHoldProgress, undefined);
        release(4660);
        assert.deepEqual(actions.slice(start), expected);

        assert.equal(press(5000), true);
        const canceledTimer = timers.keys().next().value;
        handlers.get('focusin')({ target: {} });
        assert.equal(timers.size, 0);
        canceledTimer();
        assert.equal(hint.dataset.ridoTvHoldProgress, undefined);
        release(5660);
        assert.deepEqual(actions.slice(start), expected);

        assert.equal(press(6000), true);
        document.hidden = true;
        handlers.get('visibilitychange')();
        assert.equal(timers.size, 0);
        assert.equal(hint.dataset.ridoTvHoldProgress, undefined);
        document.hidden = false;
        release(6660);
        assert.deepEqual(actions.slice(start), expected);
    }
});

test('catalog holds work when Android reuses the down timestamp on key-up', () => {
    const actions = [];
    let clock = 1000;
    const card = { closest: () => card, dispatchEvent() { actions.push('open'); } };
    const { handlers, document } = setup(undefined, {
        performance: { now: () => clock },
        tvCatalogFavoriteHoldAction: () => ({ onHold: () => actions.push('confirm') })
    });
    document.activeElement = card;
    const release = timeStamp => handlers.get('keyup')({
        key: 'Enter', timeStamp, isTrusted: true, preventDefault() {}, stopImmediatePropagation() {}
    });
    remotePress(handlers, 'Enter', false, 1000);
    clock = 1060;
    release(1000);
    assert.deepEqual(actions, ['open']);
    remotePress(handlers, 'Enter', false, 2000);
    clock = 1870;
    release(2000);
    assert.deepEqual(actions, ['open', 'confirm']);
});

test('saved-title confirmations apply only the matching native result', async () => {
    const { tvConfirmSavedAction, sent, confirmationBridge } = setup();
    const first = tvConfirmSavedAction('remove', 'history', 'The Dragon Prince');
    assert.deepEqual(sent[0], { id: 1, capability: 'mock-native-capability', action: 'remove',
        shelf: 'history', name: 'The Dragon Prince' });
    assert.equal(await tvConfirmSavedAction('clear', 'favorite'), false);
    confirmationBridge.onmessage({ data: '{"id":2,"confirmed":true}' });
    confirmationBridge.onmessage({ data: '{"id":1,"confirmed":false}' });
    assert.equal(await first, false);
    const second = tvConfirmSavedAction('add', 'favorite', 'The Dragon Prince');
    assert.equal(sent[1].action, 'add');
    confirmationBridge.onmessage({ data: '{"id":1,"confirmed":false}' });
    confirmationBridge.onmessage({ data: '{"id":2,"confirmed":true}' });
    assert.equal(await second, true);
});

test('catalog options accept only the selected action from a matching native reply', async () => {
    const { tvConfirmSavedAction, sent, confirmationBridge } = setup();
    const action = tvConfirmSavedAction('title-actions', 'favorite', 'Example', true);
    assert.deepEqual(sent[0], { id: 1, capability: 'mock-native-capability', action: 'title-actions',
        shelf: 'favorite', name: 'Example', favorite: true });
    confirmationBridge.onmessage({ data: '{"id":2,"choice":"played"}' });
    confirmationBridge.onmessage({ data: '{"id":1,"choice":"clear"}' });
    confirmationBridge.onmessage({ data: '{"id":1,"confirmed":true}' });
    assert.equal(await tvConfirmSavedAction('title-actions', 'favorite', 'Other'), null);
    confirmationBridge.onmessage({ data: '{"id":1,"choice":"played"}' });
    assert.equal(await action, 'played');
    const canceled = tvConfirmSavedAction('title-actions', 'favorite', 'Example');
    confirmationBridge.onmessage({ data: '{"id":2,"choice":null}' });
    assert.equal(await canceled, null);
});

test('Menu opens Clear All on release when focus is in the Home favorites row', () => {
    const { handlers, document } = setup();
    const actions = [];
    const clear = {
        closest: () => null, matches: () => false,
        getBoundingClientRect: () => ({ width: 100, height: 32 }),
        dispatchEvent: () => actions.push('clear favorites')
    };
    const release = (key, isTrusted = true) => handlers.get('keyup')({ key, type: 'keyup', isTrusted,
        preventDefault() {}, stopImmediatePropagation() {} });
    document.activeElement = { closest: () => null };
    assert.equal(remotePress(handlers, 'F10'), false);
    release('F10');
    assert.deepEqual(actions, []);

    const shelf = { querySelector: () => clear };
    document.activeElement = { closest: selector => selector.endsWith(' #tm-favorites') ? shelf : null };
    assert.equal(remotePress(handlers, 'F10'), true);
    assert.equal(remotePress(handlers, 'F10', true), true);
    release('F10', false);
    assert.deepEqual(actions, []);
    release('F10');
    assert.deepEqual(actions, ['clear favorites']);

    document.querySelector = selector => selector === 'dialog[open]' ? {} : null;
    release('F10');
    assert.deepEqual(actions, ['clear favorites']);
});

test('remote focus uses the player dialog while search remains open underneath it', () => {
    const { document, handlers } = setup();
    const visited = [];
    function modal(label) {
        const button = {
            tagName: 'BUTTON', matches: selector => selector.startsWith('a[href]'), closest: () => null,
            getBoundingClientRect: () => ({ width: 100, height: 40 }),
            focus: () => visited.push(label), scrollIntoView() {}
        };
        return { querySelectorAll: () => [button] };
    }
    const search = modal('search');
    const player = modal('player');
    document.querySelector = selector => {
        if (selector === 'dialog[open]') return search;
        if (selector === '.rido-tv-player-dialog[open]') return player;
        return null;
    };
    assert.ok(remotePress(handlers, 'ArrowDown'));
    assert.deepEqual(visited, ['player']);
});

test('Left moves from an episode to the season list without seeking the background video', () => {
    const { document, handlers } = setup();
    function button(left) {
        return {
            tagName: 'BUTTON', matches: selector => selector.startsWith('a[href]'),
            closest(selector) { return selector.startsWith('a[href]') ? this : null; },
            getBoundingClientRect: () => ({ left, right: left + 100, top: 100, bottom: 140, width: 100, height: 40 }),
            focus() { document.activeElement = this; }, scrollIntoView() {}
        };
    }
    const season = button(40);
    const episode = button(220);
    const picker = { contains: () => true, querySelectorAll: () => [season, episode] };
    const frame = { src: 'https://closeload.top/player', classList: { contains: () => false },
        contentWindow: { postMessage: () => assert.fail('Picker arrow was sent to the underlying video') } };
    document.querySelector = selector => {
        if (selector === '.rido-tv-episodes-dialog[open]') return picker;
        if (selector === 'dialog.rido-tv-player-dialog[open]') return { querySelector: () => frame };
        return null;
    };
    document.activeElement = episode;
    assert.ok(remotePress(handlers, 'ArrowLeft'));
    assert.equal(document.activeElement, season);
});

test('Center sets the focused caption track through the active JW player', () => {
    const { handlers, document, window } = setup('https://closeload.top');
    const player = { ...element(), id: 'active-player' };
    const selected = [];
    const tracks = [{ label: 'Off' }, { label: 'English' }, { label: 'Spanish' }];
    window.jwplayer = id => {
        assert.equal(id, player.id);
        return { getCaptionsList: () => tracks, setCurrentCaptions: index => selected.push(index) };
    };
    const submenu = {
        closest: selector => selector === '.jwplayer' ? player : null,
        querySelectorAll: () => [off, english, spanish]
    };
    const entry = label => ({
        tagName: 'BUTTON',
        getAttribute: name => name === 'aria-label' ? label : null,
        matches: selector => selector === '[role="menuitemradio"]',
        closest(selector) {
            if (selector === '.jw-settings-submenu-captions') return submenu;
            return selector.startsWith('a[href]') ? this : null;
        },
        dispatchEvent: () => assert.fail('Caption selection relied on a synthetic click')
    });
    const off = entry('Off');
    const english = entry('English');
    const spanish = entry('Spanish');
    const menu = { matches: () => false, closest: () => null, contains: () => true,
        getBoundingClientRect: () => ({ width: 320, height: 240 }) };
    document.querySelector = selector => selector === '.jw-settings-menu' ? menu : selector === '.jwplayer' ? player : null;
    document.activeElement = english;
    assert.ok(remotePress(handlers, 'Enter'));
    document.activeElement = off;
    assert.ok(remotePress(handlers, 'Enter'));
    assert.deepEqual(selected, [1, 0]);
});

test('a remote arrow reveals inactive player controls and lets them hide again', () => {
    const { handlers, document, timers } = setup('https://closeload.top');
    const classes = new Set();
    document.querySelector = selector => selector === '.jwplayer' ? {
        dataset: {}, classList: { add: (...names) => names.forEach(name => classes.add(name)), remove: name => classes.delete(name) }
    } : null;
    const key = { key: 'ArrowDown', isTrusted: true };
    handlers.get('keydown')(key);
    handlers.get('keydown')(key);
    assert.ok(classes.has('rido-tv-remote'));
    assert.equal(timers.size, 1);
    const [hide] = timers.keys();
    hide();
    assert.equal(classes.has('rido-tv-remote'), false);
});

test('Center immediately pauses when opening playback controls and still lets the user resume', () => {
    const { handlers, document, timers } = setup('https://closeload.top');
    const releaseOk = () => handlers.get('keyup')({ key: 'Enter', isTrusted: true });
    document.activeElement = {
        closest(selector) { return selector.startsWith('a[href]') ? this : null; },
        matches: () => false,
        dispatchEvent: () => assert.fail('A stale toolbar button should not activate')
    };
    const video = { readyState: 4, paused: false, closest: () => null,
        pause() { this.paused = true; } };
    const playback = {
        matches: selector => selector.startsWith('a[href], button'),
        closest: selector => selector.startsWith('.jw-controlbar') || selector.startsWith('a[href], button') ? playback : null,
        getBoundingClientRect: () => ({ width: 32, height: 32 }),
        focus() { document.activeElement = this; },
        blur() { document.activeElement = null; },
        dispatchEvent() { video.paused = !video.paused; }
    };
    const player = element();
    document.querySelector = selector => selector === 'video' ? video : selector === '.jwplayer' ? player :
        selector === '.jw-controlbar .jw-icon-playback' ? playback : null;
    assert.equal(remotePress(handlers, 'Enter'), true);
    assert.ok(player.classes.has('rido-tv-remote'));
    assert.equal(document.activeElement, playback);
    assert.equal(video.paused, true);
    const [initialTimeout] = timers.keys();
    assert.equal(timers.get(initialTimeout), 3000);
    assert.equal(remotePress(handlers, 'Enter', true), true);
    assert.equal(remotePress(handlers, 'Enter'), true);
    assert.equal(video.paused, true);
    releaseOk();
    assert.equal(remotePress(handlers, 'Enter'), true);
    assert.equal(video.paused, false);
    assert.equal(timers.has(initialTimeout), false);
    const [idleTimeout] = timers.keys();
    assert.equal(timers.get(idleTimeout), 3000);
    video.pause();
    idleTimeout();
    assert.equal(player.classes.has('rido-tv-remote'), false);
    assert.equal(document.activeElement, null);
    assert.equal(video.paused, true);
    assert.equal(remotePress(handlers, 'Enter'), true);
    assert.equal(document.activeElement, playback);
    assert.equal(video.paused, true);
    releaseOk();
    assert.equal(remotePress(handlers, 'Enter'), true);
    assert.equal(video.paused, false);
});

test('skip and next-up prompts share the player glass and use an inset focus highlight', () => {
    const styles = readFileSync(require.resolve('./src/main/assets/tv-player.css'), 'utf8');
    const prompt = styles.match(/\.jwplayer \.tm-rido-next-up\s*\{([^}]+)\}/);
    assert.ok(prompt);
    assert.match(prompt[1], /background: var\(--rido-player-glass\)/);
    assert.match(prompt[1], /backdrop-filter: var\(--rido-player-glass-blur\)/);

    const focus = styles.match(/\.jwplayer \.tm-rido-next-up button:focus\s*\{([^}]+)\}/);
    assert.ok(focus);
    assert.match(focus[1], /background: var\(--rido-player-focus\)/);
    assert.match(focus[1], /outline: none !important/);
    assert.match(styles, /\.tm-rido-skip-panel:has\(\[data-test-skedpal="rido-keep-segment"\]\[hidden\]\)\s*\{[^}]*border-radius: 999px/);
});

test('Center activates Skip Intro without opening the toolbar and dismisses a temporary toolbar', () => {
    const { handlers, document, timers } = setup('https://closeload.top');
    const player = element();
    const video = { readyState: 4, paused: false, closest: () => null };
    let skips = 0;
    const skip = {
        tagName: 'BUTTON',
        closest(selector) { return selector.startsWith('a[href]') || selector.includes('.tm-rido-next-up') ? this : null; },
        matches: selector => selector === '.tm-rido-skip-panel [data-test-skedpal="rido-skip-segment"]',
        blur() { document.activeElement = null; },
        dispatchEvent() { skips++; }
    };
    document.querySelector = selector => selector === 'video' ? video : selector === '.jwplayer' ? player : null;
    document.activeElement = skip;
    assert.ok(remotePress(handlers, 'Enter'));
    assert.equal(skips, 1);
    assert.equal(player.classes.has('rido-tv-remote'), false);
    assert.equal(timers.size, 0);

    document.activeElement = null;
    remotePress(handlers, 'ArrowDown');
    assert.ok(player.classes.has('rido-tv-remote'));
    document.activeElement = skip;
    assert.ok(remotePress(handlers, 'Enter'));
    assert.equal(skips, 2);
    assert.equal(player.classes.has('rido-tv-remote'), false);
    assert.equal(timers.size, 0);

    remotePress(handlers, 'ArrowUp');
    document.activeElement = skip;
    assert.ok(remotePress(handlers, 'Enter'));
    assert.equal(skips, 3);
    assert.ok(player.classes.has('rido-tv-remote'));
});

test('activating Fullscreen in an already fullscreen player hides the overlay and keeps playback running', () => {
    const { handlers, document, timers } = setup('https://closeload.top');
    const player = element();
    const video = { readyState: 4, paused: false, closest: () => player };
    document.querySelector = selector => selector === 'video' ? video : selector === '.jwplayer' ? player : null;

    remotePress(handlers, 'ArrowUp');
    assert.equal(player.classes.has('rido-tv-remote'), true);
    handlers.get('window:rido-tv-hide-player-controls')();
    assert.equal(player.classes.has('rido-tv-remote'), false);
    assert.equal(video.paused, false);
    assert.equal(timers.size, 0);
});

test('repeated arrows show one accumulated seek before playback jumps and clamp at the media boundaries', () => {
    const { handlers, document, timers } = setup('https://closeload.top');
    const player = element();
    const video = { readyState: 4, duration: 70, currentTime: 42, paused: true, closest: () => player };
    document.querySelector = selector => selector === 'video' ? video : selector === '.jwplayer' ? player : null;
    document.createElement = element;
    const settle = () => [...timers].find(([, delay]) => delay === 300)[0]();

    assert.equal(remotePress(handlers, 'ArrowRight'), true);
    assert.equal(video.currentTime, 42);
    assert.equal(player.children[0].textContent, '00:52 · +10 s');
    assert.equal(remotePress(handlers, 'ArrowRight'), true);
    assert.equal(player.children[0].textContent, '01:02 · +20 s');
    settle();
    assert.equal(video.currentTime, 62);
    assert.equal(remotePress(handlers, 'ArrowLeft'), true);
    settle();
    assert.equal(video.currentTime, 52);
    assert.equal(player.children[0].textContent, '00:52 · −10 s');
    assert.equal(player.children.length, 1);
    assert.equal(timers.size, 2);

    video.currentTime = 2;
    remotePress(handlers, 'ArrowLeft');
    settle();
    assert.equal(video.currentTime, 0);
    video.currentTime = 68;
    remotePress(handlers, 'ArrowRight');
    settle();
    assert.equal(video.currentTime, 70);
    assert.equal(video.paused, true);
    player.classList.add('jw-flag-ads');
    assert.equal(remotePress(handlers, 'ArrowLeft'), false);
    assert.equal(video.currentTime, 70);
});

test('holding an arrow accelerates the preview and releasing or reversing starts at ten seconds', () => {
    const { handlers, document, timers } = setup('https://closeload.top');
    const player = element();
    const positions = [];
    const video = {
        readyState: 4, duration: 500, closest: () => player,
        get currentTime() { return positions.at(-1) ?? 200; },
        set currentTime(value) { positions.push(value); }
    };
    document.querySelector = selector => selector === 'video' ? video : selector === '.jwplayer' ? player : null;
    document.createElement = element;
    const preview = () => player.children[0].textContent;
    const settle = () => [...timers].find(([, delay]) => delay === 300)[0]();

    for (const [elapsed, total] of [[0, 10], [650, 20], [700, 50], [1400, 110], [2400, 230], [2500, 300]]) {
        assert.equal(remotePress(handlers, 'ArrowRight', elapsed > 0, 100 + elapsed), true);
        assert.ok(preview().endsWith('+' + total + ' s'));
    }
    assert.deepEqual(positions, []);
    settle();
    assert.deepEqual(positions, [500]);

    assert.equal(remotePress(handlers, 'ArrowLeft', true, 2650), true);
    assert.ok(preview().endsWith('−10 s'));
    handlers.get('keyup')({ key: 'ArrowLeft', isTrusted: true });
    assert.equal(remotePress(handlers, 'ArrowLeft', false, 5100), true);
    assert.ok(preview().endsWith('−20 s'));
    settle();
    assert.deepEqual(positions, [500, 480]);
});

test('the playhead previews each step and waits for the real rail to catch up after one seek', () => {
    let updateKnob;
    const { handlers, document, timers } = setup('https://closeload.top', {
        MutationObserver: class {
            constructor(callback) { updateKnob = callback; }
            observe() {}
            disconnect() { updateKnob = undefined; }
        }
    });
    const player = element();
    const knob = { style: { left: '50%' } };
    const timeline = { ...element(), querySelector: selector => selector === '.jw-knob' ? knob : null };
    const properties = new Map();
    timeline.style = { setProperty: (name, value) => properties.set(name, value),
        removeProperty: name => properties.delete(name) };
    player.querySelector = selector => selector === '.jw-slider-time' ? timeline : null;
    let position = 50;
    let seeks = 0;
    const video = { readyState: 4, duration: 100, seeking: false, closest: () => player,
        get currentTime() { return position; },
        set currentTime(value) { position = value; seeks++; this.seeking = true; } };
    document.querySelector = selector => selector === 'video' ? video : selector === '.jwplayer' ? player : null;
    document.createElement = element;
    const settle = () => [...timers].find(([, delay]) => delay === 300)[0]();

    assert.ok(remotePress(handlers, 'ArrowRight'));
    assert.equal(properties.get('--rido-seek-preview-position'), '60%');
    assert.equal(video.currentTime, 50);
    assert.ok(remotePress(handlers, 'ArrowLeft'));
    assert.equal(properties.get('--rido-seek-preview-position'), '50%');
    settle();
    assert.equal(seeks, 0);
    assert.equal(timeline.classes.has('rido-tv-seek-preview'), false);

    video.seeking = true;
    assert.ok(remotePress(handlers, 'ArrowRight'));
    settle();
    assert.equal(seeks, 0);
    video.seeking = false;
    handlers.get('seeked')({ target: video });
    assert.equal(video.currentTime, 60);
    assert.equal(seeks, 1);
    video.seeking = false;
    handlers.get('seeked')({ target: video });
    assert.equal(properties.get('--rido-seek-preview-position'), '60%');
    knob.style.left = '60%';
    updateKnob();
    assert.equal(timeline.classes.has('rido-tv-seek-preview'), false);
    assert.equal(properties.size, 0);
});

test('only a slow seek shows the glass loading ring and it clears when playback is ready', () => {
    const { handlers, document, timers } = setup('https://closeload.top');
    const player = element();
    const video = { readyState: 4, duration: 120, currentTime: 30, closest: () => player };
    document.querySelector = selector => selector === 'video' ? video : selector === '.jwplayer' ? player : null;
    document.createElement = element;
    const runTimer = delay => {
        const [callback] = [...timers].find(([, timeout]) => timeout === delay);
        timers.delete(callback);
        callback();
    };

    remotePress(handlers, 'ArrowRight');
    runTimer(300);
    const pill = player.children[0];
    const ringClass = 'rido-tv-seek-feedback--buffering';
    assert.equal(pill.classList.contains(ringClass), false);
    assert.equal(player.classList.contains('rido-tv-seek-buffering'), false);
    assert.ok(![...timers.values()].includes(180));

    remotePress(handlers, 'ArrowLeft');
    video.readyState = 2;
    runTimer(300);
    assert.equal(player.classList.contains('rido-tv-seek-buffering'), true);
    assert.equal(pill.classList.contains(ringClass), false);
    runTimer(180);
    assert.equal(pill.classList.contains(ringClass), true);
    assert.ok(![...timers.values()].includes(1250));
    runTimer(3000);
    assert.equal(player.classList.contains('rido-tv-remote'), true);

    video.readyState = 3;
    handlers.get('canplay')({ target: video });
    assert.equal(pill.classList.contains(ringClass), false);
    assert.equal(player.classList.contains('rido-tv-seek-buffering'), false);
    runTimer(220);
    assert.equal(pill.removed, true);
});

test('the glass seek pill uses a tapered pointer in both players', () => {
    const styles = readFileSync(require.resolve('./src/main/assets/tv-player.css'), 'utf8');
    const pointer = styles.match(/\.rido-tv-seek-feedback::after\s*\{([^}]+)\}/);
    assert.ok(pointer);
    assert.match(pointer[1], /clip-path: path\("M0 0 H24 C17 0 14 3 12 14/);

    const controls = readFileSync(require.resolve('./src/main/res/layout/native_movie_controls.xml'), 'utf8');
    const nativePill = controls.match(/<io\.github\.dohdat\.ridotv\.SeekFeedbackView\b[\s\S]+?<\/io\.github\.dohdat\.ridotv\.SeekFeedbackView>/);
    assert.ok(nativePill);
    assert.match(nativePill[0], /android:background="@drawable\/player_seek_tail"/);
});

test('dismissing seek controls cancels a pending glass ring and restores the default loading state', () => {
    const { handlers, document, timers } = setup('https://closeload.top');
    const player = element();
    const video = { readyState: 2, duration: 120, currentTime: 30, closest: () => player };
    document.querySelector = selector => selector === 'video' ? video : selector === '.jwplayer' ? player : null;
    document.createElement = element;
    remotePress(handlers, 'ArrowRight');
    [...timers].find(([, delay]) => delay === 300)[0]();
    assert.equal(player.classList.contains('rido-tv-seek-buffering'), true);
    handlers.get('window:rido-tv-hide-player-controls')();
    assert.equal(timers.size, 0);
    assert.equal(player.classList.contains('rido-tv-seek-buffering'), false);
    assert.ok(player.children[0].removed);
});

test('Up opens on Play/Pause, moves to the timeline, and then hides the controls', () => {
    const { handlers, document, timers } = setup('https://closeload.top');
    const player = element();
    const video = { readyState: 4, duration: 90, currentTime: 45, paused: false, closest: () => player };
    const row = { querySelectorAll: () => [previous, playback, unavailable, next, settings] };
    const button = {
        focus() { document.activeElement = this; }, scrollIntoView() {},
        blur() { document.activeElement = null; },
        getBoundingClientRect: () => ({ width: 32, height: 32 }),
        closest(selector) {
            if (selector.startsWith('a[href], button')) return this;
            return selector.startsWith('.jw-controlbar') ? row : null;
        },
        matches: selector => selector.startsWith('a[href], button')
    };
    const previous = { ...button };
    const playback = { ...button, matches: selector => selector === '.jw-icon-playback' || button.matches(selector) };
    const unavailable = { ...button, matches: selector => selector.startsWith(':disabled') };
    const next = { ...button };
    const settings = { ...button };
    const timeline = { ...button, closest: selector => selector.includes('.jw-slider-time') ? timeline : null };
    document.querySelector = selector => selector === 'video' ? video :
        selector === '.jwplayer' ? player :
        selector === '.jw-controlbar .jw-icon-playback' ? playback :
        selector === '.jw-controlbar .jw-slider-time' ? timeline : null;
    document.createElement = element;

    remotePress(handlers, 'ArrowDown');
    assert.equal(document.activeElement, playback);
    remotePress(handlers, 'ArrowUp');
    assert.equal(document.activeElement, timeline);
    remotePress(handlers, 'ArrowDown');
    assert.equal(document.activeElement, playback);
    remotePress(handlers, 'ArrowLeft');
    assert.equal(document.activeElement, previous);
    remotePress(handlers, 'ArrowRight');
    assert.equal(document.activeElement, playback);
    remotePress(handlers, 'ArrowRight');
    assert.equal(document.activeElement, next);
    remotePress(handlers, 'ArrowRight');
    assert.equal(document.activeElement, settings);
    remotePress(handlers, 'ArrowRight');
    assert.equal(document.activeElement, settings);
    assert.equal(video.currentTime, 45);
    assert.equal(remotePress(handlers, 'ArrowUp'), true);
    assert.equal(document.activeElement, timeline);
    assert.equal(player.classes.has('rido-tv-remote'), true);
    assert.deepEqual([...timers.values()], [3000]);
    remotePress(handlers, 'ArrowLeft');
    assert.ok([...timers.values()].includes(3000));
    assert.equal(video.currentTime, 45);
    assert.equal(remotePress(handlers, 'ArrowUp'), true);
    assert.equal(video.currentTime, 35);
    assert.equal(video.paused, false);
    assert.equal(document.activeElement, null);
    assert.equal(player.classes.has('rido-tv-remote'), false);
    assert.equal(timers.size, 0);

    assert.equal(remotePress(handlers, 'ArrowUp', true), true);
    assert.equal(player.classes.has('rido-tv-remote'), false);
    assert.equal(remotePress(handlers, 'ArrowUp'), true);
    assert.equal(document.activeElement, playback);
    assert.equal(player.classes.has('rido-tv-remote'), true);
    assert.equal(remotePress(handlers, 'ArrowUp', true), true);
    assert.equal(document.activeElement, playback);
    assert.equal(remotePress(handlers, 'ArrowUp'), true);
    assert.equal(document.activeElement, timeline);
    assert.equal(remotePress(handlers, 'ArrowUp'), true);
    assert.equal(document.activeElement, null);
    assert.equal(player.classes.has('rido-tv-remote'), false);
    assert.equal(remotePress(handlers, 'ArrowDown'), true);
    assert.equal(document.activeElement, playback);
    assert.equal(player.classes.has('rido-tv-remote'), true);
    assert.deepEqual([...timers.values()], [3000]);
});

test('the glass dock navigates from Play/Pause to its other controls and seeks on the timeline', () => {
    const { handlers, document, timers } = setup('https://closeload.top');
    const toolbar = element();
    const player = Object.assign(element(), { matches: () => false });
    const video = { tagName: 'VIDEO', readyState: 4, duration: 120, currentTime: 45, paused: true,
        closest: selector => selector === '.jwplayer' ? player : null };
    const makeControl = (className, left, row, top = 0) => Object.assign(element(), {
        className,
        matches: selector => selector === '.' + className || selector.startsWith('a[href], button'),
        closest(selector) {
            if (selector.startsWith('a[href], button') || selector.includes('.' + this.className)) return this;
            return selector === '.jw-controlbar .jw-button-container' ? row : null;
        },
        getBoundingClientRect: () => ({ left, top, width: 40, height: 40 }),
        focus() { document.activeElement = this; },
        blur() { document.activeElement = null; }
    });
    const row = { querySelectorAll: () => [settings, hidden, captions, previous, playback, next, episodes] };
    const previous = makeControl('tm-rido-toolbar-previous', 24, row);
    const playback = makeControl('jw-icon-playback', 70, row);
    const next = makeControl('tm-rido-toolbar-next', 116, row);
    playback.dispatchEvent = () => { video.paused = !video.paused; };
    const episodes = makeControl('rido-tv-episodes-trigger', 100, row, 42);
    const captions = makeControl('jw-icon-cc', 146, row, 42);
    const settings = makeControl('jw-icon-settings', 192, row, 42);
    const hidden = makeControl('jw-icon-hidden', 545, row);
    hidden.getBoundingClientRect = () => ({ width: 0, height: 0 });
    const timeline = makeControl('jw-slider-time', 24);
    document.createElement = element;
    document.querySelector = selector => ({
        '.jwplayer': player, video, '.jw-controlbar .jw-icon-playback': playback,
        '.jw-controlbar .jw-slider-time': timeline,
        '.jw-controlbar .jw-button-container': row
    })[selector] || null;
    player.querySelector = selector => selector === '.jw-controlbar' ? toolbar : document.querySelector(selector);

    remotePress(handlers, 'Enter');
    assert.equal(document.activeElement, playback);
    handlers.get('keyup')({ key: 'Enter', isTrusted: true });
    assert.equal(remotePress(handlers, 'Enter'), true);
    assert.equal(video.paused, false);
    for (const [key, destination] of [['ArrowLeft', previous], ['ArrowRight', playback], ['ArrowRight', next],
        ['ArrowRight', episodes], ['ArrowRight', captions], ['ArrowRight', settings], ['ArrowLeft', captions],
        ['ArrowLeft', episodes], ['ArrowLeft', next], ['ArrowLeft', playback], ['ArrowUp', timeline]]) {
        assert.equal(remotePress(handlers, key), true);
        assert.equal(document.activeElement, destination);
    }
    remotePress(handlers, 'ArrowLeft');
    [...timers].find(([, delay]) => delay === 300)[0]();
    assert.equal(video.currentTime, 35);
    remotePress(handlers, 'ArrowRight');
    [...timers].find(([, delay]) => delay === 300)[0]();
    assert.equal(video.currentTime, 45);
    assert.equal(document.activeElement, timeline);
    assert.equal(remotePress(handlers, 'ArrowDown'), true);
    assert.equal(document.activeElement, playback);
    assert.deepEqual(player.children, []);
});

test('Up keeps the temporary seek timeline open, and a later seek can still fade out', () => {
    const { handlers, document, timers } = setup('https://closeload.top');
    const player = element();
    const video = { readyState: 4, duration: 90, currentTime: 45, paused: false, closest: () => player };
    const timeline = {
        focus() { document.activeElement = this; }, blur() { document.activeElement = null; },
        matches: selector => selector.startsWith('a[href], button'),
        closest: selector => selector.includes('.jw-slider-time') ? timeline : null,
        getBoundingClientRect: () => ({ width: 600, height: 24 })
    };
    document.querySelector = selector => selector === 'video' ? video : selector === '.jwplayer' ? player :
        selector === '.jw-controlbar .jw-slider-time' ? timeline : null;
    document.createElement = element;

    assert.ok(remotePress(handlers, 'ArrowRight'));
    assert.equal(document.activeElement, timeline);
    const [seekTimeout] = [...timers].find(([, delay]) => delay === 3000);
    assert.ok(remotePress(handlers, 'ArrowUp'));
    assert.equal(document.activeElement, timeline);
    assert.equal(timers.has(seekTimeout), false);
    assert.ok([...timers.values()].includes(3000));
    assert.ok(remotePress(handlers, 'ArrowUp'));
    assert.equal(document.activeElement, null);
    assert.equal(player.classes.has('rido-tv-remote'), false);

    assert.ok(remotePress(handlers, 'ArrowLeft'));
    const [hide] = [...timers].find(([, delay]) => delay === 3000);
    hide();
    assert.equal(player.classes.has('rido-tv-remote'), false);
});

test('closing Settings with Center returns focus to the playback toolbar', () => {
    const { handlers, document } = setup('https://closeload.top');
    let menuOpen = true;
    const bounds = { width: 32, height: 32 };
    const playback = {
        matches: selector => selector.startsWith('a[href], button'),
        closest: () => null,
        getBoundingClientRect: () => bounds,
        focus() { document.activeElement = this; }
    };
    const close = {
        matches: selector => selector === '.jw-settings-close',
        closest() { return this; },
        dispatchEvent() { menuOpen = false; document.activeElement = null; }
    };
    const menu = {
        matches: () => false, closest: () => null, getBoundingClientRect: () => bounds,
        contains: item => item === close
    };
    document.activeElement = close;
    document.querySelector = selector => selector === '.jw-controlbar .jw-icon-playback' ? playback :
        selector === '.jw-settings-menu' && menuOpen ? menu : null;
    assert.equal(remotePress(handlers, 'Enter'), true);
    assert.equal(menuOpen, false);
    assert.equal(document.activeElement, playback);
});

test('settings starts on the selected option, keeps directional navigation in the menu, and returns to the gear', () => {
    const { handlers, document } = setup('https://closeload.top');
    const player = element();
    let opened = false;
    const bounds = { width: 48, height: 40 };
    function button(selectors = [], click) {
        const control = {
            isConnected: true,
            matches: selector => selector.startsWith('a[href]') || selectors.includes(selector),
            closest: selector => selector.startsWith('a[href]') ? control : null,
            getBoundingClientRect: () => bounds,
            focus() { document.activeElement = this; },
            scrollIntoView() {},
            dispatchEvent: click
        };
        return control;
    }
    const gear = button(['.jw-icon-settings, .jw-icon-cc'], () => { opened = true; });
    const selectedTab = button(['[aria-expanded="true"]', '[aria-controls], .jw-settings-back']);
    const close = button(['.jw-settings-close'], () => { opened = false; });
    const firstOption = button();
    const selected = button(['[aria-checked="true"]:not(.rido-tv-stable-volume)']);
    const menu = {
        matches: () => false, closest: () => null, getBoundingClientRect: () => bounds,
        contains: target => [selectedTab, close, firstOption, selected].includes(target),
        querySelectorAll: selector => selector.startsWith('.jw-settings-topbar') ? [selectedTab, close] : [firstOption, selected]
    };
    const toolbar = { contains: target => target === gear };
    document.fullscreenElement = toolbar;
    document.querySelector = selector => selector === '.jw-settings-menu' && opened ? menu : selector === '.jwplayer' ? player : null;
    document.activeElement = gear;

    assert.equal(remotePress(handlers, 'Enter'), true);
    assert.equal(document.activeElement, selected);
    remotePress(handlers, 'ArrowRight');
    assert.equal(document.activeElement, selected);
    remotePress(handlers, 'ArrowUp');
    assert.equal(document.activeElement, firstOption);
    remotePress(handlers, 'ArrowUp');
    assert.equal(document.activeElement, selectedTab);
    remotePress(handlers, 'ArrowRight');
    assert.equal(document.activeElement, close);
    remotePress(handlers, 'Enter');
    assert.equal(document.activeElement, gear);
});

test('fullscreen fallback routes a seek only to the active supported iframe', () => {
    const { handlers, document } = setup();
    const sent = [];
    const frame = {
        src: 'https://closeload.top/example',
        classList: element().classList,
        contentWindow: { postMessage: (message, origin) => sent.push([message.command, message.heldMs, origin]) }
    };
    document.fullscreenElement = { querySelector: () => frame, querySelectorAll: () => [] };
    assert.equal(remotePress(handlers, 'ArrowLeft', false, 100), true);
    assert.equal(remotePress(handlers, 'ArrowLeft', true, 1600), true);
    assert.deepEqual(sent, [['rewind', 0, 'https://closeload.top'], ['rewind', 1500, 'https://closeload.top']]);
    frame.classList.add('tm-rido-preloaded-frame');
    assert.equal(remotePress(handlers, 'ArrowRight'), false);
    frame.classList.remove('tm-rido-preloaded-frame');
    frame.src = 'https://other.example/';
    assert.equal(remotePress(handlers, 'ArrowRight'), false);
    assert.equal(sent.length, 2);
});

function catalogGrid(positions, options) {
    const { handlers, document, frames } = setup(undefined, options);
    const rail = { contains: () => false };
    const main = { querySelector: () => null, querySelectorAll: () => [] };
    const grid = { dataset: { ridoTvRow: 'grid' },
        closest: selector => selector === '.rido-tv-main' ? main : null, querySelectorAll: () => cards };
    const cards = positions.map(([left, top, hidden]) => {
        const card = {
            tagName: 'A',
            isConnected: true,
            matches: selector => selector.startsWith('a[href]'),
            closest: selector => {
                if (selector.startsWith('a[href], button')) return card;
                if (selector.startsWith('[data-rido-tv-row]')) return grid;
                if (selector === '.rido-tv-main') return main;
                if (hidden && selector.startsWith('[hidden]')) return card;
                return null;
            },
            getBoundingClientRect: () => ({ left, top, right: left + 100, bottom: top + 120, width: 100, height: 120 }),
            focus: () => { document.activeElement = card; },
            scrollIntoView(options) { card.scrollBehavior = options.behavior; }
        };
        return card;
    });
    document.querySelector = selector => selector === '.rido-tv-rail' ? rail : null;
    return { cards, document, grid, rail, press: (key, repeat) => remotePress(handlers, key, repeat), frames,
        pageHide: handlers.get('window:pagehide') };
}

test('Right from the rail restores the card that was focused at page load', () => {
    const { cards, document, rail, press } = catalogGrid([[100, 0], [210, 0]]);
    const home = {
        tagName: 'A',
        matches: selector => selector.startsWith('a[href]'),
        closest: selector => selector.startsWith('a[href], button') ? home : null,
        focus() { document.activeElement = this; },
        scrollIntoView() {}
    };
    rail.contains = element => element === home;
    rail.querySelector = () => home;
    document.activeElement = cards[0];
    press('ArrowLeft');
    assert.equal(document.activeElement, home);
    press('ArrowRight');
    assert.equal(document.activeElement, cards[0]);
});

test('the remote can return Home from the Movies loading sidebar without moving into hidden content', () => {
    const { handlers, document } = setup();
    const opened = [];
    const tab = name => ({
        tagName: 'A', matches: () => true, closest: () => null,
        focus() { document.activeElement = this; },
        dispatchEvent() { opened.push(name); }
    });
    const home = tab('home');
    const movies = tab('movies');
    const rail = {
        contains: element => element === home || element === movies,
        querySelector: () => movies,
        querySelectorAll: () => [{ disabled: true }, home, movies]
    };
    document.documentElement = { hasAttribute: name => name === 'data-rido-tv-loading' };
    document.querySelector = selector => selector.includes('data-rido-tv-interactive') ? rail : null;
    document.activeElement = movies;
    assert.equal(remotePress(handlers, 'ArrowRight'), true);
    assert.equal(document.activeElement, movies);
    assert.equal(remotePress(handlers, 'ArrowUp'), true);
    assert.equal(document.activeElement, home);
    assert.equal(remotePress(handlers, 'ArrowUp'), true);
    assert.equal(document.activeElement, home);
    assert.equal(remotePress(handlers, 'Enter'), true);
    assert.deepEqual(opened, ['home']);
    document.documentElement = { hasAttribute: name => name === 'data-rido-tv-tab-opening' };
    document.querySelector = selector => selector === '.rido-tv-rail' ? rail : null;
    document.activeElement = movies;
    assert.equal(remotePress(handlers, 'ArrowUp'), true);
    assert.equal(document.activeElement, home);
    assert.equal(remotePress(handlers, 'Enter'), true);
    assert.deepEqual(opened, ['home', 'home']);
});

test('catalog grid navigation stays in its row horizontally and in its column vertically', () => {
    const { cards, document, press, frames } = catalogGrid([[0, 0], [110, 0], [0, 130], [110, 130]]);
    document.activeElement = cards[1];
    press('ArrowRight');
    assert.equal(document.activeElement, cards[1]);
    press('ArrowDown');
    assert.equal(document.activeElement, cards[3]);
    assert.equal(cards[3].scrollBehavior, undefined);
    frames.values().next().value();
    assert.equal(cards[3].scrollBehavior, 'smooth');
});

test('Up reaches Discover refresh from the first row and Down returns to the posters', () => {
    const { cards, document, grid, press } = catalogGrid([[100, 70], [210, 70], [100, 200]]);
    const clicks = [];
    const section = { querySelector: () => refresh, querySelectorAll: () => cards };
    const gridClosest = grid.closest;
    grid.closest = selector => selector === '.rido-tv-discover' ? section : gridClosest(selector);
    grid.matches = selector => selector === '.rido-tv-discover-grid';
    const refresh = Object.assign(element(), {
        tagName: 'BUTTON',
        matches: selector => selector === '.rido-tv-discover-refresh' || selector.startsWith('a[href], button'),
        closest: selector => {
            if (selector.startsWith('a[href], button')) return refresh;
            if (selector === '.rido-tv-discover') return section;
            return gridClosest(selector);
        },
        getBoundingClientRect: () => ({ left: 210, top: 14, right: 244, bottom: 48, width: 34, height: 34 }),
        focus: () => { document.activeElement = refresh; },
        dispatchEvent: event => clicks.push(event),
        scrollIntoView() {}
    });
    document.activeElement = cards[2];
    assert.equal(press('ArrowUp'), true);
    assert.equal(document.activeElement, cards[0]);
    assert.equal(press('ArrowUp'), true);
    assert.equal(document.activeElement, refresh);
    assert.equal(press('Enter'), true);
    assert.equal(press('Enter', true), true);
    assert.equal(clicks.length, 1);
    assert.equal(press('ArrowDown'), true);
    assert.equal(document.activeElement, cards[0]);
});

test('Down stays in the infinite grid until the next poster row is available', () => {
    const { cards, document, grid, press } = catalogGrid([[0, 0], [110, 0], [0, 130]]);
    const next = cards.pop();
    grid.dataset.ridoTvInfiniteGrid = '';
    document.activeElement = cards[0];
    assert.equal(press('ArrowDown'), true);
    assert.equal(document.activeElement, cards[0]);
    cards.push(next);
    assert.equal(press('ArrowDown'), true);
    assert.equal(document.activeElement, next);
});

test('Up moves to the previous row when the catalog has a Favorite button', () => {
    const button = {
        matches: selector => selector.startsWith('a[href], button'),
        closest: selector => selector.startsWith('a[href], button') ? button : null,
        focus: () => { document.activeElement = button; }
    };
    const { cards, document, press } = catalogGrid([[100, 0], [100, 130]], {
        tvFavoriteCardFor: active => active === button ? cards[1] : undefined
    });
    document.activeElement = cards[1];
    press('ArrowUp');
    assert.equal(document.activeElement, cards[0]);
    document.activeElement = button;
    press('ArrowDown');
    assert.equal(document.activeElement, cards[1]);
    press('ArrowUp', true);
    assert.equal(document.activeElement, cards[0]);
});

test('rapid catalog navigation scrolls once to the most recent focus', () => {
    const { cards, document, press, frames } = catalogGrid([[0, 0], [0, 130], [0, 260]]);
    document.activeElement = cards[0];
    press('ArrowDown');
    assert.equal(document.activeElement, cards[1]);
    press('ArrowDown');
    assert.equal(document.activeElement, cards[2]);
    assert.equal(frames.size, 1);
    frames.values().next().value();
    assert.equal(cards[1].scrollBehavior, undefined);
    assert.equal(cards[2].scrollBehavior, 'smooth');
});

test('leaving a page clears a pending catalog scroll', () => {
    const { cards, document, press, frames, pageHide } = catalogGrid([[0, 0], [0, 130]]);
    document.activeElement = cards[0];
    press('ArrowDown');
    pageHide({ persisted: true });
    assert.equal(frames.size, 0);
    assert.equal(cards[1].scrollBehavior, undefined);
});

test('Down uses the closest visible row and scrolls instantly with reduced motion', () => {
    const { cards, document, press } = catalogGrid(
        [[0, 0], [220, 0], [0, 130], [220, 130, true], [220, 260]], { reducedMotion: true });
    document.activeElement = cards[1];
    press('ArrowDown');
    assert.equal(document.activeElement, cards[2]);
    assert.equal(cards[2].scrollBehavior, 'instant');
});

test('Home moves vertically between saved rows and Right from the last visible favorite reaches Clear All', () => {
    const { cards: [history, firstFavorite, secondFavorite, hiddenFavorite], document, grid, press } =
        catalogGrid([[160, 20], [160, 200], [275, 200], [390, 200, true]], { reducedMotion: true });
    const main = grid.closest('.rido-tv-main');
    const historyClear = { focus() { document.activeElement = this; }, matches: () => true,
        closest: () => null, scrollIntoView() {} };
    const favoritesClear = { ...historyClear, matches: selector => selector === '.tm-clear' || selector === 'a[href], button, input, select, textarea, iframe, [tabindex]',
        getBoundingClientRect: () => ({ width: 100, height: 32 }) };
    function row(cards, top, clear, favorites = false) {
        const shelf = { querySelector: () => clear, querySelectorAll: () => cards };
        function savedShelf(selector) {
            if (selector === ':is(#tm-history, #tm-favorites)') return shelf;
            if (selector.endsWith(' #tm-favorites')) return favorites ? shelf : null;
            if (selector === '.rido-tv-main') return main;
        }
        if (favorites) clear.closest = selector => savedShelf(selector) || (selector.startsWith('a[href], button') ? clear : null);
        const group = { ...grid, dataset: {}, matches: () => false, querySelectorAll: () => cards,
            getBoundingClientRect: () => ({ left: 160, right: 480, top, bottom: top + 120, width: 320, height: 120 }) };
        for (const card of cards) {
            const closest = card.closest, matches = card.matches;
            card.matches = selector => selector === '.tm-card' || matches(selector);
            card.closest = selector => {
                if (savedShelf(selector)) return savedShelf(selector);
                if (selector.startsWith('[data-rido-tv-row]')) return group;
                return closest(selector);
            };
        }
        return group;
    }
    const groups = [row([history], 20, historyClear), row([firstFavorite, secondFavorite, hiddenFavorite], 200, favoritesClear, true)];
    main.querySelectorAll = () => groups;
    document.activeElement = secondFavorite;
    assert.equal(press('ArrowUp'), true);
    assert.equal(document.activeElement, history);
    assert.equal(press('ArrowDown'), true);
    assert.equal(document.activeElement, firstFavorite);
    assert.equal(press('ArrowDown'), true);
    assert.equal(document.activeElement, firstFavorite);
    assert.equal(press('ArrowRight'), true);
    assert.equal(document.activeElement, secondFavorite);
    assert.equal(press('ArrowRight'), true);
    assert.equal(document.activeElement, favoritesClear);
    assert.equal(press('ArrowLeft'), true);
    assert.equal(document.activeElement, secondFavorite);
    assert.equal(press('ArrowUp'), true);
    assert.equal(document.activeElement, history);
    assert.equal(press('ArrowUp'), true);
    assert.equal(document.activeElement, historyClear);
});

function checkSavedShelfActions(id) {
    const { handlers, document } = setup();
    const pressed = [];
    let scrollCalls = 0;
    const main = {};
    const heading = {
        querySelector: selector => selector.startsWith('.tm-clear:not(') ? clear : null,
        querySelectorAll: selector => selector === '.tm-card' ? [card] : []
    };
    function target(css) {
        return {
            isConnected: true,
            matches(selector) {
                if (selector.startsWith('.rido-tv-main[data-rido-tv-page="home"]')) return css === '.tm-clear';
                return selector === css || (css !== '.tm-card' && selector.includes('#' + id)) ||
                    selector.startsWith('a[href], button');
            },
            closest(selector) {
                if (selector === '.rido-tv-main' && css === '.tm-card') return main;
                if (selector === ':is(#tm-history, #tm-favorites)') return heading;
                return selector.startsWith('a[href], button') ? this : null;
            },
            getBoundingClientRect: () => ({ width: 100, height: 32 }),
            focus() { document.activeElement = this; },
            scrollIntoView() { scrollCalls++; },
            dispatchEvent() { pressed.push(css); }
        };
    }
    const card = target('.tm-card');
    const clear = target('.tm-clear');
    const home = target('home');
    const movies = target('movies');
    const rail = {
        querySelector: selector => selector === '[aria-current="page"]' ? home : null,
        querySelectorAll: () => [home, movies],
        contains: element => element === home || element === movies
    };
    const query = document.querySelector.bind(document);
    document.querySelector = selector => selector === '.rido-tv-rail' ? rail : query(selector);
    document.activeElement = card;
    assert.equal(remotePress(handlers, 'ArrowUp'), true);
    assert.equal(document.activeElement, clear);
    const beforeEdge = scrollCalls;
    assert.equal(remotePress(handlers, 'ArrowUp'), true);
    assert.equal(remotePress(handlers, 'ArrowUp', true), true);
    assert.equal(document.activeElement, clear);
    assert.equal(scrollCalls, beforeEdge);
    assert.equal(remotePress(handlers, 'Enter'), true);
    assert.deepEqual(pressed, ['.tm-clear']);
    assert.equal(remotePress(handlers, 'ArrowDown'), true);
    assert.equal(document.activeElement, card);
    assert.equal(remotePress(handlers, 'ArrowUp'), true);
    assert.equal(remotePress(handlers, 'ArrowLeft'), true);
    assert.equal(document.activeElement, home);
    assert.equal(remotePress(handlers, 'ArrowRight'), true);
    assert.equal(document.activeElement, card);
    assert.equal(remotePress(handlers, 'ArrowUp'), true);
    assert.equal(remotePress(handlers, 'ArrowLeft'), true);
    assert.equal(document.activeElement, home);
    assert.equal(remotePress(handlers, 'ArrowDown'), true);
    assert.equal(document.activeElement, movies);
    document.activeElement = clear;
    assert.equal(remotePress(handlers, 'ArrowLeft'), true);
    assert.equal(document.activeElement, home);
}

test('Continue Watching remote focus can activate Clear All and return to Home', () => {
    checkSavedShelfActions('tm-history');
});

test('My Favorites remote focus can activate Clear All and return to Home', () => {
    checkSavedShelfActions('tm-favorites');
});
