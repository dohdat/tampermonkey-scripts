const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { setImmediate: flush } = require('node:timers/promises');
const test = require('node:test');
const vm = require('node:vm');

const favoritesSource = readFileSync(require.resolve('./src/main/assets/tv-catalog-favorites.js'), 'utf8');
const sidebarSource = readFileSync(require.resolve('./src/main/assets/tv-catalog-sidebar.js'), 'utf8');
const homeShelvesSource = readFileSync(require.resolve('./src/main/assets/tv-home-shelves.js'), 'utf8');
const snapshotSource = readFileSync(require.resolve('./src/main/assets/tv-catalog-snapshots.js'), 'utf8');
const source = ['tv-catalog-favorites.js', 'tv-catalog-art.js', 'tv-catalog-ratings.js', 'tv-catalog-sidebar.js', 'tv-catalog-paging.js', 'tv-home-shelves.js', 'tv-catalog-snapshots.js', 'tv-catalog-discover.js', 'tv-search-providers.js', 'tv-catalog.js']
    .map(name => readFileSync(require.resolve('./src/main/assets/' + name), 'utf8')).join('\n');

test('bundled Home provides the TV search controls without loading website dependencies', () => {
    const home = readFileSync(require.resolve('./src/main/assets/tv-catalog-shell.html'), 'utf8');
    const main = home.match(/<main\b[^>]*>([\s\S]+?)<\/main>/)?.[1];
    assert.ok(main);
    assert.match(main, /class="menu-search"[\s\S]+?<input\s+id="menuSearchInput"/);
    assert.match(main, /data-action="perform-menu-search"/);
    assert.match(main, /id="menuSearchDropdown"/);
    assert.doesNotMatch(home, /<(?:script|link|iframe)\b/i);
});

test('catalog, overlays and embedded playback use the shared Roboto family', () => {
    const browser = readFileSync(require.resolve('./src/main/java/io/github/dohdat/ridotv/RidoBrowserSession.java'), 'utf8');
    assert.match(browser, /--rido-tv-font: Roboto, sans-serif/);
    assert.match(browser, /TYPOGRAPHY \+ readAsset\(activity, "tv-catalog\.css"\)/);
    assert.match(browser, /TYPOGRAPHY \+ readAsset\(activity, "tv-player\.css"\)/);
    for (const file of ['tv-catalog.css', 'tv-overlays.css', 'tv-player.css']) {
        const style = readFileSync(require.resolve('./src/main/assets/' + file), 'utf8');
        assert.match(style, /var\(--rido-tv-font\)/);
        assert.doesNotMatch(style, /system-ui/);
    }
});

test('the TV search field paints focus on its rounded container instead of the input', () => {
    const styles = readFileSync(require.resolve('./src/main/assets/tv-overlays.css'), 'utf8');
    const group = styles.match(/\.rido-tv-search-dialog \.menu-search-box\s*\{([^}]+)\}/)?.[1];
    const focusedGroup = styles.match(/\.menu-search-box:has\(input:focus\)\s*\{([^}]+)\}/)?.[1];
    const input = styles.match(/\.menu-search-box input\s*\{([^}]+)\}/)?.[1];
    assert.match(group, /border: 0;\s*border-radius: 999px;/);
    assert.match(focusedGroup, /box-shadow: var\(--tv-glass-focus-rim\);/);
    assert.match(input, /appearance: none;[\s\S]*outline: none !important;[\s\S]*box-shadow: none;/);
});

test('focused cards and results share a thin glass rim and brighter captions', () => {
    const styles = readFileSync(require.resolve('./src/main/assets/tv-catalog.css'), 'utf8');
    const ring = [...styles.matchAll(/([^{}]+)::after\s*\{([^}]+)\}/g)]
        .find(([, , properties]) => properties.includes('border: 1px solid var(--tv-card-glass-edge)'));
    assert.ok(ring);
    const [, selector, properties] = ring;
    for (const surface of ['.tm-grid', '.movie-card', '.episode-card', '.rido-tv-feature-card',
        '.channel-card', '.rido-tv-search-result', '.rido-tv-episodes-episode']) {
        assert.ok(selector.includes(surface), surface);
    }
    assert.match(selector, /:is\(:focus, \[data-rido-tv-favorite-target\]\)/);
    assert.match(properties, /border-block-start-color: var\(--tv-card-glass-light\)/);
    assert.match(properties, /background: var\(--tv-card-glass-sheen\)/);
    assert.match(properties, /inset: 0;[\s\S]*pointer-events: none/);
    assert.doesNotMatch(properties, /transform|transition|animation/);
    assert.match(styles, /:is\(\.rido-tv-feature-title, \.tm-info, \.movie-info, \.episode-info\)\s*\{[^}]+--tv-focused-caption-surface: var\(--tv-glass-focus\)/);
    const goldCaption = styles.match(/:has\(> \.rido-tv-imdb-badge\[data-rido-tv-imdb-highlight\]\) > \.rido-tv-feature-title\s*\{([^}]+)\}/)?.[1];
    assert.match(goldCaption, /var\(--tv-focused-caption-surface, var\(--tv-glass-surface\)\)/);
});

test('Discover displays complete portrait artwork in its poster cards', () => {
    const styles = readFileSync(require.resolve('./src/main/assets/tv-catalog.css'), 'utf8');
    const shared = styles.match(/\.rido-tv-feature-card > \.rido-tv-art\s*\{([^}]+)\}/)?.[1];
    const poster = styles.match(/\.rido-tv-discover-card > \.rido-tv-art\s*\{([^}]+)\}/)?.[1];
    const landscape = styles.match(/\.rido-tv-feature-card:not\(\.rido-tv-discover-card\) > \.rido-tv-art\s*\{([^}]+)\}/)?.[1];
    assert.match(shared, /width:\s*100%/);
    assert.doesNotMatch(shared, /aspect-ratio|object-fit/);
    assert.match(poster, /aspect-ratio:\s*2\s*\/\s*3/);
    assert.match(poster, /object-fit:\s*contain/);
    assert.match(landscape, /aspect-ratio:\s*16\s*\/\s*9/);
});

test('the Android Home readiness probe waits for the visible sidebar and its Home link', () => {
    const java = readFileSync(require.resolve('./src/main/java/io/github/dohdat/ridotv/HomeResumeCheck.java'), 'utf8');
    const probe = java.match(/HOME_READY\s*=\s*"""([\s\S]+?)"""/)?.[1];
    assert.ok(probe);
    const loading = new Set();
    const element = () => ({ style: { visibility: 'visible', opacity: '1' },
        bounds: { width: 120, height: 60, left: 0, right: 120 }, getBoundingClientRect() { return this.bounds; } });
    const main = element();
    const sidebar = element();
    const home = element();
    let wantedSidebar;
    let activeHomeLink;
    sidebar.querySelector = selector => selector === '[data-rido-tv-nav="home"][aria-current="page"]' ? activeHomeLink : null;
    const document = {
        documentElement: { hasAttribute: name => loading.has(name) },
        querySelector(selector) {
            if (selector === '.rido-tv-main[data-rido-tv-page="home"][data-rido-tv-ready]') return main;
            if (selector === 'body > .rido-tv-rail') return wantedSidebar;
        }
    };
    const ready = () => vm.runInNewContext(probe, { document, window: { innerWidth: 960 }, getComputedStyle: value => value.style });
    assert.equal(ready(), false);
    wantedSidebar = sidebar;
    assert.equal(ready(), false);
    activeHomeLink = home;
    sidebar.style.opacity = '0';
    assert.equal(ready(), false);
    sidebar.style.opacity = '1';
    home.bounds.width = 0;
    assert.equal(ready(), false);
    home.bounds.width = 120;
    loading.add('data-rido-tv-tab-opening');
    assert.equal(ready(), false);
    loading.clear();
    assert.equal(ready(), true);
});

function catalogHelpers(pathname = '/home-rd1', storage = new Map(), intersectionObserver, disk = new Map(), appVersion, env = {}) {
    const window = { addEventListener() {}, ridoTvDiscoverRatings: env.imdbBridge };
    window.top = window;
    const attributes = new Set();
    const handlers = new Map();
    const documentEvents = new EventTarget();
    const inserted = [];
    const documentElement = {
        dataset: {},
        hasAttribute: name => attributes.has(name),
        setAttribute: name => attributes.add(name),
        removeAttribute: name => attributes.delete(name),
        prepend: element => inserted.push(element),
        append: element => inserted.push(element)
    };
    let helpers;
    vm.runInNewContext(source.replace(/\}\)\(\);\s*$/, 'publish({ ...catalogArt, markCatalogRow, pageRoute, filterCatalog, searchEntries, buildSearchResult, searchKeyValue, mountCatalog, setPageFocus, restoreHomeFocus, updateWatchPageRating, ratings, makeRail, lifecycle, deferHomeFeedArtwork });\n})();'), {
        window, document: { documentElement, get hidden() { return env.hidden ?? true; }, body: env.body,
            get readyState() { return env.readyState ?? 'loading'; },
            get activeElement() { return env.activeElement; }, createElement: env.createElement || fakeElement,
            createElementNS: (_, tag) => fakeElement(tag), querySelector: env.querySelector || (() => null),
            addEventListener(name, handler, options) {
                handlers.set(name, handler);
                documentEvents.addEventListener(name, handler, options);
            }, removeEventListener: (...args) => documentEvents.removeEventListener(...args) }, AbortController, AbortSignal, EventTarget, URL, URLSearchParams,
        HTMLScriptElement: { supports: () => false },
        fetch: env.fetch, DOMParser: env.DOMParser, setTimeout: env.setTimeout || setTimeout, clearTimeout,
        location: new URL(pathname, 'https://ridomovie.to'),
        sessionStorage: { getItem: key => storage.get(key), setItem: (key, value) => storage.set(key, value),
            removeItem: key => storage.delete(key) },
        localStorage: { getItem: key => disk.get(key), setItem: (key, value) => disk.set(key, value),
            removeItem: key => disk.delete(key) },
        MutationObserver: class { observe() {} },
        IntersectionObserver: intersectionObserver,
        performance: { getEntriesByType: () => [] },
        ridoTvCatalogStyles: '.rido-tv-layout { color: white; }',
        ridoTvAppVersion: appVersion,
        publish: module => { helpers = module; }
    });
    return { ...helpers, documentElement, documentEvents, handlers, inserted, window };
}

