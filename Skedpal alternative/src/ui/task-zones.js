import { saveSettings } from "../data/db.js";
import { ONE_HUNDRED, editIconSvg, removeIconSvg } from "./constants.js";
import { buildIconButton } from "./icon-button.js";
import { initModalKeyboardShortcuts } from "./modal-keyboard.js";
import { state } from "./state/page-state.js";
import { uuid } from "./utils.js";

function getZoneNodes() {
  const modal = document.getElementById("task-zone-modal");
  return {
    list: document.getElementById("task-zone-list"),
    modal,
    form: document.getElementById("task-zone-form"),
    modalTitle: document.getElementById("task-zone-modal-title"),
    idInput: document.getElementById("task-zone-id"),
    nameInput: document.getElementById("task-zone-name"),
    maxDayInput: document.getElementById("task-zone-max-day"),
    maxWeekInput: document.getElementById("task-zone-max-week"),
    saveBtn: document.getElementById("task-zone-save"),
    closeButtons: modal ? [...modal.querySelectorAll("[data-task-zone-modal-close]")] : [],
    newBtn: document.getElementById("task-zone-new"),
    taskSelect: document.getElementById("task-zone")
  };
}

function normalizeHoursValue(value) {
  const numberValue = Number(value);
  if (!Number.isFinite(numberValue) || numberValue <= 0) {return null;}
  return Math.round(numberValue * ONE_HUNDRED) / ONE_HUNDRED;
}

export function normalizeTaskZones(zones = []) {
  return (Array.isArray(zones) ? zones : [])
    .map((zone) => ({
      id: String(zone?.id || "").trim(),
      name: String(zone?.name || "").trim(),
      maxHoursPerDay: normalizeHoursValue(zone?.maxHoursPerDay),
      maxHoursPerWeek: normalizeHoursValue(zone?.maxHoursPerWeek)
    }))
    .filter((zone) => zone.id && zone.name);
}

function getTaskZones(settings = state.settingsCache) {
  return normalizeTaskZones(settings?.zones);
}

function setZoneModalTitle(nodes, mode) {
  if (nodes.modalTitle) {
    nodes.modalTitle.textContent = mode === "edit" ? "Edit zone" : "Add zone";
  }
}

function openZoneModal(nodes, mode = "add") {
  setZoneModalTitle(nodes, mode);
  nodes.modal?.classList.remove("hidden");
  nodes.modal?.removeAttribute("hidden");
  nodes.modal?.setAttribute("aria-hidden", "false");
  document.body?.classList?.add("modal-open");
  nodes.nameInput?.focus();
}

function closeZoneModal(nodes) {
  nodes.modal?.classList.add("hidden");
  nodes.modal?.setAttribute("aria-hidden", "true");
  document.body?.classList?.remove("modal-open");
}

function resetZoneForm(nodes) {
  if (nodes.idInput) {nodes.idInput.value = "";}
  if (nodes.nameInput) {nodes.nameInput.value = "";}
  if (nodes.maxDayInput) {nodes.maxDayInput.value = "";}
  if (nodes.maxWeekInput) {nodes.maxWeekInput.value = "";}
}

function setZoneFormValues(nodes, zone) {
  if (nodes.idInput) {nodes.idInput.value = zone?.id || "";}
  if (nodes.nameInput) {nodes.nameInput.value = zone?.name || "";}
  if (nodes.maxDayInput) {nodes.maxDayInput.value = zone?.maxHoursPerDay ?? "";}
  if (nodes.maxWeekInput) {nodes.maxWeekInput.value = zone?.maxHoursPerWeek ?? "";}
}

function formatZoneCap(value, unit) {
  return value ? `${value} h/${unit}` : `No ${unit} cap`;
}

function buildZoneLimits(zone) {
  const limits = document.createElement("div");
  limits.className = "settings-list-meta task-zone-limits";
  limits.setAttribute("data-test-skedpal", "task-zone-card-limits");
  const daily = document.createElement("span");
  daily.setAttribute("data-test-skedpal", "task-zone-daily-limit");
  daily.textContent = formatZoneCap(zone.maxHoursPerDay, "day");
  limits.appendChild(daily);
  const weekly = document.createElement("span");
  weekly.setAttribute("data-test-skedpal", "task-zone-weekly-limit");
  weekly.textContent = formatZoneCap(zone.maxHoursPerWeek, "week");
  limits.appendChild(weekly);
  return limits;
}

function buildZoneRow(zone) {
  const row = document.createElement("li");
  row.className = "settings-list-row task-zone-row";
  row.setAttribute("data-test-skedpal", "task-zone-card");
  const name = document.createElement("span");
  name.className = "settings-list-name";
  name.setAttribute("data-test-skedpal", "task-zone-card-name");
  name.textContent = zone.name;
  row.appendChild(name);
  row.appendChild(buildZoneLimits(zone));
  row.appendChild(buildIconButton({
    className: "settings-list-action",
    iconSvg: editIconSvg,
    dataset: { zoneEdit: zone.id },
    testId: "task-zone-edit",
    iconTestId: "task-zone-edit-icon",
    labelTestId: "task-zone-edit-label",
    label: `Edit zone ${zone.name}`
  }));
  row.appendChild(buildIconButton({
    className: "settings-list-action settings-list-action--danger",
    iconSvg: removeIconSvg,
    dataset: { zoneDelete: zone.id },
    testId: "task-zone-delete",
    iconTestId: "task-zone-delete-icon",
    labelTestId: "task-zone-delete-label",
    label: `Delete zone ${zone.name}`
  }));
  return row;
}

