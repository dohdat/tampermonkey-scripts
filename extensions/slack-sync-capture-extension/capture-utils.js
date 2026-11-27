export const STORAGE_KEY = 'slackSyncCaptureState';

export const DEFAULT_STATE = {
  view: null,
  action: null,
  buttons: {
    today: null,
    tomorrow: null
  },
  updatedAt: ''
};

export function cloneDefaultState() {
  return JSON.parse(JSON.stringify(DEFAULT_STATE));
}

export function detectKind(url) {
  const value = String(url || '');
  if (value.includes('/api/views.get')) {
    return 'view';
  }
  if (value.includes('/api/blocks.actions')) {
    return 'action';
  }
  return '';
}

export function bytesToText(bytes) {
  if (!bytes) {
    return '';
  }
  const value = bytes instanceof ArrayBuffer ? new Uint8Array(bytes) : bytes;
  if (!value.length) {
    return '';
  }
  return new TextDecoder().decode(value);
}

export function parseMultipartBody(text) {
  if (!text || !text.includes('Content-Disposition: form-data;')) {
    return {};
  }
  const result = {};
  const regex = /Content-Disposition:\s*form-data;\s*name="([^"]+)"\s*[\r\n]+([\s\S]*?)(?=\r?\n------|$)/g;
  let match;
  while ((match = regex.exec(text))) {
    const key = String(match[1] || '').trim();
    const value = String(match[2] || '').replace(/\r?\n$/, '').trim();
    if (!key) {
      continue;
    }
    if (key === 'container' || key === 'state' || key === 'actions') {
      try {
        result[key] = JSON.parse(value);
        continue;
      } catch (error) {}
    }
    result[key] = value;
  }
  return result;
}

export function parseUrlEncodedBody(text) {
  if (!text) {
    return {};
  }
  const params = new URLSearchParams(text);
  const result = {};
  params.forEach((value, key) => {
    if (key === 'container' || key === 'state' || key === 'actions') {
      try {
        result[key] = JSON.parse(value);
        return;
      } catch (error) {}
    }
    result[key] = value;
  });
  return result;
}

export function parseBodyText(text) {
  if (!text) {
    return {};
  }
  if (text.includes('Content-Disposition: form-data;')) {
    return parseMultipartBody(text);
  }
  return parseUrlEncodedBody(text);
}

export function parseRequestBody(requestBody) {
  if (!requestBody) {
    return {};
  }
  if (requestBody.formData) {
    const result = {};
    Object.entries(requestBody.formData).forEach(([key, values]) => {
      const value = Array.isArray(values) ? values[0] : values;
      if (key === 'container' || key === 'state' || key === 'actions') {
        try {
          result[key] = JSON.parse(value);
          return;
        } catch (error) {}
      }
      result[key] = value;
    });
    return result;
  }
  if (Array.isArray(requestBody.raw)) {
    const text = requestBody.raw
      .map((part) => bytesToText(part.bytes))
      .filter(Boolean)
      .join('');
    return parseBodyText(text);
  }
  return {};
}

export function normalizeHeaderMap(requestHeaders) {
  const result = {};
  (requestHeaders || []).forEach((header) => {
    const name = String(header?.name || '').toLowerCase();
    if (!name || typeof header?.value !== 'string') {
      return;
    }
    result[name] = header.value;
  });
  return result;
}

export function extractBaseHeaders(requestHeaders) {
  const map = normalizeHeaderMap(requestHeaders);
  return {
    accept: map.accept || '*/*',
    'accept-language': map['accept-language'] || '',
    'cache-control': map['cache-control'] || 'no-cache',
    origin: map.origin || 'https://app.slack.com',
    pragma: map.pragma || 'no-cache',
    priority: map.priority || 'u=1, i',
    'sec-ch-ua': map['sec-ch-ua'] || '',
    'sec-ch-ua-mobile': map['sec-ch-ua-mobile'] || '',
    'sec-ch-ua-platform': map['sec-ch-ua-platform'] || '',
    'sec-fetch-dest': map['sec-fetch-dest'] || 'empty',
    'sec-fetch-mode': map['sec-fetch-mode'] || 'cors',
    'sec-fetch-site': map['sec-fetch-site'] || 'same-site',
    'user-agent': map['user-agent'] || ''
  };
}

export function detectActionLabel(params) {
  const actions = Array.isArray(params?.actions) ? params.actions : [];
  const action = actions[0] || {};
  const text = String(action?.text?.text || '').trim().toLowerCase();
  const value = String(action?.value || '').trim().toLowerCase();
  if (text === 'today' || value.includes('today')) {
    return 'today';
  }
  if (text === 'tomorrow' || value.includes('tomorrow')) {
    return 'tomorrow';
  }
  return '';
}

export function mergeButtonState(buttons, params, capturedAt) {
  const label = detectActionLabel(params);
  if (!label) {
    return buttons;
  }
  const nextButtons = {
    today: buttons?.today || null,
    tomorrow: buttons?.tomorrow || null
  };
  const action = Array.isArray(params?.actions) ? params.actions[0] || {} : {};
  nextButtons[label] = {
    actionId: String(action?.action_id || ''),
    blockId: String(action?.block_id || ''),
    capturedAt: capturedAt || new Date().toISOString()
  };
  return nextButtons;
}

export function buildWorkspaceOrigin(state) {
  const url = state?.action?.url || state?.view?.url || '';
  if (!url) {
    return '';
  }
  try {
    const parsed = new URL(url);
    return `${parsed.protocol}//${parsed.host}`;
  } catch (error) {
    return '';
  }
}

export function buildVariableBlock(state, cookieString) {
  const view = state?.view || {};
  const action = state?.action || {};
  const buttons = state?.buttons || {};
  const headers = view.headers || action.headers || extractBaseHeaders([]);
  return [
    `const SLACK_TOKEN = ${JSON.stringify(view.params?.token || action.params?.token || '')};`,
    `const SLACK_VIEW_ID = ${JSON.stringify(view.params?.view_id || action.params?.container?.view_id || '')};`,
    `const SLACK_SERVICE_ID = ${JSON.stringify(action.params?.service_id || '')};`,
    `const SLACK_SERVICE_TEAM_ID = ${JSON.stringify(action.params?.service_team_id || '')};`,
    `const SLACK_VIEW_URL = ${JSON.stringify(view.url || '')};`,
    `const SLACK_COOKIE_VIEW = ${JSON.stringify(cookieString || '')};`,
    `const SLACK_COOKIE_ACTIONS = ${JSON.stringify(cookieString || '')};`,
    `const SLACK_HEADERS_BASE = ${JSON.stringify(headers, null, 4)};`,
    `const SLACK_TODAY_ACTION_ID = ${JSON.stringify(buttons.today?.actionId || '')};`,
    `const SLACK_TODAY_BLOCK_ID = ${JSON.stringify(buttons.today?.blockId || '')};`,
    `const SLACK_TOMORROW_ACTION_ID = ${JSON.stringify(buttons.tomorrow?.actionId || '')};`,
    `const SLACK_TOMORROW_BLOCK_ID = ${JSON.stringify(buttons.tomorrow?.blockId || '')};`
  ].join('\n');
}
