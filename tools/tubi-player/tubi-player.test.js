const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const test = require('node:test');
const { runInNewContext } = require('node:vm');

const source = readFileSync(require.resolve('./tubi-player.user.js'), 'utf8');
let helpers;
runInNewContext(source.replace(/\}\)\(\);\s*$/, 'publish({ artworkUrl, loadingMode, seekPosition, canUseSkip });\n})();'), {
    window: { addEventListener() {} },
    document: { addEventListener() {} },
    AbortController, URL,
    getComputedStyle: button => ({ visibility: button.visibility }),
    publish: functions => { helpers = functions; }
});

function media(values) {
    return { paused: true, ended: false, error: null, seeking: false, networkState: 1, readyState: 0, ...values };
}

test('startup, buffering and seeking use their own states and pause or errors clear the loader', () => {
    const { loadingMode } = helpers;
    assert.equal(loadingMode(media(), false, false), '');
    assert.equal(loadingMode(media({ networkState: 2 }), false, false), 'startup');
    assert.equal(loadingMode(media({ paused: false, readyState: 2 }), true, true), 'buffer');
    assert.equal(loadingMode(media({ seeking: true, readyState: 4 }), true, false), 'seek');
    assert.equal(loadingMode(media({ paused: true, readyState: 2 }), true, true), '');
    assert.equal(loadingMode(media({ error: {}, seeking: true }), true, true), '');
    assert.equal(loadingMode(media({ paused: false, readyState: 4 }), true, true), '');
});

test('fine seeking stays in the current playable range and cannot jump an unavailable gap', () => {
    const { seekPosition } = helpers;
    const bounds = [[0, 100], [125, 160]];
    const ranges = { length: bounds.length, start: i => bounds[i][0], end: i => bounds[i][1] };
    assert.equal(seekPosition(ranges, 37, 10), 47);
    assert.equal(seekPosition(ranges, 5, -10), 0);
    assert.equal(seekPosition(ranges, 96, 10), 100);
    assert.equal(seekPosition(ranges, 129, -10), 125);
    assert.equal(seekPosition(ranges, 113, 10), null);
    assert.equal(seekPosition({ length: 0 }, 5, 10), null);
});

test('remote seeking uses enabled native controls even when their button slots are hidden', () => {
    const { canUseSkip } = helpers;
    const button = { isConnected: true, getClientRects: () => [], matches: () => false, visibility: 'visible' };
    assert.equal(canUseSkip(button), true);
    assert.equal(canUseSkip({ ...button, matches: () => true }), false);
    assert.equal(canUseSkip({ ...button, visibility: 'hidden' }), false);
    assert.equal(canUseSkip(null), false);
});

test('startup artwork is limited to Tubi HTTPS hosts', () => {
    const { artworkUrl } = helpers;
    assert.equal(artworkUrl('https://canvas-lb.tubitv.com/art.jpg'), 'https://canvas-lb.tubitv.com/art.jpg');
    assert.equal(artworkUrl('https://tubitv.com.example.com/art.jpg'), '');
    assert.equal(artworkUrl('http://tubitv.com/art.jpg'), '');
    assert.equal(artworkUrl('javascript:alert(1)'), '');
});
