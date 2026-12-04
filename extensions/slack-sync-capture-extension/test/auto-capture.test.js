import assert from 'node:assert/strict';
import test from 'node:test';
import { STORAGE_KEY } from '../capture-utils.js';

test('Auto Capture stores five Slack actions and returns the calendar to Today', async (t) => {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: new Date(2026, 11, 30, 10) });
  const listeners = new Map();
  const nodes = new Map();
  const clicks = [];
  const target = { tabId: 7 };
  const points = new Map();
  const calendar = '[data-qa="date_picker_calendar"]';
  let saved;
  let request = 0;
  let opened = false;
  let month = '2026-12';
  let selectedDate = '';

  function makeTarget(id) {
    return {
      addEventListener(type, handler) { listeners.set(`${id}:${type}`, handler); },
      removeEventListener(type) { listeners.delete(`${id}:${type}`); }
    };
  }

  function captureAction(label) {
    const isDate = /^\d/.test(label);
    const action = {
      type: isDate ? 'datepicker' : 'button',
      action_id: 'action-test',
      block_id: 'block-test',
      ...(isDate ? { selected_date: label } : { text: { text: label } })
    };
    const details = { requestId: ++request, url: 'https://app.slack.com/api/blocks.actions' };
    listeners.get('beforeRequest')({
      ...details,
      requestBody: { formData: { service_id: ['test-app'], actions: [JSON.stringify([action])] } }
    });
    listeners.get('beforeSendHeaders')(details);
    listeners.get('completed')(details);
  }

  function findTarget(selector, label) {
    if (label === 'Outlook Calendar') return null;
    if (label === 'Today' || label === 'Tomorrow') return label;
    if (selector.includes('date_picker_input')) return 'Calendar input';
    if (!opened) return null;
    if (selector.includes('cal_header_next_month_btn')) return 'Next month';
    const date = selector.match(/data-qa-date="([^"]+)"/)?.[1];
    if (selector.includes('[aria-selected="true"]') && date !== selectedDate) return null;
    return date;
  }

  const event = (name) => ({ addListener: (handler) => listeners.set(name, handler) });
  globalThis.window = makeTarget('window');
  globalThis.document = {
    getElementById(id) {
      if (!nodes.has(id)) nodes.set(id, makeTarget(id));
      return nodes.get(id);
    }
  };
  globalThis.chrome = {
    storage: { local: {
      async get() { return { [STORAGE_KEY]: structuredClone(saved) }; },
      async set(data) { saved = structuredClone(data[STORAGE_KEY]); }
    } },
    tabs: { async query() { return [{ id: target.tabId }]; } },
    scripting: {
      async executeScript({ args: [selector, label] }) {
        if (selector === calendar) return [{ result: opened ? `${month}-01` : '' }];
        const name = findTarget(selector, label);
        if (!name) return [];
        const x = points.size + 1;
        points.set(x, name);
        return [{ result: { x, y: 0 } }];
      }
    },
    debugger: {
      async attach(debugTarget) { assert.deepEqual(debugTarget, target); },
      async detach(debugTarget) { assert.deepEqual(debugTarget, target); },
      async sendCommand(debugTarget, command, params) {
        assert.deepEqual(debugTarget, target);
        assert.equal(command, 'Input.dispatchMouseEvent');
        if (params.type !== 'mouseReleased') return;
        const name = points.get(params.x);
        clicks.push(name);
        if (name === 'Calendar input') {
          opened = true;
        } else if (name === 'Next month') {
          month = '2027-01';
        } else {
          opened = false;
          if (/^\d/.test(name)) {
            if (name === selectedDate) return;
            selectedDate = name;
          }
          captureAction(name);
        }
      }
    },
    webRequest: {
      onBeforeRequest: event('beforeRequest'),
      onBeforeSendHeaders: event('beforeSendHeaders'),
      onCompleted: event('completed'),
      onErrorOccurred: event('error')
    }
  };
  t.after(() => {
    delete globalThis.chrome;
    delete globalThis.document;
    delete globalThis.window;
  });

  await import('../background.js');
  await import('../popup.js');

  async function runAutoCapture() {
    const capture = listeners.get('autoCaptureButton:click')();
    for (let tick = 0; tick < 30; tick += 1) {
      await new Promise(setImmediate);
      t.mock.timers.tick(2500);
    }
    await capture;
    assert.equal(nodes.get('status').textContent, 'Captured 5 calendar days.');
    assert.equal(nodes.get('autoCaptureButton').disabled, false);
  }

  await runAutoCapture();
  assert.deepEqual(Object.keys(saved.dateSelections), ['2027-01-01', '2027-01-02', '2027-01-03']);
  assert.deepEqual(clicks, [
    'Today', 'Tomorrow', 'Calendar input', 'Next month', '2027-01-01',
    'Calendar input', '2027-01-02', 'Calendar input', '2027-01-03', 'Today'
  ]);

  // Slack retains this picker value even after the app returns to Today.
  selectedDate = '2027-01-01';
  clicks.length = 0;
  const previousCaptures = structuredClone(saved.dateSelections);
  await runAutoCapture();
  assert.deepEqual(clicks, [
    'Today', 'Tomorrow', 'Calendar input', '2027-01-02',
    'Calendar input', '2027-01-01', 'Calendar input', '2027-01-03', 'Today'
  ]);
  for (const [date, capture] of Object.entries(saved.dateSelections)) {
    assert.notEqual(capture.capturedAt, previousCaptures[date].capturedAt);
  }
});
