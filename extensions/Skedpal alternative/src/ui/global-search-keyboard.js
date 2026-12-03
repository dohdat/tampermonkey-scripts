import { isModalSuspended } from "./modal-stack.js";

function isNodeWithin(parent, node) {
  if (!parent || !node) {return false;}
  if (typeof parent.contains === "function") {return parent.contains(node);}
  let current = node;
  while (current) {
    if (current === parent) {return true;}
    current = current.parentElement || current.parentNode || null;
  }
  return false;
}

export function shouldHandleGlobalSearchModalKeydown(event, modal) {
  if (isModalSuspended(modal)) {return false;}
  const target = event?.target || null;
  if (!target || target === document || target === document.body || target === globalThis.window) {
    return true;
  }
  return isNodeWithin(modal, target);
}
