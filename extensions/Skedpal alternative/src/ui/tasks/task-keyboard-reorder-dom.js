import { TASK_KEYBOARD_REORDER_ANIMATION_MS, TASK_ZONE_CLASS } from "../constants.js";
import { areAnimationsEnabled } from "../theme.js";
import { getTaskAndDescendants } from "../utils.js";
import { hasTaskListVirtualizer } from "./task-virtualization.js";

const rowAnimations = new Map();

function cancelRowAnimation(row) {
  const animation = rowAnimations.get(row);
  if (!animation) {return;}
  rowAnimations.delete(row);
  animation.cancel();
}

export function finishTaskKeyboardReorderAnimations() {
  rowAnimations.forEach((_animation, row) => cancelRowAnimation(row));
}

function getTaskBranchRows(card, tasks, isZoomed) {
  const branch = getTaskAndDescendants(card.dataset.taskId, tasks).filter((task) =>
    !task.completed && (isZoomed || (
      (task.section || "") === card.dataset.sectionId &&
      (task.subsection || "") === card.dataset.subsectionId
    ))
  );
  const ids = new Set(branch.map((task) => task.id));
  const rows = [];
  for (let node = card; ids.has(node?.dataset?.taskId); node = node.nextElementSibling) {
    rows.push(node);
  }
  return rows.length === ids.size ? rows : [];
}

function measureRowPositions(rows, zone) {
  if (!areAnimationsEnabled() || globalThis.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches) {
    return [];
  }
  const visibleRows = rows.filter((row) =>
    !row.hidden && !row.dataset.taskViewportPlaceholder && typeof row.animate === "function"
  );
  if (!visibleRows.length) {return [];}
  const zoneTop = zone.getBoundingClientRect().top;
  const viewportBottom = globalThis.window?.innerHeight ?? Number.POSITIVE_INFINITY;
  const positions = [];
  for (const row of visibleRows) {
    const bounds = row.getBoundingClientRect();
    if (bounds.bottom <= 0 || bounds.top >= viewportBottom) {continue;}
    positions.push([row, bounds.top - zoneTop]);
  }
  return positions;
}

function animateRowMoves(positions, zone) {
  if (!positions.length) {return;}
  const zoneTop = zone.getBoundingClientRect().top;
  const deltas = positions.map(([row, oldTop]) => [row, oldTop - (row.getBoundingClientRect().top - zoneTop)]);
  deltas.forEach(([row, delta]) => {
    if (!delta) {return;}
    const animation = row.animate([{ translate: `0 ${delta}px` }, { translate: "0 0" }], {
      duration: TASK_KEYBOARD_REORDER_ANIMATION_MS,
      easing: "ease-out"
    });
    rowAnimations.set(row, animation);
    const forgetAnimation = () => {
      if (rowAnimations.get(row) === animation) {rowAnimations.delete(row);}
    };
    animation.finished.then(forgetAnimation, forgetAnimation);
  });
}

function exchangeTaskBranches(leading, trailing, zone, selectedCard) {
  const rows = [...leading, ...trailing];
  const positions = measureRowPositions(rows, zone);
  rows.forEach(cancelRowAnimation);
  const focused = document.activeElement;
  const moveLeading = leading.length < trailing.length;
  const movedRows = moveLeading ? leading : trailing;
  const insertionPoint = moveLeading ? trailing[trailing.length - 1].nextElementSibling : leading[0];
  movedRows.forEach((row) => zone.insertBefore(row, insertionPoint));
  if (focused !== document.activeElement && movedRows.some((row) => row.contains(focused))) {
    focused.focus({ preventScroll: true });
  }
  selectedCard.scrollIntoView({ block: "nearest" });
  animateRowMoves(positions, zone);
}

export function moveRenderedTaskBranch(card, plan, moveUp, tasks, isZoomed) {
  const zone = card.parentElement;
  if (!zone?.classList.contains(TASK_ZONE_CLASS) || hasTaskListVirtualizer(zone)) {return false;}
  const neighbor = Array.from(zone.children).find((row) => row.dataset.taskId === plan.neighborId);
  if (!neighbor) {return false;}
  const leading = getTaskBranchRows(moveUp ? neighbor : card, tasks, isZoomed);
  const trailing = getTaskBranchRows(moveUp ? card : neighbor, tasks, isZoomed);
  if (!trailing.length || leading[leading.length - 1]?.nextElementSibling !== trailing[0]) {return false;}
  exchangeTaskBranches(leading, trailing, zone, card);
  return true;
}
