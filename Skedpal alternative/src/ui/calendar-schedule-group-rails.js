import {
  MINUTES_PER_HOUR,
  ONE,
  ONE_TWENTY,
  TWO,
  CALENDAR_TASK_BATCH_DRAG_TOOLTIP_PREFIX,
  CALENDAR_TASK_BATCH_DRAG_TOOLTIP_SUFFIX,
  linkIconSvg
} from "./constants.js";
import { getCalendarItemHorizontalLayout, getCalendarItemRightExpression } from "./calendar-layout.js";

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

function getCalendarItemTop(item) {
  return (item.startMinutes / MINUTES_PER_HOUR) * HOUR_HEIGHT;
}

function getCalendarItemBottom(item) {
  return (item.endMinutes / MINUTES_PER_HOUR) * HOUR_HEIGHT;
}

function getCalendarTaskBatchTooltip(group) {
  return `${CALENDAR_TASK_BATCH_DRAG_TOOLTIP_PREFIX}${group.name}${CALENDAR_TASK_BATCH_DRAG_TOOLTIP_SUFFIX}`;
}

function buildCalendarScheduleGroupRailIcon(group, railHeight) {
  const icon = document.createElement("span");
  const number = document.createElement("span");
  const tooltip = getCalendarTaskBatchTooltip(group);
  icon.className = "calendar-schedule-group-rail__icon";
  icon.style.top = `${railHeight / TWO}px`;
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
  const railTop = getCalendarItemTop(group.items[0]);
  const railBottom = getCalendarItemBottom(group.items.at(-ONE));
  const railHeight = railBottom - railTop;
  const tooltip = getCalendarTaskBatchTooltip(group);
  const rail = document.createElement("div");
  rail.className = "calendar-schedule-group-rail";
  rail.style.top = `${railTop}px`;
  rail.style.height = `${railHeight}px`;
  rail.style.left = `calc(${getCalendarItemRightExpression(group.items[0])} - (var(--size-14px) / 2))`;
  rail.dataset.scheduleGroupId = group.id;
  rail.dataset.scheduleGroupName = group.name;
  rail.setAttribute("data-test-skedpal", "calendar-schedule-group-rail");
  rail.setAttribute("data-skedpal-tooltip", tooltip);
  rail.setAttribute("aria-label", tooltip);
  rail.appendChild(buildCalendarScheduleGroupRailIcon(group, railHeight));
  return rail;
}

function itemsCanShareBorder(previous, next) {
  return previous.endMinutes === next.startMinutes &&
    previous.columnIndex === next.columnIndex &&
    previous.columnCount === next.columnCount;
}

function buildCalendarScheduleGroupOutline(items) {
  const first = items[0];
  const last = items.at(-ONE);
  const horizontalLayout = getCalendarItemHorizontalLayout(first);
  const outline = document.createElement("div");
  outline.className = "calendar-schedule-group-outline";
  outline.style.top = `${getCalendarItemTop(first)}px`;
  outline.style.height = `${getCalendarItemBottom(last) - getCalendarItemTop(first)}px`;
  outline.style.left = horizontalLayout.left;
  outline.style.right = horizontalLayout.right;
  if (horizontalLayout.width) {
    outline.style.width = horizontalLayout.width;
  }
  outline.setAttribute("data-test-skedpal", "calendar-schedule-group-outline");
  return outline;
}

function applyJoinedBorderClasses(col, items, blocksByItem) {
  if (items.length < TWO) {return;}
  const first = blocksByItem.get(items[0]);
  const last = blocksByItem.get(items.at(-ONE));
  first?.classList?.add("calendar-event--grouped-joined", "calendar-event--grouped-joined-top");
  last?.classList?.add("calendar-event--grouped-joined", "calendar-event--grouped-joined-bottom");
  items.slice(ONE, items.length - ONE).forEach((item) => {
    blocksByItem.get(item)?.classList?.add("calendar-event--grouped-joined", "calendar-event--grouped-joined-middle");
  });
  col?.appendChild?.(buildCalendarScheduleGroupOutline(items));
}

function applyScheduleGroupBorderMerging(col, group, blocksByItem) {
  let joinedItems = [];
  group.items.forEach((item) => {
    const previous = joinedItems[joinedItems.length - 1];
    if (!previous || itemsCanShareBorder(previous, item)) {
      joinedItems.push(item);
      return;
    }
    applyJoinedBorderClasses(col, joinedItems, blocksByItem);
    joinedItems = [item];
  });
  applyJoinedBorderClasses(col, joinedItems, blocksByItem);
}

export function applyCalendarScheduleGroupBorderMerging(col, layout, blocksByItem) {
  if (!blocksByItem?.get) {return;}
  collectScheduleGroupRailItems(layout).forEach((group) => {
    applyScheduleGroupBorderMerging(col, group, blocksByItem);
  });
}

export function appendCalendarScheduleGroupRails(col, layout) {
  if (!col) {return;}
  collectScheduleGroupRailItems(layout).forEach((group) => {
    col.appendChild(buildCalendarScheduleGroupRail(group));
  });
}