test('the rail places the decorative launcher mark before the main destinations', () => {
    const { makeRail } = catalogHelpers();
    const entries = [['search', 'Search'], ['home', 'Home'], ['movies', 'Movies'], ['series', 'TV Shows'],
        ['channels', 'Channels']];
    const [mark, ...controls] = makeRail(true).children;
    assert.equal(mark.tag, 'img');
    assert.equal(mark.dataset.testSkedpal, 'rido-tv-rail-mark');
    assert.equal(mark.src, '/rido-tv-assets/tv-launcher-mark-v1.webp');
    assert.equal(mark.alt, '');
    assert.equal(mark.hasAttribute('tabindex'), false);
    assert.equal(mark.dataset.ridoTvNav, undefined);
    assert.equal(controls.length, entries.length);
    const paths = new Set();
    for (const [index, [id, label]] of entries.entries()) {
        const item = controls[index];
        const [icon, title] = item.children;
        assert.equal(item.dataset.ridoTvNav, id);
        assert.equal(item.getAttribute('aria-label'), label);
        assert.equal(item.hasAttribute('aria-current'), id === 'home');
        assert.equal(title.textContent, label);
        assert.equal(icon.tag, 'svg');
        assert.equal(icon.getAttribute('aria-hidden'), 'true');
        assert.equal(icon.getAttribute('viewBox'), '0 0 24 24');
        const drawing = icon.children[0].getAttribute('d');
        assert.match(drawing, /^M/);
        paths.add(drawing);
    }
    assert.equal(paths.size, entries.length);
});

test('an older Favorites link focuses the favorites row and keeps Home selected in the rail', () => {
    const { makeRail, setPageFocus } = catalogHelpers('/home-rd1#tm-favorites');
    let focused;
    const favorite = { focus() { focused = this; }, scrollIntoView() {}, getClientRects: () => [{}] };
    const main = { querySelectorAll: selector => selector === '#tm-favorites .tm-card' ? [favorite] : [] };
    setPageFocus(main);
    assert.equal(focused, favorite);
    assert.equal(makeRail(false).children.find(item => item.hasAttribute('aria-current')).dataset.ridoTvNav, 'home');
});

test('the rail footer displays the native app version without adding a remote focus target', () => {
    const { makeRail } = catalogHelpers('/home-rd1', new Map(), undefined, new Map(), '1.2.3');
    const version = makeRail(true).children.at(-1);
    assert.equal(version.tag, 'span');
    assert.equal(version.dataset.testSkedpal, 'rido-tv-app-version');
    assert.equal(version.textContent, 'v1.2.3');
    assert.equal(version.hasAttribute('tabindex'), false);
});

test('returning to Home recovers lost focus and respects open dialogs', () => {
    let focused;
    let dialog;
    const body = fakeElement('body');
    const env = { hidden: false, body, activeElement: body, querySelector: selector => selector === 'dialog[open]' ? dialog : null };
    const { mountCatalog, restoreHomeFocus } = catalogHelpers('/home-rd1', undefined, undefined, undefined, undefined, env);
    const history = { focus() { focused = this; }, scrollIntoView() {}, getClientRects: () => [{}] };
    const main = { querySelector: () => null, querySelectorAll: selector => selector.includes('.tm-card') ? [history] : [] };
    mountCatalog(main);
    restoreHomeFocus();
    assert.equal(focused, history);

    focused = undefined;
    env.activeElement = { getClientRects: () => [{}] };
    restoreHomeFocus();
    assert.equal(focused, undefined);

    dialog = {};
    env.activeElement = body;
    restoreHomeFocus();
    assert.equal(focused, undefined);
});

function homeStartupFixture(pathname = '/home-rd1') {
    const body = Object.assign(fakeElement('body'), { prepend(...nodes) { this.children.unshift(...nodes); } });
    const main = fakeElement('main');
    const env = {
        hidden: false,
        body,
        activeElement: body,
        querySelector: selector => selector === 'main, .main-container' ? main : null,
        createElement: tag => Object.assign(fakeElement(tag), { addEventListener() {} })
    };
    function makeCard() {
        const card = {
            isConnected: true,
            closest: () => card,
            getClientRects: () => card.isConnected ? [{}] : [],
            focus() { env.activeElement = card; },
            scrollIntoView() {}
        };
        return card;
    }
    const primary = makeCard();
    const remembered = makeCard();
    main.querySelectorAll = selector => selector.includes('.tm-card') ? [primary, remembered] : [];
    const catalog = catalogHelpers(pathname, undefined, undefined, undefined, undefined, env);
    return { ...catalog, body, env, main, primary, remembered };
}

test('a Home visibility change restores the last card and falls back if the card disappeared', () => {
    const { body, documentEvents, env, handlers, lifecycle, primary, remembered } = homeStartupFixture();
    documentEvents.dispatchEvent(new Event('DOMContentLoaded'));
    assert.equal(env.activeElement, primary);

    handlers.get('focusin')({ target: remembered });
    env.activeElement = body;
    env.hidden = true;
    documentEvents.dispatchEvent(new Event('visibilitychange'));
    assert.equal(env.activeElement, body);

    env.hidden = false;
    documentEvents.dispatchEvent(new Event('visibilitychange'));
    assert.equal(env.activeElement, remembered);

    remembered.isConnected = false;
    env.activeElement = body;
    documentEvents.dispatchEvent(new Event('visibilitychange'));
    assert.equal(env.activeElement, primary);

    lifecycle.abort();
    env.activeElement = body;
    documentEvents.dispatchEvent(new Event('visibilitychange'));
    assert.equal(env.activeElement, body);
});

test('Home signals native readiness once after selecting a card and removing its loading mask', () => {
    const { documentElement, documentEvents, env, main, primary, window } = homeStartupFixture();
    const ready = [];
    window.ridoTvCatalogReady = { postMessage(url) {
        ready.push({ url, mounted: Object.hasOwn(main.dataset, 'ridoTvReady'),
            masked: documentElement.hasAttribute('data-rido-tv-loading'), selected: env.activeElement });
    } };

    assert.deepEqual(ready, []);
    documentEvents.dispatchEvent(new Event('DOMContentLoaded'));
    documentEvents.dispatchEvent(new Event('DOMContentLoaded'));
    assert.deepEqual(ready, [{ url: 'https://ridomovie.to/home-rd1', mounted: true, masked: false, selected: primary }]);
});

test('a parsed catalog mounts once before deferred scripts when its title links are present', () => {
    const { body, main, documentEvents, env, window } = homeStartupFixture('/tv-series-rd1');
    const ready = [];
    window.ridoTvCatalogReady = { postMessage: url => ready.push(url) };
    main.querySelector = selector => selector.includes('a[href^="/tv/"]') ? fakeElement('a') : null;

    documentEvents.dispatchEvent(new Event('readystatechange'));
    assert.deepEqual(ready, []);
    env.readyState = 'interactive';
    documentEvents.dispatchEvent(new Event('readystatechange'));
    assert.deepEqual(ready, ['https://ridomovie.to/tv-series-rd1']);
    assert.equal(main.dataset.ridoTvReady, '');
    documentEvents.dispatchEvent(new Event('DOMContentLoaded'));
    assert.equal(ready.length, 1);
    assert.equal(body.children.filter(node => node.dataset.testSkedpal === 'rido-tv-rail').length, 1);
});

test('a catalog without parsed titles waits for DOMContentLoaded to mount', () => {
    const { main, documentEvents, env, window } = homeStartupFixture('/tv-series-rd1');
    const ready = [];
    window.ridoTvCatalogReady = { postMessage: url => ready.push(url) };
    env.readyState = 'interactive';
    documentEvents.dispatchEvent(new Event('readystatechange'));
    assert.equal(main.dataset.ridoTvReady, undefined);
    assert.deepEqual(ready, []);

    documentEvents.dispatchEvent(new Event('DOMContentLoaded'));
    assert.deepEqual(ready, ['https://ridomovie.to/tv-series-rd1']);
});

