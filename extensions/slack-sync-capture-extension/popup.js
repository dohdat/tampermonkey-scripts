import {
  STORAGE_KEY,
  cloneDefaultState,
  buildWorkspaceOrigin,
  buildVariableBlock
} from './capture-utils.js';
import {
  getAutomationSteps,
  getMonthDirection,
  getStepCapture
} from './automation-utils.js';
import {
  CAPTURE_POLL_MS,
  CAPTURE_WAIT_MS
} from './src/core/constants.js';
import {
  CALENDAR_DAY_ATTRIBUTE,
  CALENDAR_MONTH_BUTTONS,
  CALENDAR_MONTH_LIMIT,
  CALENDAR_SELECTED_DAY,
  DATE_PICKER_CALENDAR,
  DATE_PICKER_INPUT,
  SLACK_BLOCK_BUTTONS,
  SLACK_BUTTONS
} from './src/ui/constants.js';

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
  const dates = Object.keys(state.dateSelections || {}).sort();
  if (!today && !tomorrow && !dates.length) {
    return 'No button IDs yet';
  }
  return [
    today ? `Today ${today.actionId || '?'} / ${today.blockId || '?'}` : null,
    tomorrow ? `Tomorrow ${tomorrow.actionId || '?'} / ${tomorrow.blockId || '?'}` : null,
    dates.length ? `Dates: ${dates.join(', ')}` : null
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

async function executeFindTarget(tabId, selector, label = '') {
  const [result] = await chrome.scripting.executeScript({
    target: { tabId },
    func: (targetSelector, targetLabel) => {
      function normalize(text) {
        return String(text || '').replace(/\s+/g, ' ').trim().toLowerCase();
      }

      function canClick(element) {
        if (element.matches(':disabled, [aria-disabled="true"]')) {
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
      const elements = Array.from(document.querySelectorAll(targetSelector));
      const match = elements.find((element) => canClick(element) &&
        (!labelValue || normalize(element.textContent) === labelValue));
      if (!match) {
        return null;
      }
      match.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      const rect = match.getBoundingClientRect();
      const x = rect.left + rect.width / 2;
      const y = rect.top + rect.height / 2;
      return match.contains(document.elementFromPoint(x, y)) ? { x, y } : null;
    },
    args: [selector, label]
  });
  return result?.result || null;
}

async function waitFor(check) {
  const deadline = Date.now() + CAPTURE_WAIT_MS;
  do {
    const result = await check();
    if (result) {
      return result;
    }
    await sleep(CAPTURE_POLL_MS);
  } while (Date.now() < deadline);
  return null;
}

async function readVisibleCalendarDate(tabId) {
  const [result] = await chrome.scripting.executeScript({
    target: { tabId },
    func: (calendarSelector, dateAttribute) => {
      const cells = document.querySelectorAll(`${calendarSelector} [${dateAttribute}]`);
      const cell = Array.from(cells).find((element) => element.getClientRects().length);
      return cell?.getAttribute(dateAttribute);
    },
    args: [DATE_PICKER_CALENDAR, CALENDAR_DAY_ATTRIBUTE]
  });
  return result?.result || '';
}

async function selectCalendarDate(tabId, target, date) {
  let visibleDate = await readVisibleCalendarDate(tabId);
  if (!visibleDate) {
    const input = await waitFor(() => executeFindTarget(tabId, DATE_PICKER_INPUT));
    if (!input) {
      throw new Error('Could not find the Outlook Calendar date picker.');
    }
    await dispatchDebuggerClick(target, input);
    visibleDate = await waitFor(() => readVisibleCalendarDate(tabId));
  }

  const daySelector = `[${CALENDAR_DAY_ATTRIBUTE}="${date}"]`;
  for (let month = 0; visibleDate && month < CALENDAR_MONTH_LIMIT; month += 1) {
    const direction = getMonthDirection(visibleDate, date);
    if (!direction) {
      const selected = await executeFindTarget(
        tabId, `${DATE_PICKER_CALENDAR} ${CALENDAR_SELECTED_DAY} ${daySelector}`
      );
      if (selected) {
        return false;
      }
      const point = await executeFindTarget(tabId, `${DATE_PICKER_CALENDAR} ${daySelector}`);
      if (point) {
        await dispatchDebuggerClick(target, point);
        return true;
      }
      break;
    }
    const arrow = await executeFindTarget(tabId, `${DATE_PICKER_CALENDAR} ${CALENDAR_MONTH_BUTTONS[direction]}`);
    if (!arrow) {
      break;
    }
    await dispatchDebuggerClick(target, arrow);
    const before = visibleDate;
    visibleDate = await waitFor(async () => {
      const current = await readVisibleCalendarDate(tabId);
      return current !== before && current;
    });
  }
  throw new Error(`Could not select ${date} in the Outlook Calendar date picker.`);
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
  const button = $('autoCaptureButton');
  const steps = getAutomationSteps();
  const total = steps.filter((step) => !step.optional).length;
  let captured = 0;
  button.disabled = true;
  try {
    setText('status', 'Running auto capture...');
    const tab = await getActiveSlackTab();
    const target = await attachDebugger(tab.id);
    try {
      const deferredDates = new Set();
      for (let index = 0; index < steps.length; index += 1) {
        const step = steps[index];
        const previous = getStepCapture(await readState(), step);
        if (step.date) {
          const selected = await selectCalendarDate(tab.id, target, step.date);
          if (!selected) {
            const next = steps[index + 1];
            if (!next?.date || deferredDates.has(step.date)) {
              throw new Error(`Could not refresh the calendar action for ${step.date}.`);
            }
            // Slack keeps the picker's value and only sends an action when it changes.
            deferredDates.add(step.date);
            steps[index] = next;
            steps[index + 1] = step;
            index -= 1;
            continue;
          }
        } else {
          const selector = step.label === 'Outlook Calendar' ? SLACK_BUTTONS : SLACK_BLOCK_BUTTONS;
          const findButton = () => executeFindTarget(tab.id, selector, step.label);
          const point = step.optional ? await findButton() : await waitFor(findButton);
          if (!point) {
            if (!step.optional) {
              throw new Error(`Could not find "${step.label}" on the page.`);
            }
            continue;
          }
          await dispatchDebuggerClick(target, point);
        }
        await sleep(step.delayMs);
        if (step.optional) {
          continue;
        }
        const capture = await waitFor(async () => {
          const current = getStepCapture(await readState(), step);
          return current?.actionId && current?.blockId && current.capturedAt !== previous?.capturedAt;
        });
        if (!capture) {
          throw new Error(`Slack did not send a calendar action for ${step.label}.`);
        }
        captured += 1;
        setText('status', `Captured ${captured} of ${total} calendar days…`);
      }
    } finally {
      await detachDebugger(target);
    }

    updateView(await readState());
    setText('status', `Captured ${captured} calendar days.`);
  } catch (error) {
    updateView(await readState());
    setText('status', `Captured ${captured} of ${total} calendar days. ${error.message}`);
  } finally {
    button.disabled = false;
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

  on($('autoCaptureButton'), 'click', handleAutoCapture);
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
