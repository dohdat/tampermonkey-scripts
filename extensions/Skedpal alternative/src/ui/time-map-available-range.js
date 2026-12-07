import {
  TIME_MAP_DEFAULT_END, TIME_MAP_DEFAULT_START, TIME_MAP_MINUTES_IN_DAY, TIME_MAP_NEW_RANGE_DURATION_MINUTES, ZERO
} from "./constants.js";
import { minutesToTimeString, timeStringToMinutes } from "./time-map-timeline.js";

export function getTimeMapRangeMinutes(stack) {
  return [...(stack?.querySelectorAll?.("[data-block]") || [])].map((block) => ({
    block,
    start: Number(block.dataset.startMinute),
    end: Number(block.dataset.endMinute)
  })).filter(({ start, end }) => start >= ZERO && start < end && end <= TIME_MAP_MINUTES_IN_DAY);
}

function findOpenTimeRanges(occupied) {
  let cursor = ZERO;
  const gaps = [];
  occupied.toSorted((a, b) => a.start - b.start).forEach(({ start, end }) => {
    if (start > cursor) {gaps.push({ start: cursor, end: start });}
    cursor = Math.max(cursor, end);
  });
  if (cursor < TIME_MAP_MINUTES_IN_DAY) {gaps.push({ start: cursor, end: TIME_MAP_MINUTES_IN_DAY });}
  return gaps;
}

export function getTimeMapDragGaps(block) {
  const stack = block.closest?.("[data-timeline-stack]");
  const occupied = getTimeMapRangeMinutes(stack).filter((range) => range.block !== block);
  return findOpenTimeRanges(occupied);
}

export function findTimeMapMoveGap(active, pointerMinutes) {
  const { dragGaps, durationMinutes, startMinutes, endMinutes, moveGap } = active;
  const pointerGap = dragGaps.find(({ start, end }) =>
    start <= pointerMinutes && pointerMinutes <= end && end - start >= durationMinutes);
  return pointerGap || moveGap || dragGaps.find(({ start, end }) => start <= startMinutes && endMinutes <= end);
}

export function getNextTimeMapRange(occupied) {
  const gaps = findOpenTimeRanges(occupied);
  const defaultStart = timeStringToMinutes(TIME_MAP_DEFAULT_START);
  const defaultEnd = timeStringToMinutes(TIME_MAP_DEFAULT_END);
  const preferredGaps = gaps.map(({ start, end }) => ({
    start: Math.max(start, defaultStart),
    end: Math.min(end, defaultEnd)
  }));
  const gap = [...preferredGaps, ...gaps].find(({ start, end }) => end - start >= TIME_MAP_NEW_RANGE_DURATION_MINUTES);
  if (!gap) {return null;}
  return {
    startTime: minutesToTimeString(gap.start),
    endTime: minutesToTimeString(gap.start + TIME_MAP_NEW_RANGE_DURATION_MINUTES)
  };
}