function sidebarNavigation({ startPath = '/home-rd1' } = {}) {
    const origin = 'https://ridomovie.to';
    const rail = new EventTarget();
    const window = new EventTarget();
    const lifecycle = new AbortController();
    const prefetched = [];
    const timers = new Map();
    const storage = new Map();
    const attributes = new Set();
    const opened = [];
    let now = 0;
    const document = Object.assign(new EventTarget(), {
        hidden: false,
        readyState: 'complete',
        body: {},
        documentElement: {
            toggleAttribute: (name, force) => force ? attributes.add(name) : attributes.delete(name),
            removeAttribute: name => attributes.delete(name)
        },
        getElementById: () => null,
        head: { append: script => prefetched.push(script) },
        createElement: () => ({ dataset: {}, remove() {} })
    });
    const links = new Map();
    function link(path, current = false) {
        const href = origin + path;
        const attributes = new Set();
        const item = {
            href, isConnected: true, closest: () => item,
            getAttribute: name => name === 'aria-current' && current ? 'page' : attributes.has(name) ? '' : null,
            setAttribute: name => attributes.add(name), removeAttribute: name => attributes.delete(name),
            click() { if (emit('click', item)) opened.push(href); }
        };
        links.set(item, href);
        return item;
    }
    const movies = link('/movies-rd1', startPath === '/movies-rd1');
    const shows = link('/tv-series-rd1');
    const home = link('/home-rd1', startPath === '/home-rd1');
    const favorites = link('/home-rd1#tm-favorites');
    const location = new URL(startPath, origin);
    const events = { signal: lifecycle.signal };
    const restore = vm.runInNewContext(snapshotSource + '\n' + sidebarSource + '\ninstallTvSidebarNavigation(rail, links, events); restoreTvSidebarFocus;', {
        rail, links, document, window, events,
        location, URL, HTMLScriptElement: { supports: () => true },
        sessionStorage: { getItem: key => storage.get(key), setItem: (key, value) => storage.set(key, value),
            removeItem: key => storage.delete(key) },
        Date: { now: () => now },
        requestAnimationFrame: run => run(),
        setTimeout(run, delay) { timers.set(run, now + delay); return run; },
        clearTimeout: run => timers.delete(run)
    });
    function emit(type, target, relatedTarget) {
        if (type === 'focusin') document.activeElement = target;
        if (type === 'focusout') document.activeElement = relatedTarget;
        const event = new Event(type, { cancelable: true });
        Object.defineProperties(event, { target: { value: target }, relatedTarget: { value: relatedTarget } });
        return rail.dispatchEvent(event);
    }
    function advance(elapsed) {
        const end = now + elapsed;
        for (const [run, time] of [...timers].sort((a, b) => a[1] - b[1])) {
            if (time > end || !timers.delete(run)) continue;
            now = time;
            run();
        }
        now = end;
    }
    const focused = [];
    rail.querySelector = selector => selector === '[aria-current="page"]' ? {
        isConnected: true, focus: () => focused.push(location.href)
    } : null;
    function restoreAt(href) {
        location.href = href;
        return restore(rail, events);
    }
    return { document, window, lifecycle, movies, shows, home, favorites, emit, advance, prefetched, timers, opened, focused, restoreAt, attributes };
}

test('sidebar focus opens the destination after 750 ms and skips intermediate tabs', () => {
    const { movies, shows, emit, advance, prefetched, timers, opened, attributes } = sidebarNavigation();
    emit('focusin', movies);
    advance(500);
    emit('focusout', movies, shows);
    emit('focusin', shows);
    emit('pointerover', movies);
    emit('pointerout', movies, shows);
    advance(749);
    assert.deepEqual(prefetched, []);
    assert.deepEqual(opened, []);
    assert.equal(attributes.has('data-rido-tv-tab-opening'), false);
    advance(1);
    assert.deepEqual(opened, [shows.href]);
    assert.deepEqual(prefetched, []);
    assert.equal(timers.size, 0);
});

test('OK opens the highlighted tab immediately, cancels the timer, and restores sidebar focus', () => {
    const { movies, shows, emit, advance, opened, focused, restoreAt, attributes } = sidebarNavigation();
    emit('focusin', movies);
    emit('focusin', shows);
    advance(120);
    shows.click();
    shows.click();
    advance(750);
    assert.deepEqual(opened, [shows.href]);
    assert.equal(attributes.has('data-rido-tv-tab-opening'), true);
    assert.equal(restoreAt(shows.href), true);
    assert.deepEqual(focused, [shows.href]);
    assert.equal(restoreAt(shows.href), false);
});

test('highlighting the bundled Home uses the same delay', () => {
    const { home, emit, advance, opened } = sidebarNavigation({ startPath: '/movies-rd1' });
    emit('focusin', home);
    advance(749);
    assert.deepEqual(opened, []);
    advance(1);
    assert.deepEqual(opened, [home.href]);
});

test('leaving the sidebar, losing the window, or changing the target cancels automatic opening', () => {
    const { document, window, lifecycle, movies, shows, emit, advance, timers, opened } = sidebarNavigation();
    emit('focusin', movies);
    emit('focusout', movies);
    assert.equal(timers.size, 0);
    emit('focusin', movies);
    document.hidden = true;
    document.dispatchEvent(new Event('visibilitychange'));
    assert.equal(timers.size, 0);
    document.hidden = false;
    for (const event of ['blur', 'pagehide']) {
        emit('focusin', movies);
        window.dispatchEvent(new Event(event));
        assert.equal(timers.size, 0);
    }
    emit('focusin', shows);
    shows.href = 'https://example.test/tv-series-rd1';
    advance(750);
    emit('focusin', movies);
    lifecycle.abort();
    assert.equal(timers.size, 0);
    advance(750);
    assert.deepEqual(opened, []);
});

test('the outgoing sidebar marks the pending tab and clears the marker on browser back', () => {
    const { window, movies, favorites, emit, attributes } = sidebarNavigation();
    const opening = 'data-rido-tv-tab-opening';
    emit('focusin', movies);
    assert.equal(attributes.has(opening), false);
    favorites.click();
    assert.equal(attributes.has(opening), false);
    movies.click();
    assert.equal(attributes.has(opening), true);
    assert.equal(movies.getAttribute(opening), '');
    window.dispatchEvent(new Event('pageshow'));
    assert.equal(attributes.has(opening), true);
    const restored = new Event('pageshow');
    Object.defineProperty(restored, 'persisted', { value: true });
    window.dispatchEvent(restored);
    assert.equal(attributes.has(opening), false);
    assert.equal(movies.getAttribute(opening), null);

    emit('focusin', favorites);
    emit('focusin', movies);
    assert.equal(attributes.has(opening), false);
});

test('Favorites restores sidebar focus after the fragment loads if the browser cleared focus', () => {
    const { document, window, favorites, focused, restoreAt } = sidebarNavigation();
    favorites.click();
    document.readyState = 'interactive';
    assert.equal(restoreAt(favorites.href), true);
    document.activeElement = document.body;
    window.dispatchEvent(new Event('load'));
    assert.deepEqual(focused, [favorites.href, favorites.href]);

    const moved = sidebarNavigation();
    moved.favorites.click();
    moved.document.readyState = 'interactive';
    assert.equal(moved.restoreAt(moved.favorites.href), true);
    moved.document.activeElement = {};
    moved.window.dispatchEvent(new Event('load'));
    assert.deepEqual(moved.focused, [moved.favorites.href]);
});

test('the sidebar tracks only valid tab activations and stops tracking at teardown', () => {
    const { lifecycle, movies, shows, home, attributes, restoreAt } = sidebarNavigation();
    const opening = 'data-rido-tv-tab-opening';
    home.click();
    assert.equal(attributes.has(opening), false);
    shows.href = 'https://example.test/tv-series-rd1';
    shows.click();
    assert.equal(attributes.has(opening), false);
    assert.equal(restoreAt(shows.href), false);
    lifecycle.abort();
    movies.click();
    assert.equal(attributes.has(opening), false);
    assert.equal(restoreAt(movies.href), false);
});

function fakeElement(tag) {
    const attributes = new Map();
    if (tag === 'img') attributes.set('src', '');
    return {
        tag, dataset: {}, children: [], classList: { add() {} },
        get firstElementChild() { return this.children[0]; },
        get src() { return attributes.get('src'); },
        set src(value) { attributes.set('src', value); },
        getAttribute(name) { return attributes.get(name) ?? null; },
        hasAttribute(name) { return attributes.has(name); },
        setAttribute(name, value) { attributes.set(name, value); },
        removeAttribute(name) { attributes.delete(name); },
        toggleAttribute(name, force) { force ? attributes.set(name, '') : attributes.delete(name); },
        matches(selector) { return selector === 'a[href]' && this.tag === 'a' && !!this.href; },
        closest() { return null; },
        addEventListener() {},
        contains(node) { return this.children.includes(node); },
        focus() {},
        scrollIntoView() {},
        querySelector(selector) {
            if (selector === '[aria-current="page"]') return this.children.find(child => child.getAttribute('aria-current') === 'page');
            if (selector === '[data-rido-tv-nav="search"]') return this.children.find(child => child.dataset.ridoTvNav === 'search');
            return null;
        },
        querySelectorAll(selector) {
            return selector === 'a[data-rido-tv-nav]' ? this.children.filter(child => child.tag === 'a' && child.dataset.ridoTvNav) : [];
        },
        append(...nodes) { this.children.push(...nodes); },
        remove() { this.removed = true; }
    };
}

