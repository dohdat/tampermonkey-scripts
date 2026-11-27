import {
  DEFAULT_TASK_MIN_BLOCK_MIN,
  HOURS_PER_DAY,
  MINUTES_PER_HOUR,
  MS_PER_MINUTE,
  TWO
} from "./constants.js";
import { getMinutesIntoDay } from "./calendar-utils.js";
import { HOUR_HEIGHT } from "./calendar-render.js";

function getEventScheduleGroupId(eventMeta) {
  return String(eventMeta?.scheduleGroupId || "").trim();
}

function getCalendarEventBlocks(dayCol) {
  return Array.from(dayCol?.querySelectorAll?.(".calendar-event") || []);
}

function getCalendarScheduleGroupRail(dayCol, scheduleGroupId) {
  if (!scheduleGroupId) {return null;}
  return Array.from(
    dayCol?.querySelectorAll?.('[data-test-skedpal="calendar-schedule-group-rail"]') || []
  ).find((rail) => rail?.dataset?.scheduleGroupId === scheduleGroupId) || null;
}

function getScheduleGroupBlocks(block, dayCol, scheduleGroupId) {
  const blocks = scheduleGroupId
    ? getCalendarEventBlocks(dayCol).filter(
      (candidate) => candidate?.dataset?.eventScheduleGroupId === scheduleGroupId
    )
    : [];
  if (!blocks.includes(block)) {
    blocks.push(block);
  }
  return blocks;
}

function buildGroupDragTarget(candidate, baseStartMinutes, getEventMetaFromBlock, dragStepMinutes) {
  if (candidate?.dataset?.eventSource === "external") {return null;}
  const candidateMeta = getEventMetaFromBlock(candidate);
  if (!candidateMeta) {return null;}
  const candidateDuration = Math.max(
    dragStepMinutes,
    Math.round((candidateMeta.end.getTime() - candidateMeta.start.getTime()) / MS_PER_MINUTE)
  );
  return {
    block: candidate,
    durationMinutes: candidateDuration,
    offsetMinutes: getMinutesIntoDay(candidateMeta.start) - baseStartMinutes
  };
}

function buildGroupDragTargets(block, dayCol, eventMeta, getEventMetaFromBlock, dragStepMinutes) {
  const scheduleGroupId = getEventScheduleGroupId(eventMeta);
  const baseStartMinutes = getMinutesIntoDay(eventMeta.start);
  return getScheduleGroupBlocks(block, dayCol, scheduleGroupId)
    .map((candidate) => buildGroupDragTarget(
      candidate,
      baseStartMinutes,
      getEventMetaFromBlock,
      dragStepMinutes
    ))
    .filter(Boolean)
    .sort((a, b) => a.offsetMinutes - b.offsetMinutes);
}

function buildGroupDragBounds(groupTargets, fallbackDurationMinutes) {
  if (!groupTargets.length) {
    return {
      minStartMinutes: 0,
      maxStartMinutes: HOURS_PER_DAY * MINUTES_PER_HOUR - fallbackDurationMinutes
    };
  }
  return groupTargets.reduce((bounds, target) => ({
    minStartMinutes: Math.max(bounds.minStartMinutes, -target.offsetMinutes),
    maxStartMinutes: Math.min(
      bounds.maxStartMinutes,
      HOURS_PER_DAY * MINUTES_PER_HOUR - target.offsetMinutes - target.durationMinutes
    )
  }), {
    minStartMinutes: 0,
    maxStartMinutes: HOURS_PER_DAY * MINUTES_PER_HOUR
  });
}

function updateScheduleGroupRailTarget(rail, groupTargets, minutes) {
  if (!rail || groupTargets.length < TWO) {return;}
  const centers = groupTargets.map((target) => (
    ((minutes + target.offsetMinutes + target.durationMinutes / TWO) / MINUTES_PER_HOUR) *
      HOUR_HEIGHT
  ));
  const railTop = Math.min(...centers);
  const railBottom = Math.max(...centers);
  rail.style.top = `${railTop}px`;
  rail.style.height = `${railBottom - railTop}px`;
  Array.from(rail.children || []).forEach((icon, index) => {
    if (Number.isFinite(centers[index])) {
      icon.style.top = `${centers[index] - railTop}px`;
    }
  });
}

export function buildCalendarDragGroup(block, dayCol, eventMeta, durationMinutes, options = {}) {
  const dragStepMinutes = options.dragStepMinutes || DEFAULT_TASK_MIN_BLOCK_MIN;
  if (options.dragIndividually) {
    return {
      groupTargets: [],
      groupRail: null,
      ...buildGroupDragBounds([], durationMinutes)
    };
  }
  const groupTargets = buildGroupDragTargets(
    block,
    dayCol,
    eventMeta,
    options.getEventMetaFromBlock,
    dragStepMinutes
  );
  const bounds = buildGroupDragBounds(groupTargets, durationMinutes);
  return {
    groupTargets,
    groupRail: getCalendarScheduleGroupRail(dayCol, getEventScheduleGroupId(eventMeta)),
    ...bounds
  };
}

export function getCalendarDragTargets(dragState) {
  return dragState?.groupTargets?.length
    ? dragState.groupTargets
    : [{
      block: dragState?.block,
      durationMinutes: dragState?.durationMinutes || DEFAULT_TASK_MIN_BLOCK_MIN,
      offsetMinutes: 0
    }];
}

export function addCalendarDragTargetClasses(dragState) {
  getCalendarDragTargets(dragState)
    .forEach((target) => target.block?.classList?.add("calendar-event--dragging"));
}

export function removeCalendarDragTargetClasses(dragState) {
  getCalendarDragTargets(dragState)
    .forEach((target) => target.block?.classList?.remove("calendar-event--dragging"));
}

export function moveCalendarDragGroupNodes(dragState, nextDayCol) {
  getCalendarDragTargets(dragState).forEach((target) => nextDayCol.appendChild(target.block));
  if (dragState?.groupRail) {
    nextDayCol.appendChild(dragState.groupRail);
  }
}

export function updateCalendarDragGroupTargets(dragState, dayCol, minutes, updateDragTarget) {
  const targets = getCalendarDragTargets(dragState);
  targets.forEach((target) => {
    updateDragTarget(
      dayCol,
      target.block,
      minutes + target.offsetMinutes,
      target.durationMinutes
    );
  });
  updateScheduleGroupRailTarget(dragState?.groupRail, targets, minutes);
}
