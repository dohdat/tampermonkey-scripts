import { registerReportOverflow } from "./report-overflow.js";
import { REPORT_ZONE_TASK_PREVIEW_COUNT } from "./constants.js";
import { buildReportAssignmentMeta, buildReportAssignmentPanel, buildReportAssignmentTask } from "./report-assignment-list.js";

const NO_ZONE_ID = "";
const NO_ZONE_LABEL = "No zone";
const SORT_BEFORE = -1;
const SORT_AFTER = 1;

function getTaskTitle(task) {
  return String(task?.title || "").trim() || "Untitled task";
}

function getZoneId(task) {
  return String(task?.zoneId || "").trim();
}

function normalizeZoneCap(value) {
  const numberValue = Number(value);
  return Number.isFinite(numberValue) && numberValue > 0 ? numberValue : null;
}

function formatZoneCap(value, label) {
  const cap = normalizeZoneCap(value);
  return cap ? `${cap}h/${label}` : `No ${label} cap`;
}

function compareZoneRows(a, b) {
  if (a.zoneId === NO_ZONE_ID) {return SORT_AFTER;}
  if (b.zoneId === NO_ZONE_ID) {return SORT_BEFORE;}
  return a.zoneName.localeCompare(b.zoneName);
}

function compareZoneTasks(a, b) {
  const priorityDiff = (Number(b?.priority) || 0) - (Number(a?.priority) || 0);
  if (priorityDiff) {return priorityDiff;}
  return a.title.localeCompare(b.title);
}

function getTaskDurationMin(task) {
  const duration = Number(task?.durationMin);
  return Number.isFinite(duration) && duration > 0 ? duration : 0;
}

function buildZoneRowsFromSettings(settings = {}) {
  const rowsByZoneId = new Map();
  (Array.isArray(settings.zones) ? settings.zones : []).forEach((zone) => {
    const zoneId = String(zone?.id || "").trim();
    const zoneName = String(zone?.name || "").trim();
    if (!zoneId || !zoneName) {return;}
    rowsByZoneId.set(zoneId, {
      zoneId,
      zoneName,
      capLabel: `${formatZoneCap(zone.maxHoursPerDay, "day")} / ${formatZoneCap(zone.maxHoursPerWeek, "week")}`,
      taskCount: 0,
      totalDurationMin: 0,
      tasks: []
    });
  });
  return rowsByZoneId;
}

function getOrCreateZoneRow(rowsByZoneId, zoneId) {
  if (rowsByZoneId.has(zoneId)) {return rowsByZoneId.get(zoneId);}
  const zoneName = zoneId ? "Unknown zone" : NO_ZONE_LABEL;
  const row = {
    zoneId,
    zoneName,
    capLabel: zoneId ? "Missing from settings" : "No caps",
    taskCount: 0,
    totalDurationMin: 0,
    tasks: []
  };
  rowsByZoneId.set(zoneId, row);
  return row;
}

export function getZoneReportRows(tasks = [], settings = {}) {
  const rowsByZoneId = buildZoneRowsFromSettings(settings);
  getOrCreateZoneRow(rowsByZoneId, NO_ZONE_ID);
  (Array.isArray(tasks) ? tasks : []).forEach((task) => {
    if (!task || task.completed) {return;}
    const row = getOrCreateZoneRow(rowsByZoneId, getZoneId(task));
    row.tasks.push({
      id: task.id || "",
      title: getTaskTitle(task),
      priority: Number(task.priority) || 0
    });
    row.taskCount += 1;
    row.totalDurationMin += getTaskDurationMin(task);
  });
  return Array.from(rowsByZoneId.values())
    .map((row) => ({ ...row, tasks: row.tasks.sort(compareZoneTasks) }))
    .sort(compareZoneRows);
}

function buildZoneTaskChip(task) {
  const chip = buildReportAssignmentTask(task, "report-zone-task");
  chip.draggable = Boolean(task.id);
  chip.setAttribute("data-report-zone-task", task.id || "");
  chip.dataset.zoneTaskId = task.id || "";
  return chip;
}

function buildZoneRow(row) {
  const item = document.createElement("li");
  item.className = "report-assignment-row";
  item.setAttribute("data-test-skedpal", "report-zone-row");
  item.setAttribute("data-report-zone-drop", "true");
  item.dataset.reportZoneId = row.zoneId;

  const header = document.createElement("div");
  header.className = "report-assignment-summary";
  header.setAttribute("data-test-skedpal", "report-zone-header");

  const copy = document.createElement("div");
  copy.className = "min-w-0";
  copy.setAttribute("data-test-skedpal", "report-zone-copy");

  const name = document.createElement("div");
  name.className = "settings-list-name";
  name.setAttribute("data-test-skedpal", "report-zone-name");
  name.textContent = row.zoneName;

  const caps = document.createElement("div");
  caps.className = "settings-list-meta report-assignment-caps";
  caps.setAttribute("data-test-skedpal", "report-zone-caps");
  caps.textContent = row.capLabel;

  copy.appendChild(name);
  copy.appendChild(caps);

  header.appendChild(copy);
  header.appendChild(buildReportAssignmentMeta(row, "report-zone"));
  item.appendChild(header);

  const tasks = document.createElement("div");
  tasks.className = "report-assignment-tasks";
  tasks.setAttribute("data-test-skedpal", "report-zone-tasks");

  const previewList = document.createElement("div");
  previewList.className = "report-assignment-task-fragment";
  previewList.setAttribute("data-test-skedpal", "report-zone-preview");
  const previewTasks = row.tasks.slice(0, REPORT_ZONE_TASK_PREVIEW_COUNT);
  const hiddenTasks = row.tasks.slice(REPORT_ZONE_TASK_PREVIEW_COUNT);
  previewTasks.forEach((task) => {
    previewList.appendChild(buildZoneTaskChip(task));
  });
  tasks.appendChild(previewList);

  if (hiddenTasks.length) {
    const moreWrap = document.createElement("div");
    moreWrap.className = "report-assignment-task-fragment";
    moreWrap.setAttribute("data-test-skedpal", "report-zone-more");

    const moreList = document.createElement("div");
    moreList.className = "report-assignment-task-fragment hidden";
    moreList.setAttribute("data-test-skedpal", "report-zone-more-list");
    registerReportOverflow(moreList, (list) => {
      hiddenTasks.forEach((task) => list.appendChild(buildZoneTaskChip(task)));
    });

    const toggleBtn = document.createElement("button");
    toggleBtn.type = "button";
    toggleBtn.className = "report-assignment-more";
    toggleBtn.setAttribute("data-test-skedpal", "report-zone-more-toggle");
    toggleBtn.setAttribute("data-report-zone-more-toggle", "true");
    toggleBtn.setAttribute("aria-expanded", "false");
    toggleBtn.dataset.hiddenCount = String(hiddenTasks.length);
    toggleBtn.textContent = `+${hiddenTasks.length} more`;

    moreWrap.appendChild(moreList);
    moreWrap.appendChild(toggleBtn);
    tasks.appendChild(moreWrap);
  }
  item.appendChild(tasks);
  return item;
}

export function buildZonesReportCard(rows = []) {
  const card = buildReportAssignmentPanel(
    "report-zones", "Zones", "Drag tasks between zones to change which scheduling caps apply."
  );

  const list = document.createElement("ul");
  list.className = "settings-list";
  list.setAttribute("data-test-skedpal", "report-zones-list");
  (rows || []).forEach((row) => {
    list.appendChild(buildZoneRow(row));
  });
  card.appendChild(list);
  return card;
}
