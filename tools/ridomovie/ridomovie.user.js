// ==UserScript==
 // @name         RidoMovie Continue Watching + Favorites
 // @namespace    https://ridomovie.to/
 // @version      5.95
 // @description  Compact watch history and favorites for movies and TV.
 // @match        https://ridomovie.to/*
 // @match        https://www.ridomovie.to/*
 // @match        https://closeload.top/*
 // @match        https://ridorapid.closeload.top/*
 // @match        https://cno.to/*
 // @run-at       document-start
 // @grant        unsafeWindow
 // @grant        GM_xmlhttpRequest
 // @grant        GM_getValue
 // @grant        GM_setValue
 // @grant        GM_registerMenuCommand
 // @connect      api.introdb.app
 // @connect      api.theintrodb.org
 // @connect      workers.dev
 // @updateURL    https://raw.githubusercontent.com/dohdat/tampermonkey-scripts/main/tools/ridomovie/ridomovie.user.js
 // @downloadURL  https://raw.githubusercontent.com/dohdat/tampermonkey-scripts/main/tools/ridomovie/ridomovie.user.js
 // ==/UserScript==

 (function prepareRidoMovie(start) {
     'use strict';
     const instance = Symbol.for('tm-rido-continue-watching');
     if (window[instance]) return;
     window[instance] = true;

     const lifecycle = new AbortController();
     const EPISODE_PRELOAD_PARAM = 'tm_rido_preload';
     const TV_RESUME_FRAME_PREFIX = 'rido-tv-start-';
     let rootObserver;
     let onPagePlayerClick;

     const CACHE_SECONDS = 30 * 60;
     const PLAYER_CACHE_BUFFER_SECONDS = 60;
     const PLAYER_CACHE_RESERVE_SECONDS = 12;
     const CACHE_INTERVAL_MS = 150;
     const CACHE_RETRY_MS = 3000;
     const CACHE_TTL_MS = 6 * 60 * 60 * 1000;
     const TV_BUFFER_SECONDS = 120;
     const TV_EPISODE_WARM_BUFFER_SECONDS = 8;
     const CACHE_DB = 'tm-rido-video-segments-v1';
     const CACHE_STORE = 'segments';

     function segmentKey(url, from, to) {
         return JSON.stringify([url, from || 0, to || 0]);
     }

     function parseVodSegments(text, base) {
         if (typeof text !== 'string' || !/^#EXT-X-ENDLIST[ \t\r]*$/m.test(text)) return null;
         const fragments = [];
         let start = 0;
         let duration, range, init, previous, gap = false;
         let number = 0;

         function segment(uri, bytes, last, sn, begin, length) {
             if (!uri || uri.includes('{$')) throw new Error('Unresolved segment URI');
             const url = new URL(uri, base);
             if (!['https:', 'http:'].includes(url.protocol)) throw new Error('Unsupported segment URL');
             let from = 0, to = 0;
             if (bytes) {
                 const match = /^(\d+)(?:@(\d+))?$/.exec(bytes);
                 if (!match) throw new Error('Invalid segment byte range');
                 from = match[2] !== undefined ? Number(match[2]) : (last?.url === url.href ? last.to : NaN);
                 to = from + Number(match[1]);
                 if (!Number.isSafeInteger(to) || to <= from) throw new Error('Invalid segment byte offsets');
             }
             return { url: url.href, from, to, key: segmentKey(url.href, from, to), sn, start: begin, end: begin + length };
         }

         try {
             for (const raw of text.split(/\r?\n/)) {
                 const line = raw.trim();
                 if (line.startsWith('#EXT-X-MEDIA-SEQUENCE:')) number = Number(line.slice(22)) || 0;
                 else if (line.startsWith('#EXTINF:')) duration = Number(line.slice(8).split(',')[0]);
                 else if (line.startsWith('#EXT-X-BYTERANGE:')) range = line.slice(17);
                 else if (line === '#EXT-X-GAP') gap = true;
                 else if (line.startsWith('#EXT-X-MAP:')) {
                     const attributes = line.slice(11);
                     const uri = /(?:^|,)URI="([^"]+)"/.exec(attributes)?.[1];
                     const bytes = /(?:^|,)BYTERANGE="([^"]+)"/.exec(attributes)?.[1];
                     init = segment(uri, bytes, init, 'initSegment', 0, 0);
                 } else if (line && !line.startsWith('#') && duration > 0 && Number.isFinite(duration)) {
                     const part = segment(line, range, previous, number++, start, duration);
                     fragments.push({ ...part, gap, init });
                     previous = part;
                     start = part.end;
                     duration = range = undefined;
                     gap = false;
                 }
             }
         } catch {
             return null;
         }
         if (!fragments.length) return null;
         const byKey = new Map();
         for (const part of fragments) {
             if (part.init) byKey.set(part.init.key, part.init);
             byKey.set(part.key, part);
         }
         return { fragments, duration: start, byKey };
     }

     function openVideoCache() {
         return new Promise((resolve, reject) => {
             const open = indexedDB.open(CACHE_DB, 1);
             open.onupgradeneeded = () => open.result.createObjectStore(CACHE_STORE, { keyPath: 'id' }).createIndex('expires', 'expires');
             open.onerror = () => reject(open.error);
             open.onsuccess = () => {
                 const db = open.result;
                 db.onversionchange = () => db.close();
                 const transaction = db.transaction(CACHE_STORE, 'readwrite');
                 const store = transaction.objectStore(CACHE_STORE);
                 const expired = store.index('expires').openKeyCursor(IDBKeyRange.upperBound(Date.now()));
                 expired.onsuccess = () => {
                     const cursor = expired.result;
                     if (cursor) {
                         store.delete(cursor.primaryKey);
                         cursor.continue();
                     }
                 };
                 resolve(db);
             };
         });
     }

     function cacheOperation(db, mode, run) {
         return new Promise((resolve, reject) => {
             const transaction = db.transaction(CACHE_STORE, mode);
             const request = run(transaction.objectStore(CACHE_STORE));
             transaction.oncomplete = () => resolve(request?.result);
             transaction.onabort = () => reject(transaction.error);
         });
     }

     function createVodDiskCache(page, share, setPlayerBuffer, canPrefetch) {
         let dbPromise;
         let active;
         let cacheTrack;
         let cacheBuffer;
         const lifecycle = new AbortController();
         const listeners = { capture: true, signal: lifecycle.signal };

         function videoElement() {
             return document.querySelector('.jwplayer:not(.jw-flag-ads) .jw-media video') ||
                 document.querySelector('.jwplayer:not(.jw-flag-ads) video');
         }

         function bufferedAhead(video) {
             for (let index = 0; index < video.buffered.length; index++) {
                 if (video.buffered.start(index) <= video.currentTime && video.currentTime < video.buffered.end(index)) {
                     return video.buffered.end(index) - video.currentTime;
                 }
             }
             return 0;
         }

         function cachedRanges({ playlist }, saved) {
             const ranges = [];
             for (const part of playlist.fragments) {
                 if (part.gap || !saved.has(part.key) || (part.init && !saved.has(part.init.key))) continue;
                 const previous = ranges.at(-1);
                 if (previous?.end === part.start) previous.end = part.end;
                 else ranges.push({ start: part.start, end: part.end });
             }
             return ranges;
         }

         function intersectRanges(left, right) {
             const ranges = [];
             let i = 0, j = 0;
             while (i < left.length && j < right.length) {
                 const start = Math.max(left[i].start, right[j].start);
                 const end = Math.min(left[i].end, right[j].end);
                 if (start < end) ranges.push({ start, end });
                 const leftEnd = left[i].end, rightEnd = right[j].end;
                 if (leftEnd <= rightEnd) i++;
                 if (rightEnd <= leftEnd) j++;
             }
             return ranges;
         }

         function removeCacheTrack() {
             cacheTrack?.remove();
             cacheTrack = undefined;
             cacheBuffer = undefined;
         }

         function render(session, video) {
             const seekTrack = video.closest('.jwplayer')?.querySelector('.jw-slider-time .jw-slider-container');
             const main = session.tracks.get('main');
             const duration = Number.isFinite(video.duration) && video.duration > 0 ?
                 video.duration : main?.playlist.duration;
             if (!seekTrack || !duration || !main) {
                 removeCacheTrack();
                 return;
             }

             const audio = session.tracks.get('audio');
             if (!audio && [...session.playlists.values()].some(playlist => playlist.type === 'audio')) {
                 removeCacheTrack();
                 return;
             }
             const videoRanges = cachedRanges(main, session.saved);
             const ranges = audio ? intersectRanges(videoRanges, cachedRanges(audio, session.saved)) : videoRanges;
             const rail = seekTrack.querySelector(':scope > .jw-rail') || seekTrack;
             const nativeBuffer = seekTrack.querySelector(':scope > .jw-buffer');
             const nativeFill = [seekTrack.querySelector(':scope > .jw-progress'), nativeBuffer].map(element => {
                 const width = element?.style.width;
                 return width?.endsWith('%') ? duration * parseFloat(width) / 100 : 0;
             });
             const visibleFrom = Math.max(video.currentTime + bufferedAhead(video), ...nativeFill);
             const percentage = time => (Math.min(time, duration) / duration * 100).toFixed(4) + '%';
             const stops = ranges.filter(({ start, end }) => Math.max(start, visibleFrom) < Math.min(end, duration))
                 .flatMap(({ start, end }) => {
                     const from = percentage(Math.max(start, visibleFrom)), to = percentage(end);
                     return ['transparent ' + from, 'var(--tm-rido-cache-color) ' + from + ' ' + to, 'transparent ' + to];
                 });
             if (!stops.length) {
                 removeCacheTrack();
                 return;
             }
             if (cacheTrack?.parentElement !== rail) {
                 removeCacheTrack();
                 cacheTrack = document.createElement('span');
                 cacheTrack.className = 'tm-rido-cache-track';
                 cacheTrack.dataset.testSkedpal = 'rido-cache-track';
                 cacheTrack.setAttribute('role', 'img');
                 cacheTrack.setAttribute('aria-label', 'Video cached on disk');
                 rail.append(cacheTrack);
             }
             if (nativeBuffer !== cacheBuffer) {
                 cacheBuffer = nativeBuffer;
                 const style = nativeBuffer && getComputedStyle(nativeBuffer);
                 if (style?.backgroundColor && style.backgroundColor !== 'rgba(0, 0, 0, 0)') {
                     cacheTrack.style.setProperty('--tm-rido-cache-color', style.backgroundColor);
                     cacheTrack.style.opacity = style.opacity;
                 } else {
                     cacheTrack.style.removeProperty('--tm-rido-cache-color');
                     cacheTrack.style.removeProperty('opacity');
                 }
             }
             const fill = 'linear-gradient(to right, ' + stops.join(', ') + ')';
             if (cacheTrack.style.getPropertyValue('--tm-rido-cache-fill') !== fill) {
                 cacheTrack.style.setProperty('--tm-rido-cache-fill', fill);
             }
         }

         function sessionFor(config, url) {
             if (active?.config === config && active.url === url) return active;
             if (active) retire(active);
             return active = {
                 config, url, id: crypto.randomUUID(), playlists: new Map(), tracks: new Map(),
                 saved: new Map(), writes: new Map(), failures: new Map(), foreground: 0
             };
         }

         function configureDiskBuffer(session) {
             if (session.db && session.tracks.has('main') && !session.bufferConfigured) {
                 session.bufferConfigured = true;
                 setPlayerBuffer(session.config, PLAYER_CACHE_BUFFER_SECONDS);
             }
         }

         function storageFor(session) {
             if (session.opening) return;
             session.opening = true;
             dbPromise ??= openVideoCache().catch(error => {
                 console.debug('[RidoMovie] Video disk cache unavailable', error);
                 return null;
             });
             dbPromise.then(db => {
                 if (session !== active || session.disabled) return;
                 if (!db) return;
                 session.db = db;
                 configureDiskBuffer(session);
                 schedule();
             });
         }

         function loadPlaylist(config, context, response) {
             if (context.type === 'manifest' && (active?.config !== config || active.url !== context.url)) {
                 sessionFor(config, context.url);
             }
             if (config !== active?.config || active.disabled ||
                 !['manifest', 'level', 'audioTrack'].includes(context.type)) return;
             const playlist = parseVodSegments(response.data, response.url || context.url);
             if (!playlist) return;
             const type = context.type === 'audioTrack' ? 'audio' : 'main';
             active.playlists.set(context.url, { ...playlist, type });
             storageFor(active);
         }

         function manifestRequested(config, context) {
             if (context.type === 'manifest') sessionFor(config, context.url);
         }

         function removeRows(session, keys) {
             if (!session.db || !keys.length) return;
             for (const key of keys) session.saved.delete(key);
             cacheOperation(session.db, 'readwrite', store => {
                 for (const key of keys) store.delete([session.id, key]);
             }).catch(() => {});
         }

         function retire(session) {
             session.disabled = true;
             clearTimeout(session.timer);
             session.job?.cancel();
             removeRows(session, [...session.saved.keys(), ...session.writes.keys()]);
             removeCacheTrack();
         }

         function save(session, part, data, stats) {
             if (session !== active || session.disabled || !session.db || !data?.byteLength) return;
             if (session.saved.has(part.key) || session.writes.has(part.key)) return;
             const bytes = data.byteLength;
             if (part.to && bytes !== part.to - part.from) return;
             const id = [session.id, part.key];
             const timing = stats?.loading || { start: 0, first: 0, end: 1 };
             const row = {
                 id, expires: Date.now() + CACHE_TTL_MS, data,
                 transfer: Math.max(1, timing.end - timing.first), latency: Math.max(0, timing.first - timing.start)
             };
             const pending = cacheOperation(session.db, 'readwrite', store => store.put(row));
             session.writes.set(part.key, pending);
             pending.then(() => {
                 if (!session.disabled && session === active) session.saved.set(part.key, part);
             }, error => {
                 if (!session.disabled && session === active) {
                     console.debug('[RidoMovie] Video disk cache stopped', error);
                     setPlayerBuffer(session.config);
                     retire(session);
                 }
             }).finally(() => {
                 session.writes.delete(part.key);
                 schedule();
             });
         }

         function desiredParts(session, position) {
             const main = session.tracks.get('main');
             if (!main) return [];
             const short = main.playlist.duration <= CACHE_SECONDS;
             const target = position + CACHE_SECONDS;
             const ordered = [];
             for (const track of session.tracks.values()) {
                 for (const part of track.playlist.fragments) {
                     if (part.gap || (!short && (part.end <= position || part.start >= target))) continue;
                     ordered.push({ part, track, behind: part.end <= position });
                 }
             }
             ordered.sort((left, right) => Number(left.behind) - Number(right.behind) || left.part.start - right.part.start);
             return ordered;
         }

         function nextRequest(session, video) {
             const desired = desiredParts(session, video.currentTime);
             const keep = new Set();
             let next, retryAt = Infinity;
             for (const { part, track } of desired) {
                 for (const segment of part.init ? [part.init, part] : [part]) {
                     keep.add(segment.key);
                     if (next || session.saved.has(segment.key) || session.writes.has(segment.key)) continue;
                     const retry = session.failures.get(segment.key)?.at ?? 0;
                     if (retry <= Date.now()) next = { part: segment, track };
                     else retryAt = Math.min(retryAt, retry);
                 }
             }
             removeRows(session, [...session.saved.keys()].filter(key => !keep.has(key)));
             for (const key of session.failures.keys()) {
                 if (!keep.has(key)) session.failures.delete(key);
             }
             return { next, retryAt };
         }

         function schedule(delay = CACHE_INTERVAL_MS) {
             const session = active;
             if (!canPrefetch() || !session?.db || session.disabled || !session.tracks.has('main') || session.timer) return;
             session.timer = setTimeout(() => {
                 session.timer = undefined;
                 const video = videoElement();
                 if (!video || active !== session || session.disabled) return;
                 render(session, video);
                 const ahead = bufferedAhead(video);
                 const lowBuffer = !video.paused &&
                     ahead < PLAYER_CACHE_RESERVE_SECONDS && video.duration - video.currentTime > PLAYER_CACHE_RESERVE_SECONDS;
                 if (session.foreground || session.job || video.seeking || lowBuffer) return;
                 const throttle = session.throttleUntil - Date.now();
                 if (throttle > 0) {
                     schedule(throttle);
                     return;
                 }
                 const { next, retryAt } = nextRequest(session, video);
                 if (next) prefetch(session, next);
                 else if (Number.isFinite(retryAt)) schedule(Math.max(CACHE_INTERVAL_MS, retryAt - Date.now()));
             }, delay);
         }

         function prefetch(session, { part, track }) {
             const { Loader, context, policy } = track;
             const loader = new Loader(session.config);
             const request = page.Object.assign(new page.Object(), context);
             const frag = new page.Object();
             frag.url = part.url;
             frag.start = part.start;
             frag.duration = part.end - part.start;
             frag.sn = part.sn;
             frag.type = context.frag.type;
             frag.level = context.frag.level;
             request.url = part.url;
             request.rangeStart = part.from;
             request.rangeEnd = part.to;
             request.resetIV = false;
             request.frag = frag;
             request.part = null;
             const callbacks = new page.Object();
             let done = false;
             let settle;
             const completion = new Promise(resolve => { settle = resolve; });
             session.job = { key: part.key, cancel, completion };

             function finish() {
                 if (done) return false;
                 done = true;
                 session.job = null;
                 loader.destroy();
                 settle();
                 schedule();
                 return true;
             }

             function cancel() {
                 finish();
             }

             function fail(error) {
                 if (!finish()) return;
                 const attempts = (session.failures.get(part.key)?.attempts || 0) + 1;
                 const code = error?.code;
                 const at = attempts >= 3 || [401, 403, 404].includes(code) ? Infinity : Date.now() + CACHE_RETRY_MS * attempts;
                 session.failures.set(part.key, { attempts, at });
                 if (code === 429) session.throttleUntil = at === Infinity ? Date.now() + CACHE_RETRY_MS * 2 : at;
             }

             callbacks.onSuccess = share(function onPrefetchSuccess(response, stats) {
                 if (finish()) save(session, part, response.data, stats);
             });
             callbacks.onError = share(fail);
             callbacks.onTimeout = share(fail);
             callbacks.onAbort = share(cancel);
             try {
                 loader.load(request, policy, callbacks);
             } catch {
                 fail();
             }
         }

         function observeFragment(session, context, Loader, policy) {
             const type = context.frag?.type;
             if (!['main', 'audio'].includes(type) || context.part) return null;
             const key = segmentKey(context.url, context.rangeStart, context.rangeEnd);
             const current = session.tracks.get(type);
             const playlist = current?.playlist.byKey.has(key) ? current.playlist :
                 [...session.playlists.values()].reverse().find(item => item.type === type && item.byKey.has(key));
             const part = playlist?.byKey.get(key);
             if (!part) return null;
             if (context.frag.sn !== 'initSegment') {
                 session.tracks.set(type, { playlist, Loader, context, policy });
                 configureDiskBuffer(session);
             }
             return part;
         }

         function wrapFragmentLoader(loader, Loader, config) {
             const load = loader.load;
             const abort = loader.abort;
             const destroy = loader.destroy;
             let pendingRead, finishRequest;

             loader.load = share(function loadFragment(context, policy, callbacks) {
                 const session = active;
                 if (session?.config !== config || session.disabled || context.responseType !== 'arraybuffer') {
                     return load.call(loader, context, policy, callbacks);
                 }
                 const observed = observeFragment(session, context, Loader, policy);
                 const key = segmentKey(context.url, context.rangeStart, context.rangeEnd);
                 const part = observed || session.saved.get(key);
                 if (!part) {
                     // Preserve native handling for requests outside the parsed playlists.
                     return load.call(loader, context, policy, callbacks);
                 }
                 session.foreground++;
                 const matchingJob = session.job?.key === key ? session.job : null;
                 if (!matchingJob) session.job?.cancel();

                 finishRequest = () => {
                     if (!finishRequest) return;
                     finishRequest = undefined;
                     session.foreground--;
                     schedule();
                 };
                 const wrapped = page.Object.assign(new page.Object(), callbacks);
                 wrapped.onSuccess = share(function onFragmentSuccess(response, stats, ...args) {
                     save(session, part, response.data, stats);
                     finishRequest?.();
                     return callbacks.onSuccess(response, stats, ...args);
                 });
                 for (const name of ['onError', 'onTimeout', 'onAbort']) {
                     wrapped[name] = share(function finishFragment(...args) {
                         finishRequest?.();
                         return callbacks[name]?.(...args);
                     });
                 }
                 const network = () => load.call(loader, context, policy, wrapped);
                 if (!matchingJob && !session.saved.has(key) && !session.writes.has(key)) return network();

                 const reading = pendingRead = { context, callbacks, matchingJob };
                 const get = () => cacheOperation(session.db, 'readonly', store => store.get([session.id, key]));
                 Promise.resolve(matchingJob?.completion)
                     .then(() => session.writes.get(key)).then(get).then(row => {
                     if (pendingRead !== reading) return;
                     pendingRead = undefined;
                     if (!row?.data || session !== active || session.disabled) {
                         session.saved.delete(key);
                         network();
                         return;
                     }
                     const data = row.data instanceof page.ArrayBuffer ? row.data : new page.Uint8Array(row.data).slice().buffer;
                     const stats = loader.stats;
                     loader.context = context;
                     stats.loaded = stats.total = data.byteLength;
                     const end = performance.now();
                     stats.loading.start = end - row.transfer - row.latency;
                     stats.loading.first = end - row.transfer;
                     stats.loading.end = end;
                     stats.bwEstimate = data.byteLength * 8000 / row.transfer;
                     const response = new page.Object();
                     response.url = context.url;
                     response.data = data;
                     response.code = context.rangeEnd ? 206 : 200;
                     finishRequest?.();
                     callbacks.onProgress?.(stats, context, data, null);
                     if (!stats.aborted) callbacks.onSuccess(response, stats, context, null);
                 }, () => {
                     if (pendingRead !== reading) return;
                     pendingRead = undefined;
                     network();
                 });
             });

             loader.abort = share(function abortFragment() {
                 const reading = pendingRead;
                 pendingRead = undefined;
                 finishRequest?.();
                 if (!reading) return abort.call(loader);
                 reading.matchingJob?.cancel();
                 loader.stats.aborted = true;
                 reading.callbacks.onAbort?.(loader.stats, reading.context, null);
             });

             loader.destroy = share(function destroyFragment() {
                 pendingRead?.matchingJob?.cancel();
                 pendingRead = undefined;
                 finishRequest?.();
                 return destroy.call(loader);
             });
             return loader;
         }

         function onPlaybackProgress(event) {
             const video = videoElement();
             if (event.target !== video) return;
             if (event.type === 'seeking' && active) {
                 clearTimeout(active.timer);
                 active.timer = undefined;
                 active.job?.cancel();
             }
             schedule();
         }

         function onCachePageHide(event) {
             if (event.persisted) return;
             lifecycle.abort();
             if (active) retire(active);
             dbPromise?.then(db => db?.close());
         }

         for (const event of ['timeupdate', 'progress', 'pause', 'playing', 'seeking', 'seeked']) {
             document.addEventListener(event, onPlaybackProgress, listeners);
         }
         window.addEventListener('pagehide', onCachePageHide, listeners);
         return { manifestRequested, loadPlaylist, wrapFragmentLoader };
     }

     function preparePlayerBuffer() {
         const page = typeof unsafeWindow === 'undefined' ? window : unsafeWindow;
         const tv = typeof tvActivatedClick === 'function';
         const bufferSeconds = tv ? TV_BUFFER_SECONDS : 10 * 60;
         const backBufferSeconds = tv ? 15 : 30;
         const vodLimits = new WeakMap();
         const setupHooks = new WeakMap();
         const share = fn => typeof exportFunction === 'function' ? exportFunction(fn, page) : fn;
         let disk;
         const params = new URL(location.href).searchParams;
         const preloadingEpisode = params.get(EPISODE_PRELOAD_PARAM) === '1';
         const tvAutoplay = tv && params.get('tm_rido_resume') === '1';
         const requestedPosition = tv && (tvAutoplay || preloadingEpisode) && window.name?.startsWith(TV_RESUME_FRAME_PREFIX) ?
             Number(window.name.slice(TV_RESUME_FRAME_PREFIX.length)) : 0;
         const startPosition = Number.isFinite(requestedPosition) && requestedPosition >= 1 && requestedPosition <= 86400 ? requestedPosition : 0;
         if (startPosition) window.name = '';
         let waitingForPlayback = preloadingEpisode;
         let preloadedConfig;

         if (preloadingEpisode) {
             const preloadLifecycle = new AbortController();
             function stopWaiting(event) {
                 if (event.type === 'playing') {
                     if (!event.target.matches?.('.jwplayer:not(.jw-flag-ads) video')) return;
                     waitingForPlayback = false;
                     if (preloadedConfig) setPlayerBuffer(preloadedConfig);
                     preloadedConfig = undefined;
                 } else if (event.persisted) return;
                 preloadLifecycle.abort();
             }
             const options = { signal: preloadLifecycle.signal };
             document.addEventListener('playing', stopWaiting, { ...options, capture: true });
             window.addEventListener('pagehide', stopWaiting, options);
         }

         function setPlayerBuffer(config, seconds = bufferSeconds) {
             const limits = vodLimits.get(config);
             if (!limits) return;
             if (limits.target !== seconds) limits.restored = false;
             limits.target = seconds;
             config.maxMaxBufferLength = seconds;
             config.maxBufferLength = seconds;
             config.backBufferLength = Math.min(config.backBufferLength, backBufferSeconds);
         }

         function configureLoaders(options) {
             const PlaylistLoader = options.pLoader;
             const FragmentLoader = options.fLoader;
             if (!tv) disk ??= createVodDiskCache(page, share, setPlayerBuffer, () => !waitingForPlayback);

             // JW's HLS provider forwards custom loaders to hls.js.
             options.pLoader = share(function BufferingPlaylistLoader(config) {
                 const Loader = PlaylistLoader || config.loader;
                 const loader = new Loader(config);
                 const load = loader.load;
                 loader.load = share(function loadPlaylist(context, policy, callbacks) {
                     disk?.manifestRequested(config, context);
                     if (!['manifest', 'level', 'audioTrack'].includes(context.type)) {
                         return load.call(loader, context, policy, callbacks);
                     }
                     const wrapped = page.Object.assign(new page.Object(), callbacks);
                     wrapped.onSuccess = share(function onPlaylistLoaded(response, ...args) {
                         if (context.type !== 'audioTrack' && !vodLimits.has(config) &&
                             typeof response.data === 'string' && /^#EXT-X-ENDLIST[ \t\r]*$/m.test(response.data)) {
                             vodLimits.set(config, { initial: config.maxMaxBufferLength });
                             if (waitingForPlayback) {
                                 preloadedConfig = config;
                                 if (tv) setPlayerBuffer(config, TV_EPISODE_WARM_BUFFER_SECONDS);
                             }
                             else setPlayerBuffer(config);
                         }
                         disk?.loadPlaylist(config, context, response);
                         return callbacks.onSuccess(response, ...args);
                     });
                     return load.call(loader, context, policy, wrapped);
                 });
                 return loader;
             });

             options.fLoader = share(function BufferingFragmentLoader(config) {
                 // Starting a preloaded JW item can restore its original ceiling.
                 const limits = vodLimits.get(config);
                 if (limits?.target && limits.target !== limits.initial && !limits.restored && limits.initial === config.maxMaxBufferLength) {
                     config.maxMaxBufferLength = limits.target;
                     limits.restored = true;
                 }
                 const Loader = FragmentLoader || config.loader;
                 const loader = new Loader(config);
                 return disk ? disk.wrapFragmentLoader(loader, Loader, config) : loader;
             });
         }

         function configureStartupItem(options, config) {
             if (!startPosition) return;
             const playlist = options.playlist;
             if (Array.isArray(playlist) && playlist.length === 1 && playlist[0] && typeof playlist[0] === 'object') {
                 config.playlist = [page.Object.assign(new page.Object(), playlist[0], { starttime: startPosition })];
             } else if (!playlist && (options.file || options.sources?.length)) {
                 const item = new page.Object();
                 for (const field of ['file', 'sources', 'tracks', 'image', 'images', 'title', 'description',
                     'mediaid', 'link', 'preload', 'withCredentials', 'minDvrWindow', 'adschedule']) {
                     if (Object.hasOwn(options, field)) item[field] = options[field];
                 }
                 item.starttime = startPosition;
                 config.playlist = [item];
             }
         }

         function wrapFactory(factory) {
             if (typeof factory !== 'function') return factory;
             const handler = new page.Object();
             handler.apply = share(function callJwPlayer(target, receiver, args) {
                 const player = page.Reflect.apply(target, receiver, args);
                 try {
                     const setup = player?.setup;
                     if (typeof setup === 'function' && setupHooks.get(player) !== setup) {
                         const wrapped = share(function setupWithBuffer(options, ...rest) {
                             let config = options;
                             if (options && typeof options === 'object') {
                                 try {
                                     const hls = page.Object.assign(new page.Object(),
                                         target.defaults?.hlsjsConfig, options.hlsjsConfig);
                                     if (tv && waitingForPlayback) {
                                         hls.maxBufferLength = TV_EPISODE_WARM_BUFFER_SECONDS;
                                         hls.maxMaxBufferLength = TV_EPISODE_WARM_BUFFER_SECONDS;
                                     }
                                     configureLoaders(hls);
                                     config = page.Object.assign(new page.Object(), options);
                                     config.hlsjsConfig = hls;
                                     configureStartupItem(options, config);
                                 } catch (error) {
                                     console.debug('[RidoMovie] Could not configure extended buffering', error);
                                     config = options;
                                 }
                                 if (waitingForPlayback) {
                                     if (config === options) config = page.Object.assign(new page.Object(), options);
                                     config.autostart = false;
                                     config.preload = 'auto';
                                 } else if (tvAutoplay) {
                                     if (config === options) config = page.Object.assign(new page.Object(), options);
                                     config.autostart = true;
                                 }
                             }
                             return Reflect.apply(setup, this, [config, ...rest]);
                         });
                         player.setup = wrapped;
                         setupHooks.set(player, wrapped);
                     }
                 } catch (error) {
                     console.debug('[RidoMovie] Could not configure JW Player setup', error);
                 }
                 return player;
             });
             return new page.Proxy(factory, handler);
         }

         function onBufferPageHide(event) {
             if (event.persisted) return;
             if (Object.getOwnPropertyDescriptor(page, 'jwplayer')?.set === capturePlayer) {
                 delete page.jwplayer;
             }
             window.removeEventListener('pagehide', onBufferPageHide);
         }

         let capturePlayer;
         try {
             if (page.jwplayer) {
                 page.jwplayer = wrapFactory(page.jwplayer);
                 return;
             }
             if (Object.getOwnPropertyDescriptor(page, 'jwplayer')) return;

             capturePlayer = share(function captureJwPlayer(player) {
                 let factory = player;
                 try {
                     factory = wrapFactory(player);
                 } catch (error) {
                     console.debug('[RidoMovie] Could not configure JW Player factory', error);
                 }
                 Object.defineProperty(page, 'jwplayer', {
                     configurable: true, enumerable: true, writable: true, value: factory
                 });
                 window.removeEventListener('pagehide', onBufferPageHide);
             });
             Object.defineProperty(page, 'jwplayer', {
                 configurable: true, enumerable: true, set: capturePlayer
             });
             window.addEventListener('pagehide', onBufferPageHide);
         } catch (error) {
             console.debug('[RidoMovie] Could not initialize extended buffering', error);
         }
     }

     function addSiteCanvas() {
         if (!document.documentElement) return;
         rootObserver?.disconnect();
         const style = document.createElement('style');
         style.dataset.testSkedpal = 'rido-site-canvas';
         style.textContent = ':where(:root:not(:has(meta[name="color-scheme"]))) { color-scheme: dark; }';
         (document.head || document.documentElement).append(style);
     }

     function stopPreparing() {
         lifecycle.abort();
         rootObserver?.disconnect();
     }

     function onReady() {
         stopPreparing();
         start(function registerPlayerClick(handler) {
             onPagePlayerClick = handler;
         }, EPISODE_PRELOAD_PARAM, TV_RESUME_FRAME_PREFIX);
     }

     function capturePlayerClick(event) {
         onPagePlayerClick?.(event);
     }

     if (['https://ridomovie.to', 'https://www.ridomovie.to'].includes(location.origin)) {
         const clickLifecycle = new AbortController();
         const clickOptions = { signal: clickLifecycle.signal };
         window.addEventListener('click', capturePlayerClick, { ...clickOptions, capture: true });
         window.addEventListener('pagehide', function onPlayerClickPageHide(event) {
             if (!event.persisted) clickLifecycle.abort();
         }, clickOptions);
         if (document.documentElement) addSiteCanvas();
         else {
             rootObserver = new MutationObserver(addSiteCanvas);
             rootObserver.observe(document, { childList: true });
         }
     } else if (['https://closeload.top', 'https://ridorapid.closeload.top'].includes(location.origin)) {
         preparePlayerBuffer();
     }

     if (location.origin === 'https://cno.to') {
         onReady();
         return;
     }

     if (document.readyState === 'loading') {
         const options = { signal: lifecycle.signal };
         document.addEventListener('DOMContentLoaded', onReady, options);
         window.addEventListener('pagehide', stopPreparing, options);
     } else {
         onReady();
     }
 })(function startRidoMovie(registerPlayerClick, episodePreloadParam, tvResumeFramePrefix) {
     'use strict';

     const HK = 'tm_rido_continue_watching_v1';
     const FK = 'tm_rido_favorites_v1';
     const RK = 'tm_rido_resume_playback_v1';
     const TV_PLAYBACK_STATUS = {
         episode: 'Finding your episode…',
         verification: 'Checking verification…',
         continueVerification: 'Continue verification…',
         retry: 'Retrying playback…',
         connecting: 'Connecting to the video server…',
         alternate: 'Trying another video server…',
         reconnecting: 'Reconnecting to the video…',
         starting: 'Starting playback…'
     };
     const TV_PLAYBACK_ERROR = {
         generic: 'Couldn’t play this video.',
         verification: 'Verification didn’t finish.',
         connection: 'Couldn’t reach Rido. Check your internet connection.',
         requestTimeout: 'Rido took too long to respond.',
         limited: 'Too many video requests. Wait a moment before trying again.',
         forbidden: 'Rido didn’t allow this video request.',
         titleUnavailable: 'This title isn’t available on Rido.',
         serviceUnavailable: 'Rido’s video service is temporarily unavailable.',
         episodeUnavailable: 'Rido has no playable episodes for this show.',
         videoUnavailable: 'This video is unavailable right now.',
         startupTimeout: 'The video took too long to start.'
     };
     const RESUME_WINDOW_MS = 30000;
     const HOME = /^\/(?:rd\d+|home(?:-rd\d+)?)?\/?$/i;
     // Some RidoMovie episodes include a routing suffix, e.g. episode-2-rd3.
     const EP = /^\/tv\/([^/]+)\/season-(\d+)(?:-rd\d+)?\/episode-(\d+)(?:-rd\d+)?\/?$/i;
     const TV = /^\/tv\/([^/]+)\/?$/i;
     const MOVIE = /^\/movie\/([^/]+)\/?$/i;
     const $ = (s, root = document) => root?.querySelector(s);
     const $$ = (s, root = document) => [...(root?.querySelectorAll(s) || [])];
     const clean = s => String(s || '').replace(/\s+/g, ' ').trim();
     const isTvApp = typeof tvActivatedClick === 'function';
     const isPlayerActivation = event => event.isTrusted || (isTvApp && tvActivatedClick(event));
     const isEmbeddedPlayer = /(^|\.)closeload\.top$/i.test(location.hostname);
     const firefoxAndroid = /Android.*Firefox\//i.test(navigator.userAgent);
     const useMobilePlayback = () => firefoxAndroid || matchMedia('(pointer: coarse)').matches;

     const RIDO_ORIGINS = ['https://ridomovie.to', 'https://www.ridomovie.to'];
     const EMBED_ORIGINS = ['https://closeload.top', 'https://ridorapid.closeload.top'];
     const EPISODE_MESSAGE = 'tm-rido-episode-navigation';
     const WATCH_SYNC_CODE = 'rido-watch-sync-code';
     const WATCH_SYNC_QUEUE = 'tm-rido-watch-sync-pending-v1:';
     const FAVORITE_SYNC_QUEUE = 'tm-rido-favorite-sync-pending-v1:';
     const FAVORITE_SYNC_ID = /^(movie|tv):[a-z\d][a-z\d-]{0,159}$/;
     const SYNC_BUTTON_LABEL = '. Configure Continue Watching and Favorites sync';
     const WATCH_SYNC_INTERVAL_MS = 20_000;
     const WATCH_SYNC_RETRY_MS = 60_000;
     const CNO_ORIGIN = 'https://cno.to';
     const CNO_SYNC_ROUTE = '/v1/watch/cno';
     const CNO_LIBRARY_KEY = 'tm-rido-cno-library-v1';
     const CNO_ID = /^(movie|tv):[1-9]\d{0,9}$/;
     const WATCH_CHECKPOINT_SECONDS = 8;
     const MAX_WATCH_SECONDS = 86400;
     const PLAYER_WRAPPER = '#video-ui-container .player-frame-wrapper';
     const MOVIE_PLAYER_WRAPPER = '#backdrop-player';
     const FULLSCREEN_PLAYER = `:is(${PLAYER_WRAPPER}, ${MOVIE_PLAYER_WRAPPER}, .tm-rido-mobile-player .player-frame-wrapper):fullscreen`;
     const PLAYER_CONTAINER = '#player-container';
     const PLAYER_FRAME = PLAYER_CONTAINER + ' iframe[src]';
     const SEASON_SECTION = '#seasons-section-container';
     const SEASON_EPISODE_LINK = SEASON_SECTION + ' a.episode-link[href]';
     const SEASON_TAB = SEASON_SECTION + ' [data-action="load-season-episodes"][data-season-number]';
     const MOBILE_PLAY_LINK = '#tm-favorites .tm-card[href], #tm-history .tm-card[href], ' + SEASON_EPISODE_LINK;
     const TV_CATALOG_PLAY_LINK = 'a[data-rido-tv-play][href], #tm-favorites .tm-card[href], ' +
         '.rido-tv-main:is([data-rido-tv-page="home"], [data-rido-tv-page="movies"], ' +
         '[data-rido-tv-page="series"], [data-rido-tv-page="channels"]) ' +
         ':is(.catalog-grid .movie-card a[href], .movies-section .movie-card a[href], ' +
         '.episodes-section a.episode-card[href], a.rido-tv-feature-card[href])';
     const PLAYER_COVER = '#player-cover[data-action="activate-player"]';
     const TV_PLAYER_COVER = '#player-cover';
     const TV_BACKDROP_VARIANT = /-(?:backdrop-player(?:-mobile)?|backdrop-episode|poster-list|poster-detail)\.webp$/;
     const TV_SAVED_ARTWORK = '#tm-history .tm-thumb img, #tm-favorites .tm-thumb img';
     const TV_ARTWORK_ACTION = '[data-test-skedpal="rido-load-artwork"]';
     const PLAYER_API_PATH = '/api/player';
     const PLAYER_API_TIMEOUT_MS = 10000;
     const TITLE_PAGE_TIMEOUT_MS = 10000;
     const MAX_SITE_VERIFICATION_CHECKS = 3;
     const API_SERVER_OPTION = '[data-test-skedpal="rido-api-server"]';
     const EPISODE_HISTORY = 'tmRidoEpisode';
     const MOBILE_EPISODE_CONTROLS = '(pointer: coarse), (max-width: 539px)';
     const SEASON_LOOKUP_FRAME = 'tm-rido-season-lookup';
     const SEASON_TAB_TIMEOUT_MS = 3500;
     const SEASON_FRAME_TIMEOUT_MS = 8000;
     const NEXT_EPISODE_SECONDS = 15;
     const CREDITS_NEXT_EPISODE_SECONDS = 5;
     const NEXT_EPISODE_PRELOAD_SECONDS = 60;
     const TV_EPISODE_PRELOAD_SECONDS = 35;
     const TV_WARM_COVER_DELAY_MS = 650;
     const TV_FOCUS_WARMUP_MS = 400;
     const TV_FOCUS_WARMUP_TIMEOUT_MS = 25_000;
     const TV_PLAYBACK_LOOKUP_LIMIT = 24;
     const TV_PLAYBACK_LOOKUP_MS = 5 * 60_000;
     const NEXT_EPISODE_HANDOFF_MS = 5000;
     const PRELOADED_FRAME_CLASS = 'tm-rido-preloaded-frame';
     const AUTO_SEGMENT_DELAY_SECONDS = 3;
     const PLAYBACK_FADE_MS = 180;
     const INTRO_FADE_IN_MS = 450;
     const INTRO_FRAME_TIMEOUT_MS = 150;
     const EPISODE_LANDSCAPE_VIEWPORT = '(orientation: landscape)';
     const FIREFOX_LANDSCAPE_RETRY_MS = 300;
     const AUTOPLAY_TIMEOUT_MS = 15000;
     const AUTOPLAY_POLL_MS = 100;
     const AUTOPLAY_LOAD_RETRY_MS = 200;
     const SEEK_FADE_TIMEOUT_MS = 1800;
     const INTRO_SEEK_TEST_ID = 'rido-intro-seek';
     const INTRODB_SEGMENTS_URL = 'https://api.introdb.app/segments';
     const THEINTRODB_MEDIA_URL = 'https://api.theintrodb.org/v4/media';
     const INTRODB_TIMEOUT_MS = 6000;
     const INTRODB_RETRY_COOLDOWN_MS = 30000;
     const MAX_EPISODE_DURATION_MS = 21600000;
     const EPISODE_RUNTIME_CHANGE_MS = 1000;
     const CREDIT_RUNTIME_TOLERANCE = 12;
     const RELEASE_RUNTIME_TOLERANCE_RATIO = 0.01;
     const MAX_RELEASE_RUNTIME_TOLERANCE = 18;
     const FILM_PAL_TIMESCALES = [24 / 25, 24000 / 25025, 25 / 24, 25025 / 24000];
     const TRAILING_CREDITS_TOLERANCE = 3;
     const SKIP_SEGMENT_TYPES = ['intro', 'outro', 'post_credits'];
     const SEEK_SEGMENT_LABELS = { intro: 'Intro', outro: 'Outro' };
     const NEXT_EPISODE_EVENTS = ['loadedmetadata', 'loadeddata', 'timeupdate', 'playing', 'pause',
         'seeking', 'seeked', 'ratechange', 'durationchange', 'emptied', 'ended'];
     const EPISODE_BUTTONS = {
         previous: { label: 'Previous episode', icon: 'M2 4h3v16H2z M22 4 8 12l14 8z' },
         next: { label: 'Next episode', icon: 'M19 4h3v16h-3z M2 4l14 8-14 8z' }
     };

     class SiteVerificationRequired extends Error {
         constructor(url) {
             super('RidoMovie requested browser verification');
             this.url = url;
         }
     }

     class PlaybackRequestError extends Error {
         constructor(step, status, cause) {
             super(status === 0 ? step + ' could not connect' : step + ' returned ' + status, { cause });
             this.step = step;
             this.status = status;
         }
     }

     class PlaybackUnavailableError extends Error {}

     function tvPlaybackFailureMessage(error) {
         if (error instanceof SiteVerificationRequired) return TV_PLAYBACK_ERROR.verification;
         if (error instanceof PlaybackUnavailableError) return error.message;
         if (error?.name === 'TimeoutError') return TV_PLAYBACK_ERROR.requestTimeout;
         if (!(error instanceof PlaybackRequestError)) return TV_PLAYBACK_ERROR.generic;
         if (error.status === 0) return TV_PLAYBACK_ERROR.connection;
         if (error.status === 408 || error.status === 504) return TV_PLAYBACK_ERROR.requestTimeout;
         if (error.status === 429) return TV_PLAYBACK_ERROR.limited;
         if (error.status === 403) return TV_PLAYBACK_ERROR.forbidden;
         if (error.status === 404 || error.status === 410) {
             return error.step === 'Title page' ? TV_PLAYBACK_ERROR.titleUnavailable : TV_PLAYBACK_ERROR.videoUnavailable;
         }
         if (error.status >= 500) return TV_PLAYBACK_ERROR.serviceUnavailable;
         return TV_PLAYBACK_ERROR.generic;
     }

     if (!isEmbeddedPlayer && window.parent !== window && window.name === SEASON_LOOKUP_FRAME) return;
     let embeddedResumeStarted = false;
     if (isEmbeddedPlayer) {
         episodeNavigationStyles();
         if (window.parent !== window) setupEmbeddedEpisodeNavigation();
         resumeEmbeddedPlayer();
         return;
     }
     const slugTitle = s => s.replace(/-\d{4}(?:-rd\d+)?$/i, '').replace(/-/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
     const read = k => { try { const v = JSON.parse(localStorage.getItem(k) || '[]'); return Array.isArray(v) ? v : []; } catch { return []; } };
     const catalogFavorites = isTvApp && typeof tvCatalogFavorites !== 'undefined' ? tvCatalogFavorites : null;
    const watchedTitles = isTvApp && typeof tvWatchedTitles !== 'undefined' ? tvWatchedTitles : null;
    if (watchedTitles) watchedTitles.remember(read(HK));
     function save(k, v) {
         localStorage.setItem(k, JSON.stringify(v));
         if (k === FK) catalogFavorites?.dispatchEvent(new Event('change'));
     }
     const key = x => `${x.type || 'tv'}:${x.slug}`;
     const parse = (path = location.pathname) => {
         let m = path.match(EP);
         if (m) return { type: 'tv', slug: m[1], season: +m[2], episode: +m[3], url: path, showUrl: `/tv/${m[1]}` };
         m = path.match(TV);
         if (m) return { type: 'tv', slug: m[1], url: path, showUrl: path };
         m = path.match(MOVIE);
         return m ? { type: 'movie', slug: m[1], url: path, showUrl: path } : null;
     };
     function siteUrl(href, base = location.origin) {
         try {
             const url = new URL(href, base);
             return url.origin === location.origin && !url.username && !url.password ? url : null;
         } catch { return null; }
     }
     const fromLink = (href, base) => {
         const url = siteUrl(href, base);
         return url ? parse(url.pathname) : null;
     };

     const cnoPage = location.origin === CNO_ORIGIN;
     const cnoLibrary = createCnoLibrary();
     if (typeof tvCnoContext === 'object') tvCnoContext.library = cnoLibrary;

     let path = '', tracked = '';
     const shelfSignatures = new WeakMap();
     let resumeObserver = null, resumeTimeout = null;
     let episodeRequest;
     let seasonAdvance;
     let playerOrientation;
     let episodePreload;
     const tvPlayerWarmups = new Map();
     const tvSeriesStarts = new Map();
     const tvPreferredServers = new Map();
     const tvSavedArtwork = new WeakMap();
     let artworkCheck;
     let artworkCheckUrl;
     let artworkCheckAttempted = false;
     const frameMedia = new WeakMap();
     const frameRuntime = new WeakMap();
     const frameWatch = new WeakMap();
     const resumeFrames = new WeakSet();
     const introDbCache = new Map();
     const introDbRequests = new Set();
     let mobilePlayer;
     let nativeMovie;
     const offeredNativeFrames = new WeakSet();
     let mobileEpisodeLinks;
     let loadedEpisodeUrl = location.href;
     let watchSyncStatus = '';
     let watchSyncRequest;
     let watchSyncDue = 0;
     let watchSyncFollowUp = false;
     let watchSyncFailed = false;
     let watchSyncConfigured = Boolean(isTvApp || watchSyncCode());
     let homeSyncStarted = false;
     let favoriteSyncSeeded = false;
     let favoriteSyncCursor = '';

     if (cnoPage) {
         if (window === window.top) startCnoPage();
         return;
     }

     function title(info, root = document) {
         const selectors = ['.detail-title', '.heading-name', '.film-name', '.movie-title', '.detail_page h1', '.detail-info h1', 'h1'];
         for (const s of selectors) {
             const name = clean($(s, root)?.textContent);
             if (name && name.length < 150 && !/seasons and episodes/i.test(name)) return name;
         }
         return clean($('meta[property="og:title"]', root)?.content).split(/\s+[|–]\s+/)[0] || slugTitle(info.slug);
     }

     function tvPlaybackDetails(info, root) {
         if (!info) return {};
         let label = root ? title(info, root) : info.show || read(HK).find(item => item && key(item) === key(info))?.show;
         if (info.episode && typeof label === 'string') {
             label = label.replace(/^(?:Watch\s+)?(.+?)\s+(?:[-·:]\s*)?Season\s+\d+\s*[,·-]?\s*Episode\s+\d+$/i, '$1');
         }
         return {
             title: typeof label === 'string' && label || slugTitle(info.slug),
             detail: info.episode ? `Season ${info.season} · Episode ${info.episode}` : ''
         };
     }

     function tvPlaybackArtwork(source, pageUrl) {
         if (!source) return '';
         const url = siteUrl(source, pageUrl);
         if (!url || url.search || url.hash || !/^\/uploads\/(?:movies|tv)\//.test(url.pathname) ||
             !TV_BACKDROP_VARIANT.test(url.pathname)) return '';
         url.pathname = url.pathname.replace(TV_BACKDROP_VARIANT, '-backdrop-player.webp');
         return url.href;
     }

     function tvPlaybackMetadata(info, page, pageUrl = location.href, hint) {
         const metadata = tvPlaybackDetails(info, page);
         if (!info) return metadata;
         const wide = page && $('link[rel="preload"][as="image"][href$="-backdrop-player.webp"]', page)?.getAttribute('href');
         const artwork = tvPlaybackArtwork(wide, pageUrl) || tvPlaybackArtwork(page && image(page, pageUrl), pageUrl) ||
             tvPlaybackArtwork(hint, pageUrl) || tvPlaybackArtwork(info.poster, pageUrl);
         if (artwork) return { ...metadata, artwork };
         const watched = read(HK).find(item => item && key(item) === key(info));
         const savedArtwork = tvPlaybackArtwork(watched?.poster, pageUrl);
         if (savedArtwork) return { ...metadata, artwork: savedArtwork };
         const favorite = read(FK).find(item => item && key(item) === key(info));
         return { ...metadata, artwork: tvPlaybackArtwork(favorite?.poster, pageUrl) };
     }

     function image(root = document, pageUrl = location.href) {
         const selectors = [
             'img[src*="backdrop"]', 'img[data-src*="backdrop"]',
             'img[src*="episode"]', 'img[data-src*="episode"]',
             '.detail-cover img', '.film-poster img', '.movie-poster img',
             '.detail_page img', '.detail-info img', '.poster img',
             'meta[property="og:image"]'
         ];
         for (const s of selectors) {
             const el = $(s, root), src = el?.getAttribute('data-src') || el?.getAttribute('src') || el?.content;
             if (!src) continue;
             try { const u = new URL(src, pageUrl); if (/^https?:$/.test(u.protocol)) return u.href; } catch {}
         }
         return '';
     }

     function episodeName(info, link, root = document, pageUrl = location.href) {
         const el = link || $$('.episode-link[href]', root).find(a => fromLink(a.getAttribute('href'), pageUrl)?.url === info.url);
         return clean($('.ep-name-row', el)?.textContent);
     }

     function record(info, link, root = document, pageUrl = location.href) {
         if (!info) return;
         const list = read(HK), old = list.find(x => key(x) === key(info));
         const here = new URL(pageUrl).pathname === info.url;
         const item = {
             ...info,
             show: (here ? title(info, root) : '') || old?.show || slugTitle(info.slug),
             title: info.type === 'tv' ? episodeName(info, link, root, pageUrl) || old?.title || '' : '',
             poster: (here ? image(root, pageUrl) : '') || old?.poster || '',
             ...(sameWatch(old, info) && Number.isFinite(old.position) ?
                 { position: old.position, positionAt: old.positionAt, duration: old.duration, synced: old.synced } : {}),
             watchedAt: Date.now()
         };
         save(HK, [item, ...list.filter(x => key(x) !== key(info))].slice(0, 50));
     }

     function sameWatch(item, info) {
         return item && info && key(item) === key(info) && item.season === info.season && item.episode === info.episode;
     }

     function watchSyncCode() {
         if (typeof GM_getValue !== 'function') return null;
         return parseWatchSyncCode(GM_getValue(WATCH_SYNC_CODE, ''));
     }

     function parseWatchSyncCode(code) {
         if (typeof code !== 'string') return null;
         const parts = /^([a-z\d](?:[a-z\d-]{0,61}[a-z\d])?)\.([a-zA-Z0-9_-]{43})$/.exec(code.trim());
         return parts && { host: parts[1], token: parts[2] };
     }

     function browserWatchSync(code, changes, route = '/v1/watch') {
         return new Promise(resolve => {
             if (!code || typeof GM_xmlhttpRequest !== 'function') return resolve({ status: 204 });
             const url = 'https://rido-watch-sync.' + code.host + '.workers.dev' + route;
             GM_xmlhttpRequest({
                 method: 'POST', url, redirect: 'error', anonymous: true, timeout: 5000,
                 headers: { Authorization: 'Bearer ' + code.token, 'Content-Type': 'application/json' },
                 data: JSON.stringify(changes),
                 onload(response) {
                     if (response.finalUrl && response.finalUrl !== url) return resolve({ status: 0 });
                     if (route !== '/v1/watch' && route !== CNO_SYNC_ROUTE) return resolve({ status: response.status });
                     try { resolve({ status: response.status, data: JSON.parse(response.responseText) }); }
                     catch { resolve({ status: 0 }); }
                 },
                 onerror: () => resolve({ status: 0 }),
                 ontimeout: () => resolve({ status: 0 }),
                 onabort: () => resolve({ status: 0 })
             });
         });
     }

     function cnoTitleInfo(path) {
         const episode = /^\/watch\/show\/([1-9]\d{0,9})(?:-[^/]+)?\/(0|[1-9]\d{0,3})\/([1-9]\d{0,4})\/?$/.exec(path);
         const movie = /^\/(?:watch|movie)\/([1-9]\d{0,9})(?:-[^/]+)?\/?$/.exec(path);
         const show = /^\/show\/([1-9]\d{0,9})(?:-[^/]+)?\/?$/.exec(path);
         const titleId = Number((episode || movie || show)?.[1]);
         if (!titleId || titleId > 2147483647) return null;
         const type = movie ? 'movie' : 'tv';
         const season = episode ? Number(episode[2]) : type === 'tv' ? 1 : undefined;
         const number = episode ? Number(episode[3]) : type === 'tv' ? 1 : undefined;
         const watchPath = type === 'movie' ? `/watch/${titleId}` : `/watch/show/${titleId}/${season}/${number}`;
         return { id: `${type}:${titleId}`, type, titleId, season, episode: number, watchPath,
             favoritePath: type === 'movie' ? `/movie/${titleId}` : `/show/${titleId}`, isWatchPage: path.startsWith('/watch/') };
     }

     function cnoPoster(value) {
         try {
             const url = new URL(value);
             if (url.origin === 'https://image.tmdb.org' && !url.username && !url.password &&
                 /^\/t\/p\/(?:w185|w342|w500|original)\/[a-z\d_-]{1,80}\.(?:jpg|jpeg|png|webp)$/i.test(url.pathname)) {
                 return url.origin + url.pathname;
             }
         } catch { /* Artwork can be missing. */ }
         return '';
     }

     function createCnoLibrary() {
         let active, due = 0, retry = false, cursor = '';
         const sharedStorage = !isTvApp && typeof GM_getValue === 'function' && typeof GM_setValue === 'function';
         const shelves = { watch: ['watch', 'remove', 'clear'], favorite: ['favorite', 'unfavorite', 'clear-favorites'] };
         const shelf = ({ op }) => shelves.watch.includes(op) ? 'watch' : 'favorite';
         const storage = {
             read() {
                 try {
                     const raw = sharedStorage ? GM_getValue(CNO_LIBRARY_KEY, '') : localStorage.getItem(CNO_LIBRARY_KEY);
                     const result = JSON.parse(raw || '{}');
                     return { watch: result.watch || [], favorite: result.favorite || [], pending: result.pending || [] };
                 } catch { return { watch: [], favorite: [], pending: [] }; }
             },
             write(state) {
                 const value = JSON.stringify(state);
                 if (sharedStorage) GM_setValue(CNO_LIBRARY_KEY, value);
                 else localStorage.setItem(CNO_LIBRARY_KEY, value);
             }
         };

         function merge(kind, local, remote, pending, clearedAt = 0) {
             const entries = new Map(local.filter(row => row.at > clearedAt).map(row => [row.id, row]));
             for (const row of [...remote, ...pending]) {
                 if (!Number.isSafeInteger(row?.at)) continue;
                 if (row.op === shelves[kind][2]) {
                     clearedAt = Math.max(clearedAt, row.at);
                     for (const [id, item] of entries) if (item.at <= clearedAt) entries.delete(id);
                     continue;
                 }
                 const previous = entries.get(row.id);
                 if (row.at <= clearedAt || !CNO_ID.test(row.id) || (previous?.at || 0) > row.at ||
                     (previous?.at === row.at && previous.op === shelves[kind][1])) continue;
                 if (row.op === shelves[kind][1] || (row.op === kind && cnoTitleInfo(row.path)?.id === row.id)) {
                     entries.set(row.id, row);
                 }
             }
             const next = [...entries.values()].filter(row => row.op === kind).sort((a, b) => b.at - a.at);
             return kind === 'watch' ? next.slice(0, 50) : next;
         }

         function notify() {
             if (!cnoPage && HOME.test(location.pathname)) render();
         }

         function apply(change, urgent) {
             const state = storage.read();
             const kind = shelf(change);
             state[kind] = merge(kind, state[kind], [], [change]);
             state.pending = state.pending.filter(row => shelf(row) !== kind || (change.id && row.id !== change.id));
             state.pending.push(change);
             try { storage.write(state); } catch { return; }
             if (urgent) { notify(); sync(true); }
         }

         function sync(urgent = false) {
             if (active || (Date.now() < due && (!urgent || retry))) return active;
             const code = !isTvApp && watchSyncCode();
             if (!isTvApp && !code) return;
             const before = storage.read();
             const pending = before.pending.slice(0, 8);
             const changes = [{ op: 'favorites-sync', after: cursor }, ...pending];
             due = Date.now() + WATCH_SYNC_INTERVAL_MS;
             const request = isTvApp ? tvWatchSync('sync-cno', changes) : browserWatchSync(code, changes, CNO_SYNC_ROUTE);
             let more = false;
             active = request.then(({ status, data }) => {
                 if (!isTvApp) {
                     const current = watchSyncCode();
                     if (current?.host !== code.host || current?.token !== code.token) return;
                 }
                 if (status === 204) return;
                 if (status !== 200 || !Number.isSafeInteger(data?.clearedAt) || !Array.isArray(data.entries) ||
                     !Number.isSafeInteger(data.favorites?.clearedAt) || !Array.isArray(data.favorites.entries)) throw new Error('CNO sync unavailable');
                 const state = storage.read();
                 const sent = new Set(pending.map(change => JSON.stringify(change)));
                 state.pending = state.pending.filter(change => !sent.has(JSON.stringify(change)));
                 state.watch = merge('watch', state.watch, data.entries, state.pending.filter(change => shelf(change) === 'watch'), data.clearedAt);
                 state.favorite = merge('favorite', state.favorite, data.favorites.entries,
                     state.pending.filter(change => shelf(change) === 'favorite'), data.favorites.clearedAt);
                 storage.write(state);
                 const next = data.favorites.next;
                 cursor = typeof next === 'string' && next > cursor && CNO_ID.test(next) ? next : '';
                 more = Boolean(cursor) || state.pending.length > 0;
                 retry = false;
                 notify();
             }).catch(() => {
                 retry = true;
                 due = Date.now() + WATCH_SYNC_RETRY_MS;
             }).finally(() => {
                 active = undefined;
                 if (more) sync(true);
             });
             return active;
         }

         function rows(kind) {
             return storage.read()[kind].flatMap(row => {
                 const info = cnoTitleInfo(row.path);
                 if (!info) return [];
                 const show = clean(row.show || row.title) || 'CNO title';
                 return [{ ...info, provider: 'cno', slug: String(info.titleId), url: CNO_ORIGIN + info.watchPath,
                     show, title: kind === 'favorite' ? show : '', poster: cnoPoster(row.poster),
                     position: row.seconds, duration: row.duration, watchedAt: row.at, addedAt: row.at }];
             });
         }

         return { rows, sync,
             receive(message) {
                 const info = typeof message?.path === 'string' && cnoTitleInfo(message.path);
                 if (!info?.isWatchPage) return;
                 if (message.kind === 'favorite' && typeof message.favorite === 'boolean') {
                     this.setFavorite(info, message.title, message.poster, message.favorite);
                 } else if (message.kind === 'watch') {
                     this.checkpoint(info, message.title, message.poster, message.seconds, message.duration, message.urgent === true);
                 }
             },
             playback(info) {
                 const saved = rows('watch').find(row => row.id === info.id);
                 const favorite = rows('favorite').find(row => row.id === info.id);
                 return { ...info, ...(saved || {}), favorite: Boolean(favorite),
                     title: saved?.show || favorite?.title || info.title, poster: saved?.poster || favorite?.poster || info.poster };
             },
             favorite(id) { return storage.read().favorite.some(row => row.id === id); },
             setFavorite(info, title, poster, favorite) {
                 const at = Date.now();
                 apply(favorite ? { at, op: 'favorite', id: info.id, path: info.favoritePath,
                     title: clean(title).slice(0, 150), poster: cnoPoster(poster) } : { at, op: 'unfavorite', id: info.id }, true);
             },
             checkpoint(info, title, poster, seconds, duration, urgent) {
                 if (!info.isWatchPage || !Number.isFinite(seconds) || seconds < 1 || seconds > MAX_WATCH_SECONDS) return;
                 apply({ at: Date.now(), op: 'watch', id: info.id, path: info.watchPath,
                     show: clean(title).slice(0, 150), poster: cnoPoster(poster), seconds,
                     ...(validWatchDuration(duration) ? { duration } : {}) }, urgent);
             },
             remove(item, kind) { apply({ at: Date.now(), op: shelves[kind][1], id: item.id }, true); },
             clear(kind) { apply({ at: Date.now(), op: shelves[kind][2] }, true); }
         };
     }

     function startCnoPage() {
         const native = window.ridoCnoPlayback;
         const initial = typeof ridoCnoInitial === 'object' ? ridoCnoInitial : null;
         const lifecycle = new AbortController();
         const events = { signal: lifecycle.signal };
         const started = cnoTitleInfo(location.pathname);
         let resume = initial?.seconds >= 1 ? initial.seconds : undefined;
         let resumeId = started?.watchPath;
         let lookingUpResume = !native && location.hash === '#rido-resume';
         let videoSession, favoriteButton, favoriteOverride;
         if (!native && typeof GM_registerMenuCommand === 'function') {
             GM_registerMenuCommand('Rido · Sync devices', configureWatchSync);
         }
         if (!native) {
             const lookUpResume = () => {
                 if (!lookingUpResume) return;
                 resume = cnoLibrary.rows('watch').find(row => row.watchPath === resumeId)?.position;
                 lookingUpResume = false;
                 refreshCnoPage();
             };
             if (lookingUpResume) {
                 // Fetch the newest cross-device checkpoint before any local player events can overwrite it.
                 Promise.resolve(cnoLibrary.sync()).then(lookUpResume);
             } else cnoLibrary.sync();
         }
         const playerTimer = setInterval(refreshCnoPage, 1000);
         const syncTimer = native ? null : setInterval(() => { if (!document.hidden) cnoLibrary.sync(); }, WATCH_SYNC_INTERVAL_MS);
         window.addEventListener('pagehide', closeCnoPage, events);
         window.addEventListener('rido-cno-checkpoint', flushCnoCheckpoint, events);
         document.addEventListener('visibilitychange', onCnoVisibility, events);
         refreshCnoPage();

         function metadata(info) {
             const sameTitle = initial?.titleId === info.titleId && initial?.type === info.type;
             const pageTitle = clean(document.title).replace(/^Watch\s+/i, '').split(/\s+(?:Season\s+\d+\s+Episode|[·|])/i)[0];
             return { title: (sameTitle && initial.title) || pageTitle || 'CNO title',
                 poster: cnoPoster(sameTitle && initial.poster) || cnoPoster($('meta[property="og:image"]')?.content) };
         }

         function send(info, kind, fields) {
             const { title, poster } = metadata(info);
             if (native) {
                 try { native.postMessage(JSON.stringify({ kind, path: info.watchPath, title, poster, ...fields })); } catch {}
             } else if (kind === 'favorite') cnoLibrary.setFavorite(info, title, poster, fields.favorite);
             else cnoLibrary.checkpoint(info, title, poster, fields.seconds, fields.duration, fields.urgent);
         }

         function refreshCnoPage() {
             const info = cnoTitleInfo(location.pathname);
             const video = info?.isWatchPage && $('video');
             if (video !== videoSession?.video || info?.watchPath !== videoSession?.info.watchPath) {
                 videoSession?.events.abort();
                 videoSession = undefined;
                 if (video) {
                     videoSession = { video, info, events: new AbortController(), seenPlaying: !video.paused, saved: 0 };
                     const options = { signal: videoSession.events.signal };
                     video.addEventListener('playing', onCnoPlaying, options);
                     video.addEventListener('pause', flushCnoCheckpoint, options);
                     video.addEventListener('seeked', flushCnoCheckpoint, options);
                     video.addEventListener('ended', flushCnoCheckpoint, options);
                 }
             }
             if (video && resumeId === info.watchPath && resume >= 1 && video.readyState >= 1 && validWatchDuration(video.duration)) {
                 if (resume < video.duration - 2) video.currentTime = resume;
                 resume = undefined;
             }
             if (video && !video.paused) {
                 videoSession.seenPlaying = true;
                 if (Math.abs(video.currentTime - videoSession.saved) >= WATCH_CHECKPOINT_SECONDS) saveCnoVideo(false);
             }
             if (native && video) styleCnoDock(video);
             if (info && document.body) mountCnoFavorite(info);
             else favoriteButton?.remove();
         }

         function styleCnoDock(video) {
             const player = video.closest('.pl');
             const timeline = $('.vds-time-slider', player)?.closest('.vds-controls-group');
             const transport = timeline?.nextElementSibling;
             if (!player || !transport?.matches('.vds-controls-group') || timeline.dataset.ridoCnoDock) return;
             player.dataset.ridoCnoPlayer = '';
             player.dataset.testSkedpal ||= 'rido-cno-video-player';
             timeline.dataset.ridoCnoDock = 'timeline';
             timeline.dataset.testSkedpal = 'rido-cno-glass-timeline';
             transport.dataset.ridoCnoDock = 'transport';
             transport.dataset.testSkedpal = 'rido-cno-glass-transport';
         }

         function onCnoPlaying() {
             if (videoSession) videoSession.seenPlaying = true;
         }

         function saveCnoVideo(urgent) {
             if (lookingUpResume || !videoSession?.seenPlaying) return;
             const { video, info, saved } = videoSession;
             if (cnoTitleInfo(location.pathname)?.watchPath !== info.watchPath || video.currentTime < 1 ||
                 (Math.abs(video.currentTime - saved) < .5 && !urgent)) return;
             videoSession.saved = video.currentTime;
             send(info, 'watch', { seconds: video.currentTime, duration: video.duration, urgent });
         }

         function flushCnoCheckpoint() { saveCnoVideo(true); }

         function onCnoVisibility() {
             if (document.hidden) flushCnoCheckpoint();
             else if (!native) cnoLibrary.sync();
         }

         function mountCnoFavorite(info) {
             const parent = $('.vds-controls > .vds-controls-group') || (!native ? document.body : null);
             if (!parent) return;
             if (!favoriteButton) {
                 favoriteButton = document.createElement('button');
                 favoriteButton.type = 'button';
                 favoriteButton.className = 'tm-rido-cno-favorite';
                 favoriteButton.dataset.testSkedpal = 'rido-cno-favorite';
                 favoriteButton.addEventListener('click', onCnoFavorite, events);
             }
             const active = native ? (favoriteOverride?.id === info.id ? favoriteOverride.active :
                 initial?.titleId === info.titleId && initial.type === info.type && initial.favorite === true) : cnoLibrary.favorite(info.id);
             favoriteButton.textContent = active ? '♥ Favorited' : '♡ Favorite';
             favoriteButton.setAttribute('aria-pressed', String(Boolean(active)));
             if (parent === document.body) favoriteButton.style.cssText = 'position:fixed;inset:auto 12px 12px auto;z-index:1000';
             else favoriteButton.removeAttribute('style');
             if (favoriteButton.parentElement !== parent) parent.append(favoriteButton);
         }

         function onCnoFavorite(event) {
             if (!event.isTrusted) return;
             const info = cnoTitleInfo(location.pathname);
             if (!info) return;
             const favorite = favoriteButton.getAttribute('aria-pressed') !== 'true';
             favoriteOverride = { id: info.id, active: favorite };
             send(info, 'favorite', { favorite });
             mountCnoFavorite(info);
         }

         function closeCnoPage(event) {
             flushCnoCheckpoint();
             if (event.persisted) return;
             lifecycle.abort();
             videoSession?.events.abort();
             clearInterval(playerTimer);
             clearInterval(syncTimer);
             favoriteButton?.remove();
         }
     }

     async function approveTvPairing() {
         const code = watchSyncCode();
         if (!code) {
             alert('Connect sync on this device before pairing a TV.');
             return;
         }
         const entered = prompt('Enter the pairing code shown on your TV.');
         if (entered === null) return;
         const id = entered.trim().toUpperCase();
         if (!/^[A-F0-9]{10}$/.test(id)) {
             alert('Check the pairing code shown on your TV.');
             return;
         }
         const { status } = await browserWatchSync(code, [], '/v1/pair/' + id + '/approve');
         alert(status === 204 ? 'Approved. Your TV will reconnect in a moment.'
             : status === 410 ? 'This pairing code has expired. Open a new QR code on the TV.'
                 : 'Couldn’t approve the TV. Check the relay connection and try again.');
     }

     function watchSyncLabel() {
         return watchSyncStatus || (isTvApp && !watchSyncConfigured ? 'Reconnect sync' : 'Sync devices');
     }

     function setWatchSyncStatus(status) {
         watchSyncStatus = status;
         const button = $('[data-test-skedpal="rido-watch-sync"]');
         if (button) {
             button.textContent = watchSyncLabel();
             button.setAttribute('aria-label', watchSyncLabel() + SYNC_BUTTON_LABEL);
         }
     }

     async function configureWatchSync() {
         if (isTvApp) {
             const { status } = await tvWatchSync('settings');
             if (status === 304) return;
             if (status !== 200) {
                 watchSyncConfigured = false;
                 setWatchSyncStatus(status === 204 ? '' : 'Sync unavailable');
                 return;
             }
         } else {
             const hasCode = Boolean(watchSyncCode());
             const entered = prompt(hasCode
                 ? 'Enter a new Rido sync code, or leave blank to disconnect this device.'
                 : 'Enter your Rido sync code.');
             if (entered === null) return;
             if (!entered.trim() && hasCode) {
                 GM_setValue(WATCH_SYNC_CODE, '');
                 watchSyncConfigured = false;
                 setWatchSyncStatus('');
                 return;
             }
             const code = parseWatchSyncCode(entered);
             if (!code) { setWatchSyncStatus('Invalid sync code'); return; }
             setWatchSyncStatus('Connecting…');
             const { status } = await browserWatchSync(code, []);
             if (status !== 200) {
                 setWatchSyncStatus(status === 401 ? 'Invalid sync code' : 'Sync unavailable');
                 return;
             }
             GM_setValue(WATCH_SYNC_CODE, code.host + '.' + code.token);
         }
         if (cnoPage) { cnoLibrary.sync(true); return; }
         watchSyncConfigured = true;
         favoriteSyncSeeded = false;
         favoriteSyncCursor = '';
         for (const item of read(HK)) {
             if (item.positionAt > Date.now() - 30 * 86400_000 && Number.isFinite(item.position)) {
                 queueWatchChange(watchChange(item));
             }
         }
         watchSyncDue = 0;
         syncWatchHistory();
     }

     function watchChange(item) {
         return { op: 'watch', id: key(item), at: item.positionAt,
             path: item.url, seconds: item.position, show: item.show, title: item.title, poster: item.poster };
     }

     function validWatchDuration(duration) {
         return Number.isFinite(duration) && duration > 0 && duration <= MAX_WATCH_SECONDS;
     }

     function saveWatchPosition(info, position, urgent, duration) {
         let list = read(HK);
         let item = list.find(row => sameWatch(row, info));
         if (!item) {
             record(info);
             list = read(HK);
             item = list.find(row => sameWatch(row, info));
         }
         if (!item) return;
         const at = Date.now();
         const updated = { ...item, position, positionAt: at, watchedAt: at };
         if (validWatchDuration(duration)) updated.duration = duration;
         save(HK, [updated, ...list.filter(row => key(row) !== key(info))].slice(0, 50));
        watchedTitles?.remember([updated]);
         queueWatchChange(watchChange(updated), urgent);
     }

     function queueWatchChange(change, flush = false) {
         queueSyncChange(WATCH_SYNC_QUEUE, change, flush);
     }

     function queueSyncChange(prefix, change, flush = false) {
         if (!watchSyncConfigured) return;
         const storageKey = prefix + (change.id || 'clear');
         try { save(storageKey, change); } catch { /* The local history still works with a full storage quota. */ }
         if (flush) syncWatchHistory(true);
     }

     function pendingWatchChanges() {
         const watch = [], favorites = [];
         for (let i = 0; i < localStorage.length; i++) {
             const storageKey = localStorage.key(i);
             const target = storageKey?.startsWith(FAVORITE_SYNC_QUEUE) ? favorites :
                 storageKey?.startsWith(WATCH_SYNC_QUEUE) ? watch : null;
             if (!target) continue;
             const raw = localStorage.getItem(storageKey);
             try {
                 const change = JSON.parse(raw);
                 if (Number.isSafeInteger(change?.at)) target.push({ storageKey, raw, change });
             } catch { /* Ignore damaged entries. */ }
         }
         const byTime = (a, b) => a.change.at - b.change.at;
         const watchBatch = watch.sort(byTime).slice(0, favorites.length ? 4 : 8);
         const favoriteBatch = favorites.sort(byTime).slice(0, 8 - watchBatch.length);
         return { pending: [...watchBatch, ...favoriteBatch], favoriteBacklog: favorites.length > favoriteBatch.length };
     }

     function syncedArtwork(value) {
         try {
             const image = new URL(value);
             if (RIDO_ORIGINS.includes(image.origin) && !image.username && !image.password &&
                 image.pathname.startsWith('/uploads/')) return image.origin + image.pathname;
         } catch { /* An entry can display without artwork. */ }
         return '';
     }

     function mergeWatchHistory(state) {
         const rows = read(HK);
         const entries = new Map(state.entries.map(entry => [entry.id, entry]));
         const merged = new Map(rows.filter(row => row.watchedAt > state.clearedAt &&
             !(row.synced && !entries.has(key(row)))).map(row => [key(row), row]));
         for (const entry of state.entries) {
             const old = merged.get(entry.id);
             if ((old?.positionAt || 0) > entry.at) continue;
             if (entry.op === 'remove') {
                 if ((old?.watchedAt || 0) <= entry.at) merged.delete(entry.id);
                 continue;
             }
             const info = typeof entry.path === 'string' && parse(entry.path);
             if (!info || key(info) !== entry.id || !Number.isFinite(entry.seconds) || entry.seconds < 1) continue;
             merged.set(entry.id, { ...info, show: typeof entry.show === 'string' && entry.show || slugTitle(info.slug),
                 title: typeof entry.title === 'string' ? entry.title : '', poster: syncedArtwork(entry.poster),
                 watchedAt: entry.at, position: entry.seconds, positionAt: entry.at, synced: true,
                 ...(sameWatch(old, info) && validWatchDuration(old.duration) ? { duration: old.duration } : {}) });
         }
         const next = [...merged.values()].sort((a, b) => b.watchedAt - a.watchedAt).slice(0, 50);
         if (JSON.stringify(rows) !== JSON.stringify(next)) {
             save(HK, next);
            watchedTitles?.remember(next);
             if (!mobilePlayer) render();
         }
     }

     function favoriteChange(item) {
         return { op: 'favorite', id: key(item), at: item.addedAt || 1, path: item.url,
             title: typeof item.title === 'string' ? item.title.slice(0, 150) : '', poster: syncedArtwork(item.poster) };
     }

     function seedFavorites() {
         if (favoriteSyncSeeded) return;
         favoriteSyncSeeded = true;
         for (const row of read(FK)) {
             if (row && !row.synced && FAVORITE_SYNC_ID.test(key(row)) && !localStorage.getItem(FAVORITE_SYNC_QUEUE + key(row))) {
                 queueSyncChange(FAVORITE_SYNC_QUEUE, favoriteChange(row));
                 watchSyncFollowUp = true;
             }
         }
     }

     function mergeFavorites(state) {
         if (localStorage.getItem(FAVORITE_SYNC_QUEUE + 'clear')) return;
         const rows = read(FK);
         const hasPending = id => Boolean(localStorage.getItem(FAVORITE_SYNC_QUEUE + id));
         const merged = new Map(rows.filter(row => row && ((row.addedAt || 1) > state.clearedAt ||
             hasPending(key(row)))).map(row => [key(row), row]));
         for (const entry of state.entries) {
             if (!Number.isSafeInteger(entry?.at) || entry.at <= state.clearedAt || !FAVORITE_SYNC_ID.test(entry.id) || hasPending(entry.id)) continue;
             const old = merged.get(entry.id);
             if ((old?.addedAt || 0) > entry.at) continue;
             if (entry.op === 'unfavorite') {
                 merged.delete(entry.id);
                 continue;
             }
             if (entry.op !== 'favorite' || typeof entry.path !== 'string') continue;
             const info = parse(entry.path);
             if (!info || info.episode || key(info) !== entry.id || entry.path !== '/' + info.type + '/' + info.slug) continue;
             merged.set(entry.id, { type: info.type, slug: info.slug, url: info.url,
                 title: typeof entry.title === 'string' && entry.title || old?.title || slugTitle(info.slug),
                 poster: syncedArtwork(entry.poster) || old?.poster || '', addedAt: entry.at, synced: true });
         }
         const next = [...merged.values()].sort((a, b) => b.addedAt - a.addedAt);
         if (JSON.stringify(rows) !== JSON.stringify(next)) {
             save(FK, next);
             updateButton();
             render();
         }
     }

     function syncWatchHistory(flush = false) {
         if (!watchSyncConfigured || (Date.now() < watchSyncDue && (!flush || watchSyncFailed))) return;
         if (watchSyncRequest) {
             watchSyncFollowUp ||= flush;
             return;
         }
         const { pending, favoriteBacklog } = pendingWatchChanges();
         const changes = [{ op: 'favorites-sync', after: favoriteSyncCursor }, ...pending.map(item => item.change)];
         const initialHomeSync = isTvApp && HOME.test(location.pathname) && !homeSyncStarted;
         if (initialHomeSync) {
             homeSyncStarted = true;
             document.documentElement.setAttribute('data-rido-tv-home-sync-pending', '');
         }
         const request = isTvApp ? tvWatchSync('sync', changes) : browserWatchSync(watchSyncCode(), changes);
         watchSyncDue = Date.now() + WATCH_SYNC_INTERVAL_MS;
         watchSyncRequest = request.then(({ status, data }) => {
             if (status === 200 && Number.isSafeInteger(data?.clearedAt) && Array.isArray(data.entries)) {
                 const favorites = data.favorites;
                 const supportsFavorites = Number.isSafeInteger(favorites?.clearedAt) && Array.isArray(favorites.entries);
                 for (const { storageKey, raw } of pending) {
                     if (!supportsFavorites && storageKey.startsWith(FAVORITE_SYNC_QUEUE)) continue;
                     if (localStorage.getItem(storageKey) === raw) localStorage.removeItem(storageKey);
                 }
                 if (!watchSyncFollowUp) mergeWatchHistory(data);
                 if (supportsFavorites) {
                     mergeFavorites(favorites);
                     const next = favorites.next;
                     favoriteSyncCursor = typeof next === 'string' && next > favoriteSyncCursor && FAVORITE_SYNC_ID.test(next) ? next : '';
                     if (!favoriteSyncCursor) seedFavorites();
                     watchSyncFollowUp ||= Boolean(favoriteSyncCursor) || favoriteBacklog;
                 }
                 watchSyncFailed = false;
                 setWatchSyncStatus('Synced');
                 return;
             }
             watchSyncFailed = true;
             if (status === 204) watchSyncConfigured = false;
             else watchSyncDue = Date.now() + WATCH_SYNC_RETRY_MS;
             setWatchSyncStatus(status === 204 ? '' : status === 401 ? 'Check sync code' : 'Sync offline');
         }).catch(() => {
             watchSyncFailed = true;
             watchSyncDue = Date.now() + WATCH_SYNC_RETRY_MS;
             setWatchSyncStatus('Sync offline');
         }).finally(() => {
             watchSyncRequest = null;
             const followUp = watchSyncFollowUp;
             watchSyncFollowUp = false;
             if (followUp && !watchSyncFailed && watchSyncConfigured) {
                 syncWatchHistory(true);
             } else if (isTvApp && HOME.test(location.pathname)) {
                 const root = document.documentElement;
                 const pending = root.hasAttribute('data-rido-tv-home-sync-pending');
                 const unavailable = watchSyncFailed && watchSyncConfigured;
                 const changed = unavailable !== root.hasAttribute('data-rido-tv-home-sync-unavailable');
                 root.removeAttribute('data-rido-tv-home-sync-pending');
                 root.toggleAttribute('data-rido-tv-home-sync-unavailable', unavailable);
                 if (pending || changed) window.dispatchEvent(new Event('rido-tv-home-sync-settled'));
             }
         });
     }

     function track() {
         const info = parse();
         if (!info || (info.type === 'tv' && !info.episode)) return;
         if (tracked !== location.pathname) { tracked = location.pathname; record(info); }

         const list = read(HK), old = list.find(x => key(x) === key(info));
         if (!old) return;
         const updated = { ...old, show: title(info), poster: image() || old.poster, title: info.type === 'tv' ? episodeName(info) || old.title : '' };
         if (updated.show !== old.show || updated.poster !== old.poster || updated.title !== old.title) {
             save(HK, list.map(x => x === old ? updated : x));
         }
     }

     function favorite() {
         const info = parse();
         if (info) toggleFavorite(info, title(info), image());
     }

     function toggleFavorite(info, name, poster) {
         const list = read(FK), exists = list.some(x => key(x) === key(info));
         const addedAt = Date.now();
         const item = { type: info.type, slug: info.slug, url: info.showUrl, title: name, poster, addedAt };
         save(FK, exists ? list.filter(x => key(x) !== key(info)) : [item, ...list]);
         queueSyncChange(FAVORITE_SYNC_QUEUE, exists ? { op: 'unfavorite', id: key(info), at: addedAt } : favoriteChange(item), true);
         updateButton();
         render();
     }

     function favoriteInfoForCard(href) {
         const info = fromLink(href);
         if (!info || !FAVORITE_SYNC_ID.test(key(info))) return null;
         return { ...info, showUrl: '/' + info.type + '/' + info.slug };
     }

     if (catalogFavorites) {
         catalogFavorites.store = {
             has(href) {
                 const info = favoriteInfoForCard(href);
                 return info ? read(FK).some(item => key(item) === key(info)) : null;
             },
             toggle(href, name, artwork) {
                 const info = favoriteInfoForCard(href);
                 if (info) toggleFavorite(info, clean(name).slice(0, 150) || slugTitle(info.slug),
                     syncedArtwork(siteUrl(artwork, location.href)?.href));
             }
         };
         catalogFavorites.dispatchEvent(new Event('ready'));
     }

     function updateButton() {
         const info = parse(), btn = $('#tm-fav-btn');
         if (!info || !btn) return;
         const active = read(FK).some(x => key(x) === key(info));
         btn.textContent = active ? '♥ Favorited' : '♡ Favorite';
         btn.classList.toggle('active', active);
     }

     function setupButton() {
         const info = parse();
         if (!info || info.episode) return;

         const controls = $$('button, a').filter(el => /^(?:[♥♡]\s*)?Like$|^\+?\s*Add$/i.test(clean(el.textContent)) && el.id !== 'tm-fav-btn');
         const anchor = controls[0];
         if (!anchor) return;

         controls.forEach(el => { el.style.setProperty('display', 'none', 'important'); el.dataset.tmHidden = '1'; });

         let btn = $('#tm-fav-btn');
         if (!btn) {
             btn = document.createElement('button');
             btn.id = 'tm-fav-btn';
             btn.type = 'button';
             btn.onclick = favorite;
         }
         if (btn.parentElement !== anchor.parentElement) anchor.before(btn);
         updateButton();

         const list = read(FK), old = list.find(x => key(x) === key(info));
         if (old) {
             const updated = { ...old, title: title(info), poster: image() || old.poster };
             if (updated.title !== old.title || updated.poster !== old.poster) {
                 save(FK, list.map(x => x === old ? updated : x));
             }
         }
     }

     function remove(item, type) {
         if (item.provider === 'cno') {
             cnoLibrary.remove(item, type === 'favorite' ? 'favorite' : 'watch');
             return;
         }
         const k = type === 'favorite' ? FK : HK;
         save(k, read(k).filter(x => key(x) !== key(item)));
         if (type === 'history') queueWatchChange({ op: 'remove', id: key(item), at: Date.now() }, true);
         else queueSyncChange(FAVORITE_SYNC_QUEUE, { op: 'unfavorite', id: key(item), at: Date.now() }, true);
         render();
     }

     function visibleSavedCards(type) {
         const shelf = type === 'history' ? '#tm-history' : '#tm-favorites';
         return $$(shelf + ' .tm-card').filter(link => link.getClientRects().length);
     }

     function focusAfterRemoval(type, index) {
         requestAnimationFrame(function restoreFocus() {
             const history = type === 'history';
             const cards = visibleSavedCards(type);
             const target = cards[Math.min(Math.max(index, 0), cards.length - 1)] ||
                 (history && $('.rido-tv-main .rido-tv-feature-card')) ||
                 $(history ? '.rido-tv-rail [data-rido-tv-nav="home"]' : '.rido-tv-rail [data-rido-tv-nav="list"]');
             target?.focus({ preventScroll: true });
             target?.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
         });
     }

     function playerWrapper() {
         return mobilePlayer?.wrapper || $(PLAYER_WRAPPER) || $(MOVIE_PLAYER_WRAPPER);
     }

     function playerContainer(wrapper) {
         return $(PLAYER_CONTAINER + ', .tm-rido-mobile-player-container', wrapper) || null;
     }

     function activePlayerFrame(wrapper) {
         return $('iframe[src]:not(.' + PRELOADED_FRAME_CLASS + ')', playerContainer(wrapper));
     }

     function episodeCard(page, pageUrl, episode, selector = SEASON_EPISODE_LINK) {
         return $$(selector, page).find(link => {
             const target = fromLink(link.getAttribute('href'), pageUrl);
             return target?.slug === episode.slug && target.season === episode.season &&
                 target.episode === episode.episode;
         });
     }

     const episodeOrder = (first, second) => first.season - second.season || first.episode - second.episode;

     function collectEpisodeLinks(page, pageUrl, includeSeason = false) {
         const info = fromLink(pageUrl);
         if (!info?.episode) return {};
         function collect(selector, restrictNextToSeason = false) {
             const links = {};
             for (const link of $$(selector, page)) {
                 const url = siteUrl(link.getAttribute('href'), pageUrl);
                 const target = url && parse(url.pathname);
                 if (!target?.episode || target.slug !== info.slug ||
                     (restrictNextToSeason && target.season > info.season)) continue;
                 const comparison = episodeOrder(target, info);
                 if (!comparison) continue;
                 const direction = comparison < 0 ? 'previous' : 'next';
                 const current = links[direction];
                 if (!current || (comparison < 0 ? episodeOrder(target, current.target) > 0 : episodeOrder(target, current.target) < 0)) {
                     links[direction] = { url, target, name: clean($('.ep-name-row', link)?.textContent) };
                 }
             }
             return links;
         }
         const nav = collect('#video-ui-container .player-nav a.episode-link[href]');
         const season = collect(SEASON_EPISODE_LINK, true);
         for (const [direction, entry] of Object.entries(nav)) {
             const listed = season[direction];
             if (!entry.name && listed && episodeOrder(entry.target, listed.target) === 0) entry.name = listed.name;
         }
         const links = includeSeason ? { ...season, ...nav } : nav;
         links.next ||= season.next;
         if (!links.next) {
             const nextSeason = $$(SEASON_TAB, page)
                 .map(tab => Number(tab.dataset.seasonNumber))
                 .filter(number => Number.isInteger(number) && number > info.season)
                 .sort((first, second) => first - second)[0];
             if (nextSeason) {
                 const target = { ...info, season: nextSeason, episode: 1 };
                 links.nextSeason = {
                     source: new URL(pageUrl).href,
                     target,
                     listed: listedEpisode(page, pageUrl, target)
                 };
             }
         }
         return links;
     }

     function currentEpisodeLinks() {
         if (mobilePlayer) return mobilePlayer.links;
         if (mobileEpisodeLinks?.href === location.href) return mobileEpisodeLinks.links;
         return collectEpisodeLinks(document, location.href, useMobilePlayback());
     }

     function episodeLinks() {
         const links = currentEpisodeLinks();
         const nextSeason = links.nextSeason;
         if (!nextSeason) return links;
         const next = nextSeason.listed || (seasonAdvance?.source === nextSeason.source &&
             seasonAdvance.season === nextSeason.target.season && seasonAdvance.next);
         return next ? { ...links, next } : links;
     }

     function clearSeasonAdvance() {
         seasonAdvance?.request.abort();
         seasonAdvance = undefined;
     }

     function listedEpisode(page, pageUrl, target, selector) {
         const card = episodeCard(page, pageUrl, target, selector);
         const url = card && siteUrl(card.getAttribute('href'), pageUrl);
         return url ? { url, target: parse(url.pathname), name: clean($('.ep-name-row', card)?.textContent) } : null;
     }

     async function fetchSeasonMarkup(source, target, signal) {
         const url = siteUrl(target.showUrl + '/season-' + target.season, source);
         if (!url || signal.aborted) return null;
         try {
             const response = await fetch(url, {
                 signal: AbortSignal.any([signal, AbortSignal.timeout(SEASON_TAB_TIMEOUT_MS)]),
                 redirect: 'error',
                 headers: { Accept: 'application/json', 'X-Requested-With': 'XMLHttpRequest', 'X-Content-Mode': 'episodes_only' }
             });
             if (!response.ok) return null;
             const data = await response.json();
             if (data?.success !== true || typeof data.episodesHtml !== 'string' || data.episodesHtml.length > 512_000) return null;
             const page = new DOMParser().parseFromString(data.episodesHtml, 'text/html');
             return { page, url };
         } catch {
             return null;
         }
     }

     async function fetchSeasonPremiere(source, target, signal) {
         const season = await fetchSeasonMarkup(source, target, signal);
         return season ? listedEpisode(season.page, season.url.href, target, 'a.episode-link[href]') : null;
     }

     function episodePickerEntries(page, pageUrl, info, selector = SEASON_EPISODE_LINK) {
         const entries = new Map();
         for (const card of $$(selector, page)) {
             const url = siteUrl(card.getAttribute('href'), pageUrl);
             const target = url && parse(url.pathname);
             if (!target?.episode || target.slug !== info.slug || target.season !== info.season || entries.has(target.episode)) continue;
             entries.set(target.episode, { url, number: target.episode,
                 name: clean($('.ep-name-row', card)?.textContent).slice(0, 160) });
         }
         return [...entries.values()].sort((a, b) => a.number - b.number);
     }

     function updateEpisodePickerCatalog(launch, page, pageUrl, info) {
         if (!info.episode) return;
         const catalog = launch.episodeCatalog?.slug === info.slug ? launch.episodeCatalog
             : { slug: info.slug, seasons: [], episodes: new Map() };
         const numbers = $$(SEASON_TAB, page).map(button => Number(button.dataset.seasonNumber));
         catalog.seasons = [...new Set([...catalog.seasons, info.season, ...numbers])]
             .filter(number => Number.isInteger(number) && number >= 0 && number <= 9999).sort((a, b) => a - b);
         const episodes = episodePickerEntries(page, pageUrl, info);
         if (episodes.length) catalog.episodes.set(info.season, episodes);
         launch.episodeCatalog = catalog;
     }

     function loadSeasonTab(page, source, target, signal) {
         const listed = listedEpisode(page, source, target);
         if (listed || signal.aborted) return Promise.resolve(listed);
         const root = $(SEASON_SECTION, page);
         const tabs = $$(SEASON_TAB, page);
         const tab = tabs.find(button => Number(button.dataset.seasonNumber) === target.season);
         if (!root || !tab) return Promise.resolve(null);
         const active = page === document && tabs.find(button => button.classList.contains('active'));

         return new Promise(resolve => {
             const observer = new MutationObserver(checkEpisodes);
             const timeout = setTimeout(cancel, SEASON_TAB_TIMEOUT_MS);

             function finish(next) {
                 clearTimeout(timeout);
                 observer.disconnect();
                 signal.removeEventListener('abort', cancel);
                 if (!signal.aborted && active && active !== tab && active.isConnected &&
                     tab.classList.contains('active')) active.click();
                 resolve(next);
             }

             function cancel() {
                 finish(null);
             }

             function checkEpisodes() {
                 const next = listedEpisode(page, source, target);
                 if (next) finish(next);
             }

             signal.addEventListener('abort', cancel, { once: true });
             observer.observe(root, { childList: true, subtree: true });
             tab.click();
             checkEpisodes();
         });
     }

     async function loadSeasonInFrame(source, target, signal) {
         if (signal.aborted) return null;
         const frame = document.createElement('iframe');
         frame.hidden = true;
         frame.name = SEASON_LOOKUP_FRAME;
         frame.dataset.testSkedpal = 'rido-season-lookup';
         frame.setAttribute('sandbox', 'allow-same-origin allow-scripts');
         frame.src = source;
         const loading = AbortSignal.any([signal, AbortSignal.timeout(SEASON_FRAME_TIMEOUT_MS)]);
         try {
             const page = await new Promise(resolve => {
                 function finish(page) {
                     frame.removeEventListener('load', onLoad);
                     loading.removeEventListener('abort', onAbort);
                     resolve(page);
                 }
                 function onAbort() {
                     finish(null);
                 }
                 function onLoad() {
                     finish(frame.contentDocument);
                 }
                 frame.addEventListener('load', onLoad, { once: true });
                 loading.addEventListener('abort', onAbort, { once: true });
                 document.body.append(frame);
             });
             return page && await loadSeasonTab(page, source, target, loading);
         } finally {
             frame.remove();
         }
     }

     async function prepareSeasonAdvance(nextSeason) {
         if (nextSeason?.source === seasonAdvance?.source &&
             nextSeason?.target.season === seasonAdvance?.season) return;
         clearSeasonAdvance();
         if (!nextSeason || nextSeason.listed) return;

         const { source, target } = nextSeason;
         const pending = { source, season: target.season, request: new AbortController() };
         const { signal } = pending.request;
         seasonAdvance = pending;
         try {
             let next = await fetchSeasonPremiere(source, target, signal);
             if (!next && !signal.aborted && source === location.href) next = await loadSeasonTab(document, source, target, signal);
             if (!next && !signal.aborted) next = await loadSeasonInFrame(source, target, signal);
             if (signal.aborted) return;
             if (!next) {
                 const url = new URL(target.showUrl + '/season-' + target.season + '/episode-1', source).href;
                 const { page, pageUrl, actual } = await fetchEpisodePage(url, signal);
                 if (!episodeFrames(page, pageUrl).length) throw new Error('Season premiere has no supported player');
                 next = listedEpisode(page, pageUrl, actual) || { url: pageUrl, target: actual, name: '' };
             }
             const current = currentEpisodeLinks().nextSeason;
             if (seasonAdvance !== pending || current?.source !== source || current.target.season !== target.season) return;
             pending.next = next;
             refreshEpisodeNavigation();
         } catch (error) {
             if (!signal.aborted) console.debug('RidoMovie could not load the next season', error);
         }
     }

     function setEpisodeButtons(play, layout, links, navigate) {
         if (!play) return;
         const cover = layout === 'cover';
         const container = cover ? play : play.parentElement;
         const hasLinks = links.previous || links.next;
         if (hasLinks) episodeNavigationStyles();
         for (const [direction, { label, icon }] of Object.entries(EPISODE_BUTTONS)) {
             let button = $(":scope > .tm-rido-episode-button[data-direction='" + direction + "']", container);
             if (!hasLinks) {
                 button?.remove();
                 continue;
             }
             if (!button) {
                 button = document.createElement('button');
                 button.type = 'button';
                 button.className = 'tm-rido-episode-button tm-rido-' + layout + '-button';
                 if (layout === 'toolbar') button.classList.add('jw-icon', 'jw-icon-inline', 'jw-button-color', 'jw-reset');
                 if (cover && getComputedStyle(play).position === 'static') button.classList.add('tm-rido-position-anchor');
                 button.dataset.direction = direction;
                 button.dataset.testSkedpal = 'rido-' + layout + '-' + direction + '-episode';
                 button.title = label;
                 button.setAttribute('aria-label', label);
                 button.innerHTML = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" data-test-skedpal="rido-episode-icon"><path data-test-skedpal="rido-episode-icon-path"></path></svg>';
                 $('path', button).setAttribute('d', icon);
                 button.onclick = function onEpisodeButtonClick(event) {
                     event.stopPropagation();
                     navigate(direction);
                 };
             }
             button.disabled = !links[direction];
             if (cover) {
                 if (!button.parentElement) play.append(button);
             } else if (direction === 'previous') {
                 if (play.previousElementSibling !== button) play.before(button);
             } else if (play.nextElementSibling !== button) {
                 play.after(button);
             }
         }
     }

     function episodeNavigationStyles() {
         if ($('#tm-rido-episode-style')) return;
         const style = document.createElement('style');
         style.id = 'tm-rido-episode-style';
         style.dataset.testSkedpal = 'rido-episode-style';
         style.textContent = `
             button.tm-rido-episode-button { border:0; padding:0; cursor:pointer; }
             button.tm-rido-episode-button:focus-visible { outline:2px solid currentColor; outline-offset:-2px; }
             button.tm-rido-episode-button svg { display:block; width:1.25rem; height:1.25rem; margin:0; pointer-events:none; }
             .play-button:has(> .tm-rido-position-anchor) { position:relative; }
             button.tm-rido-cover-button, button.tm-rido-center-button {
                 display:inline-flex; align-items:center; justify-content:center;
                 background:rgba(0,0,0,.65); color:#fff; border-radius:50%;
             }
             button.tm-rido-cover-button:hover, button.tm-rido-center-button:hover { background:rgba(0,0,0,.9); }
             button.tm-rido-cover-button { width:clamp(2rem, 7vw, 3rem); height:clamp(2rem, 7vw, 3rem); }
             button.tm-rido-cover-button { position:absolute; top:50%; transform:translateY(-50%); pointer-events:auto; }
             .tm-rido-cover-button[data-direction="previous"] { right:calc(100% + .5rem); }
             .tm-rido-cover-button[data-direction="next"] { left:calc(100% + .5rem); }
             button.tm-rido-cover-button:disabled, button.tm-rido-center-button:disabled { visibility:hidden; }
             @media ${MOBILE_EPISODE_CONTROLS} {
                 button.tm-rido-cover-button { min-width:44px; min-height:44px; }
             }
             .jwplayer .tm-rido-cache-track {
                 --tm-rido-cache-color:rgb(242 242 242 / .5);
                 position:absolute; inset:0; pointer-events:none;
                 background-image:var(--tm-rido-cache-fill);
             }
             .jwplayer .jw-slider-container > :is(.tm-rido-cache-track, .tm-rido-seek-segments) {
                 top:50%; bottom:auto; height:5px; transform:translateY(-50%);
             }
             .jwplayer.jw-flag-ads .tm-rido-cache-track { display:none; }
             .jwplayer .tm-rido-seek-segments { position:absolute; inset:0; overflow:hidden; pointer-events:none; }
             .jwplayer .tm-rido-seek-segment {
                 position:absolute; inset-block:0; min-width:2px; background:#ffd35a;
             }
             .jwplayer:is(.jw-flag-ads, .jw-state-error) .tm-rido-seek-segments { display:none; }
             .jwplayer .jw-display-controls:has(> .tm-rido-center-button) {
                 display:inline-flex; align-items:center; gap:.5rem;
             }
             .jwplayer .jw-display-controls:has(> .tm-rido-center-button) > .jw-display-icon-display {
                 float:none; margin-inline:0;
             }
             .jwplayer .jw-display-controls:has(> .tm-rido-center-button) > .jw-display-icon-next { display:none !important; }
             .jwplayer:has(video[data-test-skedpal="${INTRO_SEEK_TEST_ID}"])
                 :is(.jw-display-icon-display, .jw-svg-icon-buffer, .tm-rido-episode-button, .jw-display-icon-next) {
                 visibility:hidden !important;
                 opacity:0 !important;
             }
             .jwplayer button.tm-rido-center-button {
                 width:3rem; height:3rem; min-width:44px; min-height:44px;
                 flex:none; pointer-events:auto; touch-action:manipulation;
             }
             ${FULLSCREEN_PLAYER} {
                 width:100%; height:100%; max-width:none; max-height:none;
                 padding:0; border:0; border-radius:0; aspect-ratio:auto; background:black;
             }
             ${FULLSCREEN_PLAYER} :is(#player-container, .tm-rido-mobile-player-container),
             ${FULLSCREEN_PLAYER} iframe {
                 width:100%; height:100%;
             }
             :is(.player-frame-wrapper, ${MOVIE_PLAYER_WRAPPER}) iframe.${PRELOADED_FRAME_CLASS} {
                 position:absolute; inset:0; width:100%; height:100%; opacity:0; pointer-events:none;
             }
             .tm-rido-mobile-player {
                 width:100%; max-width:100%; padding:0; border:0; background:#17171b; color:white;
             }
             .tm-rido-mobile-player::backdrop { background:rgba(0,0,0,.85); }
             .tm-rido-mobile-player .player-frame-wrapper {
                 position:relative; width:100%; aspect-ratio:16/9; background:black;
             }
             .tm-rido-mobile-player .tm-rido-mobile-player-container, .tm-rido-mobile-player iframe {
                 position:absolute; inset:0; width:100%; height:100%; border:0;
             }
             .tm-rido-mobile-player [role="status"] { padding:1rem; }
             .tm-rido-mobile-player form { display:flex; justify-content:flex-end; padding:.5rem; }
             .tm-rido-mobile-player form button { padding:.5rem .75rem; }
             .jwplayer .jw-display-icon-rewind,
             .jwplayer .jw-display-icon-forward,
             .jwplayer .jw-icon-rewind,
             .jwplayer .jw-icon-forward,
             .jwplayer .jw-icon-cast,
             .jwplayer [button="jwcast-btn"],
             .jwplayer .jw-icon-pip { display:none !important; }
             button.tm-rido-toolbar-button { background:transparent; flex-shrink:0; }
             .tm-rido-next-up[hidden], .tm-rido-next-up [hidden] { display:none; }
             .tm-rido-next-up {
                 position:absolute; z-index:100; inset-inline-end:.75rem; bottom:clamp(3.5rem, 14%, 6rem);
                 box-sizing:border-box; width:min(17rem, calc(100% - 1.5rem));
                 padding:.75rem; border-radius:.5rem; background:rgba(20,20,24,.94); color:white;
                 box-shadow:0 4px 16px rgba(0,0,0,.45); font:normal 14px/1.35 system-ui, sans-serif;
                 pointer-events:auto;
             }
             .tm-rido-next-up p { margin:0 0 .4rem; overflow-wrap:anywhere; }
             .tm-rido-next-up strong { font-weight:700; }
             .tm-rido-next-up .tm-rido-next-actions { display:flex; flex-wrap:wrap; gap:.375rem; margin-top:.55rem; }
             .tm-rido-next-up button {
                 min-height:2rem; border:1px solid transparent; border-radius:.25rem;
                 padding:.25rem .625rem; color:#19191d; background:#fff; font:inherit; cursor:pointer;
             }
             .tm-rido-next-up button + button { background:transparent; color:inherit; border-color:rgba(255,255,255,.5); }
             .tm-rido-next-up.tm-rido-skip-panel { width:max-content; padding:.4rem; }
             .tm-rido-next-up button:focus-visible { outline:2px solid currentColor; outline-offset:2px; }
             .jwplayer button.tm-rido-toolbar-button:disabled,
             .jw-flag-ads button.tm-rido-episode-button,
             .jw-state-error button.tm-rido-episode-button { display:none; }
         `;
         document.head.append(style);
     }

     function listenForEpisodeMessages(onMessage, cleanup) {
         const lifecycle = new AbortController();
         const options = { signal: lifecycle.signal };
         window.addEventListener('message', onMessage, options);
         window.addEventListener('pagehide', function onEpisodePageHide(event) {
             if (event.persisted) return;
             lifecycle.abort();
             cleanup?.();
         }, options);
         return options;
     }

     function jwPlayer() {
         try {
             const pageWindow = typeof unsafeWindow === 'undefined' ? window : unsafeWindow;
             return pageWindow.jwplayer?.();
         } catch { return null; }
     }

     function englishCaptionPriority(track) {
         const englishCode = /^(?:en|eng)(?:[-_][a-z0-9]{2,8})*$/i;
         const label = typeof track?.label === 'string' ? track.label.trim() : '';
         const language = typeof track?.language === 'string' ? track.language.trim() : '';
         if (!englishCode.test(language) && !englishCode.test(label) && !/^english\b/i.test(label)) return 0;
         if (/\bforced\b/i.test(label)) return 1;
         return /\b(?:sdh|cc|hearing impaired)\b/i.test(label) ? 2 : 3;
     }

     function nativeCaptionTracks(tracks) {
         if (!Array.isArray(tracks)) return [];
         return tracks.filter(track => track?.kind === 'captions' && typeof track.file === 'string')
             .map(track => ({ url: track.file, label: track.label, priority: englishCaptionPriority(track) }))
             .sort((left, right) => right.priority - left.priority).slice(0, 12)
             .map(({ url, label, priority }) => ({ url, label, language: priority ? 'en' : '' }));
     }

     function watchEnglishCaptions(signal) {
         let player;
         let selected = false;

         function selectEnglish(event) {
             if (selected || signal.aborted) return;
             try {
                 const tracks = event?.tracks || player.getCaptionsList();
                 if (!Array.isArray(tracks)) return;
                 let best = 0;
                 let priority = 0;
                 for (let index = 1; index < tracks.length; index++) {
                     const rank = englishCaptionPriority(tracks[index]);
                     if (rank <= priority) continue;
                     best = index;
                     priority = rank;
                 }
                 if (!best) return;
                 selected = true;
                 if (player.getCurrentCaptions() !== best) player.setCurrentCaptions(best);
             } catch {
                 selected = false;
             }
         }

         function onPlaylistItem() {
             selected = false;
         }

         function detach() {
             if (!player) return;
             player.off('captionsList', selectEnglish);
             player.off('playlistItem', onPlaylistItem);
             player = undefined;
         }

         signal.addEventListener('abort', detach, { once: true });
         return function applyEnglishCaptions() {
             if (signal.aborted) return;
             const api = jwPlayer();
             if (!api?.getCaptionsList || !api.setCurrentCaptions || !api.getCurrentCaptions || !api.on || !api.off) return;
             if (api !== player) {
                 detach();
                 player = api;
                 selected = false;
                 player.on('captionsList', selectEnglish);
                 player.on('playlistItem', onPlaylistItem);
             }
             selectEnglish();
         };
     }

     function segmentBounds(start, end, duration = Infinity) {
         if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || start >= duration || end <= start) return null;
         return { start, end: Math.min(end, duration) };
     }

     function chapterType(label) {
         const name = clean(label).toLowerCase();
         if (/^(?:intro|title sequence|opening(?: credits| titles| theme| sequence)?)$/.test(name)) return 'intro';
         if (/^(?:credits|outro|(?:end|ending|closing) credits)$/.test(name)) return 'outro';
         if (/^(?:(?:mid|post)[- ]credits?(?: scene)?|after[- ]credits(?: scene)?)$/.test(name)) return 'post_credits';
         return '';
     }

     function playerChapterSegments(video) {
         const result = {};
         for (const track of Array.from(video.textTracks || [])) {
             if (track.kind !== 'chapters') continue;
             if (track.mode === 'disabled') track.mode = 'hidden';
             for (const cue of Array.from(track.cues || [])) {
                 const type = chapterType(cue.text);
                 if (type) result[type] ||= segmentBounds(cue.startTime, cue.endTime, video.duration);
             }
         }

         let timestamps;
         try {
             timestamps = jwPlayer()?.getPlaylistItem?.()?.chapters?.timestamps;
         } catch { return result; }
         if (!Array.isArray(timestamps)) return result;
         const ordered = Array.from(timestamps).filter(entry => Number.isFinite(entry?.time)).sort((a, b) => a.time - b.time);
         for (const [index, chapter] of ordered.entries()) {
             const type = chapterType(chapter.title);
             if (!type || result[type]) continue;
             const end = ordered[index + 1]?.time ?? (type === 'intro' ? NaN : video.duration);
             result[type] = segmentBounds(chapter.time, end, video.duration);
         }
         return result;
     }

     function segmentTimeScale(duration, expectedEnd, tolerance = CREDIT_RUNTIME_TOLERANCE) {
         if (!expectedEnd) return 1;
         let scale = 1;
         let difference = Math.abs(duration - expectedEnd);
         if (difference > CREDIT_RUNTIME_TOLERANCE) {
             // Match standard frame-rate conversions without guessing timestamps for a different edit.
             for (const candidate of FILM_PAL_TIMESCALES) {
                 const remaining = Math.abs(duration - expectedEnd * candidate);
                 if (remaining >= difference) continue;
                 difference = remaining;
                 scale = candidate;
             }
         }
         return difference <= tolerance ? scale : undefined;
     }

     function communityTimeScale(duration, community) {
         return segmentTimeScale(duration, Math.max(community?.outro?.end || 0, community?.post_credits?.end || 0));
     }

     function playbackSegments(video, community) {
         const chapters = playerChapterSegments(video);
         const duration = video.duration;
         const scale = communityTimeScale(duration, community);
         const result = {};
         for (const type of SKIP_SEGMENT_TYPES) {
             const chapter = chapters[type];
             if (chapter) {
                 if (type !== 'intro' || chapter.end < duration) result[type] = chapter;
                 continue;
             }
             const primary = scale !== undefined && community?.[type];
             const range = primary || community?.fallback?.[type];
             if (!range) continue;
             const multiplier = primary ? scale : 1;
             const end = range.end * multiplier;
             if (type !== 'intro' || end < duration) result[type] = segmentBounds(range.start * multiplier, end, duration);
         }
         const post = result.post_credits;
         const outro = result.outro;
         if (outro && post && post.start >= outro.start && post.start < outro.end) {
             result.outro = segmentBounds(outro.start, post.start, duration);
         }
         return result;
     }

     function fadePlayback(element, from, to, duration = PLAYBACK_FADE_MS) {
         if (!element?.animate || matchMedia('(prefers-reduced-motion: reduce)').matches) return null;
         try {
             return element.animate(
                 [{ filter: 'brightness(' + from + ')' }, { filter: 'brightness(' + to + ')' }],
                 { duration, easing: 'ease-in-out', fill: 'both' }
             );
         } catch { return null; }
     }

     function fadePlaybackIn(element, duration) {
         const animation = fadePlayback(element, 0, 1, duration);
         if (animation) {
             animation.currentTime = 0;
             animation.finished.then(() => animation.cancel(), () => {});
         }
         return animation;
     }

     function waitForPlaybackSeek(video, signal) {
         const playable = () => !video.seeking && video.readyState >= HTMLMediaElement.HAVE_FUTURE_DATA;
         if (playable() || signal.aborted) return Promise.resolve();
         return new Promise(resolve => {
             const events = ['seeked', 'canplay', 'playing', 'emptied', 'error'];
             const timeout = setTimeout(done, SEEK_FADE_TIMEOUT_MS);
             function done() {
                 clearTimeout(timeout);
                 for (const event of events) video.removeEventListener(event, onPlaybackChange);
                 signal.removeEventListener('abort', done);
                 resolve();
             }
             function onPlaybackChange(event) {
                 if (playable() || event.type === 'emptied' || event.type === 'error') done();
             }
             for (const event of events) video.addEventListener(event, onPlaybackChange);
             signal.addEventListener('abort', done, { once: true });
         });
     }

     function waitForIntroFrame(video, signal) {
         if (!video.requestVideoFrameCallback || video.paused || video.seeking || signal.aborted ||
             video.readyState < HTMLMediaElement.HAVE_FUTURE_DATA) return;
         return new Promise(resolve => {
             const id = video.requestVideoFrameCallback(finish);
             const timeout = setTimeout(finish, INTRO_FRAME_TIMEOUT_MS);
             signal.addEventListener('abort', finish, { once: true });
             function finish() {
                 video.cancelVideoFrameCallback(id);
                 clearTimeout(timeout);
                 signal.removeEventListener('abort', finish);
                 resolve();
             }
         });
     }

     function setupNextEpisodePrompt(advance, preload, options) {
         let label = '', community, panel, seconds, details, cancel;
         let skipPanel, skipTitle, skipButton, keepButton, skipTarget, skipClock;
         let skipInProgress = false, skipAnimation;
         let dismissed = false, advanced = false, creditAdvanceAt, preloadRequested = false;
         let completePlayer, lastContentVideo, providerFinished = false, watchingCredits = false, creditsPrompt = false;
         let seekSegments, seekSegmentSignature;
         const watchedSegments = new Set();
         const skippedSegments = new Set();

         function hide() {
             if (panel) panel.hidden = true;
             if (skipPanel) skipPanel.hidden = true;
             skipTarget = null;
         }

         function clearSeekSegments() {
             seekSegments?.remove();
             seekSegments = undefined;
         }

         function renderSeekSegments(player, duration, { intro, outro }) {
             const slider = $('.jw-slider-time .jw-slider-container', player);
             if (!slider || (!intro && !outro)) {
                 clearSeekSegments();
                 return;
             }
             const signature = [duration, intro?.start, intro?.end, outro?.start, outro?.end].join('/');
             if (seekSegments?.parentElement === slider && seekSegmentSignature === signature) return;
             clearSeekSegments();
             seekSegmentSignature = signature;
             seekSegments = document.createElement('div');
             seekSegments.className = 'tm-rido-seek-segments';
             seekSegments.dataset.testSkedpal = 'rido-seek-segments';
             for (const [type, range] of Object.entries({ intro, outro })) {
                 if (!range) continue;
                 const band = document.createElement('span');
                 band.className = 'tm-rido-seek-segment';
                 band.dataset.testSkedpal = 'rido-seek-' + type;
                 band.style.left = 100 * range.start / duration + '%';
                 band.style.width = 100 * (range.end - range.start) / duration + '%';
                 band.setAttribute('role', 'img');
                 band.setAttribute('aria-label', SEEK_SEGMENT_LABELS[type]);
                 seekSegments.append(band);
             }
             slider.insertBefore(seekSegments, $(':scope > .jw-knob', slider));
         }

         function goNext(automatic) {
             if (!label || dismissed || advanced) return;
             advanced = true;
             hide();
             advance(automatic);
         }

         function buildPanel(player) {
             panel = document.createElement('div');
             panel.className = 'tm-rido-next-up';
             panel.hidden = true;
             panel.dataset.testSkedpal = 'rido-next-up';
             panel.setAttribute('role', 'group');
             panel.setAttribute('aria-label', 'Next episode');
             panel.innerHTML = '<p data-test-skedpal="rido-next-up-heading"><strong data-test-skedpal="rido-next-up-countdown"></strong></p>' +
                 '<p data-test-skedpal="rido-next-up-details"></p>' +
                 '<div class="tm-rido-next-actions" data-test-skedpal="rido-next-up-actions">' +
                 '<button type="button" data-test-skedpal="rido-next-up-play">Play next</button>' +
                 '<button type="button" data-test-skedpal="rido-next-up-cancel">Cancel</button></div>';
             seconds = $('strong', panel);
             details = $('[data-test-skedpal="rido-next-up-details"]', panel);
             cancel = $('[data-test-skedpal="rido-next-up-cancel"]', panel);
             $('[data-test-skedpal="rido-next-up-play"]', panel).onclick = function onPlayNext(event) {
                 event.stopPropagation();
                 goNext(false);
             };
             cancel.onclick = function onCancelNext(event) {
                 event.stopPropagation();
                 if (creditsPrompt) watchingCredits = true;
                 else dismissed = true;
                 hide();
             };
             player.append(panel);
         }

         async function skipSegment(target, automatic) {
             if (skipInProgress || !target?.video.isConnected) return;
             const { video, type, start, end } = target;
             const src = video.currentSrc;
             const intro = type === 'intro';
             skipInProgress = true;
             hide();
             let fadeOut;
             let previousTestId;
             try {
                 if (intro) {
                     previousTestId = video.getAttribute('data-test-skedpal');
                     video.dataset.testSkedpal = INTRO_SEEK_TEST_ID;
                 }
                 fadeOut = fadePlayback(video, 1, 0);
                 skipAnimation = fadeOut;
                 await fadeOut?.finished;
                 if (options.signal.aborted || !video.isConnected || video.currentSrc !== src || video.seeking ||
                     video.currentTime < start || video.currentTime >= end || (automatic && video.paused)) return;
                 video.currentTime = end;
                 skippedSegments.add(type);
                 if (intro || fadeOut) await waitForPlaybackSeek(video, options.signal);
                 if (intro && fadeOut) await waitForIntroFrame(video, options.signal);
             } catch (error) {
                 if (!options.signal.aborted) console.debug('RidoMovie segment skip interrupted', error);
             } finally {
                 if (fadeOut && !options.signal.aborted && video.isConnected) {
                     skipAnimation = fadePlaybackIn(video, intro ? INTRO_FADE_IN_MS : PLAYBACK_FADE_MS);
                     fadeOut.cancel();
                     await skipAnimation?.finished.catch(() => {});
                 } else {
                     fadeOut?.cancel();
                 }
                 if (previousTestId === null) video.removeAttribute('data-test-skedpal');
                 else if (previousTestId !== undefined) video.dataset.testSkedpal = previousTestId;
                 skipAnimation = null;
                 skipInProgress = false;
                 if (!options.signal.aborted && video.isConnected) update(video, video.ended ? 'ended' : undefined);
             }
         }

         function renderSkip(player, video, type, range, remaining) {
             if (skipPanel?.parentElement !== player) {
                 skipPanel?.remove();
                 skipPanel = document.createElement('div');
                 skipPanel.className = 'tm-rido-next-up tm-rido-skip-panel';
                 skipPanel.dataset.testSkedpal = 'rido-skip-panel';
                 skipPanel.setAttribute('role', 'group');
                 skipPanel.setAttribute('aria-label', 'Playback skip');
                 skipPanel.innerHTML =
                     '<p data-test-skedpal="rido-skip-countdown"><strong data-test-skedpal="rido-skip-countdown-text"></strong></p>' +
                     '<div class="tm-rido-next-actions" data-test-skedpal="rido-skip-actions">' +
                     '<button type="button" data-test-skedpal="rido-skip-segment"></button>' +
                     '<button type="button" data-test-skedpal="rido-keep-segment"></button></div>';
                 skipTitle = $('[data-test-skedpal="rido-skip-countdown-text"]', skipPanel);
                 skipButton = $('[data-test-skedpal="rido-skip-segment"]', skipPanel);
                 keepButton = $('[data-test-skedpal="rido-keep-segment"]', skipPanel);
                 skipButton.onclick = function onSkipSegment(event) {
                     event.stopPropagation();
                     skipSegment(skipTarget, false);
                 };
                 keepButton.onclick = function onKeepSegment(event) {
                     event.stopPropagation();
                     if (skipTarget) watchedSegments.add(skipTarget.type);
                     hide();
                 };
                 player.append(skipPanel);
             }
             if (panel) panel.hidden = true;
             skipTarget = { video, type, ...range };
             const name = type === 'intro' ? 'intro' : 'credits';
             const caption = 'Skip ' + name;
             const keepLabel = 'Watch ' + name;
             const countingDown = remaining !== undefined;
             const secondsLeft = Math.min(AUTO_SEGMENT_DELAY_SECONDS, Math.max(1, Math.ceil(remaining)));
             const countdown = countingDown ? 'Skipping ' + name + ' in ' + secondsLeft + 's' : '';
             if (skipTitle.textContent !== countdown) skipTitle.textContent = countdown;
             if (skipButton.textContent !== caption) skipButton.textContent = caption;
             if (keepButton.textContent !== keepLabel) keepButton.textContent = keepLabel;
             skipTitle.parentElement.hidden = !countingDown;
             keepButton.hidden = !countingDown;
             skipPanel.hidden = false;
         }

         function offerSegment(player, video, type, range, eventType) {
             const position = video.currentTime;
             const rate = video.playbackRate > 0 ? video.playbackRate : 1;
             if (skipClock?.video !== video || skipClock.type !== type || skipClock.start !== range.start ||
                 skipClock.end !== range.end || eventType === 'seeked' || eventType === 'ratechange') {
                 skipClock = { video, type, ...range, deadline: position + AUTO_SEGMENT_DELAY_SECONDS * rate };
             }
             const automatic = !skippedSegments.has(type) && !watchedSegments.has(type) &&
                 skipClock.deadline + rate < range.end;
             const remaining = automatic ? (skipClock.deadline - position) / rate : undefined;
             if (automatic && remaining <= 0 && !video.paused) {
                 skipSegment({ video, type, ...range }, true);
             } else {
                 renderSkip(player, video, type, range, remaining);
             }
         }

         function renderNext(player, remaining, credits) {
             creditsPrompt = credits;
             if (skipPanel) skipPanel.hidden = true;
             skipTarget = null;
             if (panel?.parentElement !== player) {
                 panel?.remove();
                 buildPanel(player);
             }
             const countdownLimit = credits ? CREDITS_NEXT_EPISODE_SECONDS : NEXT_EPISODE_SECONDS;
             const secondsLeft = Math.min(countdownLimit, Math.max(1, Math.ceil(remaining)));
             const countdown = 'Next episode in ' + secondsLeft + 's';
             const cancelLabel = credits ? 'Watch credits' : 'Cancel';
             if (seconds.textContent !== countdown) seconds.textContent = countdown;
             if (details.textContent !== label) details.textContent = label;
             if (cancel.textContent !== cancelLabel) cancel.textContent = cancelLabel;
             panel.hidden = false;
         }

         function update(current, eventType) {
             if (skipInProgress || !(current instanceof HTMLVideoElement)) return;
             const player = current.closest('.jwplayer');
             if (!player) return;
             if (player.matches('.jw-flag-ads, .jw-state-error')) {
                 clearSeekSegments();
                 hide();
                 return;
             }
             if (current !== ($('.jw-media video', player) || $('video', player))) return;
             const position = current.currentTime;
             const duration = current.duration;
             if (eventType === 'emptied' || !Number.isFinite(duration) || duration <= 0 || current.loop) {
                 if (eventType === 'emptied') {
                     creditAdvanceAt = undefined;
                     skipClock = undefined;
                 }
                 clearSeekSegments();
                 hide();
                 return;
             }
             lastContentVideo = current;
             const segments = playbackSegments(current, community);
             renderSeekSegments(player, duration, segments);
             if (advanced || current.seeking) {
                 hide();
                 return;
             }
             if (current.ended || providerFinished) {
                 goNext(true);
                 hide();
                 return;
             }

             const { intro, outro, post_credits: post } = segments;
             const inside = range => range && position >= range.start && position < range.end;
             const trailingCredits = outro && duration - outro.end <= TRAILING_CREDITS_TOLERANCE &&
                 (!post || post.start < outro.start);
             const advanceNear = trailingCredits ? outro.start : duration;
             const lead = isTvApp ? TV_EPISODE_PRELOAD_SECONDS : NEXT_EPISODE_PRELOAD_SECONDS;
             if (label && !dismissed && !preloadRequested && !current.paused && position > 0 &&
                 advanceNear - position <= lead * current.playbackRate) {
                 preloadRequested = true;
                 preload();
             }
             if (label && !dismissed && !watchingCredits && trailingCredits && inside(outro)) {
                 skipClock = undefined;
                 if (creditAdvanceAt === undefined || eventType === 'seeked') {
                     creditAdvanceAt = Math.min(duration, position + CREDITS_NEXT_EPISODE_SECONDS);
                 }
                 if (position >= creditAdvanceAt && !current.paused) goNext(true);
                 else renderNext(player, creditAdvanceAt - position, true);
                 return;
             }
             creditAdvanceAt = undefined;
             if (inside(intro) && !watchedSegments.has('intro')) {
                 offerSegment(player, current, 'intro', intro, eventType);
             } else if (!dismissed && !watchingCredits && inside(outro) && !watchedSegments.has('outro')) {
                 offerSegment(player, current, 'outro', outro, eventType);
             } else {
                 skipClock = undefined;
                 if (label && !dismissed && position > 0 && duration - position <= NEXT_EPISODE_SECONDS && !inside(post) && !inside(outro)) {
                     renderNext(player, duration - position, false);
                 } else {
                     hide();
                 }
             }
         }

         function onMediaEvent(event) {
             if (event.type === 'loadedmetadata' || event.type === 'playing') watchProviderCompletion();
             update(event.target, event.type);
         }

         function onProviderComplete() {
             if ($('.jwplayer.jw-flag-ads, .jwplayer.jw-state-error')) return;
             const video = $('.jwplayer:not(.jw-flag-ads):not(.jw-state-error) video') || lastContentVideo;
             if (!video || video.loop) return;
             providerFinished = true;
             goNext(true);
         }

         function watchProviderCompletion() {
             const api = jwPlayer();
             if (api === completePlayer || typeof api?.on !== 'function' || typeof api.off !== 'function') return;
             detachProviderCompletion();
             completePlayer = api;
             completePlayer.on('complete', onProviderComplete);
         }

         function detachProviderCompletion() {
             completePlayer?.off('complete', onProviderComplete);
             completePlayer = undefined;
         }

         for (const type of NEXT_EPISODE_EVENTS) {
             document.addEventListener(type, onMediaEvent, { ...options, capture: true });
         }

         return {
             setPlayback(nextLabel, segments) {
                 const nextBecameAvailable = !label && Boolean(nextLabel);
                 const changedEpisode = nextLabel !== label;
                 if (!changedEpisode && JSON.stringify(segments) === JSON.stringify(community)) return;
                 if (changedEpisode) {
                     label = nextLabel;
                     dismissed = false;
                     watchingCredits = false;
                     advanced = false;
                     preloadRequested = false;
                 }
                 community = segments;
                 creditAdvanceAt = undefined;
                 skipClock = undefined;
                 hide();
                 const video = $('.jwplayer .jw-media video') || $('.jwplayer video');
                 watchProviderCompletion();
                 if (providerFinished) goNext(true);
                 else update(video, nextBecameAvailable && video?.ended ? 'ended' : undefined);
             },
             remove() {
                 detachProviderCompletion();
                 skipAnimation?.cancel();
                 panel?.remove();
                 skipPanel?.remove();
                 clearSeekSegments();
             }
         };
     }

     function setupEmbeddedEpisodeNavigation() {
         let links = {};
         const referrerOrigin = document.referrer && new URL(document.referrer).origin;
         let parentOrigin = RIDO_ORIGINS.includes(referrerOrigin) ? referrerOrigin : undefined;
         let parentFullscreen = false;
         let parentManagesLandscape = false;
         let canPickEpisodes = false;
         let episodesButton;
         let pickerVideo;
         let reportedPlaybackStart = false;
         const nativeFullscreenLabels = new WeakMap();
         const mobileControls = matchMedia(MOBILE_EPISODE_CONTROLS);

         function send(detail) {
             if (parentOrigin) window.parent.postMessage({ type: EPISODE_MESSAGE, ...detail }, parentOrigin);
         }
         function navigate(direction, automatic = false) {
             if (links[direction]) send({ direction, automatic });
         }
         function requestEpisodes(event) {
             event.stopPropagation();
             const video = $('.jwplayer:not(.jw-flag-ads):not(.jw-state-error) video');
             if (video && !video.paused) {
                 pickerVideo = video;
                 video.pause();
             }
             send({ openEpisodes: true });
         }

         function placeEpisodesButton(play) {
             const toolbar = canPickEpisodes && play?.parentElement;
             if (episodesButton && episodesButton.parentElement !== toolbar) {
                 episodesButton.onclick = null;
                 episodesButton.remove();
                 episodesButton = undefined;
             }
             if (!toolbar || episodesButton) return;
             episodesButton = document.createElement('button');
             episodesButton.type = 'button';
             episodesButton.className = 'jw-icon jw-icon-inline jw-button-color jw-reset rido-tv-episodes-trigger';
             episodesButton.dataset.testSkedpal = 'rido-tv-episodes-trigger';
             episodesButton.setAttribute('aria-label', 'Episodes');
             episodesButton.setAttribute('aria-haspopup', 'dialog');
             episodesButton.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" data-test-skedpal="rido-tv-episodes-icon"><path d="M4 7h16M4 12h16M4 17h16" data-test-skedpal="rido-tv-episodes-icon-path"/></svg>';
             episodesButton.onclick = requestEpisodes;
             ($("button[data-direction='next']", toolbar) || play).after(episodesButton);
         }
         function placeButtons() {
             const centerPlay = !isTvApp && mobileControls.matches && $('.jw-display-controls > .jw-display-icon-display');
             const play = centerPlay || $('.jw-controlbar .jw-button-container > .jw-icon-playback');
             const layout = centerPlay ? 'center' : 'toolbar';
             for (const button of $$('.tm-rido-episode-button')) {
                 if (button.parentElement !== play?.parentElement || !button.classList.contains('tm-rido-' + layout + '-button')) {
                     button.remove();
                 }
             }
             setEpisodeButtons(play, layout, links, navigate);
             placeEpisodesButton(play);
             const fullscreen = $('.jw-controlbar .jw-icon-fullscreen');
             if (!fullscreen || document.fullscreenElement) return;
             const previous = nativeFullscreenLabels.get(fullscreen);
             if (!parentFullscreen && !previous) return;
             const tooltip = $('.jw-tooltip .jw-text', fullscreen);
             if (parentFullscreen && !previous) {
                 nativeFullscreenLabels.set(fullscreen, {
                     label: fullscreen.getAttribute('aria-label'),
                     tooltip: tooltip?.textContent,
                     active: fullscreen.classList.contains('jw-off')
                 });
             }
             const label = parentFullscreen ? (isTvApp ? 'Fullscreen' : 'Exit fullscreen') : previous.label;
             const tooltipText = parentFullscreen ? label : previous.tooltip ?? label;
             fullscreen.classList.toggle('jw-off', parentFullscreen ? !isTvApp : previous.active);
             fullscreen.dataset.testSkedpal = 'rido-player-fullscreen';
             if (label === null) fullscreen.removeAttribute('aria-label');
             else if (fullscreen.getAttribute('aria-label') !== label) fullscreen.setAttribute('aria-label', label);
             if (tooltip && tooltipText != null && tooltip.textContent !== tooltipText) {
                 tooltip.textContent = tooltipText;
                 tooltip.dataset.testSkedpal = 'rido-player-fullscreen-tooltip';
             }
             if (!parentFullscreen) nativeFullscreenLabels.delete(fullscreen);
         }

         function onPlayerClick(event) {
             if (!parentOrigin || !isPlayerActivation(event) || !(event.target instanceof Element)) return;
             const player = event.target.closest('.jwplayer');
             if (!player || event.target.closest('.tm-rido-next-up')) return;
             if (event.target.closest('.jw-icon-fullscreen')) {
                 const tvFullscreen = isTvApp && parentFullscreen;
                 if (tvFullscreen || ((parentFullscreen || parentManagesLandscape) && !document.fullscreenElement)) {
                     event.stopImmediatePropagation();
                     event.preventDefault();
                     if (tvFullscreen) window.dispatchEvent(new Event('rido-tv-hide-player-controls'));
                     else send({ fullscreen: !parentFullscreen });
                 }
                 return;
             }
             if (parentFullscreen || document.fullscreenElement || $('video', player)?.webkitDisplayingFullscreen ||
                 player.matches('.jw-state-playing, .jw-state-buffering') ||
                 !event.target.closest('.jw-icon-playback, .jw-icon-display, .jw-media, .jw-preview')) return;
             const fullscreen = $('.jw-controlbar .jw-icon-fullscreen', player);
             if (parentManagesLandscape || !fullscreen || fullscreen.matches(':disabled, [aria-disabled="true"]')) {
                 send({ fullscreen: true });
             } else {
                 fullscreen.click();
             }
         }

         function onPlayerPlaying(event) {
             reportPlaybackStart(event.target);
         }

         function reportPlaybackStart(video) {
             if (!parentOrigin || reportedPlaybackStart || !(video instanceof HTMLVideoElement) ||
                 video !== ($('.jwplayer:not(.jw-flag-ads) .jw-media video') ||
                     $('.jwplayer:not(.jw-flag-ads) video'))) return;
             reportedPlaybackStart = true;
             send({ playbackStarted: true });
             if (isTvApp) tvPlaybackTransition.afterFirstFrame(video, options.signal, () => send({ frameReady: true }));
             document.removeEventListener('playing', onPlayerPlaying, true);
         }

         function reportAlreadyPlaying() {
             if (!isTvApp || reportedPlaybackStart) return;
             const video = $('.jwplayer:not(.jw-flag-ads):not(.jw-state-error) video');
             if (video?.readyState >= HTMLMediaElement.HAVE_FUTURE_DATA && !video.paused && !video.ended) {
                 reportPlaybackStart(video);
             }
         }

         let playbackWatch;
         let stagedPosition;
         let nativeMovieOffered = false;
         let reportedRuntimeMs;
         let watchedVideo;
         let lastCheckpoint = -Infinity;
         let lastPosition;

         function offerNativeMovie(video) {
             if (!isTvApp || nativeMovieOffered || !playbackWatch?.movie || !video || video.readyState < 1 ||
                 (video.videoWidth <= 1920 && video.videoHeight <= 1080) || !Number.isFinite(video.duration)) return;
             const item = jwPlayer()?.getPlaylistItem?.();
             const source = item?.sources?.find(source => source.type === 'hls' && typeof source.file === 'string');
             if (!source) return;
             nativeMovieOffered = true;
             const tracks = nativeCaptionTracks(item.tracks);
             send({ nativeMovie: { url: source.file, tracks, seconds: video.currentTime } });
         }

         function reportWatch(video, type) {
             if (!playbackWatch || !video || video.readyState < 1 || !Number.isFinite(video.duration) ||
                 (video.ended && type !== 'ended')) return;
             if (watchedVideo !== video) {
                 const resume = playbackWatch.position;
                 const configured = isTvApp && Number.isFinite(resume) && jwPlayer()?.getPlaylistItem?.()?.starttime === resume;
                 if (configured && video.readyState < 2 && resume < video.duration - 5) return;
                 watchedVideo = video;
                 lastPosition = undefined;
                 lastCheckpoint = -Infinity;
                 if (Number.isFinite(resume) && resume >= 1 && resume < video.duration - 5 &&
                     Math.abs(video.currentTime - resume) > 1) {
                     video.currentTime = resume;
                 } else if (configured && resume >= video.duration - 5 && video.currentTime >= video.duration - 5) {
                     video.currentTime = 0;
                 }
             }
             if (video.seeking || !Number.isFinite(video.currentTime) || video.currentTime < 1) return;
             const urgent = type === 'pause' || type === 'seeked' || type === 'checkpoint' || type === 'ended';
             const now = performance.now();
             if ((!urgent && (video.paused || now - lastCheckpoint < WATCH_CHECKPOINT_SECONDS * 1000)) ||
                 video.currentTime === lastPosition) return;
             lastPosition = video.currentTime;
             lastCheckpoint = now;
             send({ watch: { seconds: Math.round(video.currentTime * 100) / 100, duration: video.duration, urgent } });
         }

         function onWatchMedia(event) {
             const video = $('.jwplayer:not(.jw-flag-ads):not(.jw-state-error) video');
             if (event.target === video) {
                 applyStagedPosition(video);
                 reportWatch(video, event.type);
                 if (event.type === 'durationchange') reportRuntime(video);
                 if (event.type === 'loadedmetadata' || event.type === 'playing') {
                     reportRuntime(video);
                     applyEnglishCaptions?.();
                     offerNativeMovie(video);
                 }
             }
         }

         function applyStagedPosition(video) {
             if (stagedPosition === undefined || !video?.paused || video.readyState < 1 || !Number.isFinite(video.duration)) return;
             if (stagedPosition < video.duration - 5 && Math.abs(video.currentTime - stagedPosition) > 1) video.currentTime = stagedPosition;
             stagedPosition = undefined;
         }

         function reportRuntime(video) {
             if (!parentOrigin || !video || video.readyState < 1) return;
             const durationMs = Math.round(video.duration * 1000);
             if (!Number.isInteger(durationMs) || durationMs <= 0 || durationMs > MAX_EPISODE_DURATION_MS) return;
             if (Math.abs(durationMs - reportedRuntimeMs) < EPISODE_RUNTIME_CHANGE_MS) return;
             reportedRuntimeMs = durationMs;
             send({ durationMs });
         }

         const observer = new MutationObserver(placeButtons);
         const options = listenForEpisodeMessages(function onEpisodeLinks(event) {
             if (event.source !== window.parent || !RIDO_ORIGINS.includes(event.origin) || event.data?.type !== EPISODE_MESSAGE) return;
             if (isTvApp && Number.isFinite(event.data.stagedPosition) && event.data.stagedPosition >= 1 &&
                 event.data.stagedPosition <= MAX_WATCH_SECONDS && !embeddedResumeStarted &&
                 new URL(location.href).searchParams.get(episodePreloadParam) === '1') {
                 stagedPosition = event.data.stagedPosition;
                 applyStagedPosition($('.jwplayer:not(.jw-flag-ads):not(.jw-state-error) video'));
                 return;
             }
             if (isTvApp && event.data.handoff === true) {
                 const player = $('.jwplayer:not(.jw-flag-ads)');
                 if (player) {
                     player.dataset.testSkedpal ||= 'rido-tv-player';
                     player.classList.add('rido-tv-handoff');
                     $('video', player)?.pause();
                 }
                 return;
             }
             if (isTvApp && event.data.episodePickerDismissed === true) {
                 if (pickerVideo?.isConnected) pickerVideo.play().catch(() => {});
                 pickerVideo = undefined;
                 return;
             }
             if (event.data.checkpoint === true) {
                 const video = $('.jwplayer:not(.jw-flag-ads):not(.jw-state-error) video');
                 if (isTvApp && event.data.pauseForClose === true) video?.pause();
                 reportWatch(video, 'checkpoint');
                 return;
             }
             const { previous, next, nextLabel, fullscreen, managesLandscape, segments, resume, watch } = event.data;
             if (typeof previous !== 'boolean' || typeof next !== 'boolean') return;
             parentOrigin = event.origin;
             if (isTvApp && /^\/notfound-404(?:\/|$)/.test(location.pathname)) {
                 send({ videoUnavailable: true });
                 return;
             }
             reportAlreadyPlaying();
             parentManagesLandscape = managesLandscape === true;
             const picking = isTvApp && event.data.episodePicker === true;
             const navigationChanged = previous !== links.previous || next !== links.next || fullscreen !== parentFullscreen ||
                 picking !== canPickEpisodes;
             canPickEpisodes = picking;
             parentFullscreen = fullscreen === true;
             links = { previous, next };
             if (!playbackWatch && watch && typeof watch === 'object') {
                 playbackWatch = watch;
                 const video = $('.jwplayer:not(.jw-flag-ads):not(.jw-state-error) video');
                 reportRuntime(video);
                 reportWatch(video, 'playing');
                 offerNativeMovie(video);
             }
             nextEpisode.setPlayback(next ? (typeof nextLabel === 'string' && nextLabel) || 'Next episode' : '', segments);
             if (resume === true) resumeEmbeddedPlayer(true);
             if (!navigationChanged) return;
             placeButtons();
             if (previous || next || parentFullscreen) observer.observe(document.body, { childList: true, subtree: true });
             else observer.disconnect();
         }, () => {
             observer.disconnect();
             if (episodesButton) episodesButton.onclick = null;
             nextEpisode.remove();
         });
         const nextEpisode = setupNextEpisodePrompt(automatic => navigate('next', automatic),
             () => send({ preloadNext: true }), options);
         const applyEnglishCaptions = isTvApp ? watchEnglishCaptions(options.signal) : null;
         applyEnglishCaptions?.();
         mobileControls.addEventListener('change', placeButtons, options);
         window.addEventListener('click', onPlayerClick, { ...options, capture: true });
         document.addEventListener('playing', onPlayerPlaying, { ...options, capture: true });
         for (const type of ['loadedmetadata', 'durationchange', 'loadeddata', 'playing', 'timeupdate', 'pause', 'seeked', 'ended']) {
             document.addEventListener(type, onWatchMedia, { ...options, capture: true });
         }
         send({ ready: true, ...(isTvApp && /^\/notfound-404(?:\/|$)/.test(location.pathname) ? { videoUnavailable: true } : {}) });
         reportAlreadyPlaying();
     }

     function enterPlayerFullscreen(wrapper = playerWrapper()) {
         if (isTvApp) return;
         if (!wrapper?.requestFullscreen || document.fullscreenElement === wrapper ||
             navigator.userActivation?.isActive === false) return;
         return wrapper.requestFullscreen().catch(error => console.debug('RidoMovie fullscreen unavailable', error));
     }

     function releasePlayerOrientation() {
         if (!playerOrientation) return;
         const { orientation, retryTimer } = playerOrientation;
         playerOrientation = undefined;
         clearTimeout(retryTimer);
         orientation.removeEventListener('change', onPlayerOrientationChange);
         try {
             orientation.unlock?.();
         } catch (error) {
             console.debug('RidoMovie could not unlock screen orientation', error);
         }
     }

     async function lockPlayerLandscape(orientation, direction) {
         try {
             await orientation.lock(direction);
         } catch (error) {
             if (error?.name !== 'AbortError') console.debug('RidoMovie landscape lock unavailable', error);
         }
     }

     function restorePlayerLandscape() {
         const state = playerOrientation;
         if (!state || document.fullscreenElement !== state.wrapper) return;
         lockPlayerLandscape(state.orientation, state.lastLandscape);
         if (!firefoxAndroid) return;
         // Firefox can reset the lock asynchronously when the previous video unloads.
         clearTimeout(state.retryTimer);
         state.retryTimer = setTimeout(function retryLandscapeLock() {
             if (playerOrientation === state && document.fullscreenElement === state.wrapper) {
                 lockPlayerLandscape(state.orientation, state.lastLandscape);
             }
         }, FIREFOX_LANDSCAPE_RETRY_MS);
     }

     function onPlayerViewportResize() {
         if (firefoxAndroid && !matchMedia(EPISODE_LANDSCAPE_VIEWPORT).matches) restorePlayerLandscape();
     }

     function onPlayerOrientationChange() {
         if (!playerOrientation || document.fullscreenElement !== playerOrientation.wrapper) return;
         const { orientation } = playerOrientation;
         if (orientation.type?.startsWith('landscape')) {
             playerOrientation.lastLandscape = orientation.type;
         } else if (orientation.type?.startsWith('portrait')) {
             restorePlayerLandscape();
         }
     }

     function onPlayerFullscreenChange() {
         const wrapper = playerWrapper();
         if (!wrapper || document.fullscreenElement !== wrapper) {
             releasePlayerOrientation();
         } else if (playerOrientation?.wrapper !== wrapper) {
             releasePlayerOrientation();
             const orientation = window.screen.orientation;
             if (orientation?.lock && (firefoxAndroid || matchMedia('(any-pointer: coarse)').matches)) {
                 const lastLandscape = orientation.type?.startsWith('landscape') ? orientation.type : 'landscape';
                 playerOrientation = { wrapper, orientation, lastLandscape };
                 orientation.addEventListener('change', onPlayerOrientationChange);
                 restorePlayerLandscape();
             }
         }
         refreshEpisodeNavigation();
     }

     function resumeFrame(frame, url, preload = false) {
         url = new URL(url);
         url.searchParams.delete(preload ? 'tm_rido_resume' : episodePreloadParam);
         url.searchParams.set(preload ? episodePreloadParam : 'tm_rido_resume', '1');
         frame.removeAttribute('data-src');
         const permissions = (frame.getAttribute('allow') || '').split(';').map(clean)
             .filter(value => value && value.split(' ')[0].toLowerCase() !== 'autoplay');
         permissions.push("autoplay 'src'");
         frame.setAttribute('allow', permissions.join('; '));
         frame.src = url.href;
         frame.dataset.testSkedpal = 'rido-player-frame';
     }

     function frameFromEmbed(html) {
         if (!html) return null;
         const template = document.createElement('template');
         template.innerHTML = html;
         return $('iframe[src], iframe[data-src]', template.content);
     }

     function playerEmbed(frame, base) {
         const src = frame?.getAttribute('src') || frame?.dataset.src;
         if (!src) return null;
         try {
             const url = new URL(src, base);
             if (EMBED_ORIGINS.includes(url.origin)) return { frame, url };
         } catch {}
         return null;
     }

     function mediaIdentity(page, info, embedUrl) {
         if (!info || (info.type === 'tv' && (!info.season || !info.episode))) return null;
         const config = $('#detailConfig', page);
         const cover = $(PLAYER_COVER, page);
         const coverEmbed = playerEmbed(frameFromEmbed(cover?.dataset.embed), location.href);
         const imdbLink = $('a[href*="imdb.com/title/"]', page)?.getAttribute('href');
         const candidates = [
             embedUrl?.searchParams.get('imdb_id'), config?.dataset.imdbId, config?.dataset.imdb,
             cover?.dataset.imdbId, coverEmbed?.url.searchParams.get('imdb_id'),
             $('meta[property="imdb:id"], meta[name="imdb_id"]', page)?.content,
             imdbLink?.match(/imdb\.com\/title\/(tt\d{7,10})(?=[/?#]|$)/i)?.[1]
         ];
         const imdb = candidates.find(value => /^tt\d{7,10}$/i.test(value || ''));
         return imdb ? { imdb: imdb.toLowerCase(), movie: info.type === 'movie', season: info.season, episode: info.episode } : null;
     }

     function requestEpisodeTimings(url, parseTimings) {
         const key = url.href;
         const cached = introDbCache.get(key);
         if (introDbCache.has(key) && (!cached?.retryAt || cached.retryAt > Date.now())) return cached?.data;
         introDbCache.set(key, undefined);

         function finish(data, retryAt) {
             introDbCache.set(key, { data: data || {}, retryAt });
             refreshEpisodeNavigation();
         }

         function request(canRetry) {
             let handle, timeout, settled = false;
             function settle() {
                 if (settled) return false;
                 settled = true;
                 clearTimeout(timeout);
                 introDbRequests.delete(handle);
                 return true;
             }
             function onLoad(response) {
                 if (response.status === 0 || response.status === 408 || response.status >= 500) {
                     onError();
                     return;
                 }
                 if (!settle()) return;
                 let timings;
                 try {
                     if (response.status === 200 && (!response.finalUrl || response.finalUrl === key)) {
                         timings = parseTimings(JSON.parse(response.responseText));
                     }
                 } catch { /* Invalid data is equivalent to missing timings. */ }
                 finish(timings, response.status === 429 ? Date.now() + INTRODB_RETRY_COOLDOWN_MS : undefined);
             }
             function onError() {
                 if (!settle()) return;
                 if (canRetry) request(false);
                 else finish(undefined, Date.now() + INTRODB_RETRY_COOLDOWN_MS);
             }
             function onTimeout() {
                 onError();
                 handle?.abort();
             }
             function onAbort() {
                 if (settle()) introDbCache.delete(key);
             }

             try {
                 handle = GM_xmlhttpRequest({
                     method: 'GET', url: key, anonymous: true, redirect: 'error',
                     onload: onLoad, onerror: onError, onabort: onAbort, ontimeout: onError
                 });
                 if (settled) return;
                 introDbRequests.add(handle);
                 timeout = setTimeout(onTimeout, INTRODB_TIMEOUT_MS);
             } catch {
                 onError();
             }
         }

         request(true);
         return introDbCache.get(key)?.data;
     }

     function secondaryEpisodeTimings(data, media, durationMs) {
         if (data?.type !== 'tv' || data.season !== media.season || data.episode !== media.episode ||
             !Number.isInteger(data.tvdb_id) || data.tvdb_id <= 0 ||
             !Number.isFinite(data.group_duration_ms) || data.group_duration_ms <= 0) return;
         const duration = durationMs / 1000;
         const releaseDuration = data.group_duration_ms / 1000;
         const tolerance = Math.max(CREDIT_RUNTIME_TOLERANCE,
             Math.min(MAX_RELEASE_RUNTIME_TOLERANCE, releaseDuration * RELEASE_RUNTIME_TOLERANCE_RATIO));
         const scale = segmentTimeScale(duration, releaseDuration, tolerance);
         if (scale === undefined) return;
         const result = {};
         for (const [type, name] of [['intro', 'intro'], ['outro', 'credits']]) {
             if (!Array.isArray(data[name])) continue;
             for (const entry of data[name]) {
                 const startMs = type === 'intro' && entry?.start_ms === null ? 0 : entry?.start_ms;
                 const endMs = type === 'outro' && entry?.end_ms === null ? durationMs / scale : entry?.end_ms;
                 if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || (type === 'outro' && startMs <= 0)) continue;
                 const time = segmentBounds(startMs * scale / 1000, endMs * scale / 1000, duration);
                 if (time && (type !== 'intro' || time.end < duration) && (!result[type] || time.start < result[type].start)) {
                     result[type] = time;
                 }
             }
         }
         return result;
     }

     function communitySegments(media, durationMs) {
         if (!media || typeof GM_xmlhttpRequest !== 'function') return;
         const query = { imdb_id: media.imdb };
         if (media.movie) query.is_movie = 'true';
         else Object.assign(query, { season: media.season, episode: media.episode });
         const url = new URL(INTRODB_SEGMENTS_URL);
         url.search = new URLSearchParams(query);
         // Contains data from IntroDB (introdb.app), available under the ODbL.
         const primary = requestEpisodeTimings(url, data => {
             if (data?.imdb_id !== media.imdb || data.is_movie !== media.movie ||
                 (!media.movie && (data.season !== media.season || data.episode !== media.episode))) return;
             const segments = {};
             for (const type of SKIP_SEGMENT_TYPES) {
                 const range = data[type];
                 const timing = segmentBounds(range?.start_sec, range?.end_sec);
                 if (timing) segments[type] = timing;
             }
             return { segments, noIntro: data.no_intro === true };
         });
         const segments = primary?.segments;
         if (media.movie || !durationMs) return segments;
         if (communityTimeScale(durationMs / 1000, segments) !== undefined &&
             (segments?.intro || primary?.noIntro) && segments?.outro) return segments;

         const alternativeUrl = new URL(THEINTRODB_MEDIA_URL);
         alternativeUrl.search = new URLSearchParams({ ...query, duration_ms: durationMs, details: 'true' });
         const fallback = requestEpisodeTimings(alternativeUrl, data => secondaryEpisodeTimings(data, media, durationMs));
         if (!fallback) return segments;
         return { ...segments, fallback: { intro: primary?.noIntro ? undefined : fallback.intro, outro: fallback.outro } };
     }

     function episodeFrames(page, pageUrl) {
         const cover = $(isTvApp ? TV_PLAYER_COVER : PLAYER_COVER, page);
         const frames = [
             $(PLAYER_FRAME, page),
             frameFromEmbed(cover?.dataset.embed),
             ...$$('[data-server-embed]', page).map(button => frameFromEmbed(button.dataset.serverEmbed))
         ];
         try {
             for (const { template, video_id } of JSON.parse($('#detailConfig', page)?.dataset.videos || '[]')) {
                 if (template && video_id) frames.push(frameFromEmbed(template.replace('{url}', encodeURIComponent(video_id))));
             }
         } catch {}
         return frames.map(frame => playerEmbed(frame, pageUrl)).filter(Boolean);
     }

     async function loadEpisodeFrames(page, pageUrl, signal) {
         const legacyFrames = episodeFrames(page, pageUrl);
         const query = $(isTvApp ? TV_PLAYER_COVER : PLAYER_COVER, page)?.dataset.oynatici;
         if (!query) return legacyFrames;
         try {
             const endpoint = new URL(PLAYER_API_PATH, location.origin);
             endpoint.search = query;
             const response = await fetchPlaybackResource(endpoint, signal, {
                 step: 'Player request', timeout: PLAYER_API_TIMEOUT_MS,
                 cache: isTvApp ? 'no-store' : 'default',
                 accept: 'application/json'
             });
             const { ok, servers, default: preferred } = await response.json();
             const entries = ok === true && Array.isArray(servers) ? servers : [];
             const frames = entries.flatMap((server, index) => {
                 if (typeof server?.url !== 'string') return [];
                 const frame = document.createElement('iframe');
                 frame.setAttribute('src', server.url);
                 frame.setAttribute('scrolling', 'no');
                 frame.setAttribute('allow', "fullscreen 'src'");
                 const embed = playerEmbed(frame, pageUrl);
                 if (!embed) return [];
                 return [{ ...embed, serverIndex: index, serverLabel: clean(server.label) || 'Server ' + (index + 1) }];
             });
             if (!frames.length) throw new PlaybackUnavailableError(TV_PLAYBACK_ERROR.videoUnavailable);
             return frames.sort((first, second) => Number(second.serverIndex === preferred) - Number(first.serverIndex === preferred));
         } catch (error) {
             if (error instanceof SiteVerificationRequired || signal.aborted || !legacyFrames.length) throw error;
             return legacyFrames;
         }
     }

     function showApiServerOptions(frames, selected) {
         if (mobilePlayer || selected.serverIndex === undefined) return;
         const menu = $('#server-dropdown');
         const dropdown = menu?.closest('.server-dropdown-wrapper');
         if (!dropdown) return;
         const label = $('.server-label', dropdown);
         if (label) {
             label.dataset.testSkedpal = 'rido-server-label';
             label.textContent = selected.serverLabel;
         }
         menu.dataset.testSkedpal = 'rido-server-options';
         dropdown.dataset.testSkedpal = 'rido-server-dropdown';
         dropdown.hidden = frames.length < 2;
         menu.replaceChildren(...[...frames].sort((a, b) => a.serverIndex - b.serverIndex).map(entry => {
             const button = document.createElement('button');
             button.type = 'button';
             button.className = 'server-dropdown-item';
             button.dataset.testSkedpal = 'rido-api-server';
             button.dataset.serverIndex = String(entry.serverIndex);
             button.textContent = entry.serverLabel;
             if (entry === selected) {
                 const check = document.createElement('span');
                 check.className = 'server-check';
                 check.dataset.testSkedpal = 'rido-server-check';
                 check.textContent = '\u2713';
                 button.classList.add('active');
                 button.append(check);
             }
             return button;
         }));
         menu.classList.remove('show');
     }

     async function startApiPlayer(wrapper, cover, serverIndex) {
         if (episodeRequest) return;
         const request = new AbortController();
         episodeRequest = request;
         const pageUrl = new URL(location.href);
         try {
             const frames = await loadEpisodeFrames(document, pageUrl, request.signal);
             if (request.signal.aborted || location.href !== pageUrl.href || !cover.isConnected ||
                 playerWrapper() !== wrapper || !wrapper.contains(cover) || !playerContainer(wrapper)) return;
             const selected = serverIndex === undefined ? frames[0] : frames.find(frame => frame.serverIndex === serverIndex);
             if (!selected) throw new Error('Requested player server is unavailable');
             loadPlayerFrame(wrapper, selected);
             showApiServerOptions(frames, selected);
         } catch (error) {
             if (request.signal.aborted || location.href !== pageUrl.href || !cover.isConnected) return;
             console.debug('RidoMovie player request unavailable', error);
             if (serverIndex === undefined) cover.click();
         } finally {
             if (episodeRequest === request) episodeRequest = null;
         }
     }

     function updateEpisodeDetails(page) {
         const cover = $(PLAYER_COVER);
         const newCover = $(PLAYER_COVER, page);
         if (cover && newCover) {
             for (const name of ['data-embed', 'data-oynatici']) {
                 if (newCover.hasAttribute(name)) cover.setAttribute(name, newCover.getAttribute(name));
                 else cover.removeAttribute(name);
             }
             cover.dataset.testSkedpal = 'rido-player-cover';
         }
         for (const selector of ['#detailConfig', '#video-ui-container .player-nav', '.server-dropdown-wrapper', SEASON_SECTION]) {
             const current = $(selector);
             const replacement = $(selector, page);
             if (current && replacement) {
                 $$('script', replacement).forEach(script => script.remove());
                 replacement.dataset.testSkedpal = 'rido-episode-content';
                 current.replaceWith(replacement);
             }
         }
         if (page.title) document.title = page.title;
     }

     function createPlayerFrame({ frame, url }, preload = false, startPosition) {
         const nextFrame = document.createElement('iframe');
         for (const name of ['scrolling', 'allowfullscreen', 'allow', 'referrerpolicy', 'title']) {
             if (frame.hasAttribute(name)) nextFrame.setAttribute(name, frame.getAttribute(name));
         }
         nextFrame.allowFullscreen = true;
         if (startPosition) nextFrame.name = tvResumeFramePrefix + startPosition;
         resumeFrame(nextFrame, url, preload);
         return nextFrame;
     }

     function loadPlayerFrame(wrapper, embed, media = mediaIdentity(document, parse(), embed.url), preloadedFrame, watchInfo = parse()) {
         const player = playerContainer(wrapper);
         const cover = $(PLAYER_COVER, wrapper);
         const nextFrame = preloadedFrame?.parentElement === player ? preloadedFrame :
             createPlayerFrame(embed, false, isTvApp && tvResumeStartPosition(watchInfo));
         resumeFrames.add(nextFrame);
         if (media) frameMedia.set(nextFrame, media);
         if (watchInfo) frameWatch.set(nextFrame, watchInfo);
         player.dataset.testSkedpal = 'rido-player-container';
         if (nextFrame === preloadedFrame) {
             // Moving or reinserting an iframe reloads the video it just buffered.
             for (const child of [...player.childNodes]) if (child !== nextFrame) child.remove();
             nextFrame.classList.remove(PRELOADED_FRAME_CLASS);
             nextFrame.removeAttribute('aria-hidden');
             nextFrame.removeAttribute('tabindex');
         } else {
             player.replaceChildren(nextFrame);
         }
         restorePlayerLandscape();
         player.style.display = 'block';
         for (const backdrop of [cover, ...(!mobilePlayer ? $$('#backdrop-image, #backdrop-gradient') : [])]) {
             if (!backdrop) continue;
             backdrop.dataset.testSkedpal = backdrop === cover ? 'rido-player-cover' : 'rido-player-backdrop';
             backdrop.style.display = 'none';
         }
         return nextFrame;
     }

     function tvResumeStartPosition(info) {
         const entry = read(HK).find(item => sameWatch(item, info));
         if (validWatchDuration(entry?.duration) && Number.isFinite(entry.position) &&
             entry.position >= 1 && entry.position < entry.duration - 5) return entry.position;
     }

     function makeMobilePlayerDialog() {
         const dialog = document.createElement('dialog');
         dialog.className = 'tm-rido-mobile-player';
         if (isTvApp) dialog.classList.add('rido-tv-player-dialog');
         dialog.setAttribute('aria-label', 'Video player');
         dialog.dataset.testSkedpal = 'rido-mobile-player';
         const wrapper = document.createElement('div');
         wrapper.className = 'player-frame-wrapper';
         wrapper.dataset.testSkedpal = 'rido-mobile-player-wrapper';
         wrapper.innerHTML = '<div class="tm-rido-mobile-player-container" data-test-skedpal="rido-mobile-player-container"></div>';
         if (!isTvApp) {
             const status = document.createElement('div');
             status.setAttribute('role', 'status');
             status.dataset.testSkedpal = 'rido-mobile-player-loading';
             status.textContent = 'Loading video…';
             wrapper.firstElementChild.append(status);
         }
         dialog.append(wrapper);
         const closeForm = document.createElement('form');
         closeForm.method = 'dialog';
         closeForm.dataset.testSkedpal = 'rido-mobile-player-form';
         closeForm.innerHTML = '<button data-test-skedpal="rido-mobile-player-close">Close player</button>';
         dialog.append(closeForm);
         return { dialog, wrapper, closeForm };
     }

     function openMobilePlayer(url, trigger, source) {
         if (episodeRequest || mobilePlayer) return;
         const warm = isTvApp ? takeTvPlayerWarmup(url.href, source?.serverIndex) : undefined;
         const { dialog, wrapper, closeForm } = warm?.shell || makeMobilePlayerDialog();
         if (!dialog.isConnected) document.body.append(dialog);
         dialog.classList.remove('rido-tv-player-dialog--staging', 'rido-tv-player-dialog--closing');
         dialog.inert = false;
         const launch = mobilePlayer = { dialog, wrapper, links: {}, warm };
         if (isTvApp) {
             stopArtworkCheck();
             const artwork = $('img', trigger || null);
             mobilePlayer.artworkHint = artwork?.getAttribute('data-src') || artwork?.getAttribute('src');
         }
         const dialogLifecycle = new AbortController();
         if (isTvApp) {
             dialog.addEventListener('cancel', onCancel, { signal: dialogLifecycle.signal });
             closeForm.addEventListener('submit', onCancel, { signal: dialogLifecycle.signal });
         }
         function onCancel(event) {
             event.preventDefault();
             dismissTvPlayer();
         }
         dialog.addEventListener('close', function onMobilePlayerClose() {
             dialogLifecycle.abort();
             episodeRequest?.abort();
             episodeRequest = null;
             clearEpisodePreload();
             mobilePlayer = null;
             launch.closeEpisodes?.();
             if (playerOrientation?.wrapper === wrapper) releasePlayerOrientation();
             clearSeasonAdvance();
             dialog.remove();
             render();
             if (isTvApp) {
                 if (launch.verifiedSite) {
                     artworkCheckUrl = undefined;
                     updateArtworkAction();
                     retryTvSavedArtwork();
                 }
                 tvPlaybackTransition.cancel(wrapper);
                 const focus = trigger?.isConnected ? trigger : $$('main a[href]').find(link => link.href === url.href);
                 focus?.focus({ preventScroll: true });
             }
         }, { once: true });
         dialog.showModal();
         if (isTvApp) window.dispatchEvent(new Event('rido-tv-playback-opening'));
         switchEpisode(url.href, false, enterPlayerFullscreen(wrapper), source);
     }

     function openTvPagePlayer(trigger, serverIndex) {
         const pageUrl = siteUrl(location.href);
         const actual = pageUrl && parse(pageUrl.pathname);
         if (!actual) return false;
         const source = actual.type === 'movie' || actual.episode ? { page: document, pageUrl, actual, serverIndex } : undefined;
         openMobilePlayer(pageUrl, trigger, source);
         return true;
     }

     function dismissTvPlayer(immediate = false) {
         const launch = mobilePlayer;
         if (!launch || (launch.closing && !immediate)) return;
         launch.closing = true;
         episodeRequest?.abort();
         const frame = activePlayerFrame(launch.wrapper);
         const origin = frame && new URL(frame.src).origin;
         if (EMBED_ORIGINS.includes(origin)) {
             frame.contentWindow?.postMessage({ type: EPISODE_MESSAGE, checkpoint: true, pauseForClose: true }, origin);
         }
         if (immediate) {
             clearEpisodePreload();
             clearSeasonAdvance();
             frame?.remove();
             launch.dialog.close();
         } else tvPlaybackTransition.dismiss(launch.dialog);
     }

     async function fetchPlaybackResource(url, signal, { step, timeout, cache, accept }) {
         const requestSignal = AbortSignal.any([signal, AbortSignal.timeout(timeout)]);
         let response;
         try {
             response = await fetch(url, { signal: requestSignal, cache, headers: { Accept: accept } });
         } catch (error) {
             requestSignal.throwIfAborted();
             if (error?.name === 'TypeError') throw new PlaybackRequestError(step, 0, error);
             throw error;
         }
         requestSignal.throwIfAborted();
         checkSiteVerification(response, String(url));
         if (!response.ok) throw new PlaybackRequestError(step, response.status);
         return response;
     }

     async function fetchEpisodePage(url, signal) {
         const response = await fetchPlaybackResource(url, signal, {
             step: 'Title page', timeout: TITLE_PAGE_TIMEOUT_MS, cache: 'default', accept: 'text/html'
         });
         const pageUrl = new URL(response.url || url);
         const expected = fromLink(url);
         const actual = fromLink(pageUrl);
         if (!actual || actual.type !== expected?.type || actual.slug !== expected.slug ||
             actual.season !== expected.season || actual.episode !== expected.episode) {
             throw new Error('Unexpected episode URL');
         }
         const page = new DOMParser().parseFromString(await response.text(), 'text/html');
         return { page, pageUrl, actual };
     }

     function checkSiteVerification(response, url) {
         if (isTvApp && response.headers?.get('cf-mitigated') === 'challenge') {
             throw new SiteVerificationRequired(url);
         }
     }

     async function retrySiteVerification(prepare, signal, onCheck, onRetry, onPrompt) {
         const checked = new Set();
         while (true) {
             try {
                 return await prepare();
             } catch (error) {
                 if (!(error instanceof SiteVerificationRequired) || signal.aborted ||
                     typeof tvVerifySite !== 'function' || checked.size >= MAX_SITE_VERIFICATION_CHECKS) throw error;
                 const target = new URL(error.url, location.href);
                 const resource = target.origin + target.pathname;
                 if (checked.has(resource)) throw error;
                 checked.add(resource);
                 onCheck();
                 let checking = true;
                 let verified;
                 try {
                     verified = await tvVerifySite(target.href, signal, open => {
                         if (checking && !signal.aborted) onPrompt(open);
                     });
                 } finally {
                     checking = false;
                 }
                 signal.throwIfAborted();
                 if (!verified) throw error;
                 onRetry();
             }
         }
     }

     function readTvPlaybackLookup(cache, info) {
         const id = key(info);
         const entry = cache.get(id);
         if (entry?.expires > Date.now()) return entry.value;
         cache.delete(id);
     }

     function rememberTvPlaybackLookup(cache, info, value) {
         const id = key(info);
         cache.delete(id);
         cache.set(id, { value, expires: Date.now() + TV_PLAYBACK_LOOKUP_MS });
         if (cache.size > TV_PLAYBACK_LOOKUP_LIMIT) cache.delete(cache.keys().next().value);
     }

     async function tvSeriesPlaybackUrl(url, info, signal) {
         const saved = read(HK).find(item => item && key(item) === key(info));
         const resume = typeof saved?.url === 'string' ? siteUrl(saved.url) : null;
         const watched = resume && parse(resume.pathname);
         if (watched?.episode && watched.slug === info.slug) return resume.href;
         const cached = readTvPlaybackLookup(tvSeriesStarts, info);
         if (cached) return new URL(cached, location.origin).href;

         const { page, pageUrl } = await fetchEpisodePage(url, signal);
         let first;
         for (const link of $$(SEASON_EPISODE_LINK, page)) {
             const episodeUrl = siteUrl(link.getAttribute('href'), pageUrl);
             const episode = episodeUrl && parse(episodeUrl.pathname);
             if (episode?.season < 1 || !episode?.episode || episode.slug !== info.slug) continue;
             if (!first || episodeOrder(episode, first.episode) < 0) first = { url: episodeUrl, episode };
         }

         const seasons = $$(SEASON_TAB, page).map(tab => Number(tab.dataset.seasonNumber));
         const firstSeason = Math.min(...seasons.filter(number => Number.isInteger(number) && number > 0));
         if (Number.isFinite(firstSeason) && (!first || firstSeason < first.episode.season)) {
             const target = { ...info, season: firstSeason, episode: 1 };
             const listed = await loadSeasonInFrame(pageUrl.href, target, signal);
             if (listed) first = listed;
         }
         if (first) {
             signal.throwIfAborted();
             if (!first.url.search && !first.url.hash) rememberTvPlaybackLookup(tvSeriesStarts, info, first.url.pathname);
             return first.url.href;
         }
         throw new PlaybackUnavailableError(TV_PLAYBACK_ERROR.episodeUnavailable);
     }

     async function prepareEpisode(url, currentFrame, mobile, signal, source) {
         const { page, pageUrl, actual } = source || await fetchEpisodePage(url, signal);
         const frames = await loadEpisodeFrames(page, pageUrl, signal);
         const currentOrigin = currentFrame && new URL(currentFrame.src).origin;
         const preferred = isTvApp && source?.serverIndex === undefined && readTvPlaybackLookup(tvPreferredServers, actual);
         const selected = source?.serverIndex === undefined ?
             frames.find(({ url }) => url.origin === currentOrigin) ||
                 (preferred && frames.find(({ url, serverIndex }) => url.origin === preferred.origin && serverIndex === preferred.serverIndex)) ||
                 frames[0] :
             frames.find(frame => frame.serverIndex === source.serverIndex);
         if (!selected) throw new PlaybackUnavailableError(TV_PLAYBACK_ERROR.videoUnavailable);
         if (!mobile && !$('#video-ui-container .player-nav', page)) throw new Error('Episode player markup missing');
         return { page, pageUrl, actual, frames, selected };
     }

     function tvStartupUrl(url, signal) {
         const info = fromLink(url);
         return info?.type === 'tv' && !info.episode ? tvSeriesPlaybackUrl(url, info, signal) : url;
     }

     function clearTvPlayerWarmup(warm) {
         tvPlayerWarmups.delete(warm.url);
         clearTimeout(warm.timer);
         clearTimeout(warm.expiry);
         warm.request.abort();
         warm.shell?.dialog.remove();
     }

     function clearTvPlayerWarmups() {
         for (const warm of tvPlayerWarmups.values()) clearTvPlayerWarmup(warm);
     }

     function releaseTvPlayback() {
         stopArtworkCheck();
         clearTvPlayerWarmups();
         dismissTvPlayer(true);
     }

     function onWatchVisibility() {
         if (document.hidden) {
             if (isTvApp) {
                 artworkCheckAttempted = false;
                 artworkCheckUrl = undefined;
                 releaseTvPlayback();
             }
             return;
         }
         if (isTvApp) {
             render();
             retryTvSavedArtwork();
         }
         syncWatchHistory();
     }

     function takeTvPlayerWarmup(url, serverIndex) {
         const warm = tvPlayerWarmups.get(url);
         const reuse = warm?.result && warm.from === location.href && serverIndex === undefined;
         if (reuse) {
             tvPlayerWarmups.delete(url);
             clearTimeout(warm.expiry);
         }
         clearTvPlayerWarmups();
         return reuse ? warm : undefined;
     }

     function queueTvPlayerWarmup(url, source) {
         const warm = { url, from: location.href, request: new AbortController() };
         tvPlayerWarmups.set(url, warm);
         function startWarmup() {
             clearTimeout(warm.timer);
             const { signal } = warm.request;
             warm.result = Promise.resolve().then(() => {
                 signal.throwIfAborted();
                 return tvStartupUrl(url, signal);
             }).then(playbackUrl => {
                 signal.throwIfAborted();
                 warm.playbackUrl = playbackUrl;
                 return prepareEpisode(playbackUrl, null, true, signal, source);
             }).then(episode => {
                 if (tvPlayerWarmups.get(url) === warm && !signal.aborted && location.href === warm.from &&
                     !document.hidden) {
                     const shell = warm.shell = makeMobilePlayerDialog();
                     shell.dialog.classList.add('rido-tv-player-dialog--staging');
                     shell.dialog.inert = true;
                     warm.position = read(HK).find(item => sameWatch(item, episode.actual))?.position;
                     warm.frame = appendStagedPlayer(shell.wrapper, episode.selected);
                     document.body.append(shell.dialog);
                 }
                 return episode;
             });
             warm.result.catch(() => {});
         }
         warm.expiry = setTimeout(() => clearTvPlayerWarmup(warm), TV_FOCUS_WARMUP_TIMEOUT_MS);
         warm.timer = setTimeout(startWarmup, TV_FOCUS_WARMUP_MS);
     }

     function onTvPlayerFocus(event) {
         if (episodeRequest || mobilePlayer || document.hidden || HOME.test(location.pathname)) return;
         const cover = event.target.closest?.(TV_PLAYER_COVER);
         const link = event.target.closest?.(TV_CATALOG_PLAY_LINK + ', ' + MOBILE_PLAY_LINK + ', #video-ui-container .player-nav a.episode-link[href]');
         const url = cover ? siteUrl(location.href) : link && siteUrl(link.href);
         const info = url && fromLink(url);
         for (const warm of tvPlayerWarmups.values()) {
             if (warm.from !== location.href || warm.url !== url?.href) clearTvPlayerWarmup(warm);
         }
         if (!info || link?.matches?.('.rido-tv-discover-card') || tvPlayerWarmups.has(url.href)) return;
         const source = cover && (info.type === 'movie' || info.episode) ? { page: document, pageUrl: url, actual: info } : undefined;
         queueTvPlayerWarmup(url.href, source);
     }

     function appendStagedPlayer(wrapper, embed) {
         const frame = createPlayerFrame(embed, true);
         frame.dataset.testSkedpal = 'rido-staged-player-frame';
         frame.classList.add(PRELOADED_FRAME_CLASS);
         frame.setAttribute('aria-hidden', 'true');
         frame.tabIndex = -1;
         playerContainer(wrapper).append(frame);
         return frame;
     }

     function clearEpisodePreload(pending = episodePreload) {
         if (!pending || pending !== episodePreload) return;
         episodePreload = undefined;
         pending.request.abort();
         if (pending.frame?.classList.contains(PRELOADED_FRAME_CLASS)) pending.frame.remove();
     }

     function preloadNextEpisode(wrapper, sourceFrame, url, mobile = Boolean(mobilePlayer) || useMobilePlayback()) {
         if (episodePreload?.wrapper === wrapper && episodePreload.sourceFrame === sourceFrame && episodePreload.url === url) {
             return episodePreload;
         }
         clearEpisodePreload();
         const pending = { wrapper, sourceFrame, url, request: new AbortController() };
         episodePreload = pending;
         const { signal } = pending.request;
         pending.result = prepareEpisode(url, sourceFrame, mobile, signal).then(episode => {
             if (!signal.aborted && wrapper === playerWrapper() && activePlayerFrame(wrapper) === sourceFrame) {
                 pending.frame = appendStagedPlayer(wrapper, episode.selected);
             }
             return episode;
         });
         pending.result.catch(error => {
             if (!signal.aborted) console.debug('RidoMovie could not preload the next episode', error);
         });
         return pending;
     }

     function requestPreloadedPlayback(pending) {
         if (!pending.onHandoffReady) return;
         const { frame } = pending;
         frame.contentWindow?.postMessage({ type: EPISODE_MESSAGE, previous: false, next: false, resume: true },
             new URL(frame.src).origin);
     }

     function waitForPreloadedPlayback(pending, signal) {
         if (!pending.frame?.isConnected || signal.aborted || pending.request.signal.aborted) return;
         const waiting = AbortSignal.any([signal, pending.request.signal, AbortSignal.timeout(NEXT_EPISODE_HANDOFF_MS)]);
         return new Promise(resolve => {
             function finish() {
                 waiting.removeEventListener('abort', finish);
                 pending.onHandoffReady = undefined;
                 resolve();
             }
             pending.onHandoffReady = finish;
             waiting.addEventListener('abort', finish, { once: true });
             requestPreloadedPlayback(pending);
         });
     }

     async function switchEpisode(url, fromHistory = false, fullscreen, source) {
         if ((isTvApp && (!mobilePlayer || mobilePlayer.closing)) || (episodeRequest && !fromHistory)) return;
         episodeRequest?.abort();
         const launch = mobilePlayer;
         const warm = launch?.warm;
         if (warm) launch.warm = undefined;
         const request = warm?.request || new AbortController();
         episodeRequest = request;
         const start = location.href;
         const wrapper = playerWrapper();
         const mobile = Boolean(launch) || useMobilePlayback();
         const currentFrame = activePlayerFrame(wrapper);
         const artworkHint = !currentFrame ? launch?.artworkHint : undefined;
         const warming = !fromHistory && currentFrame && episodeLinks().next?.url.href === url;
         const alreadyPreloading = warming && episodePreload?.url === url && episodePreload.sourceFrame === currentFrame;
         const pending = warming && (!isTvApp || alreadyPreloading) ? preloadNextEpisode(wrapper, currentFrame, url, mobile) : undefined;
         const warmStartup = warm?.frame?.isConnected;
         if (!pending) clearEpisodePreload();
         const canSwitch = () => !request.signal.aborted && location.href === start &&
             playerWrapper() === wrapper && activePlayerFrame(wrapper) === currentFrame;
         let playbackUrl = url;
         let usePreparedPlayback = true;
         function retryTvPlayback() {
             const info = fromLink(url);
             if (info?.type === 'tv' && !info.episode) {
                 tvSeriesStarts.delete(key(info));
                 switchEpisode(url);
             } else switchEpisode(playbackUrl);
         }
         function showRetryStatus() {
             if (!canSwitch()) return;
             launch.verifiedSite = true;
             tvPlaybackTransition.setStatus(wrapper, TV_PLAYBACK_STATUS.retry);
         }
         async function preparePlayback() {
             const prepared = usePreparedPlayback && (warm || pending);
             usePreparedPlayback = false;
             if (prepared) {
                 try {
                     return await prepared.result;
                 } catch (error) {
                     if ((!warm && !alreadyPreloading) || !canSwitch()) throw error;
                     // Only a challenge from the active playback request should start verification.
                 } finally {
                     if (warm) playbackUrl = warm.playbackUrl || url;
                 }
             }
             if (isTvApp && launch && !currentFrame) {
                 const info = fromLink(playbackUrl);
                 if (info?.type === 'tv' && !info.episode) tvPlaybackTransition.setStatus(wrapper, TV_PLAYBACK_STATUS.episode);
                 playbackUrl = await tvStartupUrl(playbackUrl, request.signal);
             }
             return prepareEpisode(playbackUrl, currentFrame, mobile, request.signal, source);
         }
         function showVerificationStatus() {
             if (canSwitch()) tvPlaybackTransition.setStatus(wrapper, TV_PLAYBACK_STATUS.verification, true);
         }
         function showVerificationAction(open) {
             if (!canSwitch()) return;
             if (open) tvPlaybackTransition.setVerificationAction(wrapper, TV_PLAYBACK_STATUS.continueVerification, open);
             else showVerificationStatus();
         }
         try {
             if (isTvApp) {
                 launch.waitingVideo = undefined;
                 const keepCurrentFrame = Boolean(currentFrame && currentFrame !== warm?.frame);
                 if (keepCurrentFrame) {
                     currentFrame.contentWindow?.postMessage({ type: EPISODE_MESSAGE, handoff: true }, new URL(currentFrame.src).origin);
                 }
                 tvPlaybackTransition.start(wrapper, tvPlaybackMetadata(fromLink(url), source?.page, source?.pageUrl, artworkHint),
                     warmStartup || pending?.frame?.isConnected ? TV_WARM_COVER_DELAY_MS : 0, keepCurrentFrame);
             }
             if (!playerContainer(wrapper)) throw new Error('Episode player missing');
             const episode = isTvApp ? await retrySiteVerification(preparePlayback, request.signal, showVerificationStatus,
                 showRetryStatus, showVerificationAction) :
                 await preparePlayback();
             const { page, pageUrl, actual, frames } = episode;
             await fullscreen;
             if (!canSwitch()) return;
             if (pending) await waitForPreloadedPlayback(pending, request.signal);
             if (!canSwitch()) return;
             const alternate = source?.serverIndex === undefined ?
                 frames.find(frame => frame.url.href !== episode.selected.url.href) : undefined;
             const selected = alternate && (pending?.unavailable || warm?.unavailable) ? alternate : episode.selected;
             const stagedFrame = selected === episode.selected ? pending?.frame || warm?.frame : undefined;
             const warmFrameReady = isTvApp && pending?.frameReady === true &&
                 pending.frame === stagedFrame && stagedFrame?.isConnected;
             if (isTvApp && !warmFrameReady && !warmStartup) tvPlaybackTransition.show(wrapper);
             function showEpisodePlayer(server = selected, staged = stagedFrame) {
                 const frame = loadPlayerFrame(wrapper, server, mediaIdentity(page, actual, server.url), staged, actual);
                 showApiServerOptions(frames, server);
                 if (pending) clearEpisodePreload(pending);
                 return frame;
             }
             if (launch) {
                 const metadata = isTvApp ? tvPlaybackMetadata(actual, page, pageUrl, artworkHint) : null;
                 if (isTvApp) {
                     updateEpisodePickerCatalog(launch, page, pageUrl, actual);
                     if (!warmFrameReady) tvPlaybackTransition.setTitle(wrapper, metadata);
                 }
                 launch.links = collectEpisodeLinks(page, pageUrl, true);
                 record(actual, null, page, pageUrl);
                 const frame = showEpisodePlayer();
                 if (isTvApp) {
                     launch.playbackEpisode = { ...episode, selected };
                     if (warmFrameReady) tvPlaybackTransition.reveal(wrapper);
                     else waitForTvPlayback(launch, frame, metadata, retryTvPlayback, {
                         status: selected !== episode.selected ? TV_PLAYBACK_STATUS.alternate : undefined,
                         tryAlternateServer: selected === episode.selected && alternate ? tryAlternateServer : undefined
                     });
                     function tryAlternateServer() {
                         launch.playbackEpisode = { ...episode, selected: alternate };
                         const fallbackFrame = showEpisodePlayer(alternate, null);
                         waitForTvPlayback(launch, fallbackFrame, metadata, retryTvPlayback, { status: TV_PLAYBACK_STATUS.alternate });
                         refreshEpisodeNavigation();
                     }
                 }
                 refreshEpisodeNavigation();
                 return;
             }
             if (!fromHistory && !history.state?.[EPISODE_HISTORY]) {
                 history.replaceState({ ...history.state, [EPISODE_HISTORY]: true }, '', start);
             }
             const nextLinks = mobile ? collectEpisodeLinks(page, pageUrl, true) : null;
             updateEpisodeDetails(page);
             showEpisodePlayer();
             loadedEpisodeUrl = fromHistory ? start : pageUrl.href;
             if (nextLinks) mobileEpisodeLinks = { href: loadedEpisodeUrl, links: nextLinks };
             if (fromHistory) refresh();
             else history.pushState({ ...history.state, [EPISODE_HISTORY]: true }, '', pageUrl);
         } catch (error) {
             if (request.signal.aborted || location.href !== start) return;
             console.debug('RidoMovie episode switch unavailable', error);
             const fallback = fromLink(playbackUrl);
             if (isTvApp && launch) {
                 if (currentFrame) window.dispatchEvent(new Event('rido-tv-pause'));
                 tvPlaybackTransition.fail(wrapper, tvPlaybackMetadata(fallback, source?.page, source?.pageUrl, artworkHint),
                     retryTvPlayback, tvPlaybackFailureMessage(error));
                 return;
             }
             if (fallback?.type === 'movie' || fallback?.episode) requestResumePlayback(fallback.url);
             if (fromHistory) location.reload();
             else location.assign(playbackUrl);
         } finally {
             if (pending) clearEpisodePreload(pending);
             if (episodeRequest === request) episodeRequest = null;
         }
     }

     function waitForTvPlayback(launch, frame, metadata, retry, { status = TV_PLAYBACK_STATUS.connecting, tryAlternateServer } = {}) {
         let startingReported = false;
         launch.waitingVideo = { frame, starting, fail };
         tvPlaybackTransition.setStatus(launch.wrapper, status);
         tvPlaybackTransition.waitForFrame(launch.wrapper, () => fail(TV_PLAYBACK_ERROR.startupTimeout));

         function starting() {
             if (startingReported) return;
             startingReported = true;
             tvPlaybackTransition.setStatus(launch.wrapper, TV_PLAYBACK_STATUS.starting);
         }

         function fail(message) {
             if (mobilePlayer !== launch || launch.closing || launch.waitingVideo?.frame !== frame) return;
             const episode = launch.playbackEpisode;
             if (episode) tvPreferredServers.delete(key(episode.actual));
             launch.waitingVideo = undefined;
             frame.remove();
             if (tryAlternateServer) tryAlternateServer();
             else tvPlaybackTransition.fail(launch.wrapper, metadata, retry, message);
         }
     }

     function revealTvPlayback(frame) {
         if (mobilePlayer?.closing || mobilePlayer?.waitingVideo?.frame !== frame) return;
         const episode = mobilePlayer.playbackEpisode;
         if (episode) rememberTvPlaybackLookup(tvPreferredServers, episode.actual,
             { origin: episode.selected.url.origin, serverIndex: episode.selected.serverIndex });
         mobilePlayer.waitingVideo = undefined;
         tvPlaybackTransition.reveal(mobilePlayer.wrapper);
     }

     function navigateEpisode(direction, automatic = false) {
         const link = episodeLinks()[direction];
         if (!link || episodeRequest || mobilePlayer?.closing) return;
         if (isTvApp && !mobilePlayer) {
             openMobilePlayer(link.url, document.activeElement);
             return;
         }
         switchEpisode(link.url.href, false, automatic ? undefined : enterPlayerFullscreen());
     }

     function startNativeMovie(frame, wrapper, info, origin, offer) {
         if (!isTvApp || typeof tvNativeMovie !== 'function' || nativeMovie ||
             offeredNativeFrames.has(frame) || info?.type !== 'movie' || typeof offer.url !== 'string') return;
         const container = frame.parentElement;
         const position = read(HK).find(item => sameWatch(item, info))?.position;
         const seconds = Number.isFinite(offer.seconds) && offer.seconds >= 1 ? offer.seconds : position || 0;
         const tracks = Array.isArray(offer.tracks) ? offer.tracks.slice(0, 12)
             .filter(track => typeof track?.url === 'string')
             .map(track => ({ url: track.url, label: typeof track.label === 'string' ? track.label.slice(0, 60) : '',
                 language: track.language === 'en' ? 'en' : '' })) : [];
         offeredNativeFrames.add(frame);
         const session = { wrapper, cancel: tvNativeMovie({
             url: offer.url, seconds, tracks, origin, title: tvPlaybackDetails(info).title
         }, onNativeUpdate) };
         if (session.cancel) nativeMovie = session;

         function onNativeUpdate(event) {
             if (nativeMovie !== session) return;
             if (event.state === 'started') {
                 if (!container.isConnected || activePlayerFrame(wrapper) !== frame || mobilePlayer?.closing) {
                     session.cancel();
                     nativeMovie = null;
                     return;
                 }
                 revealTvPlayback(frame);
                 frame.remove();
             } else if (event.state === 'position') {
                 if (Number.isFinite(event.seconds) && event.seconds >= 1 && event.seconds <= MAX_WATCH_SECONDS) {
                     saveWatchPosition(info, event.seconds, event.urgent === true, event.duration);
                 }
             } else if (event.state === 'failed') {
                 nativeMovie = null;
                 const launch = mobilePlayer;
                 if (launch?.wrapper === wrapper && !launch.closing && container.isConnected &&
                     !frame.isConnected && !activePlayerFrame(wrapper)) {
                     const metadata = tvPlaybackMetadata(info);
                     tvPlaybackTransition.start(wrapper, metadata);
                     container.append(frame);
                     waitForTvPlayback(launch, frame, metadata, () => switchEpisode(new URL(info.url, location.origin).href),
                         { status: TV_PLAYBACK_STATUS.reconnecting });
                 }
             } else if (event.state === 'closed') {
                 nativeMovie = null;
                 if (mobilePlayer?.wrapper === wrapper) dismissTvPlayer();
                 else if (document.fullscreenElement === wrapper) document.exitFullscreen().catch(() => {});
             }
         }
     }

     function onEmbeddedEpisodeNavigation(event) {
         if (!EMBED_ORIGINS.includes(event.origin) || event.data?.type !== EPISODE_MESSAGE) return;
         const { durationMs } = event.data;
         const warm = [...tvPlayerWarmups.values()].find(candidate => candidate.frame?.contentWindow === event.source);
         if (warm?.frame?.isConnected && event.source === warm.frame.contentWindow && new URL(warm.frame.src).origin === event.origin) {
             rememberFrameRuntime(warm.frame, durationMs);
             if (event.data.videoUnavailable === true) {
                 warm.unavailable = true;
                 warm.frame.remove();
                 warm.frame = undefined;
             } else if (event.data.ready === true && Number.isFinite(warm.position) && warm.position >= 1) {
                 warm.frame.contentWindow?.postMessage({ type: EPISODE_MESSAGE, stagedPosition: warm.position }, event.origin);
             }
             return;
         }
         if (isTvApp && !mobilePlayer) return;
         const pending = episodePreload;
         const staged = pending?.frame;
         if (!mobilePlayer?.closing && staged?.isConnected && event.source === staged.contentWindow &&
             new URL(staged.src).origin === event.origin) {
             rememberFrameRuntime(staged, durationMs);
             if (isTvApp && event.data.videoUnavailable === true) {
                 pending.unavailable = true;
                 pending.frame = undefined;
                 staged.remove();
                 pending.onHandoffReady?.();
             } else if (isTvApp && event.data.frameReady === true && pending.onHandoffReady) {
                 pending.frameReady = true;
                 pending.onHandoffReady();
             } else if (!isTvApp && event.data.playbackStarted === true) pending.onHandoffReady?.();
             else if (event.data.ready === true) requestPreloadedPlayback(pending);
             return;
         }
         const wrapper = playerWrapper();
         const iframe = activePlayerFrame(wrapper);
         if (!iframe || event.source !== iframe.contentWindow || new URL(iframe.src).origin !== event.origin) return;
         if (event.data.watch) {
             const info = frameWatch.get(iframe) || (!mobilePlayer && parse());
             const { seconds, urgent, duration } = event.data.watch;
             if (info && Number.isFinite(seconds) && seconds >= 1 && seconds <= MAX_WATCH_SECONDS) {
                 saveWatchPosition(info, seconds, urgent === true, duration);
             }
             return;
         }
         if (mobilePlayer?.closing) return;
         if (isTvApp && event.data.videoUnavailable === true && mobilePlayer.waitingVideo?.frame === iframe) {
             mobilePlayer.waitingVideo.fail(TV_PLAYBACK_ERROR.videoUnavailable);
             return;
         }
         if (isTvApp && event.data.openEpisodes === true) {
             showTvEpisodes(iframe, event.origin);
             return;
         }
         if (rememberFrameRuntime(iframe, durationMs)) {
             refreshEpisodeNavigation();
             return;
         }
         if (event.data.nativeMovie && typeof event.data.nativeMovie === 'object') {
             startNativeMovie(iframe, wrapper, frameWatch.get(iframe) || (!mobilePlayer && parse()), event.origin, event.data.nativeMovie);
             return;
         }
         const { direction, fullscreen, ready, automatic, playbackStarted, frameReady, preloadNext } = event.data;
         if (ready === true || playbackStarted === true) {
             const waiting = mobilePlayer?.waitingVideo;
             if (isTvApp && waiting?.frame === iframe) waiting.starting();
             if (ready === true) refreshEpisodeNavigation();
             if (playbackStarted === true && firefoxAndroid) restorePlayerLandscape();
         } else if (isTvApp && frameReady === true) {
             revealTvPlayback(iframe);
         } else if (preloadNext === true && !episodeRequest) {
             const next = episodeLinks().next;
             if (next) preloadNextEpisode(wrapper, iframe, next.url.href);
         } else if (Object.hasOwn(EPISODE_BUTTONS, direction)) navigateEpisode(direction, automatic === true);
         else if (fullscreen === true) enterPlayerFullscreen(wrapper);
         else if (fullscreen === false && document.fullscreenElement === wrapper) {
             document.exitFullscreen().catch(error => console.debug('RidoMovie could not exit fullscreen', error));
         }
     }

     function rememberFrameRuntime(frame, durationMs) {
         if (!Number.isInteger(durationMs) || durationMs <= 0 || durationMs > MAX_EPISODE_DURATION_MS ||
             Math.abs(durationMs - frameRuntime.get(frame)) < EPISODE_RUNTIME_CHANGE_MS) return false;
         frameRuntime.set(frame, durationMs);
         return true;
     }

     function showTvEpisodes(frame, origin) {
         const launch = mobilePlayer;
         if (launch.closeEpisodes) return;
         const info = frameWatch.get(frame);
         const catalog = launch.episodeCatalog;
         function resume() {
             frame.contentWindow?.postMessage({ type: EPISODE_MESSAGE, episodePickerDismissed: true }, origin);
         }
         if (episodeRequest || !info?.episode || info.slug !== catalog?.slug || typeof openTvEpisodePicker !== 'function') {
             resume();
             return;
         }
         launch.closeEpisodes = openTvEpisodePicker({
             catalog, current: info,
             async loadSeason(number, signal) {
                 if (!catalog.seasons.includes(number)) return [];
                 const target = { ...info, season: number };
                 const season = await fetchSeasonMarkup(location.href, target, signal);
                 return season ? episodePickerEntries(season.page, season.url.href, target, 'a.episode-link[href]') : [];
             },
             select(entry) {
                 if (mobilePlayer !== launch || launch.closing || episodeRequest || activePlayerFrame(launch.wrapper) !== frame) return false;
                 switchEpisode(entry.url.href);
                 return true;
             },
             dismiss(picked) {
                 launch.closeEpisodes = undefined;
                 if (picked || mobilePlayer !== launch || launch.closing || activePlayerFrame(launch.wrapper) !== frame) return;
                 frame.focus({ preventScroll: true });
                 resume();
             }
         });
     }

     function refreshEpisodeNavigation() {
         const links = episodeLinks();
         prepareSeasonAdvance(links.nextSeason);
         const wrapper = playerWrapper();
         const coverPlay = $('#player-cover.play-overlay .play-button', wrapper);
         setEpisodeButtons(coverPlay, 'cover', links, navigateEpisode);

         const iframe = isTvApp && !mobilePlayer ? null : activePlayerFrame(wrapper);
         if (episodePreload && (episodePreload.wrapper !== wrapper || episodePreload.sourceFrame !== iframe ||
             episodePreload.url !== links.next?.url.href)) clearEpisodePreload();
         if (!iframe) return;
         const embedUrl = new URL(iframe.src);
         const origin = embedUrl.origin;
         if (!EMBED_ORIGINS.includes(origin)) return;
         const media = frameMedia.get(iframe) || (!mobilePlayer && mediaIdentity(document, parse(), embedUrl));
         const watchInfo = frameWatch.get(iframe) || (!mobilePlayer && parse());
         const previousWatch = watchInfo && read(HK).find(item => sameWatch(item, watchInfo));
         const next = links.next;
         const nextLabel = next ? 'Season ' + next.target.season + ', Episode ' + next.target.episode : '';
         iframe.contentWindow?.postMessage({
             type: EPISODE_MESSAGE,
             previous: !!links.previous,
             next: !!next,
             episodePicker: isTvApp && !!watchInfo?.episode && watchInfo.slug === mobilePlayer?.episodeCatalog?.slug,
             segments: communitySegments(media, frameRuntime.get(iframe)),
             watch: watchInfo && {
                 position: previousWatch?.position, movie: watchInfo.type === 'movie',
                 title: tvPlaybackDetails(watchInfo).title
             },
             nextLabel: next?.name ? nextLabel + ' \u00b7 ' + next.name : nextLabel,
             fullscreen: document.fullscreenElement === wrapper || (isTvApp && wrapper === mobilePlayer?.wrapper),
             resume: resumeFrames.has(iframe),
             managesLandscape: useMobilePlayback() && Boolean(wrapper.requestFullscreen &&
                 document.fullscreenEnabled && window.screen.orientation?.lock)
         }, origin);
     }

     function onPagePlayerClick(event) {
         if (!isPlayerActivation(event) || event.button !== 0 || !(event.target instanceof Element)) return;
         if (event.target.closest('.tm-rido-episode-button')) return;
         const wrapper = playerWrapper();
         const server = event.target.closest(API_SERVER_OPTION);
         if (isTvApp) {
             const play = server || event.target.closest(TV_PLAYER_COVER);
             if (play && openTvPagePlayer(play, server ? Number(server.dataset.serverIndex) : undefined)) {
                 event.preventDefault();
                 event.stopImmediatePropagation();
                 return;
             }
         }
         const cover = server ? $(PLAYER_COVER, wrapper) : event.target.closest(PLAYER_COVER);
         if (!isTvApp && cover && wrapper?.contains(cover)) {
             if (cover.dataset.oynatici && playerContainer(wrapper)) {
                 event.preventDefault();
                 event.stopImmediatePropagation();
                 if (!server) {
                     enterPlayerFullscreen(wrapper);
                 }
                 else if (server.classList.contains('active')) return;
                 startApiPlayer(wrapper, cover, server ? Number(server.dataset.serverIndex) : undefined);
                 return;
             }
             const embed = embeddedResumeSource(cover);
             enterPlayerFullscreen(wrapper);
             if (useMobilePlayback() && embed && playerContainer(wrapper)) {
                 event.preventDefault();
                 event.stopImmediatePropagation();
                 loadPlayerFrame(wrapper, embed);
             } else {
                 markEmbeddedResume(cover, embed);
             }
             return;
         }
         if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
         const navLink = event.target.closest('#video-ui-container .player-nav a.episode-link[href]');
         const links = !isTvApp && navLink ? episodeLinks() : null;
         const direction = links && Object.keys(EPISODE_BUTTONS).find(key => links[key]?.url.href === navLink.href);
         if (direction) {
             event.preventDefault();
             event.stopImmediatePropagation();
             navigateEpisode(direction);
             return;
         }
         if ((!isTvApp && !useMobilePlayback()) || !window.HTMLDialogElement?.prototype.showModal) return;
         const catalogLink = isTvApp && event.target.closest(TV_CATALOG_PLAY_LINK);
         const playLink = catalogLink || (isTvApp && navLink) || event.target.closest(MOBILE_PLAY_LINK);
         if (!playLink) return;
         const url = siteUrl(playLink.href);
         const info = url && parse(url.pathname);
         if (info?.type !== 'movie' && !info?.episode && !(catalogLink && info?.type === 'tv')) return;
         event.preventDefault();
         event.stopImmediatePropagation();
         openMobilePlayer(url, playLink);
     }

     function onPlayerFrameLoad(event) {
         if (episodePreload && event.target === episodePreload.frame) {
             requestPreloadedPlayback(episodePreload);
             return;
         }
         const frame = activePlayerFrame(playerWrapper());
         if (!frame || event.target !== frame) return;
         if (firefoxAndroid) restorePlayerLandscape();
         refreshEpisodeNavigation();
     }

     function onEpisodeHistory(event) {
         episodeRequest?.abort();
         clearEpisodePreload();
         clearTvPlayerWarmups();
         if (!isTvApp && event.state?.[EPISODE_HISTORY] && parse()?.episode && loadedEpisodeUrl !== location.href) {
             switchEpisode(location.href, true);
         } else {
             refresh();
         }
     }

     function pendingResume() {
         try {
             const item = JSON.parse(sessionStorage.getItem(RK) || 'null');
             return item?.path && Date.now() - item.requestedAt < RESUME_WINDOW_MS ? item : null;
         } catch { return null; }
     }

     function stopResumePlayback(clear = false) {
         resumeObserver?.disconnect();
         resumeObserver = null;
         clearTimeout(resumeTimeout);
         resumeTimeout = null;
         if (clear) sessionStorage.removeItem(RK);
     }

     function isVisible(el) {
         if (!(el instanceof HTMLElement) || el.matches(':disabled, [aria-disabled="true"]')) return false;
         const style = getComputedStyle(el);
         return style.display !== 'none' && style.visibility !== 'hidden' && +style.opacity !== 0 && !!el.getClientRects().length;
     }

     function isVisiblePlayControl(el) {
         if (!isVisible(el)) return false;
         const label = clean(`${el.getAttribute('aria-label') || ''} ${el.getAttribute('title') || ''} ${el.className || ''} ${el.textContent || ''}`);
         return /play/i.test(label) && !/trailer|pause|next episode|playlist/i.test(label);
     }

     function embeddedResumeSource(overlay) {
         return playerEmbed(frameFromEmbed(overlay.dataset.embed), location.href) || episodeFrames(document, location.href)[0];
     }

     function markEmbeddedResume(overlay, embed = embeddedResumeSource(overlay)) {
         if (!embed) return;
         resumeFrame(embed.frame, embed.url);
         overlay.dataset.embed = embed.frame.outerHTML;
         overlay.dataset.testSkedpal = 'rido-player-cover';
     }

     function playControl() {
         // RidoMovie delegates the page-level Play action from this exact overlay.
         const ridoOverlay = $(isTvApp ? TV_PLAYER_COVER : '#player-cover.play-overlay[data-action="activate-player"]');
         if (isVisible(ridoOverlay)) return ridoOverlay;
         const selector = [
             '[data-testid*="play" i]', '[data-test*="play" i]',
             'button[aria-label*="play" i]', '[role="button"][aria-label*="play" i]',
             'button[title*="play" i]', '[role="button"][title*="play" i]',
             '.vjs-big-play-button', '.jw-icon-playback', '.plyr__control--overlaid',
             '.play-button', '.btn-play', '[class*="play-button" i]'
         ].join(',');
         return $$(selector).find(isVisiblePlayControl) || $$('button, [role="button"]').find(el =>
             isVisiblePlayControl(el) && /^play$/i.test(clean(el.textContent))
         );
     }

     function tryResumePlayback() {
         const resume = pendingResume();
         if (!resume || location.pathname !== resume.path) return false;
         const control = playControl();
         if (isTvApp) {
             if (!control || !openTvPagePlayer(control)) return false;
             stopResumePlayback(true);
             return true;
         }
         if (!control) return false;
         const wrapper = playerWrapper();
         const isCover = control.matches(PLAYER_COVER) && wrapper?.contains(control) && playerContainer(wrapper);
         stopResumePlayback(true);
         if (isCover && control.dataset.oynatici) {
             startApiPlayer(wrapper, control);
             return true;
         }
         const embed = isCover && embeddedResumeSource(control);
         if (embed) loadPlayerFrame(wrapper, embed);
         else control.click();
         return true;
     }

     function embeddedPlayControl() {
         const selector = [
             'button[aria-label*="play" i]', '[role="button"][aria-label*="play" i]',
             'button[title*="play" i]', '[role="button"][title*="play" i]',
             '[data-testid*="play" i]', '[data-test*="play" i]',
             '.vjs-big-play-button', '.jw-icon-playback', '.plyr__control--overlaid',
             '.play-button', '.btn-play', '[class*="play-button" i]'
         ].join(',');
         return $$(selector).find(isVisiblePlayControl) || $$('button, [role="button"]').find(el =>
             isVisiblePlayControl(el) && /^play$/i.test(clean(el.textContent))
         );
     }

     function playJwEpisode(player, state) {
         const page = typeof unsafeWindow === 'undefined' ? window : unsafeWindow;
         const share = fn => typeof exportFunction === 'function' ? exportFunction(fn, page) : fn;
         const finish = share(cleanup);
         const onFailure = share(retryIfBlocked);
         const onIdle = share(retryAfterBuffering);
         let waitingForBuffer = state === 'buffering';
         let finished = false, retriedLoad = false, retriedMuted = false, retryTimer;
         const timeout = setTimeout(cleanup, AUTOPLAY_TIMEOUT_MS);

         function cleanup() {
             if (finished) return;
             finished = true;
             clearTimeout(timeout);
             clearTimeout(retryTimer);
             player.off('firstFrame', finish);
             player.off('error', finish);
             player.off('playAttemptFailed', onFailure);
             player.off('autostartNotAllowed', onFailure);
             player.off('idle', onIdle);
             window.removeEventListener('pagehide', cleanup);
         }

         function requestPlay() {
             retryTimer = undefined;
             try {
                 player.play()?.catch?.(retryIfBlocked);
             } catch (error) {
                 retryIfBlocked(error);
             }
         }

         function retryAfterBuffering() {
             if (!waitingForBuffer || retryTimer !== undefined) return;
             waitingForBuffer = false;
             retryTimer = setTimeout(requestPlay, 0);
         }

         function retryIfBlocked(event) {
             if (finished) return;
             waitingForBuffer = false;
             if (event?.code === 303212) {
                 if (retriedLoad) {
                     if (retryTimer === undefined) cleanup();
                     return;
                 }
                 retriedLoad = true;
                 clearTimeout(retryTimer);
                 retryTimer = setTimeout(requestPlay, AUTOPLAY_LOAD_RETRY_MS);
                 return;
             }
             const blocked = event?.code === 303220 || event?.name === 'NotAllowedError' ||
                 event?.error?.name === 'NotAllowedError' || event?.sourceError?.name === 'NotAllowedError';
             if (blocked && retriedMuted && retryTimer !== undefined) return;
             if (!blocked || retriedMuted || player.getMute()) {
                 cleanup();
                 return;
             }
             retriedMuted = true;
             clearTimeout(retryTimer);
             retryTimer = setTimeout(function playMuted() {
                 player.setMute(true);
                 requestPlay();
             }, 0);
         }

         window.addEventListener('pagehide', cleanup);
         player.on('firstFrame', finish);
         player.on('error', finish);
         player.on('playAttemptFailed', onFailure);
         player.on('autostartNotAllowed', onFailure);
         player.on('idle', onIdle);
         if (!waitingForBuffer) requestPlay();
     }

     function resumeEmbeddedPlayer(parentRequested = false) {
         const url = new URL(location.href);
         const marked = url.searchParams.get('tm_rido_resume') === '1';
         if (embeddedResumeStarted || (!marked && !parentRequested)) return;
         embeddedResumeStarted = true;
         const deadline = Date.now() + AUTOPLAY_TIMEOUT_MS;
         const timer = setInterval(tryPlay, AUTOPLAY_POLL_MS);

         function cleanup() {
             clearInterval(timer);
             window.removeEventListener('pagehide', cleanup);
         }
         function tryPlay() {
             if (Date.now() >= deadline) {
                 cleanup();
                 return;
             }
             const player = jwPlayer();
             const hasPlayer = player?.play && player.on && player.off;
             const state = hasPlayer ? player.getState?.() : null;
             if (hasPlayer && (!state || (player.getPlaylistItem && !player.getPlaylistItem()))) return;
             const control = state ? null : embeddedPlayControl();
             if (!state && !control) return;
             cleanup();
             if (marked) {
                 url.searchParams.delete('tm_rido_resume');
                 try {
                     history.replaceState(history.state, '', url.href);
                 } catch (error) {
                     console.debug('RidoMovie could not clear the autoplay marker', error);
                 }
             }
             if (!state) control.click();
             else if (state !== 'playing') playJwEpisode(player, state);
         }

         window.addEventListener('pagehide', cleanup);
         tryPlay();
     }

     function armResumePlayback() {
         if (!pendingResume() || resumeObserver) return;
         if (tryResumePlayback()) return;
         resumeObserver = new MutationObserver(tryResumePlayback);
         resumeObserver.observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'style', 'aria-label', 'title'] });
         resumeTimeout = setTimeout(() => stopResumePlayback(true), RESUME_WINDOW_MS);
     }

     function requestResumePlayback(pathname) {
         try { sessionStorage.setItem(RK, JSON.stringify({ path: pathname, requestedAt: Date.now() })); } catch { return; }
         stopResumePlayback();
         armResumePlayback();
     }

     function onContinueWatchingClick(event) {
         const link = event.currentTarget;
         if (link instanceof HTMLAnchorElement) requestResumePlayback(link.pathname);
     }

     function loadTvSavedArtwork(img, poster) {
         img.dataset.testSkedpal = 'rido-tv-saved-artwork';
         img.style.visibility = 'hidden';
         img.dataset.ridoTvArtworkState = poster ? 'loading' : 'missing';
         if (!poster) return;

         const url = siteUrl(poster, location.href);
         const source = url?.href;
         let fallback = '';
         if (url && !url.search && !url.hash && /^\/uploads\/(?:movies|tv)\//.test(url.pathname) &&
             TV_BACKDROP_VARIANT.test(url.pathname)) {
             const variant = url.pathname.endsWith('-poster-detail.webp') ? '-poster-list.webp' : '-poster-detail.webp';
             url.pathname = url.pathname.replace(TV_BACKDROP_VARIANT, variant);
             fallback = url.href;
         }
         tvSavedArtwork.set(img, { poster, source, alternate: fallback });

         function finishArtworkLoad() {
             img.onload = null;
             img.onerror = null;
         }

         img.onload = function revealSavedArtwork() {
             img.style.visibility = '';
             delete img.dataset.ridoTvArtworkState;
             finishArtworkLoad();
         };
         img.onerror = function recoverSavedArtwork() {
             img.style.visibility = 'hidden';
             if (fallback) {
                 const alternate = fallback;
                 fallback = '';
                 img.src = alternate;
             } else {
                 img.dataset.ridoTvArtworkState = 'failed';
                 finishArtworkLoad();
             }
         };
         img.src = poster;
     }

     function retryTvSavedArtwork() {
         if (document.hidden || mobilePlayer || !HOME.test(location.pathname)) return;
         for (const img of $$(TV_SAVED_ARTWORK)) {
             const artwork = tvSavedArtwork.get(img);
             if (artwork && img.dataset.ridoTvArtworkState === 'failed') {
                 img.removeAttribute('src');
                 loadTvSavedArtwork(img, artwork.poster);
             }
         }
     }

     function updateArtworkAction() {
         const actions = $('#tm-history .tm-history-actions');
         if (!actions) return;
         const button = $(TV_ARTWORK_ACTION, actions);
         if (document.hidden || mobilePlayer || (!artworkCheck?.openPrompt && (artworkCheck || !artworkCheckUrl))) {
             if (button) {
                 button.onclick = null;
                 const focused = document.activeElement === button;
                 button.remove();
                 if (focused) $('#tm-history .tm-card, #tm-favorites .tm-card')?.focus({ preventScroll: true });
             }
             return;
         }
         if (button) return;
         const action = document.createElement('button');
         action.type = 'button';
         action.className = 'tm-clear';
         action.dataset.testSkedpal = 'rido-load-artwork';
         action.textContent = 'Load artwork';
         action.onclick = function onLoadArtwork(event) {
             if (!isPlayerActivation(event)) return;
             if (artworkCheck?.openPrompt) artworkCheck.openPrompt();
             else if (!artworkCheck && isSavedArtworkUrl(artworkCheckUrl)) void checkSavedArtwork(artworkCheckUrl, true);
         };
         actions.prepend(action);
     }

     function stopArtworkCheck() {
         const check = artworkCheck;
         artworkCheck = undefined;
         check?.request.abort();
         updateArtworkAction();
     }

     function isSavedArtworkUrl(url) {
         if (typeof url !== 'string') return false;
         return $$(TV_SAVED_ARTWORK).some(img => {
             const artwork = tvSavedArtwork.get(img);
             return artwork && (artwork.source === url || artwork.alternate === url);
         });
     }

     function onSavedArtworkChallenge(event) {
         if (artworkCheckAttempted || document.hidden || mobilePlayer || !HOME.test(location.pathname) ||
             typeof tvVerifySite !== 'function') return;
         const url = event.detail;
         if (!isSavedArtworkUrl(url)) return;
         artworkCheckAttempted = true;
         artworkCheckUrl = url;
         return checkSavedArtwork(url);
     }

     async function checkSavedArtwork(url, userRequested = false) {
         const check = artworkCheck = { request: new AbortController() };
         updateArtworkAction();
         try {
             const verified = await tvVerifySite(url, check.request.signal, openPrompt => {
                 if (artworkCheck !== check) return;
                 if (userRequested && openPrompt) {
                     openPrompt();
                     return;
                 }
                 check.openPrompt = openPrompt;
                 updateArtworkAction();
             });
             if (verified && artworkCheck === check) {
                 artworkCheckUrl = undefined;
                 retryTvSavedArtwork();
             }
         } finally {
             if (artworkCheck === check) stopArtworkCheck();
         }
     }

     function card(item, type, prioritizeArtwork = false) {
         const movie = (item.type || 'tv') === 'movie';
         const cno = item.provider === 'cno';
         const name = isTvApp && type === 'history' && !movie ? tvPlaybackDetails(item).title
             : (type === 'favorite' ? item.title : item.show) || slugTitle(item.slug);
         const wrapper = document.createElement('div');
         wrapper.className = 'tm-item';

         const link = document.createElement('a');
         link.className = 'episode-card tm-card';
         link.href = cno ? CNO_ORIGIN + cnoLibrary.playback(item).watchPath + '#rido-resume' : item.url;
         link.dataset.testSkedpal = type === 'history' ? 'rido-history-resume' : 'rido-favorite-open';
         if (cno && isTvApp) link.onclick = function playSavedCno(event) {
             event.preventDefault();
             if (isPlayerActivation(event)) tvCnoContext.play?.(cnoLibrary.playback(item));
         };
         else if (type === 'history' && !cno) {
             link.onclick = onContinueWatchingClick;
         }

         const thumb = document.createElement('div');
         thumb.className = 'episode-thumb tm-thumb';
         const img = document.createElement('img');
         img.alt = name;
         img.loading = prioritizeArtwork ? 'eager' : 'lazy';
         if (prioritizeArtwork) img.fetchPriority = 'high';
         img.width = 120;
         img.height = 72;
         if (isTvApp && !cno) loadTvSavedArtwork(img, item.poster);
         else {
             img.onerror = () => { img.style.display = 'none'; };
             img.src = item.poster || '';
         }
         thumb.append(img);

         const info = document.createElement('div');
         info.className = 'episode-info tm-info';
         const heading = document.createElement('h4');
         heading.className = 'episode-series-title tm-title';
         heading.textContent = name;
         info.append(heading);

         if (cno || !isTvApp || type !== 'favorite' || movie) {
             const meta = document.createElement('div');
             meta.className = 'episode-meta tm-meta';
             meta.textContent = type === 'favorite'
                 ? `♥ Favorite ${movie ? 'Movie' : 'TV Series'}`
                 : movie ? 'Movie' : `Episode ${item.episode}, Season ${item.season}`;
             if (cno) meta.textContent = (type === 'favorite' ? (movie ? 'Movie' : 'TV Series') : meta.textContent) + ' · CNO';
             if (isTvApp && type === 'history' && validWatchDuration(item.duration) &&
                 Number.isFinite(item.position) && item.position >= 1) {
                 const elapsed = Math.min(item.position, item.duration);
                 const remaining = Math.ceil((item.duration - elapsed) / 60);
                 const progress = document.createElement('progress');
                 progress.className = 'rido-tv-resume-progress';
                 progress.dataset.testSkedpal = 'rido-tv-resume-progress';
                 progress.max = item.duration;
                 progress.value = elapsed;
                 progress.setAttribute('aria-label', 'Playback progress');
                 progress.setAttribute('aria-valuetext', remaining + ' min left');
                 thumb.append(progress);
                 meta.dataset.testSkedpal = 'rido-tv-resume-metadata';
                 meta.textContent += ' · ' + remaining + ' min left';
             }
             info.append(meta);
         }
         if (isTvApp) {
             const hint = createTvHoldHint('rido-tv-saved-hold-hint', 'Hold OK to remove');
             link.setAttribute('aria-description', hint.textContent);
             thumb.append(hint);
         }

         if (type === 'history' && !movie && item.title) {
             const episode = document.createElement('div');
             episode.className = 'tm-episode';
             episode.textContent = item.title;
             info.append(episode);
         }

         link.append(thumb, info);
         wrapper.append(link);
         if (isTvApp) {
             tvSavedCardActions.set(link, async function confirmRemoval() {
                 const index = visibleSavedCards(type).indexOf(link);
                 if (await tvConfirmSavedAction('remove', type, name)) {
                     remove(item, type);
                     focusAfterRemoval(type, index);
                 } else if (link.isConnected) link.focus({ preventScroll: true });
                 else focusAfterRemoval(type, index);
             });
         } else {
             const del = document.createElement('button');
             del.className = 'tm-remove';
             del.type = 'button';
             del.textContent = '×';
             del.title = `Remove ${name}`;
             del.setAttribute('aria-label', del.title);
             del.dataset.testSkedpal = 'rido-remove-' + type;
             del.onclick = function onRemove(event) {
                 event.preventDefault();
                 event.stopPropagation();
                 remove(item, type);
             };
             wrapper.append(del);
         }
         return wrapper;
     }

     function clearList(type) {
         save(type === 'favorite' ? FK : HK, []);
         cnoLibrary.clear(type === 'favorite' ? 'favorite' : 'watch');
         if (type === 'history') queueWatchChange({ op: 'clear', at: Date.now() }, true);
         else queueSyncChange(FAVORITE_SYNC_QUEUE, { op: 'clear-favorites', at: Date.now() }, true);
         render();
     }

     function section(id, name, items, type) {
         const root = document.createElement('section');
         root.id = id;
         root.className = 'tm-section';
         root.dataset.testSkedpal = id;

         const head = document.createElement('div');
         head.className = 'tm-heading';
         const h2 = document.createElement('h2');
         h2.textContent = name;
         const clear = document.createElement('button');
         clear.className = 'tm-clear';
         clear.type = 'button';
         clear.dataset.testSkedpal = 'rido-clear-' + type;
         clear.textContent = 'Clear All';
         clear.onclick = async function onClear(event) {
             if (isTvApp) {
                 if (!isPlayerActivation(event)) return;
                 const origin = document.activeElement;
                 if (await tvConfirmSavedAction('clear', type)) {
                     clearList(type);
                     focusAfterRemoval(type, 0);
                 } else (origin?.isConnected ? origin : clear).focus({ preventScroll: true });
             } else if (confirm(`Clear all ${type === 'favorite' ? 'favorites' : 'watch history'}?`)) clearList(type);
         };
         head.append(h2);
         if (type === 'history' && (isTvApp || typeof GM_setValue === 'function')) {
             const actions = document.createElement('div');
             actions.className = 'tm-history-actions';
             actions.dataset.testSkedpal = 'rido-history-actions';
             const sync = document.createElement('button');
             sync.type = 'button';
             sync.className = 'tm-clear';
             sync.dataset.testSkedpal = 'rido-watch-sync';
             sync.textContent = watchSyncLabel();
             sync.setAttribute('aria-label', sync.textContent + SYNC_BUTTON_LABEL);
             sync.onclick = function onSyncClick(event) {
                 if (isPlayerActivation(event)) configureWatchSync();
             };
             actions.append(sync, clear);
             head.append(actions);
         } else head.append(clear);
         root.append(head);

         if (!items.length) {
             const empty = document.createElement('div');
             empty.className = 'tm-empty';
             empty.dataset.testSkedpal = 'rido-empty-' + type;
             if (type === 'favorite') {
                 empty.textContent = isTvApp ? 'Choose Favorite on a title to add it to My Favorites.'
                     : 'No favorites yet. Open a movie or TV show and click Favorite.';
             } else {
                 empty.textContent = 'No watch history yet. Open a movie or TV episode.';
             }
             root.append(empty);
         } else {
             const grid = document.createElement('div');
             grid.className = 'tm-grid';
             items.forEach((item, index) => grid.append(card(item, type, isTvApp && index === 0 && HOME.test(location.pathname))));
             root.append(grid);
         }
         return root;
     }

     function latestSection() {
         const heading = $$('h1,h2,h3,h4,.section-title').find(el => /^latest episodes$/i.test(clean(el.textContent)));
         if (!heading) return null;
         let node = heading;
         for (let i = 0; i < 5 && node.parentElement; i++) {
             node = node.parentElement;
             if (node.querySelectorAll('a[href]').length >= 4) return node;
         }
         return heading.parentElement;
     }

     function render() {
         if (!HOME.test(location.pathname) || mobilePlayer) return;
         const historyItems = [...read(HK).filter(Boolean), ...cnoLibrary.rows('watch')].sort((a, b) => b.watchedAt - a.watchedAt);
         const historyShelf = renderShelf('tm-history', 'Continue Watching', historyItems.slice(0, 12), 'history');
         const favorites = [...read(FK).filter(Boolean), ...cnoLibrary.rows('favorite')].sort((a, b) => b.addedAt - a.addedAt);
         renderShelf('tm-favorites', isTvApp ? 'My Favorites' : '♥ My Favorites', favorites, 'favorite', historyShelf);
         if (isTvApp && artworkCheckUrl) updateArtworkAction();
     }

     function renderShelf(id, name, items, type, after) {
         const current = $('#' + id);
         const signature = JSON.stringify(items, ['type', 'slug', 'url', 'show', 'title', 'poster', 'season', 'episode', 'position', 'duration']);
         if (current && shelfSignatures.get(current) === signature) return current;
         const next = section(id, name, items, type);
         shelfSignatures.set(next, signature);
         if (current) {
             const active = document.activeElement;
             if (isTvApp && current.contains(active)) {
                 const href = active.closest('.tm-item')?.querySelector('.tm-card')?.getAttribute('href');
                 const control = active.dataset.testSkedpal;
                 requestAnimationFrame(function restoreShelfFocus() {
                     if (!next.isConnected || document.activeElement !== document.body) return;
                     const item = href && $$('.tm-card', next).find(link => link.getAttribute('href') === href && link.getClientRects().length);
                     const target = href
                         ? (active.classList.contains('tm-remove') ? item?.parentElement.querySelector('.tm-remove') : item)
                         : $$('button', next).find(button => button.dataset.testSkedpal === control);
                     if (target?.getClientRects().length) target.focus({ preventScroll: true });
                     else focusAfterRemoval(type, 0);
                 });
             }
             current.replaceWith(next);
         } else if (after) after.after(next);
         else {
             const latest = latestSection();
             if (latest) latest.before(next);
             else ($('main') || $('.container') || document.body).prepend(next);
         }
         return next;
     }

     function styles() {
         if ($('#tm-rido-style')) return;
         const style = document.createElement('style');
         style.id = 'tm-rido-style';
         style.textContent = `
             #tm-fav-btn{background:#27272c;color:#fff;border:1px solid #555;border-radius:6px;padding:11px 22px;font-size:14px;font-weight:600;cursor:pointer}
             #tm-fav-btn:hover{background:#393940}
             #tm-fav-btn.active{background:#8d1e2b;border-color:#b32b3a}
             .tm-section{width:100%;max-width:1440px;margin:35px auto;padding:0 15px;box-sizing:border-box;color:#fff}
             .tm-section *{box-sizing:border-box}
             .tm-heading{display:flex;align-items:center;justify-content:space-between;gap:15px;margin-bottom:17px}
             .tm-heading h2{margin:0;font-size:20px;font-weight:700;color:#fff}
             .tm-history-actions{display:flex;align-items:center;gap:12px}
             .tm-clear{border:0;background:transparent;color:#999;font-size:12px;cursor:pointer}
             .tm-clear:hover{color:#ff5262}
             .tm-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:14px}
             .tm-item{position:relative;min-width:0}
             .tm-item .tm-card{display:flex;align-items:stretch;width:100%;height:84px;padding:0;background:rgba(20,20,24,.95);border:1px solid rgba(255,255,255,.05);border-radius:6px;overflow:hidden;text-decoration:none;transition:all .25s ease}
             .tm-item .tm-card:hover{background:#202025;border-color:#99212e}
             .tm-item .tm-thumb{position:relative;width:130px;min-width:130px;height:100%;overflow:hidden;background:#242429}
             .tm-item .tm-thumb img{width:100%;height:100%;object-fit:cover;object-position:center;display:block}
             .tm-item .tm-info{display:flex;flex-direction:column;justify-content:center;flex:1;min-width:0;padding:10px 13px;gap:4px}
             .tm-item .tm-title{margin:0;font-size:14px;font-weight:700;color:#fff;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
             .tm-item .tm-meta{font-size:12px;color:#999}
             .tm-episode{font-size:11px;color:#c04450;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
             .tm-remove{position:absolute;top:5px;right:5px;z-index:5;width:24px;height:24px;border:1px solid #444;border-radius:50%;background:rgba(15,15,18,.92);color:#ccc;font-size:18px;line-height:20px;text-align:center;padding:0;cursor:pointer;opacity:0;transition:opacity .15s}
             .tm-item:hover .tm-remove,.tm-remove:focus-visible{opacity:1}
             .tm-remove:hover{background:#a52030;border-color:#a52030;color:#fff}
             .tm-empty{padding:22px;color:#999;background:#121216;border:1px solid #27272e;border-radius:6px;font-size:13px}
             @media(max-width:1100px){.tm-grid{grid-template-columns:repeat(3,minmax(0,1fr))}}
             @media(max-width:800px){.tm-grid{grid-template-columns:repeat(2,minmax(0,1fr))}}
             @media(max-width:550px){.tm-grid{grid-template-columns:1fr}}
             @media(hover:none){.tm-remove{opacity:1}}
         `;
         document.head.append(style);
     }

     function refresh() {
         if (episodeRequest && !episodeRequest.signal.aborted && location.href !== loadedEpisodeUrl &&
             history.state?.[EPISODE_HISTORY]) return;
         if (path !== location.pathname) {
             clearTvPlayerWarmups();
             path = location.pathname;
             tracked = '';
             $$('[data-tm-hidden="1"]').forEach(el => {
                 el.style.removeProperty('display');
                 delete el.dataset.tmHidden;
             });
             $('#tm-fav-btn')?.remove();
             $('#tm-history')?.remove();
             $('#tm-favorites')?.remove();
         }
         styles();
         refreshEpisodeNavigation();
         if (HOME.test(path)) render();
         else { track(); setupButton(); armResumePlayback(); }
     }

     document.addEventListener('click', e => {
         const a = e.target.closest('a[href*="/season-"][href*="/episode-"]');
         if (!a) return;
         const info = fromLink(a.href);
         if (info?.episode) record(info, a);
     }, true);

     const playerLifecycle = listenForEpisodeMessages(onEmbeddedEpisodeNavigation, () => {
         if (isTvApp) stopArtworkCheck();
         nativeMovie?.cancel();
         nativeMovie = null;
         episodeRequest?.abort();
         clearEpisodePreload();
         clearTvPlayerWarmups();
         clearSeasonAdvance();
         for (const request of introDbRequests) request.abort();
         introDbRequests.clear();
         releasePlayerOrientation();
     });
     episodeNavigationStyles();
     registerPlayerClick(onPagePlayerClick);
     if (isTvApp) {
         document.addEventListener('focusin', onTvPlayerFocus, playerLifecycle);
         window.addEventListener('rido-tv-app-pausing', releaseTvPlayback, playerLifecycle);
         window.addEventListener('rido-tv-artwork-challenge', onSavedArtworkChallenge, playerLifecycle);
     }
     document.addEventListener('load', onPlayerFrameLoad, { ...playerLifecycle, capture: true });
     document.addEventListener('fullscreenchange', onPlayerFullscreenChange, playerLifecycle);
     document.addEventListener('visibilitychange', onWatchVisibility, playerLifecycle);
     if (!isTvApp && typeof GM_registerMenuCommand === 'function') {
         GM_registerMenuCommand('Rido · Sync devices', configureWatchSync);
         GM_registerMenuCommand('Rido · Pair a TV', approveTvPairing);
     }
     const watchSyncTimer = setInterval(function pollWatchHistory() {
         if (!document.hidden || activePlayerFrame(playerWrapper())) {
             syncWatchHistory();
             cnoLibrary.sync();
         }
     }, WATCH_SYNC_INTERVAL_MS);
     playerLifecycle.signal.addEventListener('abort', function stopWatchSync() {
         clearInterval(watchSyncTimer);
     }, { once: true });
     window.addEventListener('resize', onPlayerViewportResize, playerLifecycle);
     window.addEventListener('popstate', onEpisodeHistory, playerLifecycle);
     window.addEventListener('storage', e => {
         if ([HK, FK].includes(e.key)) { render(); updateButton(); }
         if (e.key === FK) catalogFavorites?.dispatchEvent(new Event('change'));
     });

     for (const method of ['pushState', 'replaceState']) {
         const original = history[method];
         history[method] = function (...args) {
             const result = original.apply(this, args);
             refresh();
             return result;
         };
     }

     if (isTvApp) syncWatchHistory();
     refresh();
     if (!isTvApp) syncWatchHistory();
     cnoLibrary.sync();
     setInterval(refresh, 1500);
 });
