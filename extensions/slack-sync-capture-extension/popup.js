import {
  STORAGE_KEY,
  cloneDefaultState,
  buildWorkspaceOrigin,
  buildVariableBlock
} from './capture-utils.js';
import {
  getAutomationSteps,
  summarizeAutomationResults
} from './automation-utils.js';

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

function sleep(ms) {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

async function getActiveSlackTab() {
  const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
  const [tab] = tabs;
  if (!tab?.id) {
    throw new Error('No active tab found.');
  }
  return tab;
}

async function executeFindTarget(tabId, label) {
  const [result] = await chrome.scripting.executeScript({
    target: { tabId },
    func: (targetLabel) => {
      function normalize(text) {
        return String(text || '').replace(/\s+/g, ' ').trim().toLowerCase();
      }

      function isVisible(element) {
        if (!(element instanceof Element)) {
          return false;
        }
        const style = window.getComputedStyle(element);
        if (style.display === 'none' || style.visibility === 'hidden') {
          return false;
        }
        const rect = element.getBoundingClientRect();
        return rect.width > 0 && rect.height > 0;
      }

      const labelValue = normalize(targetLabel);
      const selectors = [
        'button',
        '[role="button"]',
        '[role="tab"]',
        'a',
        '[data-qa="bk_button-element"]',
        '[data-qa="bk_actions_block_action"]',
        '[tabindex]'
      ];
      const elements = Array.from(document.querySelectorAll(selectors.join(',')));
      const match = elements.find((element) => {
        if (!isVisible(element)) {
          return false;
        }
        return normalize(element.textContent) === labelValue;
      });
      if (!match) {
        return null;
      }
      const rect = match.getBoundingClientRect();
      return {
        label: targetLabel,
        x: rect.left + (rect.width / 2),
        y: rect.top + (rect.height / 2),
        found: true
      };
    },
    args: [label]
  });
  return result?.result || null;
}

async function attachDebugger(tabId) {
  const target = { tabId };
  await chrome.debugger.attach(target, '1.3');
  return target;
}

async function detachDebugger(target) {
  try {
    await chrome.debugger.detach(target);
  } catch (error) {}
}

async function dispatchDebuggerClick(target, point) {
  const paramsBase = {
    x: point.x,
    y: point.y,
    clickCount: 1,
    button: 'left'
  };
  await chrome.debugger.sendCommand(target, 'Input.dispatchMouseEvent', {
    type: 'mouseMoved',
    x: point.x,
    y: point.y,
    button: 'none'
  });
  await chrome.debugger.sendCommand(target, 'Input.dispatchMouseEvent', {
    ...paramsBase,
    type: 'mousePressed'
  });
  await chrome.debugger.sendCommand(target, 'Input.dispatchMouseEvent', {
    ...paramsBase,
    type: 'mouseReleased'
  });
}

async function handleAutoCapture() {
  try {
    setText('status', 'Running auto capture...');
    const tab = await getActiveSlackTab();
    const target = await attachDebugger(tab.id);
    const results = [];

    try {
      for (const step of getAutomationSteps()) {
        const point = await executeFindTarget(tab.id, step.label);
        if (!point) {
          results.push({
            label: step.label,
            found: false,
            optional: step.optional
          });
          if (!step.optional) {
            throw new Error(`Could not find "${step.label}" on the page.`);
          }
          continue;
        }
        await dispatchDebuggerClick(target, point);
        results.push({
          label: step.label,
          found: true,
          optional: step.optional
        });
        await sleep(step.delayMs);
      }
    } finally {
      await detachDebugger(target);
    }

    await sleep(1000);
    const state = await readState();
    updateView(state);
    if (!state.view && !state.action) {
      setText('status', `${summarizeAutomationResults(results)}. No Slack request captured yet.`);
      return;
    }
    setText('status', `${summarizeAutomationResults(results)}. Slack requests captured.`);
  } catch (error) {
    setText('status', `Auto capture failed: ${error.message}`);
  }
}

async function bootstrap() {
  const state = await readState();
  updateView(state);
}

function attachListeners() {
  const cleanupFns = [];

  function on(target, type, handler, options) {
    if (!target) {
      return;
    }
    target.addEventListener(type, handler, options);
    cleanupFns.push(() => target.removeEventListener(type, handler, options));
  }

  on($('autoCaptureButton'), 'click', () => {
    void handleAutoCapture();
  });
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
