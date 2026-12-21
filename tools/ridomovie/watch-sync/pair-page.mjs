export const pairingPage = `<!doctype html>
<html lang="en" data-test-skedpal="rido-pair-page">
<head data-test-skedpal="rido-pair-head">
  <meta charset="utf-8" data-test-skedpal="rido-pair-charset">
  <meta name="viewport" content="width=device-width, initial-scale=1" data-test-skedpal="rido-pair-viewport">
  <title data-test-skedpal="rido-pair-title">Reconnect Rido TV</title>
  <style data-test-skedpal="rido-pair-style">
    :root { color-scheme: dark; font: 16px/1.5 system-ui, sans-serif; background: #171819; color: #f5f5f5; }
    body { margin: 0; padding: 2.5rem 1.25rem; }
    main { max-width: 26rem; margin: auto; }
    h1 { margin: 0 0 .5rem; line-height: 1.2; }
    p { color: #c9cbd0; }
    .pair-id { color: #f5f5f5; font: 600 1rem system-ui, sans-serif; letter-spacing: .1em; }
    label { display: block; margin-bottom: .375rem; font-weight: 600; }
    input, button { box-sizing: border-box; width: 100%; min-height: 3rem; border-radius: .5rem; font: inherit; }
    input { background: #24262b; color: inherit; border: 1px solid #7b7d85; padding: .6rem .75rem; }
    button { margin-top: .75rem; border: 0; background: #ebeef6; color: #171819; font-weight: 700; }
    button:disabled { opacity: .6; }
    :focus-visible { outline: 2px solid #b8c9ff; outline-offset: 3px; }
  </style>
  <script src="/pair.js" defer data-test-skedpal="rido-pair-script"></script>
</head>
<body data-test-skedpal="rido-pair-body">
  <main data-test-skedpal="rido-pair-main">
    <h1 data-test-skedpal="rido-pair-heading">Reconnect Rido TV</h1>
    <p id="pair-id" class="pair-id" data-test-skedpal="rido-pair-id" hidden></p>
    <form id="pair-form" method="post" data-test-skedpal="rido-pair-form" hidden>
      <p id="pair-help" data-test-skedpal="rido-pair-help">Check that the pairing code matches your TV, then autofill or paste your Rido sync code.</p>
      <input id="sync-account" name="username" type="text" value="Rido Sync" autocomplete="username"
        hidden data-test-skedpal="rido-pair-account">
      <label for="sync-code" data-test-skedpal="rido-pair-label">Sync code</label>
      <input id="sync-code" name="password" type="password" autocomplete="current-password"
        autocapitalize="none" spellcheck="false" aria-describedby="pair-help" maxlength="107"
        required data-test-skedpal="rido-pair-input">
      <button type="submit" data-test-skedpal="rido-pair-submit">Connect TV</button>
    </form>
    <p id="status" role="status" data-test-skedpal="rido-pair-status"></p>
  </main>
</body>
</html>`;

export const pairingScript = `'use strict';
const id = location.hash.slice(1);
const code = document.getElementById('sync-code');
const form = document.getElementById('pair-form');
const status = document.getElementById('status');
const submit = form.querySelector('button');

if (/^[A-F0-9]{10}$/.test(id)) {
    const label = document.getElementById('pair-id');
    label.textContent = id;
    label.hidden = false;
    form.hidden = false;
    form.addEventListener('submit', approvePairing);
    window.addEventListener('pagehide', cleanUp, { once: true });
} else status.textContent = 'Open Reconnect sync on your TV and scan its QR code.';

const requestLifetime = new AbortController();

function cleanUp() {
    requestLifetime.abort();
    form.removeEventListener('submit', approvePairing);
    window.removeEventListener('pagehide', cleanUp);
    code.value = '';
}

async function approvePairing(event) {
    event.preventDefault();
    if (submit.disabled) return;
    const value = code.value.trim();
    const match = /^([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)\\.([A-Za-z0-9_-]{43})$/.exec(value);
    if (!match || location.hostname !== 'rido-watch-sync.' + match[1] + '.workers.dev') {
        status.textContent = 'Enter the sync code for this Rido relay.';
        return;
    }
    submit.disabled = true;
    status.textContent = 'Connecting…';
    try {
        const response = await fetch('/v1/pair/' + id + '/approve', {
            method: 'POST', headers: { Authorization: 'Bearer ' + match[2] },
            credentials: 'omit', redirect: 'error', cache: 'no-store',
            signal: AbortSignal.any([requestLifetime.signal, AbortSignal.timeout(10000)])
        });
        if (response.status === 204) {
            form.remove();
            status.textContent = 'Approved. Your TV will reconnect in a moment.';
            cleanUp();
        } else if (response.status === 401) {
            status.textContent = 'Check your saved sync code and try again.';
        } else if (response.status === 410) {
            code.value = '';
            form.hidden = true;
            status.textContent = 'This pairing code has expired. Open a new QR code on your TV.';
            cleanUp();
        } else status.textContent = 'Couldn’t connect. Try again.';
    } catch {
        if (!requestLifetime.signal.aborted) status.textContent = 'Couldn’t reach the relay. Try again.';
    } finally {
        submit.disabled = false;
    }
}`;
