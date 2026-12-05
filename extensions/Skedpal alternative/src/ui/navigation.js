import { syncActiveSettingsPanel } from "./settings-section-nav.js";
import {
  MOUSE_BUTTON_BACK,
  MOUSE_BUTTON_FORWARD,
  domRefs,
  homeIconSvg
} from "./constants.js";
import { state } from "./state/page-state.js";
import { saveSettings } from "../data/db.js";
import { renderReportIfVisible } from "./report.js";
import { syncFavoriteShortcutActiveState } from "./sections-favorites.js";
import {
  parseViewFromUrl,
  parseZoomFromUrl,
  updateUrlWithView,
  updateUrlWithZoom
} from "./utils.js";
import { renderTasks } from "./tasks/tasks-render.js";
import { clearTaskSelection } from "./tasks/task-selection-utils.js";
import { getSectionName, getSubsectionsFor } from "./sections-data.js";
import { closeNotificationCenter, isTypingTarget, openNotificationCenter } from "./notifications.js";
import {
  cleanupCalendarView,
  focusCalendarNow,
  initCalendarView,
  syncCalendarViewRuntime
} from "./calendar.js";
import { focusCalendarNowAfterRender, prepareScrollForViewSwitch, restoreCalendarViewportScroll } from "./navigation-calendar-scroll.js";
import { getActiveCalendarViewMode, updateCalendarTitle, updateViewToggle } from "./calendar-view-ui.js";
import { syncTaskFloatingPanelContainer } from "./tasks/task-floating-panel.js";
import { buildTaskViewRenderSignature, markTasksViewNeedsRender, serializeZoomFilter } from "./tasks/task-view-signature.js";
import { guardPageOverflowDuringViewSwitch } from "./view-switch-overflow.js";
import {
  dismissCalendarEventModalForNavigation,
  getActiveViewId,
  navigateBrowserHistoryFromCalendar,
  pushNavigation,
  resolveCalendarAnchorDate,
  resolveCalendarEntryAnimation,
  resolveZoomHistoryMode,
  shouldDockCalendarSidebarToggle,
  shouldHideCalendarDuringViewSwitch,
  shouldResetCalendarRuntimeForLayoutChange,
  shouldReplayViewAnimation
} from "./navigation-helpers.js";
import {
  prepareViewRetention, syncCalendarViewModeForTarget
} from "./navigation-view-retention.js";
import { placeSplitToggleBeforeReschedule, syncSplitToggleButton, syncTasksCalendarLayout } from "./navigation-split-toggle.js";
export { focusCalendarNowAfterRender } from "./navigation-calendar-scroll.js";
export { pushNavigation } from "./navigation-helpers.js";
function getViews() { return domRefs.views || []; }
function getNavButtons() { return domRefs.navButtons || []; }
function getAllowedViewIds(views, navButtons) {
  return [
    ...new Set([
      ...navButtons.map((btn) => btn.dataset.view).filter(Boolean),
      ...views.map((view) => view.id).filter(Boolean)
    ])
  ];
}
function syncNotificationCenterForView(viewId) {
  if (viewId === "notifications") {
    openNotificationCenter({
      tab: state.notificationCenterTab || "notifications",
      deferContent: true
    });
    return;
  }
  if (state.notificationCenterOpen) {
    closeNotificationCenter();
  }
}

function setSplitFlag(node, isSplit) {
  if (!node) {return;}
  node.dataset.split = isSplit ? "true" : "false";
}
function setViewFlag(node, viewId) {
  if (!node) {return;}
  node.dataset.view = viewId || "";
}
function setHidden(node, hidden) {
  if (!node) {return;}
  node.classList.toggle("hidden", Boolean(hidden));
}

function relocateToolbarButton(button, dockSlot, fallbackParent, shouldDock) {
  if (!button) {return;}
  if (shouldDock && dockSlot) {
    if (button.parentElement !== dockSlot) {
      dockSlot.appendChild(button);
    }
    return;
  }
  if (fallbackParent && button.parentElement !== fallbackParent) {
    fallbackParent.appendChild(button);
  }
}

