import {
  STORAGE_KEY,
  cloneDefaultState,
  buildWorkspaceOrigin,
  buildVariableBlock
} from './capture-utils.js';

function $(id) {
  return document.getElementById(id);
}

function setText(id, value) {
  const node = $(id);
  if (node) {
    node.textContent = value;
  }
}

async function readState() {
  const stored = await chrome.storage.local.get(STORAGE_KEY);
  return stored[STORAGE_KEY] || cloneDefaultState();
}

async function writeState(state) {
  await chrome.storage.local.set({ [STORAGE_KEY]: state });
}

async function readCookieString(origin) {
  if (!origin) {
    return '';
  }
  const cookies = await chrome.cookies.getAll({ url: origin });
  return cookies.map((cookie) => `${cookie.name}=${cookie.value}`).join('; ');
}

async function copyText(text) {
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text);
    return;
  }
  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.setAttribute('data-test-skedpal', 'clipboard-fallback');
  document.body.appendChild(textarea);
  textarea.select();
  document.execCommand('copy');
  textarea.remove();
}

function buildButtonSummary(state) {
  const today = state.buttons?.today;
  const tomorrow = state.buttons?.tomorrow;
  if (!today && !tomorrow) {
    return 'No button IDs yet';
  }
  return [
    today ? `Today ${today.actionId || '?'} / ${today.blockId || '?'}` : null,
    tomorrow ? `Tomorrow ${tomorrow.actionId || '?'} / ${tomorrow.blockId || '?'}` : null
  ].filter(Boolean).join(' | ');
}

function updateView(state) {
  const hasCapture = Boolean(state.view || state.action);
  setText('status', hasCapture ? 'Slack requests captured.' : 'No Slack request captured yet.');
  setText('viewValue', state.view?.capturedAt || 'Not captured');
  setText('actionValue', state.action?.capturedAt || 'Not captured');
  setText('buttonValue', buildButtonSummary(state));
}

async function handleCopyVariables() {
  const state = await readState();
  const cookieString = await readCookieString(buildWorkspaceOrigin(state));
  await copyText(buildVariableBlock(state, cookieString));
  setText('status', 'Variables copied to clipboard.');
}

async function handleCopyDebug() {
  const state = await readState();
  await copyText(JSON.stringify(state, null, 2));
  setText('status', 'Debug payload copied to clipboard.');
}

async function handleClear() {
  const state = cloneDefaultState();
  await writeState(state);
  updateView(state);
  setText('status', 'Captured data cleared.');
}

async function bootstrap() {
  const state = await readState();
  updateView(state);
}

function attachListeners() {
  const cleanupFns = [];

  function on(target, type, handler, options) {
    target.addEventListener(type, handler, options);
    cleanupFns.push(() => target.removeEventListener(type, handler, options));
  }

  on($('copyVariablesButton'), 'click', handleCopyVariables);
  on($('copyDebugButton'), 'click', handleCopyDebug);
  on($('clearButton'), 'click', handleClear);
  on(window, 'unload', () => {
    while (cleanupFns.length) {
      const cleanup = cleanupFns.pop();
      cleanup();
    }
  });
}

attachListeners();
void bootstrap();
