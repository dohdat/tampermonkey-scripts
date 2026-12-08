const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const test = require('node:test');
const { createContext, runInContext } = require('node:vm');

const script = readFileSync(require.resolve('./cisco-webex-auto-join.user.js'), 'utf8');

function control(label, options = {}) {
    return {
        innerText: label,
        isConnected: true,
        checkVisibility: () => !options.hidden,
        closest: () => null,
        getAttribute: (name) => name === 'aria-label' ? options.ariaLabel : null,
        matches: (selector) => selector.includes(':disabled') && !!options.disabled,
        click: options.click ?? (() => assert.fail(`Unexpected click on ${label}`)),
    };
}

function runWebex() {
    let controls = [];
    let interval;
    let timeout;
    const listeners = new Map();
    const context = createContext({
        document: { querySelectorAll: () => controls },
        window: {
            addEventListener: (event, listener) => listeners.set(event, listener),
            removeEventListener: (event, listener) => {
                if (listeners.get(event) === listener) listeners.delete(event);
            },
        },
        getComputedStyle: () => ({ pointerEvents: 'auto' }),
        setInterval: (callback) => { interval = callback; },
        clearInterval: () => { interval = undefined; },
        setTimeout: (callback) => { timeout = callback; },
        clearTimeout: () => { timeout = undefined; },
    });

    function tick() {
        interval?.();
    }

    return {
        render(...buttons) { controls = buttons; },
        start() { runInContext(script, context); },
        tick,
        expire: () => timeout?.(),
        pageHide: () => listeners.get('pagehide')?.(),
        isWatching: () => Boolean(interval || timeout || listeners.size),
    };
}

test('selects the browser and joins once after Webex confirms both inputs are off', () => {
    const webex = runWebex();
    const clicks = [];
    const browser = control('Join from this browser', { click: () => clicks.push('browser') });
    const mute = control('Mute', { click: () => clicks.push('mute') });
    const stopVideo = control('Stop video', { click: () => clicks.push('stop video') });
    const join = control('Join meeting', { click: () => clicks.push('join') });

    webex.start();
    webex.render(browser, join);
    webex.tick();
    webex.tick();
    assert.deepEqual(clicks, ['browser']);

    webex.render(mute, stopVideo, join);
    webex.tick();
    webex.tick();
    webex.tick();
    assert.deepEqual(clicks, ['browser', 'mute', 'stop video']);

    const unmute = control('', { ariaLabel: 'Unmute microphone (Ctrl+M)' });
    webex.render(unmute, stopVideo, join);
    webex.tick();
    assert.deepEqual(clicks, ['browser', 'mute', 'stop video']);

    webex.render(unmute, control('Start video'), join);
    webex.tick();
    webex.start();
    webex.tick();
    assert.deepEqual(clicks, ['browser', 'mute', 'stop video', 'join']);
    assert.equal(webex.isWatching(), false);
});

test('joins straight from the preview when both inputs are already off', () => {
    const webex = runWebex();
    let joined = false;
    webex.render(control('Unmute'), control('Start video'), control('Join meeting', {
        click: () => { joined = true; },
    }));

    webex.start();

    assert.equal(joined, true);
    assert.equal(webex.isWatching(), false);
});

test('matches the embedded meeting client and its accessible preview controls', () => {
    assert.match(script, /^\/\/ @match\s+https:\/\/web\.webex\.com\/meeting\*$/m);
    assert.doesNotMatch(script, /^\/\/ @noframes\b/m);
    const webex = runWebex();
    let joined = false;
    webex.render(
        control('', { ariaLabel: 'Microphone is currently muted - click to unmute' }),
        control('', { ariaLabel: 'Sending video is currently disabled - click to enable' }),
        control('', { ariaLabel: 'Join meeting Test', click: () => { joined = true; } }),
    );

    webex.start();

    assert.equal(joined, true);
});

test('waits for usable join controls and unambiguous media state', () => {
    const webex = runWebex();
    const unmute = control('Unmute');
    const startVideo = control('Start video');
    const join = control('Join meeting');

    webex.start();
    webex.render(unmute, control('Start video', { hidden: true }), join);
    webex.tick();
    webex.render(control('Unmute', { ariaLabel: 'Mute microphone' }), startVideo, join);
    webex.tick();
    webex.render(unmute, startVideo, control('Join meeting', { disabled: true }));
    webex.tick();
    webex.expire();

    assert.equal(webex.isWatching(), false);
});

test('cleans up when leaving the page', () => {
    const webex = runWebex();
    webex.start();
    assert.equal(webex.isWatching(), true);
    webex.pageHide();
    assert.equal(webex.isWatching(), false);
});
