import { GOOGLE_CALENDAR_SETTING_ROW_SELECTOR, GOOGLE_CALENDAR_SYNC_MIN_DAYS, domRefs } from "./constants.js";
import { state } from "./state/page-state.js";
import { invalidateExternalEventsCache } from "./calendar-external.js";
import { saveCalendarListCache } from "./calendar-list-cache.js";
import { getSectionName, getSubsectionsFor } from "./sections-data.js";
import { normalizeHorizonDays } from "./utils.js";
import { refreshOpenTimeMapOptionUIs } from "./time-maps.js";
import { buildCalendarListHeader, buildCalendarAdvancedToggle, buildCalendarOptionSwitch, buildCalendarRemoveButton, setCalendarAdvancedExpanded } from "./settings-google-calendar-layout.js";
import { buildHiddenGoogleCalendarSettingsPatch, buildSkedpalSetupCalendarSettingsPatch, filterVisibleGoogleCalendars, formatLoadedCalendarStatus, formatSelectedCalendarStatus, getCalendarTaskSettingsById, resolveCalendarTaskDestination, resolveCalendarTaskSetting, resolveSkedpalSetupCalendarNeeds } from "./settings-google-calendar-task-settings.js";
import { buildCalendarSyncDaysField, buildCalendarSyncToggle, getMaxSyncDays, handleCalendarSyncDaysChange, handleCalendarSyncToggleChange as handleCalendarSyncSettingToggleChange, setCalendarSyncControlsEnabled } from "./settings-google-calendar-sync.js";
import { buildCalendarDefaultToggle, getDefaultCalendarId, handleCalendarDefaultToggleChange, updateDefaultCalendarToggles } from "./settings-google-calendar-default.js";
import { initCalendarEventReminderSetting, syncBackgroundCalendarEventReminders } from "./settings-google-calendar-reminders.js";
import { applyCalendarConnectButtonState, formatSignedInPrefix, requestCalendarConnect, syncInitialCalendarAuthStatus } from "./settings-google-calendar-auth.js";
import { refreshTaskCustomSelects, syncTaskCustomSelects } from "./tasks/task-custom-select.js";
const { googleCalendarConnectBtn, googleCalendarRefreshBtn, googleCalendarDisconnectBtn, googleCalendarStatus, googleCalendarList } = domRefs;
function getRuntime() { return globalThis.chrome?.runtime || null; } function setCalendarStatus(message) { if (googleCalendarStatus) {googleCalendarStatus.textContent = message;} }
function hasCalendarConnectionIndicators(ids = []) { return Boolean(ids.length || state.googleCalendarListCache?.length); }
function syncCalendarConnectButton(isConnected = false) { applyCalendarConnectButtonState(googleCalendarConnectBtn, isConnected); }
export function updateCalendarStatusFromSettings() {
  const ids = Array.isArray(state.settingsCache.googleCalendarIds) ? state.settingsCache.googleCalendarIds : [];
  syncCalendarConnectButton(hasCalendarConnectionIndicators(ids));
  setCalendarStatus(ids.length ? formatSelectedCalendarStatus(ids.length) : "Sign in to load your calendars.");
}
function createSectionOption(value, label, selected, testId) {
  const option = document.createElement("option");
  option.value = value; option.textContent = label; option.selected = Boolean(selected);
  option.setAttribute("data-test-skedpal", testId);
  return option;
}
function buildCalendarSectionSelect(calendarId, selectedSectionId = "") {
  const select = document.createElement("select");
  select.id = `google-calendar-task-section-${encodeURIComponent(calendarId)}`;
  select.className = "field-input";
  select.dataset.calendarTaskSection = "true";
  select.dataset.calendarId = calendarId || "";
  select.setAttribute("data-test-skedpal", "google-calendar-task-section-select");
  select.title = "Choose the default section for imported calendar tasks";
  select.setAttribute("aria-label", "Default section for imported calendar tasks");
  const sections = state.settingsCache.sections || [];
  sections.forEach((section) => {
    const label = getSectionName(section.id) || section.name || "Untitled section";
    const option = createSectionOption(
      section.id,
      label,
      section.id === selectedSectionId,
      "google-calendar-task-section-option"
    );
    select.appendChild(option);
  });
  return select;
}
function buildCalendarSubsectionSelect(calendarId, sectionId, selectedSubsectionId = "") {
  const select = document.createElement("select");
  select.id = `google-calendar-task-subsection-${encodeURIComponent(calendarId)}`;
  select.className = "field-input";
  select.dataset.calendarTaskSubsection = "true";
  select.dataset.calendarId = calendarId || "";
  select.setAttribute("data-test-skedpal", "google-calendar-task-subsection-select");
  select.title = "Choose the default subsection for imported calendar tasks";
  select.setAttribute("aria-label", "Default subsection for imported calendar tasks");
  updateCalendarSubsectionOptions(select, sectionId, selectedSubsectionId);
  return select;
}
function updateCalendarSubsectionOptions(select, sectionId, selectedSubsectionId = "") {
  if (!select) {return;}
  const safeSectionId = sectionId || "";
  const subsections = safeSectionId ? getSubsectionsFor(safeSectionId) : [];
  const subsectionsWithChildren = new Set(subsections.map((sub) => sub.parentId || "").filter(Boolean));
  select.innerHTML = "";
  select.appendChild(
    createSectionOption(
      "",
      "No subsection",
      !selectedSubsectionId,
      "google-calendar-task-subsection-option"
    )
  );
  const addOptions = (parentId = "", depth = 0) => {
    const siblings = subsections.filter((sub) => (sub.parentId || "") === (parentId || ""));
    siblings.forEach((sub) => {
      const option = document.createElement("option");
      option.value = sub.id;
      const prefix = depth > 0 ? `${"-- ".repeat(depth)}` : "";
      option.textContent = `${prefix}${sub.name}`;
      option.selected = sub.id === selectedSubsectionId;
      option.disabled = subsectionsWithChildren.has(sub.id);
      option.setAttribute("data-test-skedpal", "google-calendar-task-subsection-option");
      select.appendChild(option);
      addOptions(sub.id, depth + 1);
    });
  };
  if (safeSectionId) {addOptions();}
  if (!select.value) {select.value = "";}
}
function setCalendarTaskControlsEnabled(row, enabled) {
  if (!row) {return;}
  const selectsWrap = row.querySelector?.("[data-calendar-task-selects]");
  if (selectsWrap) {
    selectsWrap.classList.toggle("hidden", !enabled);
    selectsWrap.setAttribute("aria-hidden", enabled ? "false" : "true");
  }
  const controls = row.querySelectorAll("[data-calendar-task-section], [data-calendar-task-subsection]");
  controls.forEach((control) => {
    if (!control) {return;}
    control.disabled = !enabled;
    control.classList.toggle("opacity-60", !enabled);
  });
}
function buildCalendarCheckbox(entry, selectedIds) {
  const calendarName = entry?.summary || entry?.id || "calendar";
  const checkbox = document.createElement("input");
  checkbox.type = "checkbox";
  checkbox.className = "h-3.5 w-3.5 shrink-0 accent-lime-400";
  checkbox.value = entry.id || "";
  checkbox.dataset.calendarSelect = "true";
  checkbox.dataset.calendarId = entry.id || "";
  checkbox.checked = selectedIds.includes(entry.id);
  checkbox.setAttribute("data-test-skedpal", "google-calendar-checkbox");
  checkbox.title = `Select ${calendarName}`;
  checkbox.setAttribute("aria-label", `Select ${calendarName}`);
  return checkbox;
}
function buildCalendarColor(entry) {
  const color = document.createElement("span");
  color.className = "calendar-sync-color";
  color.setAttribute("data-test-skedpal", "google-calendar-color");
  if (entry.backgroundColor) {
    color.style.backgroundColor = entry.backgroundColor;
  }
  return color;
}
function buildCalendarMetaDetails(entry) {
  const details = document.createElement("div");
  details.className = "min-w-0";
  details.setAttribute("data-test-skedpal", "google-calendar-details");
  const name = document.createElement("span");
  name.className = "settings-list-name calendar-sync-name";
  name.textContent = entry.summary || entry.id || "Untitled calendar";
  name.setAttribute("data-test-skedpal", "google-calendar-name");
  name.title = name.textContent;
  details.appendChild(name); return details;
}
function buildCalendarTaskToggle(entry, calendarTaskSettings) {
  const calendarName = entry?.summary || entry?.id || "calendar";
  return buildCalendarOptionSwitch({
    testId: "google-calendar-task-toggle",
    calendarId: entry.id,
    datasetKey: "calendarTaskToggle",
    column: "tasks",
    label: `Treat events from ${calendarName} as tasks`,
    checked: Boolean(calendarTaskSettings.treatAsTasks)
  });
}

