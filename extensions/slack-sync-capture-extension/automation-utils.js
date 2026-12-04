import {
  CALENDAR_CAPTURE_DAYS,
  CALENDAR_STEP_DELAY_MS
} from './src/core/constants.js';

export function getCalendarDate(start, offset) {
  const day = new Date(start);
  day.setDate(day.getDate() + offset);
  const year = day.getFullYear();
  const month = String(day.getMonth() + 1).padStart(2, '0');
  const date = String(day.getDate()).padStart(2, '0');
  return `${year}-${month}-${date}`;
}

export function getAutomationSteps(start = new Date()) {
  const dateSteps = Array.from({ length: CALENDAR_CAPTURE_DAYS - 2 }, (_, index) => {
    const date = getCalendarDate(start, index + 2);
    return {
      label: date,
      date,
      delayMs: CALENDAR_STEP_DELAY_MS
    };
  });
  return [
    { label: 'Outlook Calendar', optional: true, delayMs: 1800 },
    { label: 'Today', button: 'today', delayMs: CALENDAR_STEP_DELAY_MS },
    { label: 'Tomorrow', button: 'tomorrow', delayMs: CALENDAR_STEP_DELAY_MS },
    ...dateSteps,
    { label: 'Today', optional: true, delayMs: 1500 }
  ];
}

export function getStepCapture(state, step) {
  return step.date ? state.dateSelections?.[step.date] : state.buttons?.[step.button];
}

export function getMonthDirection(visibleDate, targetDate) {
  const visibleMonth = visibleDate.slice(0, 7);
  const targetMonth = targetDate.slice(0, 7);
  if (visibleMonth === targetMonth) {
    return '';
  }
  return visibleMonth < targetMonth ? 'next' : 'previous';
}
