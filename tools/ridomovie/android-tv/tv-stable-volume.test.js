const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { runInNewContext } = require('node:vm');
const test = require('node:test');

const source = readFileSync(require.resolve('./src/main/assets/tv-stable-volume.js'), 'utf8');
const origin = 'https://closeload.top';

function fixture() {
    const sent = [];
    const params = new Map();
    const connections = [];
    const mediaSources = [];
    const compressor = Object.fromEntries(['threshold', 'ratio', 'knee', 'attack', 'release'].map(name =>
        [name, { setTargetAtTime(value) { params.set(name, value); } }]));
    compressor.connect = target => connections.push(target);
    let unlock;
    let closed = false;
    class AudioContext {
        state = 'suspended';
        destination = {};
        currentTime = 0;
        resume() {
            return new Promise(resolve => { unlock = () => { this.state = 'running'; resolve(); }; });
        }
        close() { closed = true; return Promise.resolve(); }
        createDynamicsCompressor() { return compressor; }
        createMediaElementSource(video) {
            mediaSources.push(video);
            return { connect: target => connections.push(target), disconnect() {} };
        }
    }
    function element() {
        return {
            dataset: {}, attributes: {}, children: [],
            setAttribute(name, value) { this.attributes[name] = value; },
            append(node) { this.children.push(node); node.parentElement = this; },
            contains(node) { return node === this || this.children.includes(node); },
            remove() { this.parentElement.children = this.parentElement.children.filter(node => node !== this); }
        };
    }
    const video = { currentSrc: `blob:${origin}/video`, paused: false, isConnected: true, matches: () => true };
    const handlers = new Map();
    const document = {
        querySelector: () => video, createElement: element,
        addEventListener(type, handler, { signal }) {
            handlers.set(type, handler);
            signal.addEventListener('abort', () => handlers.delete(type), { once: true });
        }
    };
    const bridge = { postMessage: message => sent.push(message) };
    const lifetime = new AbortController();
    const setup = runInNewContext(`${source}\ninstallTvStableVolume`, { window: { AudioContext }, document, location: { origin } });
    const volume = setup(bridge, 'token', event => event.remote, lifetime.signal);
    return { volume, bridge, params, mediaSources, sent, connections, handlers, video, lifetime, menu: element(),
        unlock: () => unlock(), isClosed: () => closed };
}

test('TV stable volume starts enabled, can be toggled by the remote, and releases its audio graph', async () => {
    const { volume, bridge, params, mediaSources, sent, connections, handlers, video, menu, unlock, lifetime, isClosed } = fixture();
    volume.mount(menu);
    const [button] = menu.children;
    assert.equal(button.attributes['aria-checked'], 'true');
    assert.deepEqual(sent, ['token:read']);
    const attaching = volume.attach(video);
    assert.equal(mediaSources.length, 0);
    unlock();
    await attaching;
    assert.equal(mediaSources.length, 1);
    assert.equal(connections.length, 2);
    assert.ok(params.get('threshold') < 0 && params.get('ratio') > 1);
    handlers.get('click')({ target: button, isTrusted: false });
    assert.equal(sent.length, 1);
    handlers.get('click')({ target: button, remote: true });
    assert.equal(button.attributes['aria-checked'], 'false');
    assert.equal(params.get('ratio'), 1);
    assert.equal(sent.at(-1), 'token:off');
    lifetime.abort();
    assert.equal(handlers.size, 0);
    assert.equal(bridge.onmessage, null);
    assert.equal(menu.children.length, 0);
    assert.ok(isClosed());
});

test('TV stable volume respects the saved off preference and preserves audio on direct streams', async () => {
    const { volume, bridge, video, menu, mediaSources } = fixture();
    bridge.onmessage({ data: 'off' });
    await volume.attach(video);
    assert.equal(mediaSources.length, 0);
    video.currentSrc = 'https://cdn.example/video.mp4';
    bridge.onmessage({ data: 'on' });
    await volume.attach(video);
    volume.mount(menu);
    assert.equal(mediaSources.length, 0);
    assert.equal(menu.children.length, 0);
});
