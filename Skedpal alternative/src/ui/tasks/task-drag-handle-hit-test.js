const TASK_CARD_SELECTOR = '[data-test-skedpal="task-card"]';
const TASK_COMPLETE_SELECTOR = '[data-complete-task], [data-test-skedpal="task-complete-btn"]';
const TASK_DRAG_HANDLE_SELECTOR = '[data-task-drag-handle], [data-test-skedpal="task-drag-handle"]';

function getTaskCard(node) {
  if (!node) {return null;}
  if (node?.getAttribute?.("data-test-skedpal") === "task-card") {return node;}
  return node.closest?.(TASK_CARD_SELECTOR) || null;
}

function getPointerNodes(originalEvent) {
  const nodes = [];
  const pointerX = Number(originalEvent?.clientX);
  const pointerY = Number(originalEvent?.clientY);
  const ownerDocument = globalThis.document;
  const elementsFromPoint = ownerDocument?.elementsFromPoint;
  if (
    Number.isFinite(pointerX) &&
    Number.isFinite(pointerY) &&
    typeof elementsFromPoint === "function"
  ) {
    elementsFromPoint.call(ownerDocument, pointerX, pointerY).forEach((node) => {
      if (node && !nodes.includes(node)) {
        nodes.push(node);
      }
    });
  }
  if (originalEvent?.target && !nodes.includes(originalEvent.target)) {
    nodes.push(originalEvent.target);
  }
  return nodes;
}

function isNodeInTaskCard(node, card) {
  if (!node || !card) {return false;}
  return node === card || getTaskCard(node) === card || Boolean(card.contains?.(node));
}

function getPointerPoint(originalEvent) {
  const x = Number(originalEvent?.clientX);
  const y = Number(originalEvent?.clientY);
  return Number.isFinite(x) && Number.isFinite(y) ? { x, y } : null;
}

function getNodeRectBox(node) {
  const rect = node?.getBoundingClientRect?.();
  const left = Number(rect?.left);
  const top = Number(rect?.top);
  const right = Number.isFinite(Number(rect?.right)) ? Number(rect.right) : left + Number(rect?.width);
  const bottom = Number.isFinite(Number(rect?.bottom)) ? Number(rect.bottom) : top + Number(rect?.height);
  return [left, top, right, bottom].every(Number.isFinite) ? { left, top, right, bottom } : null;
}

function isPointerInsideNodeRect(node, originalEvent) {
  const point = getPointerPoint(originalEvent);
  const box = getNodeRectBox(node);
  if (!point || !box) {return false;}
  return point.x >= box.left && point.x <= box.right && point.y >= box.top && point.y <= box.bottom;
}

export function isPointerOnTaskDragHandle(card, originalEvent) {
  return isPointerOnTaskControl(card, originalEvent, TASK_DRAG_HANDLE_SELECTOR);
}

export function isPointerOnTaskReorderControl(card, originalEvent) {
  return (
    isPointerOnTaskControl(card, originalEvent, TASK_DRAG_HANDLE_SELECTOR) ||
    isPointerOnTaskControl(card, originalEvent, TASK_COMPLETE_SELECTOR)
  );
}

function isPointerOnTaskControl(card, originalEvent, selector) {
  if (!card) {return false;}
  const pointerHitControl = getPointerNodes(originalEvent).some((node) => {
    const control = node?.closest?.(selector) || null;
    return control && isNodeInTaskCard(control, card);
  });
  if (pointerHitControl) {return true;}
  const control = card.querySelector?.(selector) || null;
  return isPointerInsideNodeRect(control, originalEvent);
}