function relocateCalendarToolbarButtons(resolvedTarget, showCalendarSplit) {
  const {
    sidebarToggleBtn,
    appHeaderSidebarToggleSlot,
    calendarSidebarToggleSlot,
    tasksCalendarToggleBtn,
    floatingActions,
    floatingRescheduleBtn,
    calendarRescheduleSlot
  } = domRefs;
  relocateToolbarButton(
    sidebarToggleBtn,
    calendarSidebarToggleSlot,
    appHeaderSidebarToggleSlot,
    shouldDockCalendarSidebarToggle(resolvedTarget)
  );
  relocateToolbarButton(
    floatingRescheduleBtn,
    calendarRescheduleSlot,
    floatingActions,
    resolvedTarget === "calendar" && !showCalendarSplit
  );
  relocateToolbarButton(tasksCalendarToggleBtn, null, floatingActions, false);
  placeSplitToggleBeforeReschedule(tasksCalendarToggleBtn, floatingRescheduleBtn, floatingActions);
}

function shouldShowCalendarSplit(resolvedTarget) {
  return resolvedTarget === "tasks" && state.tasksCalendarSplit;
}

function applyViewVisibility(views, resolvedTarget, showCalendarSplit) {
  views.forEach((view) => {
    const active = view.id === resolvedTarget || (showCalendarSplit && view.id === "calendar");
    view.classList.toggle("hidden", !active);
  });
  syncTasksCalendarLayout(domRefs.tasksCalendarSplitWrap, resolvedTarget, showCalendarSplit);
}

function buildViewVisibilityMap(views) {
  return views.reduce((map, view) => {
    if (!view?.id) {return map;}
    map.set(view.id, !view.classList.contains("hidden"));
    return map;
  }, new Map());
}

function replayViewAnimation(view) {
  if (!view || view.classList.contains("hidden") || !view.style) {return;}
  view.style.animation = "none";
  void view.offsetWidth;
  view.style.animation = "";
}

function applyCalendarEntryAnimation(view, animation) {
  if (!view?.dataset) {return;}
  if (animation) {
    view.dataset.viewAnimation = animation;
  } else {
    delete view.dataset.viewAnimation;
  }
}

function updateNavButtonState(navButtons, resolvedTarget) {
  navButtons.forEach((btn) => {
    const active = btn.dataset.view === resolvedTarget;
    btn.classList.toggle("is-active", active);
    btn.setAttribute("aria-current", active ? "page" : "false");
  });
}

function updateSplitControls(resolvedTarget, showCalendarSplit) {
  const {
    tasksCalendarSplitWrap,
    tasksCalendarToggleBtn,
    appHeader,
    appMainContent,
    calendarViewDayOnly,
    floatingActions,
    navBreadcrumb
  } = domRefs;
  setSplitFlag(tasksCalendarSplitWrap, showCalendarSplit);
  setHidden(tasksCalendarToggleBtn, resolvedTarget !== "tasks");
  setSplitFlag(appHeader, showCalendarSplit);
  setSplitFlag(appMainContent, showCalendarSplit);
  setHidden(calendarViewDayOnly, !(resolvedTarget === "calendar" && !showCalendarSplit));
  setSplitFlag(floatingActions, showCalendarSplit);
  setViewFlag(floatingActions, resolvedTarget);
  setHidden(floatingActions, resolvedTarget === "calendar" && !showCalendarSplit);
  setHidden(navBreadcrumb, resolvedTarget === "calendar");
  relocateCalendarToolbarButtons(resolvedTarget, showCalendarSplit);
  syncTaskFloatingPanelContainer();
}

function updateSplitToggleLabel() {
  syncSplitToggleButton(domRefs.tasksCalendarToggleBtn, state.tasksCalendarSplit);
}

function syncTaskListForView(resolvedTarget) {
  if (resolvedTarget !== "tasks") {return;}
  if (!state.tasksViewNeedsRender || !domRefs.taskList) {return;}
  const nextSignature = buildTaskViewRenderSignature(state.tasksCache, state.tasksTimeMapsCache);
  const hasRenderedTaskDom = domRefs.taskList.childElementCount > 0;
  if (hasRenderedTaskDom && nextSignature === state.tasksViewRenderSignature) {
    state.tasksViewPendingSignature = nextSignature;
    state.tasksViewNeedsRender = false;
    return;
  }
  renderTasks(state.tasksCache, state.tasksTimeMapsCache);
  renderBreadcrumb();
}