test('a focused Discover poster gains the Favorites actions when the store becomes ready', async () => {
    const lifecycle = new AbortController();
    const leftPage = new AbortController();
    function target(tag) {
        const handlers = new Map();
        return Object.assign(fakeElement(tag), {
            handlers, style: {}, isConnected: true,
            addEventListener(name, handler) { handlers.set(name, handler); },
            contains: node => Boolean(node && handlers === node.handlers),
            append(...children) {
                for (const child of children) {
                    if (child.parentElement) child.remove();
                    child.parentElement = this;
                    this.children.push(child);
                }
            },
            remove() {
                if (this.parentElement) this.parentElement.children.splice(this.parentElement.children.indexOf(this), 1);
                this.parentElement = null;
                this.removed = true;
            }
        });
    }
    function makeTitle(slug, title, discover = false) {
        const card = target('a');
        card.href = 'https://ridomovie.to/movie/' + slug;
        card.poster = discover ? card : target('div');
        if (!discover) card.append(card.poster);
        card.closest = selector => selector.includes(discover ? 'a.rido-tv-feature-card[href]' : 'a[href]') ? card : null;
        card.querySelector = selector => {
            if (discover && selector === '.rido-tv-discover-name') return { textContent: title };
            if (discover && selector.includes('.rido-tv-feature-title')) return { textContent: title + ' Japan' };
            if (!discover && selector.includes('.movie-title')) return { textContent: title };
            return !discover && selector.includes('.movie-poster') ? card.poster : null;
        };
        return card;
    }
    const card = makeTitle('example', 'Example', true);
    const next = makeTitle('next', 'Next title');
    const header = target('header');
    const previousHeader = target('header');
    const main = Object.assign(target('main'), { contains: node => node === card || node === next });
    const document = Object.assign(target('document'), {
        activeElement: card, createElement: target, createElementNS: (_, tag) => target(tag)
    });
    const changes = [];
    const favorites = new Set();
    let prompt;
    let respond;
    const store = { has: href => favorites.has(href), toggle(href, ...details) {
        changes.push([href, ...details]);
        if (!favorites.delete(href)) favorites.add(href);
        installed.favorites.dispatchEvent(new Event('change'));
    } };
    const storage = new Map();
    const watchedSource = readFileSync(require.resolve('./src/main/assets/tv-watched-titles.js'), 'utf8');
    const installed = vm.runInNewContext(watchedSource + '\n' + favoritesSource + `\ninstallTvCatalogFavorites(main, previousHeader, previousEvents);
        installTvCatalogFavorites(main, header, events, true);
        ({ favorites: tvCatalogFavorites, played: tvWatchedTitles, holdAction: card => tvCatalogFavoriteHoldAction?.(card) });`, {
        main, header, previousHeader, document, EventTarget, Event, URL,
        localStorage: { getItem: key => storage.get(key), setItem: (key, value) => storage.set(key, value) },
        events: { signal: lifecycle.signal }, previousEvents: { signal: leftPage.signal },
        tvConfirmSavedAction(...request) {
            prompt = request;
            return new Promise(resolve => { respond = resolve; });
        }
    });
    assert.equal(header.children.length, 0);
    assert.equal(installed.holdAction(card), undefined);
    leftPage.abort();
    installed.favorites.store = store;
    installed.favorites.dispatchEvent(new Event('ready'));
    installed.favorites.dispatchEvent(new Event('ready'));
    assert.equal(previousHeader.children.length, 0);
    assert.equal(header.children.length, 1);
    const [actions] = header.children;
    const [selection, heart] = actions.children;
    assert.equal(heart.hidden, false);
    assert.equal(selection.textContent, 'Example');
    assert.equal(card.children[0].firstElementChild.textContent, 'Hold OK for options');
    assert.equal(installed.holdAction(card).hint, card.children[0]);
    document.activeElement = target('aside');
    document.handlers.get('focusin')({ target: document.activeElement });
    assert.equal(heart.hidden, true);
    main.handlers.get('pointerover')({ target: card });
    assert.equal(heart.hidden, false);
    assert.equal(selection.textContent, 'Example');
    assert.equal(heart.getAttribute('aria-pressed'), 'false');
    document.activeElement = card;
    document.handlers.get('focusin')({ target: card });
    const [hint] = card.poster.children;
    const [label, ring] = hint.children;
    assert.equal(label.textContent, 'Hold OK for options');
    assert.equal(ring.dataset.testSkedpal, 'rido-tv-hold-ring');
    main.handlers.get('pointerover')({ target: next });
    assert.equal(actions.children[1], heart);
    assert.equal(selection.textContent, 'Next title');
    assert.equal(hint.parentElement, card.poster);
    document.activeElement = next;
    document.handlers.get('focusin')({ target: next });
    assert.deepEqual(card.poster.children, []);
    assert.equal(hint.parentElement, next.poster);
    document.activeElement = heart;
    document.handlers.get('focusin')({ target: heart });
    assert.equal(hint.parentElement, null);
    assert.ok(next.hasAttribute('data-rido-tv-favorite-target'));
    heart.handlers.get('click')({ isTrusted: false });
    assert.equal(prompt, undefined);
    const canceled = heart.handlers.get('click')({ isTrusted: true });
    assert.deepEqual(prompt, ['add', 'favorite', 'Next title']);
    assert.deepEqual(changes, []);
    respond(false);
    await canceled;
    assert.deepEqual(changes, []);
    card.focus = () => {
        document.activeElement = card;
        document.handlers.get('focusin')({ target: card });
    };
    main.handlers.get('pointerover')({ target: card });
    assert.equal(document.activeElement, card);
    assert.equal(selection.textContent, 'Example');
    assert.equal(next.hasAttribute('data-rido-tv-favorite-target'), false);

    const { hint: indicator, onHold: confirm } = installed.holdAction(card);
    assert.equal(indicator, hint);
    assert.equal(indicator.parentElement, card.poster);
    const add = confirm();
    assert.deepEqual(prompt, ['title-actions', 'favorite', 'Example', false]);
    respond('favorite');
    await add;
    assert.deepEqual(changes, [[card.href, 'Example', undefined]]);
    assert.equal(label.textContent, 'Hold OK for options');
    assert.equal(hint.children[1], ring);
    assert.equal(heart.getAttribute('aria-pressed'), 'true');

    const remove = confirm();
    assert.deepEqual(prompt, ['title-actions', 'favorite', 'Example', true]);
    favorites.delete(card.href);
    respond('favorite');
    await remove;
    assert.equal(changes.length, 1);
    assert.equal(favorites.has(card.href), false);

    const markPlayed = confirm();
    respond('played');
    await markPlayed;
    assert.equal(installed.played.has(installed.played.snapshot(), '/movie/example'), true);
    assert.equal(installed.played.has(installed.played.snapshot(), '/tv/example'), false);
    assert.equal(changes.length, 1);

    const alreadyPlayed = confirm();
    assert.deepEqual(prompt, ['add', 'favorite', 'Example']);
    respond(false);
    await alreadyPlayed;

    next.href = 'https://ridomovie.to/tv/next';
    const cancel = installed.holdAction(next).onHold();
    assert.deepEqual(prompt, ['title-actions', 'favorite', 'Next title', false]);
    respond(null);
    await cancel;
    assert.equal(installed.played.has(installed.played.snapshot(), '/tv/next'), false);
    const markSeries = installed.holdAction(next).onHold();
    respond('played');
    await markSeries;
    assert.equal(installed.played.has(installed.played.snapshot(), '/tv/next'), true);

    document.handlers.get('focusin')({ target: target('aside') });
    assert.equal(heart.hidden, true);
    assert.equal(next.hasAttribute('data-rido-tv-favorite-target'), false);
    lifecycle.abort();
    assert.equal(actions.removed, true);
    assert.equal(installed.holdAction(card), undefined);
});

test('Home gives Continue Watching initial focus and Movies opens its grid without Featured', () => {
    const storage = new Map([['rido_tv_featured_movies_v1', 'old artwork']]);
    const { mountCatalog, setPageFocus } = catalogHelpers('/home-rd1', storage);
    const highlights = { dataset: {}, querySelectorAll: () => [
        featuredCard('/movie/clayface', '/uploads/movies/clayface.webp', 'Clayface'),
        featuredCard('/movie/another', '/uploads/movies/another.webp', 'Another')
    ] };
    const focused = [];
    const historyCard = { getClientRects: () => [{}], focus: () => focused.push('history'), scrollIntoView() {} };
    const appended = [];
    const main = {
        querySelector: selector => selector === '.highlights-section' ? highlights : null,
        querySelectorAll: selector => selector === '#tm-history .tm-card, #tm-favorites .tm-card' ? [historyCard] : [],
        prepend: () => assert.fail('Home created a featured banner'),
        append: section => appended.push(section.className)
    };
    mountCatalog(main);
    setPageFocus(main);
    assert.equal(highlights.hidden, true);
    assert.deepEqual(appended, []);
    assert.deepEqual(focused, ['history']);
    assert.equal(storage.has('rido_tv_featured_movies_v1'), false);

    const moviesCatalog = catalogHelpers('/movies-rd1', storage, undefined, new Map(), undefined, {
        fetch: () => assert.fail('Movies requested the Featured feed')
    });
    const movie = { getClientRects: () => [{}], focus: () => focused.push('movie'), scrollIntoView() {} };
    const moviesMain = {
        querySelector: selector => selector === '.highlights-section' ? highlights : null,
        querySelectorAll: selector => selector.includes('.catalog-grid a[href]') ? [movie] : [],
        prepend: () => assert.fail('Movies added a Featured shelf'),
        append: () => assert.fail('Movies added a Featured shelf')
    };
    highlights.hidden = false;
    moviesCatalog.mountCatalog(moviesMain);
    assert.equal(highlights.hidden, true);
    assert.equal(storage.has('rido_tv_featured_movies_v1'), false);
    assert.equal(moviesCatalog.setPageFocus(moviesMain), movie);
    assert.deepEqual(focused, ['history', 'movie']);
});

