import { TASK_KEYBOARD_REORDER_ANIMATION_MS, TASK_ZONE_CLASS } from "../constants.js";
import { areAnimationsEnabled } from "../theme.js";
import { getTaskAndDescendants } from "../utils.js";
import { getFutureTaskSeparatorIndex } from "./task-cards-render.js";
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
  restoreMovedRowFocus(focused, movedRows);
  selectedCard.scrollIntoView({ block: "nearest" });
  animateRowMoves(positions, zone);
}

function restoreMovedRowFocus(focused, rows) {
  if (focused !== document.activeElement && rows.some((row) => row.contains(focused))) {
    focused.focus({ preventScroll: true });
  }
}

export function getAdjacentSubsectionZone(card, moveUp) {
  const current = card.parentElement?.closest?.("[data-subsection-card]");
  const adjacent = moveUp ? current?.previousElementSibling : current?.nextElementSibling;
  if (!adjacent?.dataset?.subsectionCard || adjacent.dataset.sectionId !== current.dataset.sectionId) {return null;}
  const body = adjacent.querySelector(":scope > [data-subsection-body]");
  if (!body || body.style.display === "none") {return null;}
  return body.querySelector(`:scope > [data-test-skedpal="subsection-task-zone-wrap"] > .${TASK_ZONE_CLASS}`);
}

export function moveRenderedTaskBranchToSubsection(card, zone, moveUp, tasks) {
  const source = card.parentElement;
  if (!source?.classList.contains(TASK_ZONE_CLASS) || hasTaskListVirtualizer(source) || hasTaskListVirtualizer(zone)) {return false;}
  const rows = getTaskBranchRows(card, tasks, false);
  if (!rows.length) {return false;}
  const targetTasks = tasks.filter((task) => !task.completed && task.section === card.dataset.sectionId &&
    task.subsection === zone.dataset.dropSubsection);
  const branch = getTaskAndDescendants(card.dataset.taskId, tasks).filter((task) => !task.completed);
  if (getFutureTaskSeparatorIndex([...targetTasks, ...branch]) > 0) {return false;}
  const reference = moveUp ? Array.from(zone.children).find((row) => !row.dataset.taskId) : zone.firstElementChild;
  const focused = document.activeElement;
  const positions = measureRowPositions(rows, zone);
  for (const row of rows) {
    cancelRowAnimation(row);
    row.dataset.subsectionId = zone.dataset.dropSubsection;
    zone.insertBefore(row, reference ?? null);
  }
  restoreMovedRowFocus(focused, rows);
  card.scrollIntoView({ block: "nearest" });
  animateRowMoves(positions, zone);
  return true;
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
