import { CALENDAR_STARTUP_REQUEST_TIMEOUT_MS, domRefs } from "./constants.js";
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
import { renderCalendar } from "./calendar.js";
import { getCalendarRange } from "./calendar-utils.js";
import { refreshExternalEvents } from "./calendar-external.js";
import { applyTheme } from "./theme.js";
import { registerEventListeners } from "./page-listeners.js";
import { pinCurrentExtensionTabFromUrl } from "./tab-pin.js";
import { initSidebarVersion } from "./app-version.js";
import { initDialogCloseButtons, initFieldHelpButtons } from "./icon-button.js";
import { syncTaskCustomSelects } from "./tasks/task-custom-select.js";
import { mountVisibleTaskViewportRows } from "./tasks/task-viewport-rows.js";

let newTaskIntentHandled = false;

async function hydrate() {
  renderDayRows(domRefs.timeMapDayRows);
  const initialZoom = parseZoomFromUrl();
  if (initialZoom) {
    state.zoomFilter = initialZoom;
  }
  const settingsReady = initSettings().then(() => {
    initTasksUpdatedListener();
    syncTaskCustomSelects();
  });
  await Promise.all([
    loadTasks({ reloadTimeMaps: true, settingsReady }),
    loadTaskTemplates().catch((error) => {
      console.error("Failed to load task templates.", error);
    })
  ]);
  mountVisibleTaskViewportRows();
  pushNavigation(initialZoom);
}

function isCalendarVisible() {
  return domRefs.appShell?.dataset?.activeView === "calendar" ||
    domRefs.tasksCalendarSplitWrap?.dataset?.split === "true";
}

async function refreshStartupCalendar(requestTimeoutMs) {
  const visible = isCalendarVisible();
  const viewMode = state.calendarViewMode || "day";
  const range = getCalendarRange(state.calendarAnchorDate, viewMode);
  await refreshExternalEvents(range, viewMode, {
    calendarUi: true,
    allowStateUpdate: visible,
    requestTimeoutMs
  });
  if (visible && isCalendarVisible()) {
    await renderCalendar();
  }
}

async function prepareVisibleStartupCalendar() {
  if (!isCalendarVisible() || parseNewTaskFromUrl() || state.settingsCache.googleCalendarIds?.length === 0) {
    return false;
  }
  try {
    await refreshStartupCalendar(CALENDAR_STARTUP_REQUEST_TIMEOUT_MS);
  } catch (error) {
    console.warn("Failed to prepare the Calendar on load.", error);
  }
  return true;
}

function schedulePostStartupWork(calendarPrepared) {
  function queuePostStartupWork() {
    setTimeout(() => {
      const calendarRefresh = calendarPrepared ? undefined : refreshStartupCalendar();
      Promise.all([updateScheduleSummary(), calendarRefresh]).catch((error) => {
        console.warn("Failed to finish background page startup.", error);
      });
    });
  }

  if (document.visibilityState === "visible" && typeof requestAnimationFrame === "function") {
    requestAnimationFrame(queuePostStartupWork);
  } else {
    queuePostStartupWork();
  }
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
  return true;
}

function finishPageBoot() {
  domRefs.appShell?.removeAttribute("inert");
  domRefs.floatingActions?.removeAttribute("inert");
  document.body?.removeAttribute("data-skedpal-booting");
  if (document.body?.dataset) {
    document.body.dataset.skedpalBooted = "true";
  }
}

applyTheme(document.documentElement, document.documentElement.dataset.themeId);
initDialogCloseButtons();
initFieldHelpButtons();
initSidebarVersion();
pinCurrentExtensionTabFromUrl();
initViewFromUrl(parseViewFromUrl);
registerEventListeners();
export const pageReady = hydrate()
  .then(prepareVisibleStartupCalendar)
  .then(schedulePostStartupWork)
  .catch((error) => {
    console.error("Failed to hydrate SkedPal page.", error);
  })
  .finally(() => {
    finishPageBoot();
    handleNewTaskIntentFromUrl();
  });