test('TV Shows removes Latest Episodes and keeps the full-series grid', () => {
    const { mountCatalog } = catalogHelpers('/tv-series-rd1');
    const highlights = { dataset: {}, querySelectorAll: () => [
        featuredCard('/tv/featured', '/uploads/tv/featured.webp', 'Featured')
    ] };
    const episodes = { remove() { this.removed = true; } };
    const series = { matches: () => false, querySelector: () => null, remove: () => assert.fail('Series grid was removed') };
    const appended = [];
    const sections = { '.highlights-section': highlights, ':scope > .episodes-section': episodes };
    mountCatalog({ querySelector: selector => sections[selector] || null,
        querySelectorAll: selector => selector === '.movies-section, .episodes-section, .catalog-grid' ? [series] : [],
        prepend: () => assert.fail('TV Shows created a separate banner'),
        append: section => appended.push(section.className) });
    assert.equal(episodes.removed, true);
    assert.equal(highlights.hidden, true);
    assert.deepEqual(appended, ['rido-tv-featured']);
});

function featuredCard(href, src, title) {
    const nodes = {
        'a[href^="/movie/"], a[href^="/tv/"]': { getAttribute: () => href },
        img: { getAttribute: () => src, alt: title },
        '.highlight-title': { textContent: title },
        '.highlight-rating': { textContent: 'IMDb 7.5' }
    };
    return { querySelector: selector => nodes[selector] };
}

test('the featured shelf reuses artwork without carrying over the site rating', () => {
    const { featuredTitle } = catalogHelpers();
    const title = featuredTitle(featuredCard('/movie/example', '/uploads/movies/example.webp', 'Example'));
    assert.equal(title.title, 'Example');
    assert.equal(title.url.href, 'https://ridomovie.to/movie/example');
    assert.equal(title.art.href, 'https://ridomovie.to/uploads/movies/example.webp');
    assert.equal(title.rating, undefined);
});

test('featured titles reject off-site links and artwork outside the site uploads path', () => {
    const { featuredTitle } = catalogHelpers();
    assert.equal(featuredTitle(featuredCard('https://example.com/movie/x', '/uploads/x.webp', 'X')), null);
    assert.equal(featuredTitle(featuredCard('/movie/x', 'https://ridomovie.to.example.com/uploads/x.webp', 'X')), null);
    assert.equal(featuredTitle(featuredCard('/movie/x', 'javascript:alert(1)', 'X')), null);
    assert.equal(featuredTitle(featuredCard('/movie/x', '/api/player', 'X')), null);
});

test('Home skips hidden feed artwork without storing URLs for Featured', () => {
    const storage = new Map();
    const { deferHomeFeedArtwork } = catalogHelpers('/home-rd1', storage);
    const saved = Object.assign(fakeElement('img'), { src: '/uploads/tv/saved.webp', matches: () => true });
    const hidden = Object.assign(fakeElement('img'), { src: '/uploads/movies/featured.webp', matches: () => true });
    hidden.closest = () => ({});
    deferHomeFeedArtwork([{ addedNodes: [saved, hidden] }]);
    assert.equal(saved.src, '/uploads/tv/saved.webp');
    assert.equal(hidden.hasAttribute('src'), false);
    assert.equal(hidden.hasAttribute('data-rido-tv-home-art'), false);
    assert.equal(storage.has('rido_tv_featured_movies_v1'), false);
});

function controlledArtwork() {
    const decodes = [];
    function createElement(tag) {
        const element = fakeElement(tag);
        if (tag === 'img') element.decode = () => new Promise((resolve, reject) => decodes.push({ src: element.src, resolve, reject }));
        return element;
    }
    return { decodes, createElement };
}

test('catalog artwork keeps the original until a trusted sharper variant decodes', async () => {
    const { createElement, decodes } = controlledArtwork();
    const { higherArtwork, upgradeArtwork } = catalogHelpers('/', undefined, undefined, undefined, undefined, { createElement });
    const original = 'https://ridomovie.to/uploads/tv/series-backdrop-episode.webp';
    const image = Object.assign(fakeElement('img'), { src: original, isConnected: true });
    upgradeArtwork(image);
    assert.equal(image.loading, 'lazy');
    assert.equal(decodes[0].src, 'https://ridomovie.to/uploads/tv/series-backdrop-player-mobile.webp');
    assert.equal(image.src, original);
    decodes.shift().reject(new Error('Image unavailable'));
    await flush();
    assert.equal(image.src, original);
    assert.equal(higherArtwork('/uploads/movies/example-poster-list.webp').improved,
        'https://ridomovie.to/uploads/movies/example-poster-detail.webp');
    const saved = Object.assign(fakeElement('img'), {
        src: 'https://ridomovie.to/uploads/movies/example-poster-list.webp', isConnected: true, fetchPriority: 'high', loading: 'eager'
    });
    upgradeArtwork(saved, true);
    assert.equal(saved.loading, 'eager');
    assert.match(decodes[0].src, /backdrop-player-mobile\.webp$/);
    decodes.shift().reject(new Error('Image unavailable'));
    await flush();
    assert.match(decodes[0].src, /poster-detail\.webp$/);
    assert.match(saved.src, /poster-list\.webp$/);
    decodes.shift().resolve();
    await flush();
    assert.match(saved.src, /poster-detail\.webp$/);
    assert.equal(higherArtwork('https://other.example/uploads/tv/series-backdrop-episode.webp'), null);
    assert.equal(higherArtwork(original + '?signed=1'), null);
});

test('high-resolution artwork waits for a visible card and releases removed cards', async () => {
    const observed = new Set();
    let notify;
    class ArtworkObserver {
        constructor(callback) { notify = entries => callback(entries, this); }
        observe(image) { observed.add(image); }
        unobserve(image) { observed.delete(image); }
        disconnect() { observed.clear(); }
    }
    const { createElement, decodes } = controlledArtwork();
    const { upgradeArtwork, lifecycle } = catalogHelpers('/tv-series-rd1', new Map(), ArtworkObserver,
        undefined, undefined, { createElement });
    const original = 'https://ridomovie.to/uploads/tv/series-backdrop-episode.webp';
    const image = Object.assign(fakeElement('img'), { src: original, isConnected: true });
    upgradeArtwork(image);
    assert.ok(observed.has(image));
    notify([{ target: image, isIntersecting: false }]);
    assert.equal(image.src, original);
    notify([{ target: image, isIntersecting: true }]);
    assert.equal(image.src, original);
    assert.equal(observed.size, 0);
    decodes.shift().resolve();
    await flush();
    assert.equal(image.src, 'https://ridomovie.to/uploads/tv/series-backdrop-player-mobile.webp');

    const removed = Object.assign(fakeElement('img'), { src: original, isConnected: true });
    upgradeArtwork(removed);
    removed.isConnected = false;
    notify([{ target: removed, isIntersecting: false }]);
    assert.equal(removed.src, original);
    assert.equal(observed.size, 0);
    removed.isConnected = true;
    upgradeArtwork(removed);
    assert.ok(observed.has(removed));
    lifecycle.abort();
    assert.equal(observed.size, 0);
    notify([{ target: removed, isIntersecting: true }]);
    assert.equal(removed.src, original);
});

test('a catalog row marks the shared tile container while preserving native cards', () => {
    const { markCatalogRow } = catalogHelpers();
    const anchor = { matches: () => true };
    const second = { matches: () => true };
    const section = { querySelector: () => anchor };
    const row = { children: [anchor, second], dataset: {}, parentElement: section };
    anchor.parentElement = row;
    markCatalogRow(section, 'posters');
    assert.equal(row.dataset.ridoTvRow, 'posters');
    assert.deepEqual(row.children, [anchor, second]);
});

test('CAM quality hides native cards and duplicate saved entries while preserving other qualities', () => {
    const { filterCatalog } = catalogHelpers();
    const movie = titleCard('/movie/first', { quality: 'CAM' });
    const show = titleCard('/tv/series', { quality: ' cam ' });
    const episode = titleCard('/tv/series/season-1/episode-2');
    const featured = titleCard('https://ridomovie.to/movie/first', { kind: 'feature' });
    const hd = titleCard('/movie/camera', { quality: 'HD' });
    const similar = titleCard('/movie/second', { quality: 'HDCAM' });
    const main = { querySelectorAll: selector => selector === '#tm-history, #tm-favorites'
        ? [] : [episode, movie, show, featured, hd, similar] };
    const hidden = node => node.hasAttribute('data-rido-tv-hide-cam');
    filterCatalog(main);
    assert.deepEqual(main.querySelectorAll().map(hidden), [true, true, true, true, false, false]);
    const findMovieNode = movie.querySelector;
    movie.querySelector = selector => selector === '.badge-quality' ? { textContent: 'HD' } : findMovieNode(selector);
    filterCatalog(main, [movie]);
    assert.equal(hidden(movie), false);
    assert.equal(hidden(featured), false);
});

