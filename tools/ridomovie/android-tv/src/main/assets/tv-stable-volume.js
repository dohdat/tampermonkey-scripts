function installTvStableVolume(bridge, capability, acceptsRemoteClick, signal) {
    if (!bridge || !capability || typeof window.AudioContext !== 'function') return null;
    const videoSelector = '.jwplayer:not(.jw-flag-ads) .jw-media video';
    const profile = { threshold: -18, ratio: 2.7, knee: 12, attack: 0.008, release: 0.28 };
    const send = bridge.postMessage.bind(bridge);
    const sources = new WeakMap();
    let enabled = true;
    let context;
    let compressor;
    let input;
    let setting;
    let status;

    function supportsVideo(video) {
        // HLS uses a same-origin MediaSource blob. Direct streams keep their regular audio path.
        return Boolean(video?.matches?.(videoSelector) && video.currentSrc.startsWith('blob:' + location.origin + '/'));
    }

    function updateControl() {
        if (!setting) return;
        setting.setAttribute('aria-checked', String(enabled));
        status.textContent = enabled ? 'On' : 'Off';
    }

    function updateCompressor() {
        if (!compressor) return;
        compressor.threshold.setTargetAtTime(enabled ? profile.threshold : 0, context.currentTime, 0.015);
        compressor.ratio.setTargetAtTime(enabled ? profile.ratio : 1, context.currentTime, 0.015);
        compressor.knee.setTargetAtTime(enabled ? profile.knee : 0, context.currentTime, 0.015);
    }

    async function attach(video) {
        if (signal.aborted || !supportsVideo(video) || video.paused || (!enabled && !input)) return;
        try {
            context ??= new window.AudioContext({ latencyHint: 'playback' });
            if (context.state !== 'running') await context.resume();
            if (signal.aborted || context.state !== 'running' || video.paused || !video.isConnected || !supportsVideo(video)) return;
            if (!compressor) {
                compressor = context.createDynamicsCompressor();
                compressor.attack.value = profile.attack;
                compressor.release.value = profile.release;
                compressor.connect(context.destination);
                updateCompressor();
            }
            let source = sources.get(video);
            if (input && source === input) return;
            if (!source) {
                source = context.createMediaElementSource(video);
                sources.set(video, source);
            }
            input?.disconnect();
            source.connect(compressor);
            input = source;
        } catch { /* An unavailable audio graph leaves the native media path in use. */ }
    }

    function apply(next) {
        enabled = next;
        updateControl();
        updateCompressor();
        if (enabled) void attach(document.querySelector(videoSelector));
    }

    function receivePreference(event) {
        if (event.data === 'on' || event.data === 'off') apply(event.data === 'on');
    }

    function onSettingClick(event) {
        if (!setting?.contains(event.target) || (!event.isTrusted && !acceptsRemoteClick(event))) return;
        apply(!enabled);
        try { send(capability + (enabled ? ':on' : ':off')); } catch { /* Keep the local choice. */ }
    }

    function mount(menu) {
        if (!menu || !supportsVideo(document.querySelector(videoSelector)) || setting?.parentElement === menu) return;
        setting?.remove();
        setting = document.createElement('button');
        setting.type = 'button';
        setting.className = 'jw-settings-content-item rido-tv-stable-volume';
        setting.dataset.testSkedpal = 'rido-tv-stable-volume';
        setting.setAttribute('role', 'switch');
        setting.setAttribute('aria-label', 'Stable volume');
        setting.textContent = 'Stable volume';
        status = document.createElement('span');
        status.dataset.testSkedpal = 'rido-tv-stable-volume-state';
        status.setAttribute('aria-hidden', 'true');
        setting.append(status);
        updateControl();
        menu.append(setting);
    }

    function cleanup() {
        bridge.onmessage = null;
        setting?.remove();
        if (context && context.state !== 'closed') context.close().catch(() => {});
    }

    bridge.onmessage = receivePreference;
    document.addEventListener('click', onSettingClick, { capture: true, signal });
    signal.addEventListener('abort', cleanup, { once: true });
    try { send(capability + ':read'); } catch { /* Apply the default locally. */ }
    return { attach, mount };
}
