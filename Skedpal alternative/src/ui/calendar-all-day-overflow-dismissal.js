function closeOutsideAllDayOverflows(calendarGrid, target) {
  const openOverflows = calendarGrid?.querySelectorAll?.(".calendar-all-day-overflow[open]") || [];
  openOverflows.forEach((overflow) => {
    if (overflow === target || overflow.contains?.(target)) {return;}
    overflow.open = false;
  });
}

export function setupAllDayOverflowDismissal(calendarGrid, documentRef = globalThis.document) {
  if (!calendarGrid || !documentRef?.addEventListener) {return () => {};}

  function handleDocumentPointerDown(event) {
    closeOutsideAllDayOverflows(calendarGrid, event?.target);
  }

  documentRef.addEventListener("pointerdown", handleDocumentPointerDown, true);
  return () => {
    documentRef.removeEventListener?.("pointerdown", handleDocumentPointerDown, true);
  };
}