function titleCard(path, { quality, rating, kind, poster, imdbId } = {}) {
    const card = fakeElement(kind === 'episode' || kind === 'feature' ? 'a' : 'article');
    const link = { getAttribute: () => path };
    card.setAttribute('href', path);
    if (imdbId) card.dataset.imdbId = imdbId;
    card.matches = selector => selector === 'a[href]' ? card.tag === 'a'
        : (selector === '.tm-item' && kind === 'saved') || (selector === '.episode-card' && kind === 'episode') ||
            (selector === '.rido-tv-feature-card' && kind === 'feature');
    card.querySelector = selector => {
        if (selector === '.badge-quality') return { textContent: quality };
        if (selector.startsWith('.badge-rating, .highlight-rating')) return { textContent: rating };
        if (selector === '.movie-poster, .episode-thumb, .tm-thumb') return poster;
        if (selector === 'img') return null;
        if (selector === ':scope > .rido-tv-imdb-badge') return card.children.find(child => child.className === 'rido-tv-imdb-badge');
        return link;
    };
    return card;
}

test('catalog, featured and search prefer IMDb and use the same star for Rido scores', () => {
    const disk = new Map([['rido_tv_verified_imdb_ratings_v1', JSON.stringify([['/movie/example', 8.2, Date.now()]])]]);
    const { filterCatalog, buildSearchResult } = catalogHelpers('/movies-rd1', undefined, undefined, disk);
    const poster = fakeElement('div');
    poster.querySelector = () => poster.children[0];
    const movie = titleCard('/movie/example', { rating: '★ 8', poster });
    const featured = titleCard('/movie/example', { rating: 'IMDb 8.0', kind: 'feature' });
    const unratedPoster = fakeElement('div');
    const fallbackPoster = fakeElement('div');
    const fallback = titleCard('/movie/fallback', { rating: 'IMDb 7.5', poster: fallbackPoster });
    const unrated = titleCard('/movie/unrated', { rating: 'IMDb 0', poster: unratedPoster });
    fallbackPoster.querySelector = () => fallbackPoster.children[0];
    const main = { querySelectorAll: () => [movie, featured, fallback, unrated] };
    filterCatalog(main);
    filterCatalog(main);
    const search = buildSearchResult({ href: '/movie/example', label: 'Example' }).children[1];
    for (const container of [poster, featured, search]) {
        const badges = container.children.filter(child => child.className === 'rido-tv-imdb-badge');
        assert.equal(badges.length, 1);
        assert.equal(badges[0].textContent, '★ 8.2');
        assert.equal(badges[0].dataset.testSkedpal, 'rido-tv-imdb-badge');
        assert.equal(badges[0].hasAttribute('data-rido-tv-imdb-highlight'), true);
    }
    assert.equal(fallbackPoster.children.length, 1);
    assert.equal(fallbackPoster.children[0].textContent, '★ 7.5');
    assert.equal(fallbackPoster.children[0].hasAttribute('data-rido-tv-imdb-highlight'), true);
    assert.equal(unratedPoster.children.length, 0);
    const person = buildSearchResult({ href: '/cast/example', label: 'Someone' }).children[1];
    assert.equal(person.children.some(child => child.className === 'rido-tv-imdb-badge'), false);
});

test('saved titles use the exact series Rido score until the verified IMDb score arrives', async () => {
    const disk = new Map([['rido_tv_title_ratings_v2', JSON.stringify([['/tv/tantara-2026', 10, Date.now()]])]]);
    const timers = [];
    const imdbRequests = [];
    let reply;
    const imdbBridge = {
        postMessage(raw) {
            const { id, titles } = JSON.parse(raw);
            imdbRequests.push(titles);
            reply = () => this.onmessage({ data: JSON.stringify({ id, ratings: { tt35685457: 8 } }) });
        }
    };
    const catalog = catalogHelpers('/home-rd1', undefined, undefined, disk, undefined, {
        imdbBridge, hidden: false, setTimeout: handler => timers.push(handler),
        fetch: async path => {
            assert.equal(path, '/api/search?q=tantara&lang=en&limit=8');
            return { ok: true, text: async () => JSON.stringify({ data: [
                { type: 'movie', slug: 'tantara-2026', imdb_id: 'tt1000000', vote_average: 9.6 },
                { type: 'tv', slug: 'tantara-2025', imdb_id: 'tt1000001', vote_average: 9.8 },
                { type: 'tv', slug: 'tantara-2026', imdb_id: 'tt35685457', vote_average: '10.0' }
            ] }) };
        }
    });
    const poster = fakeElement('div');
    poster.querySelector = () => poster.children[0];
    catalog.ratings.showBadge(poster, '/tv/tantara-2026');
    assert.equal(poster.children.length, 0);
    catalog.ratings.verify('/tv/tantara-2026');
    catalog.ratings.verify('/tv/tantara-2026');
    assert.equal(timers.length, 1);
    const verification = timers.shift()();
    await new Promise(setImmediate);
    assert.deepEqual(imdbRequests, [['tt35685457']]);
    catalog.ratings.showBadge(poster, '/tv/tantara-2026');
    assert.equal(poster.children[0].textContent, '★ 10.0');
    reply();
    await verification;
    catalog.ratings.showBadge(poster, '/tv/tantara-2026');
    assert.equal(poster.children[0].textContent, '★ 8.0');
    assert.equal(poster.children[0].hasAttribute('data-rido-tv-imdb-highlight'), true);
    const reopened = catalogHelpers('/home-rd1', undefined, undefined, disk);
    reopened.ratings.showBadge(poster, '/tv/tantara-2026');
    assert.equal(poster.children[0].textContent, '★ 8.0');
    catalog.lifecycle.abort();
});

test('the star badge highlights displayed scores of 7.5 or higher', () => {
    const { ratings } = catalogHelpers();
    const container = fakeElement('div');
    container.querySelector = () => container.children[0];
    for (const [score, label, highlighted] of [[7.6, '7.6', true], [7.5, '7.5', true],
        [7.44, '7.4', false], [7.46, '7.5', true]]) {
        ratings.showScoreBadge(container, score);
        assert.equal(container.children.length, 1);
        assert.equal(container.children[0].textContent, '★ ' + label);
        assert.equal(container.children[0].hasAttribute('data-rido-tv-imdb-highlight'), highlighted);
    }
});

test('the gold poster tint follows the IMDb badge highlight', () => {
    const styles = readFileSync(require.resolve('./src/main/assets/tv-catalog.css'), 'utf8');
    const tint = styles.match(/:has\(> \.rido-tv-imdb-badge\[data-rido-tv-imdb-highlight\]\)::before\s*\{([^}]+)\}/)?.[1];
    assert.match(tint, /linear-gradient\(to top, color-mix\(in srgb, var\(--tv-imdb-gold\) 20%, transparent\), transparent\)/);
    assert.match(tint, /pointer-events:\s*none/);
    assert.match(styles, /:has\(> \.rido-tv-imdb-badge\[data-rido-tv-imdb-highlight\]\) > \.rido-tv-feature-title\s*\{/);
});

test('completed rating lookups update matching titles in one pass', async () => {
    const batches = [];
    const queries = [];
    const disk = new Map([['rido_tv_verified_imdb_ratings_v1', JSON.stringify([['/tv/other', 8, Date.now()]])]]);
    const { mountCatalog } = catalogHelpers('/channels/netflix', undefined, undefined, disk, undefined, {
        hidden: false, setTimeout: callback => batches.push(callback),
        imdbBridge: { postMessage(raw) {
            const { id } = JSON.parse(raw);
            this.onmessage({ data: JSON.stringify({ id, ratings: { tt1000001: 7.5, tt1000002: 5.5 } }) });
        } }
    });
    const poster = fakeElement('div');
    const first = titleCard('/tv/first/season-1/episode-1', { kind: 'episode', poster, imdbId: 'tt1000001' });
    const second = titleCard('/tv/second/season-1/episode-1', { kind: 'episode', imdbId: 'tt1000002' });
    const other = titleCard('/tv/other', { rating: '8.0' });
    const cards = [first, second, other];
    const main = { querySelector: () => null, querySelectorAll(selector) {
        queries.push(selector);
        if (selector.startsWith('[data-rido-tv-rating-key=')) {
            return cards.filter(card => selector.includes('"' + card.getAttribute('data-rido-tv-rating-key') + '"'));
        }
        return selector.startsWith('.movie-card,') ? cards : [];
    } };
    mountCatalog(main);
    assert.equal(first.hasAttribute('data-rido-tv-hide-rating'), false);
    assert.equal(poster.children.length, 0);
    assert.equal(batches.length, 1);
    await batches.shift()();
    queries.length = 0;
    batches[0]();
    assert.deepEqual(queries, ['[data-rido-tv-rating-key="/tv/first"],[data-rido-tv-rating-key="/tv/second"]']);
    assert.equal(first.hasAttribute('data-rido-tv-hide-rating'), false);
    assert.equal(poster.children[0].textContent, '★ 7.5');
    assert.equal(second.hasAttribute('data-rido-tv-hide-rating'), true);
    assert.equal(other.hasAttribute('data-rido-tv-hide-rating'), false);
});

