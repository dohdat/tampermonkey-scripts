export function getSplitViewFocusOffsetPx(header, defaultOffsetPx, paddingPx) {
  if (header?.getBoundingClientRect) {
    const rect = header.getBoundingClientRect();
    if (Number.isFinite(rect?.height) && rect.height > 0) {
      return rect.height + paddingPx;
    }
  }
  return defaultOffsetPx;
}

export function scrollCalendarGridToIndicator(calendarGrid, indicator, offsetPx) {
  if (!calendarGrid || !indicator || !indicator.getBoundingClientRect) {return false;}
  const gridRect = calendarGrid.getBoundingClientRect?.();
  const indicatorRect = indicator.getBoundingClientRect?.();
  if (!gridRect || !indicatorRect) {return false;}
  const delta = indicatorRect.top - gridRect.top - offsetPx;
  if (!Number.isFinite(delta)) {return false;}
  const nextTop = Math.max(0, (calendarGrid.scrollTop || 0) + delta);
  calendarGrid.scrollTop = nextTop;
  return true;
}