function applyCalendarView(resolvedTarget, showCalendarSplit, calendarAnchorDate, focusCalendar, currentView) {
  if (!showCalendarSplit && resolvedTarget !== "calendar") {return;}
  if (calendarAnchorDate !== null) {
    state.calendarAnchorDate = new Date(calendarAnchorDate);
  }
  const viewMode = getActiveCalendarViewMode(showCalendarSplit);
  updateViewToggle(viewMode);
  updateCalendarTitle(viewMode);
  const reuseSplitFrame = showCalendarSplit && currentView !== "calendar" && currentView !== "tasks";
  const renderPromise = initCalendarView(viewMode, { reuseSplitFrame });
  if (focusCalendar) {
    focusCalendarNowAfterRender(renderPromise, { focusFn: focusCalendarNow });
  }
}

function shouldFocusSplitCalendarOnEntry(currentView, resolvedTarget, showCalendarSplit) {
  return Boolean(
    showCalendarSplit &&
    resolvedTarget === "tasks" &&
    currentView &&
    currentView !== "tasks"
  );
}

function shouldFocusCalendarOnEntry(focusCalendar, currentView, resolvedTarget, showCalendarSplit) {
  return focusCalendar || shouldFocusSplitCalendarOnEntry(currentView, resolvedTarget, showCalendarSplit);
}

function setActiveViewShell(resolvedTarget) {
  if (domRefs.appShell) {domRefs.appShell.dataset.activeView = resolvedTarget;}
}

function maybeClearZoomFilterForView(resolvedTarget) {
  if (resolvedTarget !== "tasks" && state.zoomFilter) {
    state.zoomFilter = null;
    markTasksViewNeedsRender();
    syncFavoriteShortcutActiveState();
    renderBreadcrumb();
  }
}

function maybeUpdateViewUrl(updateUrl, currentView, resolvedTarget, historyMode) {
  if (updateUrl && currentView !== resolvedTarget) {
    updateUrlWithView(resolvedTarget, { replace: historyMode === "replace" });
  }
}

export function switchView(target, options = {}) {
  const {
    calendarAnchorDate = null,
    focusCalendar = true,
    updateUrl = true,
    historyMode = "push"
  } = options;
  const navButtons = getNavButtons();
  dismissCalendarEventModalForNavigation();
  const views = getViews();
  const allowedViews = getAllowedViewIds(views, navButtons);
  const resolvedTarget = allowedViews.includes(target) ? target : "tasks";
  const currentView = getActiveViewId(views);
  const isCalendarSplit = shouldShowCalendarSplit(resolvedTarget);
  const retention = prepareViewRetention(currentView, resolvedTarget, isCalendarSplit, {
    calendarAnchorDate, calendarViewMode: options.calendarViewMode, updateUrl, focusCalendar,
    resetCalendarToNow: options.resetCalendarToNow
  });
  const previousSplit = retention.currentSplit;
  guardPageOverflowDuringViewSwitch(currentView, resolvedTarget);
  prepareScrollForViewSwitch(currentView, resolvedTarget, { updateUrl, historyMode });
  setActiveViewShell(resolvedTarget);
  renderReportIfVisible(state.tasksCache);
  const previousVisibility = buildViewVisibilityMap(views);
  const calendarView = views.find((view) => view.id === "calendar") || null;
  const calendarEntryAnimation = resolveCalendarEntryAnimation(currentView, resolvedTarget, Boolean(state.zoomFilter));
  const nextCalendarAnchor = resolveCalendarAnchorDate(
    retention.anchorDate,
    resolvedTarget,
    isCalendarSplit,
    currentView
  );
  maybeClearZoomFilterForView(resolvedTarget);
  syncCalendarViewModeForTarget(resolvedTarget, isCalendarSplit, retention.calendarMode, currentView);
  if (currentView !== resolvedTarget) {
    applyCalendarEntryAnimation(calendarView, calendarEntryAnimation);
  }
  if (
    shouldHideCalendarDuringViewSwitch(
      currentView,
      resolvedTarget,
      isCalendarSplit,
      previousVisibility.get("calendar"),
      previousSplit
    )
  ) {
    setHidden(calendarView, true);
  }
  updateSplitControls(resolvedTarget, isCalendarSplit);
  updateSplitToggleLabel();
  if (resolvedTarget !== "calendar") {renderBreadcrumb();}
  if (shouldResetCalendarRuntimeForLayoutChange(
    currentView, resolvedTarget, previousSplit, isCalendarSplit, previousVisibility.get("calendar")
  )) {
    cleanupCalendarView();
  }
  maybeUpdateViewUrl(updateUrl, currentView, resolvedTarget, historyMode);
  const shouldFocusCalendar = shouldFocusCalendarOnEntry(focusCalendar, currentView, resolvedTarget, isCalendarSplit);
  applyCalendarView(resolvedTarget, isCalendarSplit, nextCalendarAnchor, retention.shouldFocusCalendar(shouldFocusCalendar), currentView);
  applyViewVisibility(views, resolvedTarget, isCalendarSplit);
  syncActiveSettingsPanel();
  syncTaskListForView(resolvedTarget);
  retention.restore();
  const targetView = views.find((view) => view.id === resolvedTarget) || null;
  if (
    shouldReplayViewAnimation(
      currentView,
      resolvedTarget,
      previousVisibility.get(resolvedTarget),
      targetView && !targetView.classList.contains("hidden")
    )
  ) {
    replayViewAnimation(targetView);
  }
  updateNavButtonState(navButtons, resolvedTarget);
  syncNotificationCenterForView(resolvedTarget);
  syncCalendarViewRuntime({ closeTransientControls: true });
}

