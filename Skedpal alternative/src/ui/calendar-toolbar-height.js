import { CALENDAR_TOOLBAR_HEIGHT_PROPERTY } from "./constants.js";

export function setupCalendarToolbarHeight(toolbar, grid) {
  if (!toolbar || !grid) {return null;}

  function syncToolbarHeight() {
    const { height } = toolbar.getBoundingClientRect();
    if (height > 0) {
      grid.style.setProperty(CALENDAR_TOOLBAR_HEIGHT_PROPERTY, `${height}px`);
    }
  }

  syncToolbarHeight();
  const observer = typeof ResizeObserver === "function" ? new ResizeObserver(syncToolbarHeight) : null;
  observer?.observe(toolbar, { box: "border-box" });

  return () => {
    observer?.disconnect();
    grid.style.removeProperty(CALENDAR_TOOLBAR_HEIGHT_PROPERTY);
  };
}
