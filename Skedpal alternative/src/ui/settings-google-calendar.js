import { GOOGLE_CALENDAR_SYNC_MIN_DAYS, domRefs } from "./constants.js";
import { state } from "./state/page-state.js";
import { invalidateExternalEventsCache } from "./calendar-external.js";
import { saveCalendarListCache } from "./calendar-list-cache.js";
import { getSectionName, getSubsectionsFor } from "./sections-data.js";
import { normalizeHorizonDays } from "./utils.js";
import {
  buildCalendarSyncDaysField,
  buildCalendarSyncToggle,
  getMaxSyncDays,
  handleCalendarSyncDaysChange,
  handleCalendarSyncToggleChange,
  resolveCalendarSyncToggleTarget,
  setCalendarSyncControlsEnabled
} from "./settings-google-calendar-sync.js";
import {
  buildCalendarDefaultToggle,
  getDefaultCalendarId,
  handleCalendarDefaultToggleChange,
  resolveCalendarDefaultToggleTarget,
  updateDefaultCalendarToggles
} from "./settings-google-calendar-default.js";
const { googleCalendarConnectBtn, googleCalendarRefreshBtn, googleCalendarDisconnectBtn, googleCalendarStatus, googleCalendarList } = domRefs;
function getRuntime() { return globalThis.chrome?.runtime || null; }
function setCalendarStatus(message) {
  if (!googleCalendarStatus) {return;}
  googleCalendarStatus.textContent = message;
}
export function updateCalendarStatusFromSettings() {
  const ids = Array.isArray(state.settingsCache.googleCalendarIds) ? state.settingsCache.googleCalendarIds : [];
  setCalendarStatus(ids.length ? `Selected ${ids.length} calendar(s).` : "Connect to load your calendars.");
}
function formatCalendarMeta(entry) { return [entry.primary ? "Primary" : "", entry.accessRole || "", entry.id || ""].filter(Boolean).join(" | "); }
function getCalendarTaskSettingsById(settings) {
  const source = settings?.googleCalendarTaskSettings;
  return source && typeof source === "object" ? source : {};
}
function normalizeCalendarTaskSetting(setting) {
  const maxSyncDays = getMaxSyncDays();
  if (!setting || typeof setting !== "object") {
    return {
      treatAsTasks: false,
      sectionId: "",
      subsectionId: "",
      syncScheduledEvents: false,
      syncDays: maxSyncDays
    };
  }
  return {
    treatAsTasks: Boolean(setting.treatAsTasks),
    sectionId: setting.sectionId || "",
    subsectionId: setting.subsectionId || "",
    syncScheduledEvents: Boolean(setting.syncScheduledEvents),
    syncDays: normalizeHorizonDays(
      setting.syncDays,
      GOOGLE_CALENDAR_SYNC_MIN_DAYS,
      maxSyncDays,
      maxSyncDays
    )
  };
}
function resolveCalendarTaskSetting(settings, calendarId) {
  if (!calendarId) {
    return {
      treatAsTasks: false,
      sectionId: "",
      subsectionId: "",
      syncScheduledEvents: false,
      syncDays: getMaxSyncDays()
    };
  }
  const settingsMap = getCalendarTaskSettingsById(settings);
  return normalizeCalendarTaskSetting(settingsMap[calendarId]);
}
function createSectionOption(value, label, selected, testId) {
  const option = document.createElement("option");
  option.value = value; option.textContent = label; option.selected = Boolean(selected);
  option.setAttribute("data-test-skedpal", testId);
  return option;
}
function buildCalendarSectionSelect(calendarId, selectedSectionId = "") {
  const select = document.createElement("select");
  select.className =
    "w-full rounded-lg border-slate-800 bg-slate-950/80 px-2 py-1 text-xs text-slate-100 focus:border-lime-400 focus:outline-none";
  select.dataset.calendarTaskSection = "true";
  select.dataset.calendarId = calendarId || "";
  select.setAttribute("data-test-skedpal", "google-calendar-task-section-select");
  select.title = "Choose the default section for imported calendar tasks";
  select.setAttribute("aria-label", "Default section for imported calendar tasks");
  const sections = state.settingsCache.sections || [];
  select.appendChild(createSectionOption("", "No section", !selectedSectionId, "google-calendar-task-section-option"));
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
  select.className =
    "w-full rounded-lg border-slate-800 bg-slate-950/80 px-2 py-1 text-xs text-slate-100 focus:border-lime-400 focus:outline-none";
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
  const subsectionsWithChildren = new Set(
    subsections.map((sub) => sub.parentId || "").filter(Boolean)
  );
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
  const controls = row.querySelectorAll(
    "[data-calendar-task-section], [data-calendar-task-subsection]"
  );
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
  checkbox.className = "h-3.5 w-3.5 accent-lime-400";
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
  color.className = "h-2.5 w-2.5 rounded-full border-slate-700";
  color.setAttribute("data-test-skedpal", "google-calendar-color");
  if (entry.backgroundColor) {
    color.style.backgroundColor = entry.backgroundColor;
  }
  return color;
}
function buildCalendarMetaDetails(entry) {
  const details = document.createElement("div");
  details.className = "flex flex-col";
  details.setAttribute("data-test-skedpal", "google-calendar-details");
  const name = document.createElement("span");
  name.className = "text-[13px] font-semibold text-slate-100";
  name.textContent = entry.summary || entry.id || "Untitled calendar";
  name.setAttribute("data-test-skedpal", "google-calendar-name");
  name.title = name.textContent;
  const meta = document.createElement("span");
  meta.className = "text-[11px] text-slate-400";
  meta.textContent = formatCalendarMeta(entry);
  meta.setAttribute("data-test-skedpal", "google-calendar-meta");
  meta.title = meta.textContent;
  details.appendChild(name); details.appendChild(meta);
  return details;
}
function buildCalendarTaskToggle(entry, calendarTaskSettings) {
  const calendarName = entry?.summary || entry?.id || "calendar";
  const taskToggleLabel = document.createElement("label");
  taskToggleLabel.className = "flex items-center gap-2 text-xs text-slate-300";
  taskToggleLabel.setAttribute("data-test-skedpal", "google-calendar-task-toggle-label");
  taskToggleLabel.title = `Treat events from ${calendarName} as tasks`;
  const taskToggle = document.createElement("input");
  taskToggle.type = "checkbox";
  taskToggle.className = "h-3.5 w-3.5 accent-lime-400";
  taskToggle.dataset.calendarTaskToggle = "true";
  taskToggle.dataset.calendarId = entry.id || "";
  taskToggle.checked = Boolean(calendarTaskSettings.treatAsTasks);
  taskToggle.setAttribute("data-test-skedpal", "google-calendar-task-toggle");
  taskToggle.title = `Treat events from ${calendarName} as tasks`;
  taskToggle.setAttribute("aria-label", `Treat events from ${calendarName} as tasks`);
  const taskToggleText = document.createElement("span");
  taskToggleText.textContent = "Tasks";
  taskToggleText.setAttribute("data-test-skedpal", "google-calendar-task-toggle-text");
  taskToggleLabel.appendChild(taskToggle);
  taskToggleLabel.appendChild(taskToggleText);
  return taskToggleLabel;
}
function buildCalendarTaskSelectRow(entry, calendarTaskSettings) {
  const selectRow = document.createElement("div");
  selectRow.className = "grid gap-2 md:grid-cols-2";
  selectRow.setAttribute("data-test-skedpal", "google-calendar-task-selects");
  selectRow.dataset.calendarTaskSelects = "true";
  const sectionField = document.createElement("label");
  sectionField.className = "flex flex-col gap-1";
  sectionField.setAttribute("data-test-skedpal", "google-calendar-task-section-field");
  const sectionLabel = document.createElement("span");
  sectionLabel.className = "text-[11px] uppercase tracking-wide text-slate-500";
  sectionLabel.textContent = "Default section";
  sectionLabel.setAttribute("data-test-skedpal", "google-calendar-task-section-label");
  const sectionSelect = buildCalendarSectionSelect(
    entry.id || "",
    calendarTaskSettings.sectionId || ""
  );
  sectionField.appendChild(sectionLabel);
  sectionField.appendChild(sectionSelect);
  const subsectionField = document.createElement("label");
  subsectionField.className = "flex flex-col gap-1";
  subsectionField.setAttribute("data-test-skedpal", "google-calendar-task-subsection-field");
  const subsectionLabel = document.createElement("span");
  subsectionLabel.className = "text-[11px] uppercase tracking-wide text-slate-500";
  subsectionLabel.textContent = "Default subsection";
  subsectionLabel.setAttribute("data-test-skedpal", "google-calendar-task-subsection-label");
  const subsectionSelect = buildCalendarSubsectionSelect(
    entry.id || "",
    calendarTaskSettings.sectionId || "",
    calendarTaskSettings.subsectionId || ""
  );
  subsectionField.appendChild(subsectionLabel);
  subsectionField.appendChild(subsectionSelect);
  selectRow.appendChild(sectionField);
  selectRow.appendChild(subsectionField);
  return selectRow;
}
function buildCalendarTaskOptions(entry, calendarTaskSettings) {
  const advanced = document.createElement("details");
  advanced.className = "rounded-lg border border-slate-800/70 bg-slate-950/40 px-2 py-2";
  advanced.open = Boolean(calendarTaskSettings.treatAsTasks || calendarTaskSettings.syncScheduledEvents);
  advanced.setAttribute("data-test-skedpal", "google-calendar-advanced");
  const summary = document.createElement("summary");
  summary.className = "cursor-pointer list-none text-xs text-slate-400 hover:text-slate-200";
  summary.textContent = "Advanced";
  summary.setAttribute("data-test-skedpal", "google-calendar-advanced-summary");
  summary.title = "Show advanced calendar settings";
  const content = document.createElement("div");
  content.className = "mt-2 flex flex-col gap-2";
  content.setAttribute("data-test-skedpal", "google-calendar-advanced-content");
  content.appendChild(buildCalendarTaskSelectRow(entry, calendarTaskSettings));
  content.appendChild(buildCalendarSyncDaysField(entry, calendarTaskSettings));
  advanced.appendChild(summary);
  advanced.appendChild(content);
  return advanced;
}
function buildCalendarRow(entry, selectedIds, calendarTaskSettings) {
  const row = document.createElement("div");
  row.className =
    "flex flex-col gap-2 rounded-lg border-slate-800 bg-slate-950/60 px-3 py-2 text-slate-200 transition hover:border-lime-400/60";
  row.setAttribute("data-test-skedpal", "google-calendar-row");
  row.dataset.calendarId = entry.id || "";
  const header = document.createElement("div");
  header.className = "flex flex-wrap items-center justify-between gap-3";
  header.setAttribute("data-test-skedpal", "google-calendar-row-header");
  const left = document.createElement("div");
  left.className = "flex min-w-0 items-start gap-2";
  left.setAttribute("data-test-skedpal", "google-calendar-row-left");
  left.appendChild(buildCalendarCheckbox(entry, selectedIds));
  left.appendChild(buildCalendarColor(entry));
  left.appendChild(buildCalendarMetaDetails(entry));
  const controls = document.createElement("div");
  controls.className = "flex items-center gap-3";
  controls.setAttribute("data-test-skedpal", "google-calendar-row-controls");
  const defaultToggle = buildCalendarDefaultToggle(
    entry,
    selectedIds,
    getDefaultCalendarId()
  );
  controls.appendChild(defaultToggle);
  controls.appendChild(buildCalendarSyncToggle(entry, calendarTaskSettings));
  controls.appendChild(buildCalendarTaskToggle(entry, calendarTaskSettings));
  header.appendChild(left);
  header.appendChild(controls);
  row.appendChild(header);
  row.appendChild(buildCalendarTaskOptions(entry, calendarTaskSettings));
  setCalendarTaskControlsEnabled(row, Boolean(calendarTaskSettings.treatAsTasks));
  setCalendarSyncControlsEnabled(row, Boolean(calendarTaskSettings.syncScheduledEvents));
  return row;
}
function renderCalendarList(calendars, selectedIds) {
  if (!googleCalendarList) {return;}
  googleCalendarList.innerHTML = "";
  if (!calendars.length) {
    const empty = document.createElement("div");
    empty.className = "rounded-xl border-dashed border-slate-800 bg-slate-950/40 px-3 py-2 text-xs text-slate-400";
    empty.textContent = "No calendars found.";
    empty.setAttribute("data-test-skedpal", "google-calendar-empty");
    googleCalendarList.appendChild(empty);
    return;
  }
  const fragment = document.createDocumentFragment();
  calendars.forEach((entry) => {
    const calendarTaskSettings = resolveCalendarTaskSetting(state.settingsCache, entry.id || "");
    fragment.appendChild(buildCalendarRow(entry, selectedIds, calendarTaskSettings));
  });
  googleCalendarList.appendChild(fragment);
  updateDefaultCalendarToggles(selectedIds, getDefaultCalendarId());
}
async function requestCalendarList() {
  const runtime = getRuntime();
  if (!runtime?.sendMessage) {
    throw new Error("Chrome runtime unavailable");
  }
  const response = await new Promise((resolve, reject) => {
    runtime.sendMessage({ type: "calendar-list" }, (resp) => {
      if (runtime.lastError) {
        reject(new Error(runtime.lastError.message));
      } else {
        resolve(resp);
      }
    });
  });
  if (!response?.ok) {
    throw new Error(response?.error || "Failed to load calendars");
  }
  return response.calendars || [];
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
  if (googleCalendarStatus && initialSelectedIds.length) {
    setCalendarStatus(`Selected ${initialSelectedIds.length} calendar(s).`);
  }
}
function createCalendarTaskSettingsUpdater(persistSettingsSafely) {
  return (calendarId, updates) => {
    if (!calendarId) {return;}
    const current = resolveCalendarTaskSetting(state.settingsCache, calendarId);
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
  updateDefaultCalendarToggles(ids, defaultGoogleCalendarId);
  invalidateExternalEventsCache();
  setCalendarStatus(ids.length ? `Selected ${ids.length} calendar(s).` : "No calendars selected.");
}
function handleCalendarTaskToggleChange(target, updateCalendarTaskSettings) {
  const calendarId = target?.dataset?.calendarId || "";
  const row = target?.closest?.("[data-calendar-id]");
  setCalendarTaskControlsEnabled(row, Boolean(target?.checked));
  updateCalendarTaskSettings(calendarId, { treatAsTasks: Boolean(target?.checked) });
}
function handleCalendarTaskSectionChange(target, updateCalendarTaskSettings) {
  const calendarId = target?.dataset?.calendarId || "";
  const sectionId = target?.value || "";
  const row = target?.closest?.("[data-calendar-id]");
  const subsectionSelect = row?.querySelector?.("[data-calendar-task-subsection]");
  updateCalendarSubsectionOptions(subsectionSelect, sectionId, "");
  updateCalendarTaskSettings(calendarId, {
    sectionId,
    subsectionId: subsectionSelect?.value || ""
  });
}
function handleCalendarTaskSubsectionChange(target, updateCalendarTaskSettings) {
  const calendarId = target?.dataset?.calendarId || "";
  updateCalendarTaskSettings(calendarId, { subsectionId: target?.value || "" });
}
function resolveCalendarTaskToggleTarget(target) {
  if (!target) {return null;}
  if (target.matches?.("input[data-calendar-task-toggle]")) {return target;}
  const label = target.closest?.("[data-test-skedpal='google-calendar-task-toggle-label']");
  if (!label) {return null;}
  return label.querySelector?.("input[data-calendar-task-toggle]") || null;
}
function createCalendarListChangeHandler(persistSettingsSafely, updateCalendarTaskSettings) {
  function handleCalendarListChange(event) {
    const target = event?.target;
    if (!target) {return;}
    if (target.matches?.("input[data-calendar-select]")) {
      handleCalendarSelectionChange(persistSettingsSafely);
      return;
    }
    if (target.matches?.("input[data-calendar-default-toggle]")) {
      handleCalendarDefaultToggleChange(target, persistSettingsSafely);
      return;
    }
    if (target.matches?.("input[data-calendar-task-toggle]")) {
      handleCalendarTaskToggleChange(target, updateCalendarTaskSettings);
      return;
    }
    if (target.matches?.("select[data-calendar-task-section]")) {
      handleCalendarTaskSectionChange(target, updateCalendarTaskSettings);
      return;
    }
    if (target.matches?.("select[data-calendar-task-subsection]")) {
      handleCalendarTaskSubsectionChange(target, updateCalendarTaskSettings);
      return;
    }
    if (target.matches?.("input[data-calendar-sync-toggle]")) {
      handleCalendarSyncToggleChange(target, updateCalendarTaskSettings);
      return;
    }
    if (target.matches?.("input[data-calendar-sync-days]")) {
      handleCalendarSyncDaysChange(target, updateCalendarTaskSettings);
    }
  }
  return handleCalendarListChange;
}
function createCalendarListClickHandler(persistSettingsSafely, updateCalendarTaskSettings) {
  function handleCalendarListClick(event) {
    const defaultToggle = resolveCalendarDefaultToggleTarget(event?.target);
    if (defaultToggle) {
      handleCalendarDefaultToggleChange(defaultToggle, persistSettingsSafely);
      return;
    }
    const toggle = resolveCalendarTaskToggleTarget(event?.target);
    if (toggle) {
      handleCalendarTaskToggleChange(toggle, updateCalendarTaskSettings);
      return;
    }
    const syncToggle = resolveCalendarSyncToggleTarget(event?.target);
    if (syncToggle) {
      handleCalendarSyncToggleChange(syncToggle, updateCalendarTaskSettings);
    }
  }
  return handleCalendarListClick;
}
function createCalendarConnectHandler() {
  async function handleCalendarConnect() {
    setCalendarStatus("Connecting to Google Calendar...");
    try {
      const calendars = await requestCalendarList();
      const selection = Array.isArray(state.settingsCache.googleCalendarIds)
        ? state.settingsCache.googleCalendarIds
        : [];
      state.googleCalendarListCache = calendars;
      saveCalendarListCache(calendars).catch((error) => {
        console.warn("Failed to cache calendar list.", error);
      });
      renderCalendarList(calendars, selection);
      setCalendarStatus(
        calendars.length
          ? `Loaded ${calendars.length} calendar(s).`
          : "No calendars available."
      );
      if (selection.length) {
        setCalendarStatus(
          `Loaded ${calendars.length} calendar(s). Selected ${selection.length}.`
        );
      }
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
      invalidateExternalEventsCache();
      setCalendarStatus("Disconnected. Connect to load your calendars.");
    } catch (error) {
      console.warn("Failed to disconnect Google Calendar.", error);
      setCalendarStatus("Failed to disconnect. Try again.");
    }
  }
  return handleCalendarDisconnect;
}
function addListener(cleanupFns, node, eventName, handler) {
  if (!node || !handler) {return;}
  node.addEventListener(eventName, handler);
  cleanupFns.push(() => node.removeEventListener(eventName, handler));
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
  const updateCalendarTaskSettings = createCalendarTaskSettingsUpdater(persistSettingsSafely);
  const onListChange = createCalendarListChangeHandler(
    persistSettingsSafely,
    updateCalendarTaskSettings
  );
  const onListClick = createCalendarListClickHandler(
    persistSettingsSafely,
    updateCalendarTaskSettings
  );
  const onConnect = createCalendarConnectHandler();
  const onDisconnect = createCalendarDisconnectHandler(persistSettingsSafely);
  return attachCalendarListeners(onConnect, onDisconnect, onListChange, onListClick);
}
