import assert from 'node:assert/strict';
import test from 'node:test';
import {
  getAutomationSteps,
  getMonthDirection,
  getStepCapture
} from '../automation-utils.js';
import {
  buildVariableBlock,
  cloneDefaultState,
  mergeButtonState,
  mergeDateSelections,
  parseBodyText
} from '../capture-utils.js';

const CAPTURED_AT = '2026-12-31T20:00:00.000Z';
const CALENDAR_SERVICE = 'outlook-test-service';
const DATE = '2027-01-02';

function makeButton(label) {
  return {
    service_id: CALENDAR_SERVICE,
    container: { view_id: 'calendar-home' },
    actions: [{ type: 'button', text: { text: label }, action_id: `action-${label}`, block_id: `block-${label}` }]
  };
}

function makeDatePicker(date) {
  return {
    service_id: CALENDAR_SERVICE,
    container: { view_id: 'calendar-home' },
    actions: [{ type: 'datepicker', selected_date: date, action_id: 'pick-date', block_id: `block-${date}` }]
  };
}

test('runs five calendar days including today across a year boundary', () => {
  const steps = getAutomationSteps(new Date(2026, 11, 30, 23, 30));
  assert.deepEqual(steps.filter((step) => !step.optional).map((step) => step.label), [
    'Today', 'Tomorrow', '2027-01-01', '2027-01-02', '2027-01-03'
  ]);
  assert.equal(steps.at(-1).label, 'Today');
  assert.equal(steps.at(-1).optional, true);
});

test('navigates the picker month in either direction', () => {
  assert.equal(getMonthDirection('2026-12-01', DATE), 'next');
  assert.equal(getMonthDirection('2027-02-01', DATE), 'previous');
  assert.equal(getMonthDirection('2027-01-01', DATE), '');
});

test('collects distinct picker selections alongside existing two-button captures', () => {
  const state = cloneDefaultState();
  for (const label of ['Today', 'Tomorrow']) {
    state.buttons = mergeButtonState(state.buttons, makeButton(label), CAPTURED_AT);
  }
  const dateParams = makeDatePicker(DATE);
  const encoded = new URLSearchParams({
    ...dateParams,
    container: JSON.stringify(dateParams.container),
    actions: JSON.stringify(dateParams.actions)
  });
  state.dateSelections = mergeDateSelections(undefined, state.buttons, parseBodyText(encoded.toString()), CAPTURED_AT);
  state.dateSelections = mergeDateSelections(state.dateSelections, state.buttons, makeDatePicker('2027-01-03'), CAPTURED_AT);
  assert.deepEqual(getStepCapture(state, { date: DATE }), {
    actionId: 'pick-date', blockId: `block-${DATE}`, capturedAt: CAPTURED_AT
  });
  assert.equal(getStepCapture(state, { button: 'tomorrow' }).actionId, 'action-Tomorrow');
  assert.deepEqual(Object.keys(state.dateSelections), [DATE, '2027-01-03']);
  const variables = buildVariableBlock(state);
  assert.match(variables, /SLACK_TODAY_ACTION_ID = "action-Today";/);
  assert.match(variables, /SLACK_TOMORROW_BLOCK_ID = "block-Tomorrow";/);
  const [, dateVariables] = variables.split('const SLACK_DATE_SELECTIONS = ');
  assert.deepEqual(JSON.parse(dateVariables.slice(0, -1)), {
    [DATE]: { actionId: 'pick-date', blockId: `block-${DATE}` },
    '2027-01-03': { actionId: 'pick-date', blockId: 'block-2027-01-03' }
  });
});

test('ignores unrelated pickers and empty selections', () => {
  const buttons = mergeButtonState({}, makeButton('Today'), CAPTURED_AT);
  const otherApp = { ...makeDatePicker(DATE), service_id: 'other-app' };
  const selections = {};
  assert.equal(mergeDateSelections(selections, buttons, otherApp, CAPTURED_AT), selections);
  assert.equal(mergeDateSelections(selections, buttons, makeDatePicker(null), CAPTURED_AT), selections);
});

test('can associate a picker with the known home view when the service ID is absent', () => {
  const buttons = mergeButtonState({}, makeButton('Today'), CAPTURED_AT);
  const picker = { ...makeDatePicker(DATE), service_id: '' };
  assert.equal(mergeDateSelections({}, buttons, picker, CAPTURED_AT)[DATE].actionId, 'pick-date');
});

test('exports legacy saved captures without requiring a date selection field', () => {
  const variables = buildVariableBlock({ buttons: { today: { actionId: 'saved' } } });
  assert.match(variables, /SLACK_TODAY_ACTION_ID = "saved";/);
  assert.match(variables, /SLACK_DATE_SELECTIONS = \{\};/);
});