export function renderTaskZones() {
  const { list } = getZoneNodes();
  if (!list) {return;}
  const zones = getTaskZones();
  list.innerHTML = "";
  if (!zones.length) {
    const empty = document.createElement("li");
    empty.className = "settings-list-empty";
    empty.setAttribute("data-test-skedpal", "task-zone-empty");
    empty.textContent = "No zones yet.";
    list.appendChild(empty);
    return;
  }
  zones.forEach((zone) => list.appendChild(buildZoneRow(zone)));
}

export function renderZoneOptions(select, selectedZoneId = "") {
  if (!select) {return;}
  const zones = getTaskZones();
  const selected = String(selectedZoneId || "").trim();
  select.innerHTML = "";
  const empty = document.createElement("option");
  empty.value = "";
  empty.textContent = "No zone";
  empty.setAttribute("data-test-skedpal", "task-zone-option-none");
  select.appendChild(empty);
  zones.forEach((zone) => {
    const option = document.createElement("option");
    option.value = zone.id;
    option.textContent = zone.name;
    option.setAttribute("data-test-skedpal", "task-zone-option");
    select.appendChild(option);
  });
  select.value = zones.some((zone) => zone.id === selected) ? selected : "";
}

export function renderTaskZoneOptions(selectedZoneId = "") {
  const { taskSelect } = getZoneNodes();
  renderZoneOptions(taskSelect, selectedZoneId);
}

export function updateTaskZonesSettingsUi() {
  renderTaskZones();
  renderTaskZoneOptions(document.getElementById("task-zone")?.value || "");
  renderZoneOptions(
    document.getElementById("subsection-task-zone"),
    document.getElementById("subsection-task-zone")?.value || ""
  );
}

async function persistZones(zones, persistSettings) {
  const normalizedZones = normalizeTaskZones(zones);
  state.settingsCache = { ...state.settingsCache, zones: normalizedZones };
  if (typeof persistSettings === "function") {
    await persistSettings({ zones: normalizedZones });
  } else {
    await saveSettings(state.settingsCache);
  }
  updateTaskZonesSettingsUi();
}

function readZoneForm(nodes) {
  return {
    id: nodes.idInput?.value || uuid(),
    name: nodes.nameInput?.value || "",
    maxHoursPerDay: normalizeHoursValue(nodes.maxDayInput?.value),
    maxHoursPerWeek: normalizeHoursValue(nodes.maxWeekInput?.value)
  };
}

function confirmZoneDelete(zoneName) {
  if (typeof window === "undefined") {return true;}
  return window.confirm(`Delete zone "${zoneName}"? Tasks assigned to it will keep running without zone caps.`);
}

export function initTaskZonesSettings(persistSettings) {
  const nodes = getZoneNodes();
  if (!nodes.list || !nodes.form || !nodes.modal) {return () => {};}
  const handleNewClick = function handleTaskZoneNewClick() {
    resetZoneForm(nodes);
    openZoneModal(nodes, "add");
  };
  const handleCancelClick = function handleTaskZoneCancelClick() {
    resetZoneForm(nodes);
    closeZoneModal(nodes);
  };
  const handleSubmit = function handleTaskZoneSubmit(event) {
    event.preventDefault();
    const zone = readZoneForm(nodes);
    if (!zone.name) {nodes.nameInput?.focus(); return;}
    const zones = getTaskZones();
    const index = zones.findIndex((entry) => entry.id === zone.id);
    const nextZones = index >= 0
      ? zones.map((entry) => (entry.id === zone.id ? zone : entry))
      : [...zones, zone];
    void persistZones(nextZones, persistSettings).then(() => {
      resetZoneForm(nodes);
      closeZoneModal(nodes);
    }).catch((error) => console.warn("Failed to save zone.", error));
  };
  const handleListClick = function handleTaskZoneListClick(event) {
    const target = event.target;
    const editId = target?.closest?.("[data-zone-edit]")?.dataset?.zoneEdit || "";
    const deleteId = target?.closest?.("[data-zone-delete]")?.dataset?.zoneDelete || "";
    const zones = getTaskZones();
    if (editId) {
      const zone = zones.find((entry) => entry.id === editId);
      if (zone) {
        setZoneFormValues(nodes, zone);
        openZoneModal(nodes, "edit");
      }
      return;
    }
    if (!deleteId) {return;}
    const zone = zones.find((entry) => entry.id === deleteId);
    if (!zone || !confirmZoneDelete(zone.name)) {return;}
    void persistZones(zones.filter((entry) => entry.id !== deleteId), persistSettings)
      .catch((error) => console.warn("Failed to delete zone.", error));
  };
  const cleanupKeyboardShortcuts = initModalKeyboardShortcuts([
    {
      getModal: () => nodes.modal,
      onClose: handleCancelClick
    }
  ]);
  nodes.newBtn?.addEventListener("click", handleNewClick);
  nodes.closeButtons.forEach((button) => button.addEventListener("click", handleCancelClick));
  nodes.form.addEventListener("submit", handleSubmit);
  nodes.list.addEventListener("click", handleListClick);
  updateTaskZonesSettingsUi();
  return () => {
    nodes.newBtn?.removeEventListener("click", handleNewClick);
    nodes.closeButtons.forEach((button) => button.removeEventListener("click", handleCancelClick));
    nodes.form.removeEventListener("submit", handleSubmit);
    nodes.list.removeEventListener("click", handleListClick);
    cleanupKeyboardShortcuts();
  };
}
