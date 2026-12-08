// ==UserScript==
// @name         Cisco Webex Auto Join
// @namespace    https://github.com/dohdat/tampermonkey-scripts
// @version      1.0.1
// @description  Join Cisco Webex in the browser with the microphone muted and video off.
// @match        https://cisco.webex.com/*
// @match        https://web.webex.com/meeting*
// @match        https://*.webex.com/wc/*
// @updateURL    https://raw.githubusercontent.com/dohdat/tampermonkey-scripts/main/tools/webex/cisco-webex-auto-join.user.js
// @downloadURL  https://raw.githubusercontent.com/dohdat/tampermonkey-scripts/main/tools/webex/cisco-webex-auto-join.user.js
// @run-at       document-idle
// @grant        none
// ==/UserScript==

(function autoJoinWebex() {
    'use strict';

    const instance = Symbol.for('tm-cisco-webex-auto-join');
    if (window[instance]) return;
    window[instance] = true;

    const checkIntervalMs = 250;
    const timeoutMs = 180_000;
    const actionLabels = {
        browser: /^join from (?:this|your) browser$/i,
        join: /^join meeting(?: .+)?$/i,
        mute: /^(?:mute(?: (?:my )?(?:microphone|audio|mic))?|microphone is currently unmuted - click to mute)$/i,
        unmute: /^(?:unmute(?: (?:my )?(?:microphone|audio|mic))?|microphone is currently muted - click to unmute)$/i,
        stopVideo: /^(?:(?:stop|turn off) (?:my )?(?:video|camera)|sending video is currently enabled - click to disable)$/i,
        startVideo: /^(?:(?:start|turn on) (?:my )?(?:video|camera)|sending video is currently disabled - click to enable)$/i,
    };

    const clicked = new Set();

    function isVisible(control) {
        if (control.closest('[hidden], [inert], [aria-hidden="true"]')) return false;
        if (control.checkVisibility) {
            return control.checkVisibility({ visibilityProperty: true, opacityProperty: true });
        }
        const style = getComputedStyle(control);
        return control.getClientRects().length > 0 && style.visibility === 'visible';
    }

    function findControls() {
        const controls = new Map();
        for (const control of document.querySelectorAll('button, a, [role="button"]')) {
            if (!isVisible(control)) continue;
            const labels = [control.innerText, control.getAttribute('aria-label'), control.title]
                .filter(Boolean)
                .map((label) => label.replace(/\s+/g, ' ').trim().replace(/\s*\([^()]*\)$/, ''));
            const actions = Object.keys(actionLabels).filter((action) =>
                labels.some((label) => actionLabels[action].test(label))
            );
            for (const action of actions) {
                controls.set(action, actions.length === 1 && !controls.has(action) ? control : null);
            }
        }
        return controls;
    }

    function canClick(control) {
        return control?.isConnected && !control.matches(':disabled, [disabled]') &&
            !control.closest('[aria-disabled="true"]') &&
            getComputedStyle(control).pointerEvents !== 'none';
    }

    function clickOnce(controls, action) {
        const control = controls.get(action);
        if (!clicked.has(action) && canClick(control)) {
            clicked.add(action);
            control.click();
            return true;
        }
        return false;
    }

    function checkPage() {
        const controls = findControls();
        const microphone = controls.has('mute') || controls.has('unmute');
        const camera = controls.has('stopVideo') || controls.has('startVideo');
        if ((!controls.has('join') || (!microphone && !camera)) && clickOnce(controls, 'browser')) return;
        if (!controls.has('join')) return;

        if (!controls.has('unmute') && clickOnce(controls, 'mute')) return;
        if (!controls.has('startVideo') && clickOnce(controls, 'stopVideo')) return;

        // These actions are available when Webex reports both media inputs are off.
        const micMuted = controls.get('unmute') && !controls.has('mute');
        const videoOff = controls.get('startVideo') && !controls.has('stopVideo');
        const join = controls.get('join');
        if (micMuted && videoOff && canClick(join)) {
            stop();
            join.click();
        }
    }

    function stop() {
        clearInterval(interval);
        clearTimeout(timeout);
        window.removeEventListener('pagehide', stop);
    }

    const interval = setInterval(checkPage, checkIntervalMs);
    const timeout = setTimeout(stop, timeoutMs);
    window.addEventListener('pagehide', stop, { once: true });
    checkPage();
})();
