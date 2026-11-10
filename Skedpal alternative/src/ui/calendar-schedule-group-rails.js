import {
  MINUTES_PER_HOUR,
  ONE_TWENTY,
  TWO,
  CALENDAR_TASK_BATCH_DRAG_TOOLTIP_PREFIX,
  CALENDAR_TASK_BATCH_DRAG_TOOLTIP_SUFFIX,
  linkIconSvg
} from "./constants.js";
import { getCalendarItemRightExpression } from "./calendar-layout.js";

const HOUR_HEIGHT = ONE_TWENTY;

function getScheduleGroupName(event) {
  const groupId = String(event?.scheduleGroupId || "").trim();
  const groupName = String(event?.scheduleGroupName || "").trim();
  if (!groupId || !groupName) {return "";}
  return groupName;
}

function collectScheduleGroupRailItems(layout) {
  const groupsById = new Map();
  layout.forEach((item) => {
    const groupId = String(item?.event?.scheduleGroupId || "").trim();
    const groupName = getScheduleGroupName(item?.event);
    if (!groupId || !groupName) {return;}
    if (!groupsById.has(groupId)) {
      groupsById.set(groupId, { id: groupId, name: groupName, items: [] });
    }
    groupsById.get(groupId).items.push(item);
  });
  return Array.from(groupsById.values())
    .filter((group) => group.items.length > 1)
    .sort((a, b) => {
      const startDelta = Math.min(...a.items.map((item) => item.startMinutes))
        - Math.min(...b.items.map((item) => item.startMinutes));
      if (startDelta !== 0) {return startDelta;}
      return a.id.localeCompare(b.id);
    })
    .map((group, index) => ({
      ...group,
      batchNumber: index + 1,
      items: [...group.items].sort((a, b) => a.startMinutes - b.startMinutes)
    }));
}

function getCalendarItemCenter(item) {
  const start = (item.startMinutes / MINUTES_PER_HOUR) * HOUR_HEIGHT;
  const end = (item.endMinutes / MINUTES_PER_HOUR) * HOUR_HEIGHT;
  return (start + end) / TWO;
}

function getCalendarTaskBatchTooltip(group) {
  return `${CALENDAR_TASK_BATCH_DRAG_TOOLTIP_PREFIX}${group.name}${CALENDAR_TASK_BATCH_DRAG_TOOLTIP_SUFFIX}`;
}

function buildCalendarScheduleGroupRailIcon(group, item, railTop) {
  const icon = document.createElement("span");
  const number = document.createElement("span");
  const tooltip = getCalendarTaskBatchTooltip(group);
  icon.className = "calendar-schedule-group-rail__icon";
  icon.style.top = `${getCalendarItemCenter(item) - railTop}px`;
  icon.dataset.scheduleGroupId = group.id;
  icon.dataset.scheduleGroupName = group.name;
  icon.setAttribute("data-test-skedpal", "calendar-schedule-group-rail-icon");
  icon.setAttribute("data-skedpal-tooltip", tooltip);
  icon.setAttribute("aria-label", tooltip);
  icon.innerHTML = linkIconSvg;
  number.className = "calendar-schedule-group-rail__number";
  number.textContent = String(group.batchNumber);
  number.setAttribute("data-test-skedpal", "calendar-schedule-group-rail-number");
  number.setAttribute("aria-hidden", "true");
  icon.appendChild(number);
  return icon;
}

function buildCalendarScheduleGroupRail(group) {
  const centers = group.items.map(getCalendarItemCenter);
  const railTop = Math.min(...centers);
  const railBottom = Math.max(...centers);
  const tooltip = getCalendarTaskBatchTooltip(group);
  const rail = document.createElement("div");
  rail.className = "calendar-schedule-group-rail";
  rail.style.top = `${railTop}px`;
  rail.style.height = `${railBottom - railTop}px`;
  rail.style.left = `calc(${getCalendarItemRightExpression(group.items[0])} - (var(--size-14px) / 2))`;
  rail.dataset.scheduleGroupId = group.id;
  rail.dataset.scheduleGroupName = group.name;
  rail.setAttribute("data-test-skedpal", "calendar-schedule-group-rail");
  rail.setAttribute("data-skedpal-tooltip", tooltip);
  rail.setAttribute("aria-label", tooltip);
  group.items.forEach((item) => {
    rail.appendChild(buildCalendarScheduleGroupRailIcon(group, item, railTop));
  });
  return rail;
}

export function appendCalendarScheduleGroupRails(col, layout) {
  if (!col) {return;}
  collectScheduleGroupRailItems(layout).forEach((group) => {
    col.appendChild(buildCalendarScheduleGroupRail(group));
  });
}
