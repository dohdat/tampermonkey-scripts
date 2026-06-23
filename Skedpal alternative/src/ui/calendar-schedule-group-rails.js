import {
  EIGHT,
  FOUR,
  MINUTES_PER_HOUR,
  ONE_TWENTY,
  TWO,
  linkIconSvg
} from "./constants.js";

const HOUR_HEIGHT = ONE_TWENTY;
const EVENT_GUTTER = TWO;
const EVENT_EDGE_INSET = EIGHT;
const EVENT_OVERLAP_INSET = FOUR;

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
    .map((group) => ({
      ...group,
      items: [...group.items].sort((a, b) => a.startMinutes - b.startMinutes)
    }));
}

function getCalendarItemCenter(item) {
  const start = (item.startMinutes / MINUTES_PER_HOUR) * HOUR_HEIGHT;
  const end = (item.endMinutes / MINUTES_PER_HOUR) * HOUR_HEIGHT;
  return (start + end) / TWO;
}

function getCalendarItemRightExpression(item) {
  if (item.columnCount > 1) {
    const totalGutter = EVENT_GUTTER * (item.columnCount - 1);
    return `calc(${item.columnIndex + 1} * ((100% - ${totalGutter}px) / ${item.columnCount}) + ${item.columnIndex * EVENT_GUTTER}px - ${EVENT_OVERLAP_INSET}px)`;
  }
  return `calc(100% - ${EVENT_EDGE_INSET}px)`;
}

function buildCalendarScheduleGroupRailIcon(group, item, railTop) {
  const icon = document.createElement("span");
  icon.className = "calendar-schedule-group-rail__icon";
  icon.style.top = `${getCalendarItemCenter(item) - railTop}px`;
  icon.dataset.scheduleGroupId = group.id;
  icon.dataset.scheduleGroupName = group.name;
  icon.setAttribute("data-test-skedpal", "calendar-schedule-group-rail-icon");
  icon.setAttribute("data-skedpal-tooltip", `Group: ${group.name}`);
  icon.setAttribute("aria-label", `Group: ${group.name}`);
  icon.innerHTML = linkIconSvg;
  return icon;
}

function buildCalendarScheduleGroupRail(group) {
  const centers = group.items.map(getCalendarItemCenter);
  const railTop = Math.min(...centers);
  const railBottom = Math.max(...centers);
  const rail = document.createElement("div");
  rail.className = "calendar-schedule-group-rail";
  rail.style.top = `${railTop}px`;
  rail.style.height = `${railBottom - railTop}px`;
  rail.style.left = `calc(${getCalendarItemRightExpression(group.items[0])} - (var(--size-14px) / 2))`;
  rail.dataset.scheduleGroupId = group.id;
  rail.dataset.scheduleGroupName = group.name;
  rail.setAttribute("data-test-skedpal", "calendar-schedule-group-rail");
  rail.setAttribute("data-skedpal-tooltip", `Group: ${group.name}`);
  rail.setAttribute("aria-label", `Group: ${group.name}`);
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