export function getZoomLabel() {
  if (!state.zoomFilter) {return "";}
  if (state.zoomFilter.type === "section") {
    const name = state.zoomFilter.sectionId ? getSectionName(state.zoomFilter.sectionId) : "No section";
    return `section "${name || "Untitled section"}"`;
  }
  if (state.zoomFilter.type === "subsection") {
    const subName = getSubsectionsFor(state.zoomFilter.sectionId).find(
      (s) => s.id === state.zoomFilter.subsectionId
    )?.name;
    return `subsection "${subName || "Untitled subsection"}"`;
  }
  if (state.zoomFilter.type === "task") {
    const task = state.tasksCache.find((t) => t.id === state.zoomFilter.taskId);
    return task ? `task "${task.title}"` : "task";
  }
  return "";
}

export function setZoomFilter(filter, options = {}) {
  const { record = true, updateUrl = true, historyMode = "push", deferRender = false } = options;
  if (getActiveViewId(getViews()) !== "tasks") {
    switchView("tasks", { focusCalendar: false, updateUrl, historyMode });
  }
  clearTaskSelection();
  maybeExpandZoomedTask(filter);
  state.zoomFilter = filter;
  syncFavoriteShortcutActiveState();
  if (updateUrl) {updateUrlWithZoom(filter, { replace: historyMode === "replace" });}
  const renderZoom = () => {
    if (getActiveViewId(getViews()) !== "tasks") {return;}
    renderTasks(state.tasksCache, state.tasksTimeMapsCache); renderBreadcrumb(); if (record) {pushNavigation(filter);}
  };
  if (deferRender && typeof requestAnimationFrame === "function") {requestAnimationFrame(renderZoom); return;}
  renderZoom();
}

function hasCurrentTaskZoom(filter) {
  return filter?.type === "task" && !state.collapsedTasks.has(filter.taskId) &&
    serializeZoomFilter(filter) === serializeZoomFilter(state.zoomFilter) &&
    domRefs.taskList?.childElementCount > 0 && !state.tasksViewNeedsRender &&
    state.tasksViewRenderSignature === buildTaskViewRenderSignature();
}

export function navigateToZoomFilter(filter, options = {}) {
  const { record = true, updateUrl = true, historyMode = "push" } = options;
  dismissCalendarEventModalForNavigation();
  const currentView = getActiveViewId(getViews());
  const zoomHistoryMode = resolveZoomHistoryMode(currentView, updateUrl, historyMode);
  if (currentView !== "tasks") {
    clearTaskSelection();
    maybeExpandZoomedTask(filter);
    state.zoomFilter = filter;
    syncFavoriteShortcutActiveState();
    markTasksViewNeedsRender();
    switchView("tasks", { focusCalendar: false, updateUrl, historyMode });
    if (updateUrl) {
      const fromCalendar = currentView === "calendar" && historyMode === "push";
      updateUrlWithZoom(filter, {
        replace: zoomHistoryMode === "replace",
        historyState: fromCalendar ? { zoomOriginView: currentView } : undefined
      });
    }
    renderBreadcrumb(); if (record) {pushNavigation(filter);}
    return;
  }
  if (hasCurrentTaskZoom(filter)) {clearTaskSelection(); return;}
  const { deferRender = Boolean(state.zoomFilter) } = options;
  setZoomFilter(filter, { record, updateUrl, historyMode: zoomHistoryMode, deferRender });
}

