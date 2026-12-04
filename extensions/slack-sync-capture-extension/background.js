import {
  STORAGE_KEY,
  cloneDefaultState,
  detectKind,
  parseRequestBody,
  extractBaseHeaders,
  mergeButtonState,
  mergeDateSelections
} from './capture-utils.js';

const pendingRequests = new Map();
let captureWrites = Promise.resolve();

function getPendingEntry(requestId, url, kind) {
  const existing = pendingRequests.get(requestId) || {};
  return {
    kind: kind || existing.kind || '',
    url: url || existing.url || '',
    params: existing.params || {},
    headers: existing.headers || null,
    capturedAt: existing.capturedAt || new Date().toISOString()
  };
}

async function readState() {
  const stored = await chrome.storage.local.get(STORAGE_KEY);
  return stored[STORAGE_KEY] || cloneDefaultState();
}

async function writeState(state) {
  await chrome.storage.local.set({ [STORAGE_KEY]: state });
}

async function persistCapture(entry) {
  if (!entry.kind || !entry.url) {
    return;
  }
  const state = await readState();
  state[entry.kind] = {
    url: entry.url,
    params: entry.params || {},
    headers: entry.headers || state[entry.kind]?.headers || null,
    capturedAt: entry.capturedAt || new Date().toISOString()
  };
  if (entry.kind === 'action') {
    state.buttons = mergeButtonState(state.buttons, entry.params, entry.capturedAt);
    state.dateSelections = mergeDateSelections(
      state.dateSelections, state.buttons, entry.params, entry.capturedAt
    );
  }
  state.updatedAt = entry.capturedAt || new Date().toISOString();
  await writeState(state);
}

function handleBeforeRequest(details) {
  const kind = detectKind(details.url);
  if (!kind) {
    return;
  }
  const entry = getPendingEntry(details.requestId, details.url, kind);
  const params = parseRequestBody(details.requestBody);
  if (Object.keys(params).length) {
    entry.params = params;
  }
  entry.capturedAt = new Date().toISOString();
  pendingRequests.set(details.requestId, entry);
}

function handleBeforeSendHeaders(details) {
  const kind = detectKind(details.url);
  if (!kind) {
    return;
  }
  const entry = getPendingEntry(details.requestId, details.url, kind);
  entry.headers = extractBaseHeaders(details.requestHeaders);
  entry.capturedAt = new Date().toISOString();
  pendingRequests.set(details.requestId, entry);
  captureWrites = captureWrites.then(() => persistCapture(entry)).catch(logCaptureError);
}

function logCaptureError(error) {
  console.error('Could not save Slack capture.', error);
}

function clearPending(details) {
  pendingRequests.delete(details.requestId);
}

chrome.webRequest.onBeforeRequest.addListener(
  handleBeforeRequest,
  {
    urls: [
      'https://app.slack.com/api/views.get*',
      'https://app.slack.com/api/blocks.actions*',
      'https://*.slack.com/api/views.get*',
      'https://*.slack.com/api/blocks.actions*',
      'https://*.enterprise.slack.com/api/views.get*',
      'https://*.enterprise.slack.com/api/blocks.actions*'
    ]
  },
  ['requestBody']
);

chrome.webRequest.onBeforeSendHeaders.addListener(
  handleBeforeSendHeaders,
  {
    urls: [
      'https://app.slack.com/api/views.get*',
      'https://app.slack.com/api/blocks.actions*',
      'https://*.slack.com/api/views.get*',
      'https://*.slack.com/api/blocks.actions*',
      'https://*.enterprise.slack.com/api/views.get*',
      'https://*.enterprise.slack.com/api/blocks.actions*'
    ]
  },
  ['requestHeaders', 'extraHeaders']
);

chrome.webRequest.onCompleted.addListener(
  clearPending,
  {
    urls: [
      'https://app.slack.com/api/views.get*',
      'https://app.slack.com/api/blocks.actions*',
      'https://*.slack.com/api/views.get*',
      'https://*.slack.com/api/blocks.actions*',
      'https://*.enterprise.slack.com/api/views.get*',
      'https://*.enterprise.slack.com/api/blocks.actions*'
    ]
  }
);

chrome.webRequest.onErrorOccurred.addListener(
  clearPending,
  {
    urls: [
      'https://app.slack.com/api/views.get*',
      'https://app.slack.com/api/blocks.actions*',
      'https://*.slack.com/api/views.get*',
      'https://*.slack.com/api/blocks.actions*',
      'https://*.enterprise.slack.com/api/views.get*',
      'https://*.enterprise.slack.com/api/blocks.actions*'
    ]
  }
);
