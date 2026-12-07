import { ENTER_KEY, TIME_MAP_MINUTES_IN_DAY, TIME_MAP_RANGE_COMMAND_LABELS, TIME_MAP_RANGE_PICKER_LABEL, TWO } from "./constants.js";
import { getNextTimeMapRange, getTimeMapRangeMinutes } from "./time-map-available-range.js";

const rangeEditorByContainer = new WeakMap();

export function createTimeMapRangePicker() {
  const menu = document.createElement("div");
  menu.className = "timemap-day-range-menu";
  menu.dataset.timemapRangeMenu = "true";
  menu.setAttribute("popover", "auto");
  menu.setAttribute("role", "group");
  menu.setAttribute("aria-label", TIME_MAP_RANGE_PICKER_LABEL);
  menu.setAttribute("data-test-skedpal", "timemap-day-range-menu");
  return menu;
}

function createRangeOption(block, index) {
  const edit = document.createElement("button");
  edit.type = "button";
  edit.className = "timemap-day-range-menu__edit";
  edit.textContent = block.getAttribute("aria-label");
  edit.dataset.timemapRangeEdit = String(index);
  edit.setAttribute("data-test-skedpal", "timemap-day-range-edit");
  return edit;
}

export function showTimeMapOverlapPicker({ block, timeline, startX }) {
  const stack = block.closest?.("[data-timeline-stack]");
  const menu = stack?.parentElement?.querySelector?.("[data-timemap-range-menu]");
  if (!menu?.showPopover) {return false;}
  const rect = timeline.getBoundingClientRect();
  const minute = ((startX - rect.left) / rect.width) * TIME_MAP_MINUTES_IN_DAY;
  const ranges = getTimeMapRangeMinutes(stack);
  const overlapping = ranges.filter(({ start, end }) => start <= minute && minute < end);
  if (overlapping.length < TWO) {return false;}

  menu.innerHTML = "";
  ranges.forEach(({ block: candidate }) => { candidate.dataset.rangeMenuAnchor = String(candidate === block); });
  overlapping.forEach((range) => menu.appendChild(createRangeOption(range.block, ranges.indexOf(range))));
  if (!menu.matches(":popover-open")) {menu.showPopover();}
  menu.firstElementChild?.focus({ preventScroll: true });
  return true;
}

function syncRangeAddButton(stack, ranges) {
  const add = stack.querySelector("[data-block-add]");
  if (!add) {return;}
  const full = !getNextTimeMapRange(ranges);
  const label = full ? TIME_MAP_RANGE_COMMAND_LABELS.full : TIME_MAP_RANGE_COMMAND_LABELS.add;
  add.setAttribute("aria-disabled", String(full));
  add.setAttribute("aria-label", label);
  add.setAttribute("data-skedpal-tooltip", label);
}

export function syncTimeMapRangeState(stack) {
  if (!stack?.querySelector) {return;}
  const ranges = getTimeMapRangeMinutes(stack);
  ranges.forEach(({ block, start, end }, index) => {
    const covered = ranges.some((other, otherIndex) => otherIndex > index && start < other.end && other.start < end);
    block.dataset.rangeLabelCovered = String(covered);
  });
  syncRangeAddButton(stack, ranges);
}

export function bindTimeMapRangeEditor(container, openTimeEditor) {
  function handleRangeKeyDown(event) {
    const block = event.target;
    if (block?.dataset?.block === undefined || (event.key !== ENTER_KEY && event.key !== " ")) {return;}
    event.preventDefault();
    openTimeEditor(block);
  }

  rangeEditorByContainer.set(container, openTimeEditor);
  container.addEventListener("keydown", handleRangeKeyDown);
  return () => {
    container.removeEventListener("keydown", handleRangeKeyDown);
    rangeEditorByContainer.delete(container);
  };
}

export function handleTimeMapRangePickerClick(target, container) {
  const action = target?.closest?.("[data-timemap-range-edit]");
  if (!action) {return false;}
  const day = action.closest("[data-day-row]");
  const stack = day?.querySelector("[data-timeline-stack]");
  if (!stack) {return true;}
  const range = getTimeMapRangeMinutes(stack)[Number(action.dataset.timemapRangeEdit)];
  const menu = action.closest("[data-timemap-range-menu]");
  if (menu?.matches?.(":popover-open")) {menu.hidePopover();}
  if (range) {rangeEditorByContainer.get(container)?.(range.block);}
  return true;
}
