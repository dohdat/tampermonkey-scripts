import { addCalendarDays, getMinutesIntoDay } from "./calendar-utils.js";
import { EIGHT, TWO } from "./constants.js";
import { HOURS_PER_DAY, MINUTES_PER_HOUR } from "../constants.js";

const EVENT_GUTTER = TWO;
const EVENT_EDGE_INSET = EIGHT;
const MINUTES_PER_DAY = HOURS_PER_DAY * MINUTES_PER_HOUR;

function getCalendarDayBounds(day) {
  const dayStart = new Date(day);
  dayStart.setHours(0, 0, 0, 0);
  return { dayStart, dayEnd: addCalendarDays(dayStart, 1) };
}

function normalizeEventToDay(event, dayStart, dayEnd) {
  const eventStart = new Date(Math.max(event.start.getTime(), dayStart.getTime()));
  const eventEnd = new Date(Math.min(event.end.getTime(), dayEnd.getTime()));
  const startMinutes = getMinutesIntoDay(eventStart);
  const endMinutes = eventEnd.getTime() === dayEnd.getTime()
    ? MINUTES_PER_DAY
    : getMinutesIntoDay(eventEnd);
  if (endMinutes <= startMinutes) {return null;}
  return {
    event,
    eventStart,
    eventEnd,
    startMinutes,
    endMinutes
  };
}

function buildOverlapGroups(items) {
  const groups = [];
  const sorted = [...items].sort((a, b) => {
    if (a.startMinutes !== b.startMinutes) {return a.startMinutes - b.startMinutes;}
    return a.endMinutes - b.endMinutes;
  });
  let current = null;
  sorted.forEach((item) => {
    if (!current || item.startMinutes >= current.endMinutes) {
      current = { items: [item], endMinutes: item.endMinutes };
      groups.push(current);
      return;
    }
    current.items.push(item);
    current.endMinutes = Math.max(current.endMinutes, item.endMinutes);
  });
  return groups;
}

export function getEventsOverlappingCalendarDay(events = [], day) {
  const { dayStart, dayEnd } = getCalendarDayBounds(day);
  return (events || []).filter((event) => {
    const start = event?.start instanceof Date ? event.start : new Date(event?.start);
    const end = event?.end instanceof Date ? event.end : new Date(event?.end);
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {return false;}
    return end > dayStart && start < dayEnd;
  });
}

export function buildDayEventLayout(dayEvents, day) {
  const { dayStart, dayEnd } = getCalendarDayBounds(day);
  const normalized = dayEvents
    .map((event) => normalizeEventToDay(event, dayStart, dayEnd))
    .filter(Boolean);
  const groups = buildOverlapGroups(normalized);
  const layout = [];
  groups.forEach((group) => {
    const columns = [];
    const groupLayout = [];
    group.items.forEach((item) => {
      let columnIndex = columns.findIndex((end) => item.startMinutes >= end);
      if (columnIndex < 0) {
        columns.push(item.endMinutes);
        columnIndex = columns.length - 1;
      } else {
        columns[columnIndex] = item.endMinutes;
      }
      groupLayout.push({
        ...item,
        columnIndex,
        columnCount: columns.length
      });
    });
    groupLayout.forEach((item) => {
      item.columnCount = columns.length;
      layout.push(item);
    });
  });
  return layout;
}

function getCalendarItemColumnWidthExpression(item) {
  const columnCount = Math.max(1, Number(item?.columnCount) || 1);
  const totalGutter = EVENT_GUTTER * (columnCount - 1);
  const totalEdgeInset = EVENT_EDGE_INSET * TWO;
  return `(100% - ${totalEdgeInset}px - ${totalGutter}px) / ${columnCount}`;
}

export function getCalendarItemHorizontalLayout(item) {
  if ((Number(item?.columnCount) || 1) <= 1) {
    return {
      left: `${EVENT_EDGE_INSET}px`,
      right: `${EVENT_EDGE_INSET}px`,
      width: ""
    };
  }
  const columnIndex = Math.max(0, Number(item?.columnIndex) || 0);
  const columnWidth = getCalendarItemColumnWidthExpression(item);
  const left = columnIndex === 0
    ? `${EVENT_EDGE_INSET}px`
    : `calc(${EVENT_EDGE_INSET}px + ${columnIndex} * (${columnWidth}) + ${columnIndex * EVENT_GUTTER}px)`;
  return {
    left,
    right: "auto",
    width: `calc(${columnWidth})`
  };
}

export function getCalendarItemRightExpression(item) {
  if ((Number(item?.columnCount) || 1) <= 1) {
    return `calc(100% - ${EVENT_EDGE_INSET}px)`;
  }
  const columnIndex = Math.max(0, Number(item?.columnIndex) || 0);
  const columnWidth = getCalendarItemColumnWidthExpression(item);
  return `calc(${EVENT_EDGE_INSET}px + ${columnIndex + 1} * (${columnWidth}) + ${columnIndex * EVENT_GUTTER}px)`;
}
