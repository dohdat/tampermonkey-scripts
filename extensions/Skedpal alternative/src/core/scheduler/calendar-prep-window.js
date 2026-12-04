import { ONE, TIME_MAP_RULE_MODE_FALLBACK } from "../../constants.js";
import { CALENDAR_REPEAT_LOOKAROUND_DAYS } from "../constants.js";
import { addDays, endOfDay, startOfDay } from "./date-utils.js";
import { buildSchedulingWindows, getAvailableSlotsForTask } from "./slots-utils.js?v=0.1.38";

export function findRegularCalendarPrepDay(task, start, step, { timeMaps, holidayDates }) {
  const allowedIds = new Set(task.timeMapIds || []);
  if (!allowedIds.size) {return null;}
  let day = startOfDay(start);
  for (let offset = 0; offset < CALENDAR_REPEAT_LOOKAROUND_DAYS; offset += 1) {
    const windows = buildSchedulingWindows([task], timeMaps, day, endOfDay(day), { holidayDates });
    const allowedSlots = getAvailableSlotsForTask(windows, [], task);
    if (allowedSlots.some((slot) => allowedIds.has(slot.timeMapId) && slot.timeMapMode !== TIME_MAP_RULE_MODE_FALLBACK)) {
      return day;
    }
    day = addDays(day, step);
  }
  return null;
}

export function resolvePreviousCalendarPrepDay(task, eventStart, timeMapContext) {
  const previousDay = addDays(startOfDay(eventStart), -ONE);
  return findRegularCalendarPrepDay(task, previousDay, -ONE, timeMapContext) || previousDay;
}

export function tryCalendarPrepFallbackDays(task, slots, attemptPlacement) {
  const slotsByDay = new Map();
  for (const slot of slots) {
    if (slot.timeMapMode !== TIME_MAP_RULE_MODE_FALLBACK || !task.timeMapIds.includes(slot.timeMapId) ||
      slot.end <= task.startFrom || slot.start >= task.deadline) {continue;}
    const dayKey = startOfDay(slot.start).getTime();
    if (!slotsByDay.has(dayKey)) {slotsByDay.set(dayKey, []);}
    slotsByDay.get(dayKey).push(slot);
  }
  for (const dayKey of [...slotsByDay.keys()].sort((left, right) => right - left)) {
    const result = attemptPlacement(slotsByDay.get(dayKey));
    if (result.success) {return result;}
  }
  return null;
}