function buildCalendarTimeMapToggle(entry, calendarTaskSettings) {
  const calendarName = entry?.summary || entry?.id || "calendar";
  return buildCalendarOptionSwitch({
    testId: "google-calendar-timemap-toggle",
    calendarId: entry.id,
    datasetKey: "calendarTimemapToggle",
    column: "timemaps",
    label: `Show ${calendarName} in allowed timemaps`,
    checked: calendarTaskSettings.showInAllowedTimeMaps !== false
  });
}

function buildCalendarTaskSelectRow(entry, calendarTaskSettings) {
  const { sectionId, subsectionId } = resolveCalendarTaskDestination(state.settingsCache, calendarTaskSettings);
  const selectRow = document.createElement("div");
  selectRow.className = "calendar-sync-task-fields";
  selectRow.setAttribute("data-test-skedpal", "google-calendar-task-selects");
  selectRow.dataset.calendarTaskSelects = "true";
  const sectionField = document.createElement("label");
  sectionField.className = "calendar-sync-field";
  sectionField.setAttribute("data-test-skedpal", "google-calendar-task-section-field");
  const sectionLabel = document.createElement("span");
  sectionLabel.className = "calendar-sync-column-label";
  sectionLabel.textContent = "Default section";
  sectionLabel.setAttribute("data-test-skedpal", "google-calendar-task-section-label");
  const sectionSelect = buildCalendarSectionSelect(
    entry.id || "",
    sectionId
  );
  sectionField.appendChild(sectionLabel);
  sectionField.appendChild(sectionSelect);
  const subsectionField = document.createElement("label");
  subsectionField.className = "calendar-sync-field";
  subsectionField.setAttribute("data-test-skedpal", "google-calendar-task-subsection-field");
  const subsectionLabel = document.createElement("span");
  subsectionLabel.className = "calendar-sync-column-label";
  subsectionLabel.textContent = "Default subsection";
  subsectionLabel.setAttribute("data-test-skedpal", "google-calendar-task-subsection-label");
  const subsectionSelect = buildCalendarSubsectionSelect(
    entry.id || "",
    sectionId,
    subsectionId
  );
  subsectionField.appendChild(subsectionLabel);
  subsectionField.appendChild(subsectionSelect);
  selectRow.appendChild(sectionField);
  selectRow.appendChild(subsectionField);
  return selectRow;
}
function buildCalendarTaskOptions(entry, calendarTaskSettings) {
  const advanced = document.createElement("div");
  advanced.className = "calendar-sync-advanced hidden";
  advanced.setAttribute("data-test-skedpal", "google-calendar-advanced");
  advanced.setAttribute("aria-hidden", "true");
  const content = document.createElement("div");
  content.className = "calendar-sync-advanced-fields";
  content.setAttribute("data-test-skedpal", "google-calendar-advanced-content");
  content.appendChild(buildCalendarSyncDaysField(entry, calendarTaskSettings));
  content.appendChild(buildCalendarTaskSelectRow(entry, calendarTaskSettings));
  advanced.appendChild(content);
  return advanced;
}
function syncCalendarAdvancedState(row) {
  if (!row) {return;}
  const syncToggle = row.querySelector?.("input[data-calendar-sync-toggle]");
  const taskToggle = row.querySelector?.("input[data-calendar-task-toggle]");
  const enabled = Boolean(syncToggle?.checked || taskToggle?.checked);
  const expanded = enabled && row.dataset.calendarExpanded === "true";
  if (!enabled) {
    row.dataset.calendarExpanded = "false";
  }
  setCalendarAdvancedExpanded(row, expanded, enabled);
}
function buildCalendarRow(entry, selectedIds, calendarTaskSettings) {
  const row = document.createElement("div");
  row.className = "calendar-sync-row";
  row.setAttribute("data-test-skedpal", "google-calendar-row");
  row.dataset.calendarId = entry.id || "";
  row.dataset.calendarExpanded = "false";
  const header = document.createElement("div");
  header.className = "calendar-sync-columns calendar-sync-row-heading";
  header.setAttribute("data-test-skedpal", "google-calendar-row-header");
  const left = document.createElement("div");
  left.className = "calendar-sync-identity";
  left.setAttribute("data-test-skedpal", "google-calendar-row-left");
  left.appendChild(buildCalendarCheckbox(entry, selectedIds));
  left.appendChild(buildCalendarColor(entry));
  left.appendChild(buildCalendarMetaDetails(entry));
  const defaultToggle = buildCalendarDefaultToggle(entry, selectedIds, getDefaultCalendarId());
  header.appendChild(left);
  header.appendChild(defaultToggle);
  header.appendChild(buildCalendarSyncToggle(entry, calendarTaskSettings));
  header.appendChild(buildCalendarTaskToggle(entry, calendarTaskSettings));
  header.appendChild(buildCalendarTimeMapToggle(entry, calendarTaskSettings));
  const actions = document.createElement("div");
  actions.className = "calendar-sync-row-actions";
  actions.setAttribute("data-test-skedpal", "google-calendar-row-actions");
  actions.appendChild(buildCalendarAdvancedToggle());
  actions.appendChild(buildCalendarRemoveButton(entry.summary || entry.id || "calendar"));
  header.appendChild(actions);
  row.appendChild(header);
  row.appendChild(buildCalendarTaskOptions(entry, calendarTaskSettings));
  setCalendarTaskControlsEnabled(row, Boolean(calendarTaskSettings.treatAsTasks));
  setCalendarSyncControlsEnabled(row, Boolean(calendarTaskSettings.syncScheduledEvents));
  syncCalendarAdvancedState(row);
  return row;
}
function renderCalendarList(calendars, selectedIds) {
  if (!googleCalendarList) {return;}
  const visibleCalendars = filterVisibleGoogleCalendars(state.settingsCache, calendars);
  googleCalendarList.innerHTML = "";
  if (!visibleCalendars.length) {
    const empty = document.createElement("div");
    empty.className = "calendar-sync-empty";
    empty.textContent = "No calendars found.";
    empty.setAttribute("data-test-skedpal", "google-calendar-empty");
    googleCalendarList.appendChild(empty);
    refreshTaskCustomSelects(googleCalendarList);
    return;
  }
  googleCalendarList.appendChild(buildCalendarListHeader());
  const fragment = document.createDocumentFragment();
  visibleCalendars.forEach((entry) => {
    const calendarTaskSettings = resolveCalendarTaskSetting(state.settingsCache, entry.id || "", getMaxSyncDays());
    fragment.appendChild(buildCalendarRow(entry, selectedIds, calendarTaskSettings));
  });
  googleCalendarList.appendChild(fragment);
  refreshTaskCustomSelects(googleCalendarList);
  updateDefaultCalendarToggles(selectedIds, getDefaultCalendarId());
}
async function disconnectCalendar() {
  const runtime = getRuntime();
  if (!runtime?.sendMessage) {
    throw new Error("Chrome runtime unavailable");
  }
  const response = await new Promise((resolve, reject) => {
    runtime.sendMessage({ type: "calendar-disconnect" }, (resp) => {
      if (runtime.lastError) {
        reject(new Error(runtime.lastError.message));
      } else {
        resolve(resp);
      }
    });
  });
  if (!response?.ok) {
    throw new Error(response?.error || "Failed to disconnect");
  }
  return response.cleared;
}
function applyInitialCalendarStatus() {
  const initialSelectedIds = Array.isArray(state.settingsCache.googleCalendarIds)
    ? state.settingsCache.googleCalendarIds
    : [];
  syncCalendarConnectButton(hasCalendarConnectionIndicators(initialSelectedIds));
  if (googleCalendarStatus && initialSelectedIds.length) {setCalendarStatus(formatSelectedCalendarStatus(initialSelectedIds.length));}
}
function createCalendarTaskSettingsUpdater(persistSettingsSafely) {
  return (calendarId, updates) => {
    if (!calendarId) {return;}
    const current = resolveCalendarTaskSetting(
      state.settingsCache,
      calendarId,
      getMaxSyncDays()
    );
    const maxSyncDays = getMaxSyncDays();
    const next = {
      ...current,
      ...updates,
      sectionId: updates.sectionId ?? current.sectionId,
      subsectionId: updates.subsectionId ?? current.subsectionId,
      syncScheduledEvents: updates.syncScheduledEvents ?? current.syncScheduledEvents,
      syncDays: normalizeHorizonDays(
        updates.syncDays ?? current.syncDays,
        GOOGLE_CALENDAR_SYNC_MIN_DAYS,
        maxSyncDays,
        maxSyncDays
      )
    };
    if (!next.sectionId) {
      next.subsectionId = "";
    }
    const settingsMap = {
      ...getCalendarTaskSettingsById(state.settingsCache),
      [calendarId]: next
    };
    persistSettingsSafely(
      { googleCalendarTaskSettings: settingsMap },
      "Failed to save calendar task settings."
    );
  };
}
function handleCalendarSelectionChange(persistSettingsSafely) {
  if (!googleCalendarList) {return;}
  const ids = [...googleCalendarList.querySelectorAll("input[data-calendar-select]")]
    .filter((input) => input.checked)
    .map((input) => input.value)
    .filter(Boolean);
  const preferred = state.settingsCache.defaultGoogleCalendarId || "";
  const defaultGoogleCalendarId = ids.includes(preferred) ? preferred : (ids[0] || "");
  persistSettingsSafely(
    { googleCalendarIds: ids, defaultGoogleCalendarId },
    "Failed to save calendar selection."
  );
  syncBackgroundCalendarEventReminders({
    ...state.settingsCache,
    googleCalendarIds: ids,
    defaultGoogleCalendarId
  });
  syncCalendarConnectButton(hasCalendarConnectionIndicators(ids));
  updateDefaultCalendarToggles(ids, defaultGoogleCalendarId);
  invalidateExternalEventsCache();
  refreshOpenTimeMapOptionUIs();
  setCalendarStatus(formatSelectedCalendarStatus(ids.length));
}
function handleCalendarTaskToggleChange(target, updateCalendarTaskSettings) {
  const calendarId = target?.dataset?.calendarId || "";
  const row = target?.closest?.(GOOGLE_CALENDAR_SETTING_ROW_SELECTOR);
  setCalendarTaskControlsEnabled(row, Boolean(target?.checked));
  syncTaskCustomSelects();
  if (row && target?.checked) {row.dataset.calendarExpanded = "true";}
  syncCalendarAdvancedState(row);
  updateCalendarTaskSettings(calendarId, { treatAsTasks: Boolean(target?.checked) });
}
function handleCalendarTimeMapToggleChange(target, updateCalendarTaskSettings) {
  const calendarId = target?.dataset?.calendarId || "";
  updateCalendarTaskSettings(calendarId, {
    showInAllowedTimeMaps: Boolean(target?.checked)
  });
  refreshOpenTimeMapOptionUIs();
}
function handleCalendarTaskSectionChange(target, updateCalendarTaskSettings) {
  const calendarId = target?.dataset?.calendarId || "";
  const sectionId = target?.value || "";
  const row = target?.closest?.(GOOGLE_CALENDAR_SETTING_ROW_SELECTOR);
  const subsectionSelect = row?.querySelector?.("[data-calendar-task-subsection]");
  updateCalendarSubsectionOptions(subsectionSelect, sectionId, "");
  syncTaskCustomSelects();
  updateCalendarTaskSettings(calendarId, {
    sectionId,
    subsectionId: subsectionSelect?.value || ""
  });
}
function handleCalendarTaskSubsectionChange(target, updateCalendarTaskSettings) {
  const calendarId = target?.dataset?.calendarId || "";
  const row = target?.closest?.(GOOGLE_CALENDAR_SETTING_ROW_SELECTOR);
  const sectionId = row?.querySelector?.("[data-calendar-task-section]")?.value;
  updateCalendarTaskSettings(calendarId, { sectionId, subsectionId: target?.value || "" });
}
function handleCalendarRemoveClick(target, persistSettingsSafely) {
  const row = target?.closest?.(GOOGLE_CALENDAR_SETTING_ROW_SELECTOR);
  const calendarId = row?.dataset?.calendarId || "";
  if (!calendarId) {return;}
  const calendarName =
    row?.querySelector?.("[data-test-skedpal='google-calendar-name']")?.textContent ||
    calendarId;
  if (
    typeof window !== "undefined" &&
    typeof window.confirm === "function" &&
    !window.confirm(
      `Remove ${calendarName} from this app? This only hides it locally and clears its sync settings.`
    )
  ) {return;}
  const nextPartial = buildHiddenGoogleCalendarSettingsPatch(state.settingsCache, calendarId);
  const nextSettings = { ...state.settingsCache, ...nextPartial };
  const visibleCalendars = filterVisibleGoogleCalendars(nextSettings, state.googleCalendarListCache);
  persistSettingsSafely(nextPartial, "Failed to remove Google calendar.");
  syncBackgroundCalendarEventReminders(nextSettings);
  state.googleCalendarListCache = visibleCalendars;
  saveCalendarListCache(visibleCalendars).catch((error) => {
    console.warn("Failed to cache filtered calendar list.", error);
  });
  renderCalendarList(visibleCalendars, nextPartial.googleCalendarIds || []);
  invalidateExternalEventsCache();
  refreshOpenTimeMapOptionUIs();
  setCalendarStatus(formatLoadedCalendarStatus(visibleCalendars, nextPartial.googleCalendarIds || []));
}
function resolveCalendarListChangeActions(persistSettingsSafely, updateCalendarTaskSettings) {
  return [
    ["input[data-calendar-select]", () => handleCalendarSelectionChange(persistSettingsSafely)],
    ["input[data-calendar-default-toggle]", (target) => handleCalendarDefaultToggleChange(target, persistSettingsSafely)],
    ["input[data-calendar-task-toggle]", (target) => handleCalendarTaskToggleChange(target, updateCalendarTaskSettings)],
    ["input[data-calendar-timemap-toggle]", (target) => handleCalendarTimeMapToggleChange(target, updateCalendarTaskSettings)],
    ["select[data-calendar-task-section]", (target) => handleCalendarTaskSectionChange(target, updateCalendarTaskSettings)],
    ["select[data-calendar-task-subsection]", (target) => handleCalendarTaskSubsectionChange(target, updateCalendarTaskSettings)],
    ["input[data-calendar-sync-toggle]", (target) => {
      handleCalendarSyncSettingToggleChange(target, updateCalendarTaskSettings);
      const row = target.closest?.(GOOGLE_CALENDAR_SETTING_ROW_SELECTOR);
      if (row && target.checked) {row.dataset.calendarExpanded = "true";}
      syncCalendarAdvancedState(row);
    }],
    ["input[data-calendar-sync-days]", (target) => handleCalendarSyncDaysChange(target, updateCalendarTaskSettings)]
  ];
}
function handleCalendarAdvancedToggleClick(target) {
  const row = target?.closest?.(GOOGLE_CALENDAR_SETTING_ROW_SELECTOR);
  if (!row) {return;}
  if (target.disabled) {return;}
  const expanded = row.dataset.calendarExpanded === "true";
  row.dataset.calendarExpanded = expanded ? "false" : "true";
  syncCalendarAdvancedState(row);
}
function createCalendarListChangeHandler(persistSettingsSafely, updateCalendarTaskSettings) {
  const actions = resolveCalendarListChangeActions(
    persistSettingsSafely,
    updateCalendarTaskSettings
  );
  function handleCalendarListChange(event) {
    const target = event?.target;
    if (!target) {return;}
    for (const [selector, action] of actions) {
      if (!target.matches?.(selector)) {continue;}
      action(target);
      return;
    }
  }
  return handleCalendarListChange;
}
function createCalendarListClickHandler(persistSettingsSafely) {
  function handleCalendarListClick(event) {
    const removeButton = event?.target?.closest?.("[data-calendar-remove-button]");
    if (removeButton) {
      handleCalendarRemoveClick(removeButton, persistSettingsSafely);
      return;
    }
    const toggle = event?.target?.closest?.("[data-calendar-advanced-toggle]");
    if (!toggle) {return;}
    handleCalendarAdvancedToggleClick(toggle);
  }
  return handleCalendarListClick;
}
function createCalendarConnectHandler(persistSettingsSafely) {
  async function handleCalendarConnect() {
    setCalendarStatus("Opening Google sign-in...");
    try {
      const response = await requestCalendarConnect({
        ensureSetupCalendars: resolveSkedpalSetupCalendarNeeds(state.settingsCache)
      });
      const calendars = response.calendars || [];
      const setupPatch = buildSkedpalSetupCalendarSettingsPatch(state.settingsCache, calendars, getMaxSyncDays());
      const nextSettings = setupPatch ? { ...state.settingsCache, ...setupPatch } : state.settingsCache;
      if (setupPatch) {
        persistSettingsSafely(setupPatch, "Failed to save default Google calendar setup.");
        syncBackgroundCalendarEventReminders(nextSettings);
        invalidateExternalEventsCache();
        refreshOpenTimeMapOptionUIs();
      }
      const selection = Array.isArray(nextSettings.googleCalendarIds) ? nextSettings.googleCalendarIds : [];
      const visibleCalendars = filterVisibleGoogleCalendars(nextSettings, calendars);
      const visibleCalendarIds = new Set(visibleCalendars.map((entry) => entry.id).filter(Boolean));
      const visibleSelection = selection.filter((id) => visibleCalendarIds.has(id));
      state.googleCalendarListCache = visibleCalendars;
      saveCalendarListCache(visibleCalendars).catch((error) => {
        console.warn("Failed to cache calendar list.", error);
      });
      renderCalendarList(visibleCalendars, visibleSelection);
      syncCalendarConnectButton(true);
      const loadedStatus = formatLoadedCalendarStatus(visibleCalendars, visibleSelection);
      const setupStatus = setupPatch ? "Configured default Skedpal calendars. " : "";
      setCalendarStatus(
        `${formatSignedInPrefix(response.profile)}${setupStatus}${loadedStatus}`
      );
    } catch (error) {
      console.warn("Failed to load Google calendars.", error);
      const message =
        error?.message || "Failed to load calendars. Check sign-in permissions.";
      setCalendarStatus(message);
    }
  }
  return handleCalendarConnect;
}
function createCalendarDisconnectHandler(persistSettingsSafely) {
  async function handleCalendarDisconnect() {
    setCalendarStatus("Disconnecting...");
    try {
      await disconnectCalendar();
      state.googleCalendarListCache = [];
      renderCalendarList([], []);
      persistSettingsSafely(
        { googleCalendarIds: [], defaultGoogleCalendarId: "" },
        "Failed to clear calendar selection."
      );
      syncBackgroundCalendarEventReminders({
        ...state.settingsCache,
        googleCalendarIds: [],
        defaultGoogleCalendarId: ""
      });
      syncCalendarConnectButton(false);
      invalidateExternalEventsCache();
      setCalendarStatus("Disconnected. Sign in to load your calendars.");
    } catch (error) {
      console.warn("Failed to disconnect Google Calendar.", error);
      setCalendarStatus("Failed to disconnect. Try again.");
    }
  }
  return handleCalendarDisconnect;
}
function addListener(cleanupFns, node, eventName, handler) {
  if (!node || !handler) {return;}
  node.addEventListener(eventName, handler); cleanupFns.push(() => node.removeEventListener(eventName, handler));
}
function attachCalendarListeners(onConnect, onDisconnect, onListChange, onListClick) {
  const cleanupFns = [];
  addListener(cleanupFns, googleCalendarConnectBtn, "click", onConnect);
  addListener(cleanupFns, googleCalendarRefreshBtn, "click", onConnect);
  addListener(cleanupFns, googleCalendarDisconnectBtn, "click", onDisconnect);
  addListener(cleanupFns, googleCalendarList, "change", onListChange);
  addListener(cleanupFns, googleCalendarList, "click", onListClick);
  return () => {
    cleanupFns.forEach((cleanup) => cleanup());
  };
}
export function initGoogleCalendarSettings(persistSettingsSafely) {
  applyInitialCalendarStatus();
  syncInitialCalendarAuthStatus(setCalendarStatus, syncCalendarConnectButton);
  if (state.googleCalendarListCache?.length) {renderCalendarList(state.googleCalendarListCache, Array.isArray(state.settingsCache.googleCalendarIds) ? state.settingsCache.googleCalendarIds : []);}
  const updateCalendarTaskSettings = createCalendarTaskSettingsUpdater(persistSettingsSafely);
  const onListChange = createCalendarListChangeHandler(
    persistSettingsSafely,
    updateCalendarTaskSettings
  );
  const onListClick = createCalendarListClickHandler(persistSettingsSafely);
  const onConnect = createCalendarConnectHandler(persistSettingsSafely);
  const onDisconnect = createCalendarDisconnectHandler(persistSettingsSafely);
  const cleanupCalendarListeners =
    attachCalendarListeners(onConnect, onDisconnect, onListChange, onListClick);
  const cleanupReminderSetting = initCalendarEventReminderSetting(persistSettingsSafely);
  return () => {
    cleanupCalendarListeners();
    cleanupReminderSetting();
  };
}