test('the IMDb threshold covers catalog pages, featured titles, episodes and saved titles', () => {
    const now = Date.now();
    const disk = new Map([['rido_tv_verified_imdb_ratings_v1', JSON.stringify([
        ['/movie/weak', 5.9, now], ['/tv/show', 6, now], ['/movie/featured', 7.5, now]
    ])]]);
    const { filterCatalog } = catalogHelpers('/channels/netflix', new Map(), undefined, disk);
    const cards = [
        titleCard('/movie/weak', { rating: '★ 10.0' }),
        titleCard('/tv/show/season-1/episode-2', { kind: 'episode' }),
        titleCard('/movie/unrated'),
        titleCard('https://ridomovie.to/movie/weak', { kind: 'saved' }),
        titleCard('/movie/featured', { kind: 'feature', rating: 'IMDb 4.0' }),
        titleCard('/tv/show', { rating: '★ 4.0' }),
        titleCard('/tv/other-show/season-1/episode-2', { kind: 'episode' })
    ];
    const render = () => {
        filterCatalog({ querySelectorAll: () => cards });
        return cards.map(card => card.hasAttribute('data-rido-tv-hide-rating'));
    };
    assert.deepEqual(render(), [true, false, false, true, false, false, false]);
});

test('Home ignores expired, malformed and future-dated ratings after a restart', () => {
    const now = Date.now();
    const disk = new Map([['rido_tv_verified_imdb_ratings_v1', JSON.stringify([
        ['/tv/valid', 6.2, now - 1000],
        ['/tv/stale', 8.5, now - 25 * 60 * 60 * 1000],
        ['/tv/future', 9, now + 60_000],
        ['/tv/broken', 12, now - 1000],
        ['/movie/low', 5.8, now - 1000]
    ])]]);
    const { ratings } = catalogHelpers('/home-rd1', new Map(), undefined, disk);
    for (const [path, text] of [['/tv/valid', '★ 6.2'], ['/tv/stale'], ['/tv/future'], ['/tv/broken'], ['/movie/low', '★ 5.8']]) {
        const poster = fakeElement('div');
        poster.querySelector = () => null;
        ratings.showBadge(poster, path);
        assert.equal(poster.children[0]?.textContent, text);
    }
});

test('Continue Watching shows saved titles without a current rating and still filters a known low score', () => {
    const now = Date.now();
    const disk = new Map([['rido_tv_verified_imdb_ratings_v1', JSON.stringify([
        ['/tv/expired', 7.5, now - 25 * 60 * 60 * 1000],
        ['/movie/low', 5.5, now]
    ])]]);
    const { filterCatalog } = catalogHelpers('/home-rd1', new Map(), undefined, disk);
    const expired = titleCard('/tv/expired/season-1/episode-2', { kind: 'saved' });
    const link = titleCard('/tv/expired/season-1/episode-2', { kind: 'episode' });
    const low = titleCard('/movie/low', { kind: 'saved' });
    const favorite = titleCard('/tv/unrated', { kind: 'saved' });
    for (const card of [expired, link, low]) card.closest = selector => selector === '#tm-history' ? {} : null;
    const main = { querySelectorAll: selector => selector === '#tm-history, #tm-favorites' ? [] : [expired, link, low, favorite] };
    filterCatalog(main);
    assert.equal(expired.hasAttribute('data-rido-tv-hide-rating'), false);
    assert.equal(link.hasAttribute('data-rido-tv-hide-rating'), false);
    assert.equal(low.hasAttribute('data-rido-tv-hide-rating'), true);
    assert.equal(favorite.hasAttribute('data-rido-tv-hide-rating'), false);
});

test('Home shows placeholders during sync, then reveals the saved row once', () => {
    const documentElement = fakeElement('html');
    const update = vm.runInNewContext(homeShelvesSource + '\nupdateTvHomeShelves;', { document: { documentElement } });
    const shelf = fakeElement('section');
    const card = fakeElement('article');
    let saved = [];
    shelf.querySelectorAll = () => saved;
    shelf.querySelector = selector => shelf.children.find(child => '.' + child.className === selector);
    const main = { querySelectorAll: () => [shelf] };
    function create(tag, type, text) {
        const element = fakeElement(tag);
        element.className = 'rido-tv-' + type;
        element.textContent = text;
        element.remove = () => { shelf.children = shelf.children.filter(child => child !== element); };
        return element;
    }
    const updateShelf = () => update(main, create);
    documentElement.setAttribute('data-rido-tv-home-sync-pending', '');
    updateShelf();
    assert.equal(shelf.getAttribute('aria-busy'), 'true');
    assert.equal(shelf.querySelector('.rido-tv-shelf-placeholder').children.length, 3);

    documentElement.removeAttribute('data-rido-tv-home-sync-pending');
    documentElement.setAttribute('data-rido-tv-home-sync-unavailable', '');
    updateShelf();
    assert.equal(shelf.hasAttribute('aria-busy'), false);
    assert.equal(shelf.hasAttribute('data-rido-tv-shelf-sync-error'), true);
    assert.match(shelf.querySelector('.rido-tv-shelf-unavailable').textContent, /Sync unavailable/);

    documentElement.setAttribute('data-rido-tv-home-sync-pending', '');
    card.setAttribute('data-rido-tv-hide-rating', '');
    saved = [card];
    updateShelf();
    assert.ok(shelf.querySelector('.rido-tv-shelf-placeholder'));
    documentElement.removeAttribute('data-rido-tv-home-sync-pending');
    card.removeAttribute('data-rido-tv-hide-rating');
    updateShelf();
    assert.equal(shelf.hasAttribute('aria-busy'), false);
    assert.equal(shelf.hasAttribute('data-rido-tv-shelf-sync-error'), false);
    assert.equal(shelf.hasAttribute('data-rido-tv-shelf-reveal'), true);
    assert.equal(shelf.children.length, 0);

    card.setAttribute('data-rido-tv-hide-rating', '');
    updateShelf();
    assert.equal(shelf.querySelector('.rido-tv-shelf-unavailable').textContent, 'No titles available.');
    assert.equal(shelf.hasAttribute('aria-busy'), false);
});

