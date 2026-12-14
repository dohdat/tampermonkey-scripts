const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const test = require('node:test');
const { runInNewContext } = require('node:vm');

const source = readFileSync(require.resolve('./src/main/assets/tv-catalog-paging.js'), 'utf8');

function fixture({ withObserver = true } = {}) {
    const frames = new Set();
    const lifecycle = new AbortController();
    let onViewportChange;
    let onButtonChange;
    let disconnected = 0;
    let page = 1;
    let requests = 0;

    function element() {
        const handlers = new Map();
        return {
            dataset: {}, style: {}, children: [], hidden: false, isConnected: true,
            append(...children) { this.children.push(...children); },
            emit(type, event) { handlers.get(type)?.(event); },
            addEventListener(type, handler) { handlers.set(type, handler); },
            setAttribute() {},
            remove() { this.isConnected = false; }
        };
    }

    const document = Object.assign(element(), { createElement: element, querySelector: () => null });
    const window = Object.assign(element(), { LoadMoreModule: { getCurrentPage: () => page } });
    const title = visible => ({
        getClientRects: () => visible ? [{}] : [],
        focus() { document.activeElement = this; }
    });
    const cards = [title(true)];
    const grid = Object.assign(element(), { querySelectorAll: () => cards });
    const button = Object.assign(element(), {
        before(footer) { this.footer = footer; },
        click() { requests++; button.disabled = true; }
    });
    const main = { querySelector: selector => selector === '.catalog-grid, #seriesGrid' ? grid : button };
    runInNewContext(source + '\ninstallTvCatalogPaging(main, "a[href]", events);', {
        main, document, window, events: { signal: lifecycle.signal },
        innerHeight: 600, tvActivatedClick: () => false,
        MutationObserver: class {
            constructor(callback) { onButtonChange = callback; }
            observe() {}
            disconnect() { disconnected++; }
        },
        IntersectionObserver: withObserver ? class {
            constructor(callback, options) { onViewportChange = callback; assert.equal(options.rootMargin, '0px 0px 360px 0px'); }
            observe() {}
            disconnect() { disconnected++; }
        } : undefined,
        requestAnimationFrame(run) { frames.add(run); return run; },
        cancelAnimationFrame: run => frames.delete(run)
    });

    const footer = button.footer;
    const [status, retry] = footer.children;
    let top = 1400;
    footer.getBoundingClientRect = () => ({ top, bottom: top + 40 });
    document.activeElement = cards[0];

    function flush() {
        for (const task of [...frames]) {
            frames.delete(task);
            task();
        }
    }

    function scrollTo(position) {
        top = position;
        if (onViewportChange) onViewportChange();
        else window.emit('scroll');
        flush();
    }

    function settle({ appended = true, visible = true, last = false } = {}) {
        if (appended) {
            page++;
            cards.push(title(visible));
        }
        if (last) button.style.display = 'none';
        else button.disabled = false;
        onButtonChange();
        flush();
    }

    return { document, button, grid, footer, status, retry, cards, scrollTo, settle,
        abort: () => { lifecycle.abort(); flush(); }, disconnected: () => disconnected, requests: () => requests };
}

test('approaching the footer loads one batch and keeps focus on the current poster', () => {
    const player = fixture();
    player.scrollTo(1400);
    assert.equal(player.requests(), 0);
    player.scrollTo(850);
    assert.equal(player.requests(), 1);
    assert.equal(player.status.textContent, 'Loading more titles…');
    assert.equal(player.button.dataset.ridoTvAutoPage, '');
    player.scrollTo(800);
    assert.equal(player.requests(), 1);
    player.scrollTo(1450);
    player.settle();
    assert.equal(player.document.activeElement, player.cards[0]);
    assert.equal(player.status.textContent, '');
    assert.equal(player.requests(), 1);
    player.scrollTo(600);
    assert.equal(player.requests(), 2);
    player.settle({ last: true });
    assert.equal(player.footer.hidden, true);
    player.scrollTo(600);
    assert.equal(player.requests(), 2);
});

test('a failed request waits for Retry and does not restart on scroll', () => {
    const player = fixture();
    player.scrollTo(700);
    player.settle({ appended: false });
    assert.equal(player.retry.hidden, false);
    assert.equal(player.retry.textContent, 'Try again');
    player.scrollTo(600);
    assert.equal(player.requests(), 1);
    player.retry.emit('click', { isTrusted: true });
    assert.equal(player.requests(), 2);
    assert.equal(player.retry.hidden, true);
});

test('consecutive fully filtered pages pause automatic requests', () => {
    const player = fixture();
    player.scrollTo(700);
    for (let i = 0; i < 3; i++) player.settle({ visible: false });
    assert.equal(player.requests(), 3);
    assert.equal(player.retry.textContent, 'Keep browsing');
    assert.equal(player.retry.hidden, false);
    assert.equal(player.document.activeElement, player.cards[0]);
});

test('the scroll fallback and cleanup avoid requests after leaving the page', () => {
    const player = fixture({ withObserver: false });
    player.document.hidden = true;
    player.scrollTo(700);
    assert.equal(player.requests(), 0);
    player.document.hidden = false;
    player.scrollTo(700);
    assert.equal(player.requests(), 1);
    player.abort();
    player.scrollTo(700);
    assert.equal(player.requests(), 1);
    assert.equal(player.disconnected(), 1);
    assert.equal(player.footer.isConnected, false);
    assert.equal(player.grid.dataset.ridoTvInfiniteGrid, undefined);
});
