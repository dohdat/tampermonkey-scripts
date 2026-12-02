import {
  INDEX_NOT_FOUND,
  NINETY,
  TWO,
  TWO_THOUSAND_FIVE_HUNDRED,
  domRefs
} from "./constants.js";
import { renderDayRows } from "./time-maps.js";
import { initSettings } from "./settings.js";
import { loadTaskTemplates } from "./task-templates.js";
import {
  initTasksUpdatedListener,
  loadTasks,
  updateScheduleSummary,
  openNewTaskWithDefaults
} from "./tasks/tasks-actions.js";
import {
  initViewFromUrl,
  pushNavigation
} from "./navigation.js";
import {
  parseNewTaskFromUrl,
  parseZoomFromUrl,
  parseViewFromUrl
} from "./utils.js";
import { state } from "./state/page-state.js";
import { initCalendarView, renderCalendar } from "./calendar.js";
import { getCalendarRange } from "./calendar-utils.js";
import { refreshExternalEvents } from "./calendar-external.js";
import { applyTheme } from "./theme.js";
import { registerEventListeners } from "./page-listeners.js";
import { pinCurrentExtensionTabFromUrl } from "./tab-pin.js";
import { initSidebarVersion } from "./app-version.js";
import { initDialogCloseButtons, initFieldHelpButtons } from "./icon-button.js";
import { syncTaskCustomSelects } from "./tasks/task-custom-select.js";

let newTaskIntentHandled = false;

async function hydrate() {
  renderDayRows(domRefs.timeMapDayRows);
  await initSettings();
  initTasksUpdatedListener();
  syncTaskCustomSelects();
  const initialZoom = parseZoomFromUrl();
  if (initialZoom) {
    state.zoomFilter = initialZoom;
  }
  await loadTasks({ reloadTimeMaps: true, renderTimeMapList: true });
  await loadTaskTemplates();
  handleNewTaskIntentFromUrl();
  const isCalendarView = domRefs.appShell?.dataset?.activeView === "calendar";
  const isCalendarSplit = domRefs.tasksCalendarSplitWrap?.dataset?.split === "true";
  const viewMode = state.calendarViewMode || "day";
  const range = getCalendarRange(state.calendarAnchorDate, viewMode);
  const refreshPromise = refreshExternalEvents(range, viewMode, {
    calendarUi: true,
    allowStateUpdate: isCalendarView || isCalendarSplit
  }).catch((error) => {
    console.warn("Failed to refresh external calendar events on load.", error);
  });
  if (isCalendarView || isCalendarSplit) {
    await renderCalendar();
    refreshPromise.then((updated) => {
      if (updated) {
        renderCalendar();
      }
    });
  }
  if (initialZoom) {
    pushNavigation(initialZoom);
  } else {
    pushNavigation(null);
  }
  await updateScheduleSummary();
}

function clearNewTaskParams() {
  const url = new URL(window.location.href);
  url.searchParams.delete("newTask");
  url.searchParams.delete("title");
  url.searchParams.delete("url");
  history.replaceState({}, "", url.toString());
}

function handleNewTaskIntentFromUrl() {
  if (newTaskIntentHandled) {return false;}
  const payload = parseNewTaskFromUrl();
  if (!payload) {return false;}
  newTaskIntentHandled = true;
  openNewTaskWithDefaults({ ...payload, propertyLayout: true });
  clearNewTaskParams();
  finishPageBoot();
  return true;
}

function finishPageBoot() {
  document.body?.removeAttribute("data-skedpal-booting");
  if (document.body?.dataset) {
    document.body.dataset.skedpalBooted = "true";
  }
}

function markPageBooted() {
  let bootFinished = false;
  let timeoutId = 0;
  const completeBoot = () => {
    if (bootFinished) {return;}
    bootFinished = true;
    if (timeoutId && typeof window !== "undefined" && typeof window.clearTimeout === "function") {
      window.clearTimeout(timeoutId);
    }
    finishPageBoot();
  };
  if (typeof window !== "undefined" && typeof window.setTimeout === "function") {
    timeoutId = window.setTimeout(completeBoot, TWO_THOUSAND_FIVE_HUNDRED);
  }
  const scheduleFrame = typeof window !== "undefined" && typeof window.requestAnimationFrame === "function"
    ? window.requestAnimationFrame.bind(window)
    : null;
  if (!scheduleFrame) {
    completeBoot();
    return;
  }
  const waitForStableRender = (lastCount = INDEX_NOT_FOUND, stableFrames = 0, frames = 0) => {
    const taskCardCount = document.querySelectorAll("[data-test-skedpal='task-card']").length;
    const nextStableFrames = taskCardCount === lastCount ? stableFrames + 1 : 0;
    if ((document.readyState === "complete" && nextStableFrames >= TWO) || frames >= NINETY) {
      completeBoot();
      return;
    }
    scheduleFrame(() => waitForStableRender(taskCardCount, nextStableFrames, frames + 1));
  };
  scheduleFrame(() => waitForStableRender());
}

applyTheme(document.documentElement, document.documentElement.dataset.themeId);
initDialogCloseButtons();
initFieldHelpButtons();
initSidebarVersion();
pinCurrentExtensionTabFromUrl();
initViewFromUrl(parseViewFromUrl);
registerEventListeners();
initCalendarView();
export const pageReady = hydrate()
  .catch((error) => {
    console.error("Failed to hydrate SkedPal page.", error);
  })
  .finally(() => {
    handleNewTaskIntentFromUrl();
    markPageBooted();
  });