test('detail pages show a verified IMDb score and keep unrated titles available', () => {
    const { updateWatchPageRating } = catalogHelpers('/tv/tantara-2026', undefined, undefined, new Map([
        ['rido_tv_verified_imdb_ratings_v1', JSON.stringify([['/tv/tantara-2026', 8, Date.now()]])]
    ]));
    const main = fakeElement('main');
    const title = fakeElement('div');
    title.className = 'rido-tv-watch-header';
    title.querySelector = selector => title.children.find(child => selector.endsWith('.' + child.className));
    main.querySelector = selector => selector === '.rido-tv-watch-header' ? title : null;
    updateWatchPageRating(main, '/tv/unrated');
    assert.equal(main.hasAttribute('data-rido-tv-rating-blocked'), false);
    assert.equal(title.children.length, 0);
    updateWatchPageRating(main, '/tv/tantara-2026');
    assert.equal(main.hasAttribute('data-rido-tv-rating-blocked'), false);
    assert.equal(title.children[0].textContent, '★ 8.0');
    const styles = readFileSync(require.resolve('./src/main/assets/tv-catalog.css'), 'utf8');
    assert.match(styles, /\.rido-tv-main :is\(\.badge-rating, \.highlight-rating, \.imdb-badge, \.imdb-score, \[itemprop="ratingValue"\]\)\s*\{\s*display: none !important;/);
});

test('channel pages apply the minimum to the displayed score using IMDb when verified', () => {
    const disk = new Map([['rido_tv_verified_imdb_ratings_v1', JSON.stringify([
        ['/tv/verified-high', 7.2, Date.now()], ['/movie/verified-low', 5.9, Date.now()]
    ])]]);
    const { filterCatalog } = catalogHelpers('/channels/netflix', undefined, undefined, disk);
    const cards = [
        titleCard('/tv/rido-low', { rating: '★ 5.9' }),
        titleCard('/movie/at-minimum', { rating: '★ 6.0' }),
        titleCard('/movie/rounds-to-minimum', { rating: '5.97' }),
        titleCard('/tv/verified-high', { rating: '★ 5.3' }),
        titleCard('/movie/verified-low', { rating: '★ 8.0' }),
        titleCard('/tv/unrated', { rating: '★ 0.0' })
    ];
    filterCatalog({ querySelectorAll: () => cards });
    assert.deepEqual(cards.map(card => card.hasAttribute('data-rido-tv-hide-rating')),
        [true, false, false, false, true, false]);
});

test('channel Load More uses the Rido score until a verified IMDb score arrives', async () => {
    const timers = [];
    const checks = [];
    const { ratings, window, lifecycle, filterCatalog } = catalogHelpers('/channels/netflix', undefined, undefined, undefined, undefined, {
        hidden: false, setTimeout: handler => timers.push(handler),
        imdbBridge: { postMessage(raw) {
            const { id, titles } = JSON.parse(raw);
            checks.push(titles);
            this.onmessage({ data: JSON.stringify({ id, ratings: { tt1000001: 5.5, tt1000002: 8 } }) });
        } }
    });
    const list = { movies: [
        { type: 'tv', slug: 'sandman', imdb_id: 'tt1000001', vote_average: '7.6' },
        { type: 'movie', slug: 'flood', imdb_id: 'tt1000002', vote_average: '5.4' },
        { type: 'movie', slug: 'rido-only', vote_average: '8.4' },
        { type: 'tv', slug: 'rido-low', vote_average: '5.7' },
        { type: 'tv', slug: 'unsafe', imdb_id: 'tt1000003', url: 'https://other.example/tv/unsafe', vote_average: 9 }
    ] };
    window.LoadMoreModule = {
        getConfig: () => ({ baseUrl: '/channels/netflix', pageSlug: 'page', contentType: 'movie' }),
        getCurrentPage: () => 1
    };
    let requests = 0;
    window.fetch = async () => { requests++; return { ok: true, json: async () => list }; };
    ratings.observeLoadMore();
    const options = { headers: { 'X-Requested-With': 'XMLHttpRequest' } };
    const unrelated = await window.fetch('/api/search', options);
    await unrelated.json();
    assert.equal(timers.length, 0);
    const response = await window.fetch('/channels/netflix/page-2', options);
    assert.equal(await response.json(), list);
    assert.equal(requests, 2);
    assert.equal(ratings.belowMinimum('/tv/sandman'), false);
    const cards = ['/tv/sandman', '/movie/flood', '/movie/rido-only', '/tv/rido-low', '/tv/unsafe'].map(path => titleCard(path));
    const main = { querySelectorAll: () => cards };
    const hidden = () => cards.map(card => card.hasAttribute('data-rido-tv-hide-rating'));
    filterCatalog(main);
    assert.deepEqual(hidden(), [false, true, false, true, false]);
    while (timers.length) await timers.shift()();
    assert.deepEqual(checks, [['tt1000001', 'tt1000002']]);
    assert.equal(ratings.belowMinimum('/tv/sandman'), true);
    assert.equal(ratings.belowMinimum('/movie/flood'), false);
    filterCatalog(main);
    assert.deepEqual(hidden(), [true, false, false, true, false]);
    const poster = fakeElement('div');
    poster.querySelector = () => poster.children[0];
    ratings.showBadge(poster, '/movie/flood');
    assert.equal(poster.children[0].textContent, '★ 8.0');
    ratings.showBadge(poster, '/movie/rido-only');
    assert.equal(poster.children[0].textContent, '★ 8.4');
    lifecycle.abort();
});

test('Search filters CAM and verified low IMDb scores while keeping unrated titles and people', () => {
    const { searchEntries } = catalogHelpers('/home-rd1', undefined, undefined, new Map([
        ['rido_tv_verified_imdb_ratings_v1', JSON.stringify([['/tv/low-rating', 5.9, Date.now()]])]
    ]));
    const camTitles = new Set(['/movie/known-cam']);
    const data = {
        data: [
            { type: 'movie', slug: 'cam-film', title: 'Film', quality: 'CAM', vote_average: 8 },
            { type: 'tv', slug: 'cam-show', title: 'Series', quality: ' cam ', vote_average: 8 },
            { type: 'movie', slug: 'camera', title: 'Camera', quality: 'HD', release_date: '2025-01-01', vote_average: '7.2' },
            { type: 'tv', slug: 'series', title: 'A show', vote_average: '6.0' },
            { type: 'movie', slug: 'known-cam', title: 'A saved result', vote_average: 8 },
            { type: 'tv', slug: 'low-rating', title: 'Another show', vote_average: 9.9 },
            { type: 'tv', slug: 'unverified-rating', title: 'Unverified Rido score', vote_average: 5.9 },
            { type: 'movie', slug: 'unrated', title: 'Unknown' },
            { type: 'movie', slug: '../unexpected', title: 'Invalid' },
            null
        ],
        cast: [{ slug: 'cam-person', name: 'Cam' }]
    };
    const result = searchEntries(data, camTitles);
    assert.equal(result.changed, true);
    assert.deepEqual(Array.from(result.entries, entry => entry.href),
        ['/movie/camera', '/tv/series', '/tv/unverified-rating', '/movie/unrated', '/cast/cam-person']);
    assert.equal(result.entries[0].meta, 'Movie · 2025');
    assert.deepEqual([...camTitles], ['/movie/known-cam', '/movie/cam-film', '/tv/cam-show']);
});

test('the remote search keyboard types, deletes, clears, and caps a query', () => {
    const { searchKeyValue } = catalogHelpers();
    assert.equal(searchKeyValue('star', ' '), 'star ');
    assert.equal(searchKeyValue('star ', 'w'), 'star w');
    assert.equal(searchKeyValue('star w', 'delete'), 'star ');
    assert.equal(searchKeyValue('star wars', 'clear'), '');
    assert.equal(searchKeyValue('a'.repeat(120), 'z').length, 120);
});

test('search results mark movies and series for direct playback and leave people as browse links', () => {
    const { buildSearchResult } = catalogHelpers();
    const link = href => buildSearchResult({ href, label: 'Result' });
    assert.equal(link('/movie/example').dataset.ridoTvPlay, '');
    assert.equal(link('/tv/example').dataset.ridoTvPlay, '');
    assert.equal(link('/cast/example').dataset.ridoTvPlay, undefined);
    assert.equal(link('https://other.example/movie/example').dataset.ridoTvPlay, undefined);
});

test('the TV stylesheet covers the document before DOMContentLoaded and releases an empty page', () => {
    const { documentElement, handlers, inserted } = catalogHelpers();
    assert.equal(documentElement.hasAttribute('data-rido-tv-loading'), true);
    assert.equal(inserted[0].tag, 'style');
    assert.equal(inserted[0].dataset.testSkedpal, 'rido-tv-theme');
    handlers.get('DOMContentLoaded')();
    assert.equal(documentElement.hasAttribute('data-rido-tv-loading'), false);
});

test('the loading document exposes Home when Movies or TV Shows is still loading', () => {
    const href = 'https://ridomovie.to/tv-series-rd1';
    const storage = new Map([['rido_tv_sidebar_focus', JSON.stringify({ href, time: Date.now() })]]);
    const { handlers, inserted } = catalogHelpers('/tv-series-rd1', storage);
    const shell = inserted.find(element => element.dataset.testSkedpal === 'rido-tv-loading-rail');
    const [rail] = shell.children;
    const selected = rail.children.find(link => link.getAttribute('aria-current') === 'page');
    assert.equal(selected.dataset.ridoTvNav, 'series');
    assert.equal(shell.getAttribute('aria-hidden'), null);
    assert.equal(shell.inert, undefined);
    assert.equal(shell.dataset.ridoTvInteractive, '');
    assert.ok(rail.children.some(link => link.dataset.ridoTvNav === 'home'));
    assert.equal(rail.querySelector('[data-rido-tv-nav="search"]').disabled, true);
    assert.equal(shell.dataset.ridoTvShowFocus, '');
    assert.ok(storage.has('rido_tv_sidebar_focus'));
    handlers.get('DOMContentLoaded')();
    assert.equal(shell.removed, true);
    assert.equal(catalogHelpers('/movie/example').inserted.length, 1);
});

test('the Movies sidebar keeps the loading focus when the catalog is ready', () => {
    const { inserted, body, env, documentEvents } = homeStartupFixture('/movies-rd1');
    const shell = inserted.find(element => element.dataset.testSkedpal === 'rido-tv-loading-rail');
    const [loading] = shell.children;
    const home = loading.children.find(link => link.dataset.ridoTvNav === 'home');
    home.focus = () => { env.activeElement = home; };
    env.activeElement = home;
    const prepend = body.prepend.bind(body);
    body.prepend = node => {
        prepend(node);
        if (node === loading) env.activeElement = body;
    };
    documentEvents.dispatchEvent(new Event('DOMContentLoaded'));
    assert.equal(body.children.find(node => node.dataset.testSkedpal === 'rido-tv-rail'), loading);
    assert.equal(env.activeElement, home);
    assert.equal(shell.removed, true);
});

test('mounting one catalog leaves the focus intent for a newer navigation available', () => {
    const { home, shows, restoreAt } = sidebarNavigation();
    shows.click();
    assert.equal(restoreAt(home.href), false);
    assert.equal(restoreAt(shows.href), true);
});

test('genre and year routes retain their Movies or TV Shows navigation context', () => {
    const { pageRoute } = catalogHelpers();
    assert.equal(pageRoute('/genre/action/tv'), 'series');
    assert.equal(pageRoute('/genre/action'), 'movies');
    assert.equal(pageRoute('/year/2026/movies'), 'movies');
    assert.equal(pageRoute('/tv/show/season-1/episode-2'), 'detail');
    assert.equal(pageRoute('/discover'), 'browse');
});

test('the Channels route marks streaming service tiles for directional navigation', () => {
    const { markCatalogRow, pageRoute } = catalogHelpers('/channels');
    let wanted;
    const anchor = { matches: selector => selector.includes('a.channel-card') };
    const second = { matches: anchor.matches };
    const grid = { dataset: {}, children: [anchor, second], querySelector: selector => { wanted = selector; return anchor; } };
    anchor.parentElement = grid;
    assert.equal(pageRoute('/channels'), 'channels');
    assert.equal(pageRoute('/channels/netflix/page-2'), 'channels');
    markCatalogRow(grid, 'grid');
    assert.match(wanted, /a\.channel-card/);
    assert.equal(grid.dataset.ridoTvRow, 'grid');
});