function maybeExpandZoomedTask(filter) {
  if (filter?.type !== "task") {return;}
  const taskId = filter.taskId || "";
  if (!taskId || !state.collapsedTasks.has(taskId)) {return;}
  state.collapsedTasks.delete(taskId);
  state.settingsCache = {
    ...state.settingsCache,
    collapsedTasks: Array.from(state.collapsedTasks)
  };
  const promise = saveSettings(state.settingsCache);
  state.pendingSettingsSave = promise;
  promise.finally(() => {
    if (state.pendingSettingsSave === promise) {
      state.pendingSettingsSave = null;
    }
  });
}

export function clearZoomFilter(options = {}) {
  const { record = true, updateUrl = true, historyMode = "push" } = options;
  state.zoomFilter = null;
  syncFavoriteShortcutActiveState();
  if (updateUrl) {updateUrlWithZoom(null, { replace: historyMode === "replace" });}
  renderTasks(state.tasksCache, state.tasksTimeMapsCache);
  renderBreadcrumb();
  if (record) {pushNavigation(null);}
}

export function goHome() {
  if (getActiveViewId(getViews()) === "tasks") {clearZoomFilter();}
  else {pushNavigation(null);}
  switchView("tasks");
}

export function applyNavEntry(entry) {
  if (!entry) {
    clearZoomFilter({ record: false, historyMode: "replace" });
    return;
  }
  setZoomFilter(entry, { record: false, historyMode: "replace" });
}

export function goBackInNavigation() {
  if (state.navIndex <= 0) {return false;}
  state.navIndex -= 1;
  applyNavEntry(state.navStack[state.navIndex]);
  return true;
}

export function goForwardInNavigation() {
  if (state.navIndex < 0 || state.navIndex >= state.navStack.length - 1) {return false;}
  state.navIndex += 1;
  applyNavEntry(state.navStack[state.navIndex]);
  return true;
}

export function zoomOutOneLevel() {
  if (!state.zoomFilter) {return;}
  if (state.zoomFilter.type === "task") {
    if (state.zoomFilter.subsectionId) {
      setZoomFilter(
        {
          type: "subsection",
          sectionId: state.zoomFilter.sectionId || "",
          subsectionId: state.zoomFilter.subsectionId
        },
        { record: true }
      );
      return;
    }
    if (state.zoomFilter.sectionId !== undefined) {
      setZoomFilter({ type: "section", sectionId: state.zoomFilter.sectionId || "" }, { record: true });
      return;
    }
    clearZoomFilter();
    return;
  }
  if (state.zoomFilter.type === "subsection") {
    setZoomFilter({ type: "section", sectionId: state.zoomFilter.sectionId || "" }, { record: true });
    return;
  }
  if (state.zoomFilter.type === "section") {
    clearZoomFilter();
  }
}

function buildBreadcrumbCrumbs() {
  const crumbs = [];
  const addSectionCrumb = (sectionId) => {
    if (sectionId === undefined || sectionId === null) {return;}
    const label = sectionId ? getSectionName(sectionId) || "Untitled section" : "No section";
    crumbs.push({
      label,
      onClick: () => setZoomFilter({ type: "section", sectionId: sectionId || "" })
    });
  };
  const addSubsectionCrumb = (sectionId, subsectionId) => {
    if (!subsectionId) {return;}
    const name =
      getSubsectionsFor(sectionId).find((s) => s.id === subsectionId)?.name || "Untitled subsection";
    crumbs.push({
      label: name,
      onClick: () =>
        setZoomFilter({
          type: "subsection",
          sectionId: sectionId || "",
          subsectionId
        })
    });
  };
  const addTaskCrumb = (taskId, sectionId, subsectionId) => {
    if (!taskId) {return;}
    const task = state.tasksCache.find((t) => t.id === taskId);
    if (!task) {return;}
    crumbs.push({
      label: task.title || "Task",
      onClick: () =>
        setZoomFilter({
          type: "task",
          taskId,
          sectionId: sectionId || "",
          subsectionId: subsectionId || ""
        })
    });
  };

  crumbs.push({
    label: "Home",
    icon: homeIconSvg,
    onClick: () => goHome()
  });

  if (state.zoomFilter) {
    if (state.zoomFilter.type === "section") {
      addSectionCrumb(state.zoomFilter.sectionId);
    } else if (state.zoomFilter.type === "subsection") {
      addSectionCrumb(state.zoomFilter.sectionId);
      addSubsectionCrumb(state.zoomFilter.sectionId, state.zoomFilter.subsectionId);
    } else if (state.zoomFilter.type === "task") {
      addSectionCrumb(state.zoomFilter.sectionId);
      addSubsectionCrumb(state.zoomFilter.sectionId, state.zoomFilter.subsectionId);
      addTaskCrumb(
        state.zoomFilter.taskId,
        state.zoomFilter.sectionId,
        state.zoomFilter.subsectionId
      );
    }
  }
  return crumbs;
}

