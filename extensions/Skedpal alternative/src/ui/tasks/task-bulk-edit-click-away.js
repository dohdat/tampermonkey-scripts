export function setupBulkEditClickAway({ getNodes, isActive, shouldKeepOpen, close }) {
  function handleBulkEditDocumentPointerDown(event) {
    if (!isActive?.()) {return;}
    const nodes = getNodes?.();
    const target = event?.target || null;
    if (nodes?.banner?.contains?.(target)) {return;}
    if (shouldKeepOpen?.(target, event)) {return;}
    close?.();
  }

  document.addEventListener("pointerdown", handleBulkEditDocumentPointerDown, true);
  return () => {
    document.removeEventListener("pointerdown", handleBulkEditDocumentPointerDown, true);
  };
}
