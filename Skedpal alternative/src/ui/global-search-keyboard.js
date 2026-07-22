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
  const target = event?.target || null;
  if (!target || target === document || target === document.body || target === globalThis.window) {
    return true;
  }
  return isNodeWithin(modal, target);
}

function consumeOverlayScroll(event) {
  if (event?.target !== event?.currentTarget) {return;}
  event?.preventDefault?.();
  event?.stopPropagation?.();
}

export function registerGlobalSearchScrollGuards(modal) {
  if (!modal?.addEventListener) {return () => {};}
  modal.addEventListener("wheel", consumeOverlayScroll, { passive: false });
  modal.addEventListener("touchmove", consumeOverlayScroll, { passive: false });
  return () => {
    modal.removeEventListener("wheel", consumeOverlayScroll);
    modal.removeEventListener("touchmove", consumeOverlayScroll);
  };
}