export function renderBreadcrumb() {
  const navBreadcrumb = domRefs.navBreadcrumb;
  if (!navBreadcrumb) {return;}
  navBreadcrumb.innerHTML = "";
  const crumbs = buildBreadcrumbCrumbs();
  navBreadcrumb.__crumbs = crumbs;
  const wrapper = document.createElement("div");
  wrapper.className = "flex items-center gap-2 text-xs text-slate-300";
  crumbs.forEach((crumb, idx) => {
    if (idx > 0) {
      const sep = document.createElement("span");
      sep.className = "text-slate-500";
      sep.textContent = ">";
      wrapper.appendChild(sep);
    }
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className =
      "flex items-center gap-1 rounded px-1 py-0.5 transition-colors hover:text-lime-300";
    btn.innerHTML = crumb.icon ? `${crumb.icon}<span>${crumb.label}</span>` : crumb.label;
    btn.dataset.crumbIndex = String(idx);
    btn.setAttribute("data-test-skedpal", "breadcrumb-link");
    btn.addEventListener("click", handleBreadcrumbClick);
    wrapper.appendChild(btn);
  });
  navBreadcrumb.appendChild(wrapper);
}

function handleBreadcrumbClick(event) {
  event.preventDefault();
  const btn = event.currentTarget;
  const navBreadcrumb = domRefs.navBreadcrumb;
  const index = Number(btn?.dataset?.crumbIndex);
  const crumb = navBreadcrumb?.__crumbs?.[index];
  crumb?.onClick?.();
}

export function applyNavigationFromUrl() {
  const view = parseViewFromUrl("tasks");
  const calendarViewport = view === "calendar" ? history.state?.calendarViewport : null;
  switchView(view, {
    calendarAnchorDate: calendarViewport?.anchorDate,
    calendarViewMode: calendarViewport?.viewMode,
    focusCalendar: view === "calendar" && !calendarViewport,
    updateUrl: false,
    historyMode: "replace"
  });
  restoreCalendarViewportScroll(calendarViewport, getViews());
  if (view === "tasks") {
    const zoom = parseZoomFromUrl();
    if (zoom) {
      setZoomFilter(zoom, { record: false, updateUrl: false, historyMode: "replace" });
    } else {
      clearZoomFilter({ record: false, updateUrl: false, historyMode: "replace" });
    }
  } else if (state.zoomFilter) {
    clearZoomFilter({ record: false, updateUrl: false, historyMode: "replace" });
  }
}

function handleHistoryTraversal(event, isBack) {
  if (isTypingTarget(event.target)) {return;}
  const moved = navigateBrowserHistoryFromCalendar(getViews(), isBack) ||
    (isBack ? goBackInNavigation() : goForwardInNavigation());
  if (moved) {event.preventDefault();}
}

export function handleNavigationShortcuts(event) {
  const isBack = event.key === "BrowserBack";
  if (isBack || event.key === "BrowserForward") {handleHistoryTraversal(event, isBack);}
}

export function handleNavigationMouseButtons(event) {
  const isBack = event.button === MOUSE_BUTTON_BACK;
  if (isBack || event.button === MOUSE_BUTTON_FORWARD) {handleHistoryTraversal(event, isBack);}
}

export function initViewFromUrl(parseViewFromUrl) {
  const initialView = parseViewFromUrl("tasks");
  switchView(initialView, { historyMode: "replace" });
}

