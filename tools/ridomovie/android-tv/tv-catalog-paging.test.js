const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const test = require('node:test');
const { runInNewContext } = require('node:vm');

const source = readFileSync(require.resolve('./src/main/assets/tv-catalog-paging.js'), 'utf8');

function pagingFixture() {
    const frames = new Set();
    const lifecycle = new AbortController();
    let onButtonChange;
    function target() {
        const handlers = new Map();
        return { emit: (name, event) => handlers.get(name)?.(event),
            addEventListener: (name, handler) => handlers.set(name, handler) };
    }
    const body = {};
    const document = Object.assign(target(), { body });
    const window = target();
    function link(href, visible = true) {
        return { href, getClientRects: () => visible ? [{}] : [],
            focus() { document.activeElement = this; },
            scrollIntoView(options) { this.scroll = options.behavior; } };
    }
    const button = Object.assign(target(), link(''), { disabled: false, isConnected: true });
    const oldTitle = link('/movie/old');
    const cards = [oldTitle];
    const grid = { querySelectorAll: () => cards };
    const main = { querySelector: selector => selector === '.catalog-grid, #seriesGrid' ? grid : button };
    const paging = runInNewContext(source + '\ninstallTvCatalogPaging(main, "a[href]", events);', {
        main, document, window, events: { signal: lifecycle.signal },
        matchMedia: () => ({ matches: false }), tvActivatedClick: () => false,
        MutationObserver: class { constructor(callback) { onButtonChange = callback; } observe() {} disconnect() {} },
        requestAnimationFrame(run) { frames.add(run); return run; },
        cancelAnimationFrame: run => frames.delete(run)
    });
    function loadMore() {
        button.focus();
        button.emit('click', { isTrusted: true });
        button.disabled = true;
        document.activeElement = body;
    }
    function press(key) {
        let intercepted = false;
        window.emit('keydown', { key, isTrusted: true, preventDefault() { intercepted = true; }, stopImmediatePropagation() {} });
        return intercepted;
    }
    function finishRequest() {
        button.disabled = false;
        onButtonChange();
        for (const frame of frames) {
            frames.delete(frame);
            frame();
        }
    }
    return { document, button, oldTitle, cards, link, paging, loadMore, press, finishRequest };
}

test('Down waits for the appended page when the site disables Load More, then focuses the first visible new title', () => {
    const { document, cards, link, paging, loadMore, press, finishRequest } = pagingFixture();
    loadMore();
    assert.equal(document.activeElement, document.body);
    assert.equal(press('ArrowDown'), true);
    cards.push(link('/movie/old'), link('/movie/filtered', false), link('/movie/new'), link('/movie/next'));
    paging.onTitlesChanged();
    assert.equal(document.activeElement.href, '/movie/new');
    assert.equal(document.activeElement.scroll, 'smooth');
    finishRequest();
    assert.equal(press('ArrowDown'), false);
});

test('Load More keeps focus available after an empty page and respects leaving the grid', () => {
    const { document, button, oldTitle, cards, link, paging, loadMore, press, finishRequest } = pagingFixture();
    loadMore();
    cards.push(link('/movie/filtered', false));
    paging.onTitlesChanged();
    finishRequest();
    assert.equal(document.activeElement, button);
    assert.equal(press('ArrowUp'), true);
    assert.equal(document.activeElement, oldTitle);

    loadMore();
    const rail = {};
    document.activeElement = rail;
    document.emit('focusin', { target: rail });
    cards.push(link('/movie/new'));
    paging.onTitlesChanged();
    finishRequest();
    assert.equal(document.activeElement, rail);
    assert.equal(press('ArrowDown'), false);
});
