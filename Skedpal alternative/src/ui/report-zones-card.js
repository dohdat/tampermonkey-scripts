import { PRIORITY_MAX, PRIORITY_MIN } from "../constants.js";
import { REPORT_PRIORITY_RGB_VAR_BY_VALUE, REPORT_ZONE_TASK_PREVIEW_COUNT } from "./constants.js";
import { formatDurationLong } from "./duration-utils.js";
import { getPriorityLabel } from "./tasks/task-priority-dropdown.js";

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
  const rawPriority = Number(task.priority) || 0;
  const boundedPriority = Math.min(PRIORITY_MAX, Math.max(PRIORITY_MIN, rawPriority));
  const priorityRgbVar =
    REPORT_PRIORITY_RGB_VAR_BY_VALUE[boundedPriority] || "--color-slate-400-rgb";
  const chip = document.createElement("button");
  chip.type = "button";
  chip.draggable = Boolean(task.id);
  chip.className =
    "inline-flex max-w-full cursor-grab items-center rounded px-2 py-1 text-xs text-slate-100 transition-colors hover:brightness-110 active:cursor-grabbing";
  chip.setAttribute("data-test-skedpal", "report-zone-task");
  chip.setAttribute("data-report-zone-task", task.id || "");
  chip.dataset.zoneTaskId = task.id || "";
  chip.dataset.priority = String(rawPriority);
  chip.setAttribute(
    "aria-label",
    `${task.title} - Priority: ${getPriorityLabel(boundedPriority)} - Open task in Tasks view`
  );
  chip.style.backgroundColor = `rgba(var(${priorityRgbVar}), .30)`;
  chip.style.border = `1px solid rgba(var(${priorityRgbVar}), .78)`;

  const label = document.createElement("span");
  label.className = "truncate";
  label.setAttribute("data-test-skedpal", "report-zone-task-label");
  label.textContent = task.title;
  chip.appendChild(label);
  return chip;
}

function buildZoneRow(row) {
  const item = document.createElement("div");
  item.className = "rounded-xl border border-slate-800 bg-slate-950/50 px-3 py-3";
  item.setAttribute("data-test-skedpal", "report-zone-row");
  item.setAttribute("data-report-zone-drop", "true");
  item.dataset.reportZoneId = row.zoneId;

  const header = document.createElement("div");
  header.className = "flex flex-wrap items-center justify-between gap-2";
  header.setAttribute("data-test-skedpal", "report-zone-header");

  const copy = document.createElement("div");
  copy.className = "min-w-0";
  copy.setAttribute("data-test-skedpal", "report-zone-copy");

  const name = document.createElement("div");
  name.className = "truncate text-sm font-semibold text-lime-200";
  name.setAttribute("data-test-skedpal", "report-zone-name");
  name.textContent = row.zoneName;

  const caps = document.createElement("div");
  caps.className = "mt-0.5 text-xs text-slate-400";
  caps.setAttribute("data-test-skedpal", "report-zone-caps");
  caps.textContent = row.capLabel;

  copy.appendChild(name);
  copy.appendChild(caps);

  const meta = document.createElement("div");
  meta.className = "flex shrink-0 items-center gap-1.5";
  meta.setAttribute("data-test-skedpal", "report-zone-meta");

  const count = document.createElement("div");
  count.className = "text-xs text-slate-400";
  count.setAttribute("data-test-skedpal", "report-zone-count");
  count.textContent = `${row.taskCount} ${row.taskCount === 1 ? "task" : "tasks"}`;

  const duration = document.createElement("div");
  duration.className = "text-xs font-semibold text-slate-300";
  duration.setAttribute("data-test-skedpal", "report-zone-duration");
  duration.textContent = formatDurationLong(row.totalDurationMin || 0);

  meta.appendChild(count);
  meta.appendChild(duration);
  header.appendChild(copy);
  header.appendChild(meta);
  item.appendChild(header);

  const tasks = document.createElement("div");
  tasks.className = "mt-2 rounded-lg border border-dashed border-transparent px-1 py-1";
  tasks.setAttribute("data-test-skedpal", "report-zone-tasks");

  const previewList = document.createElement("div");
  previewList.className = "flex min-h-8 flex-wrap gap-1.5";
  previewList.setAttribute("data-test-skedpal", "report-zone-preview");
  const previewTasks = row.tasks.slice(0, REPORT_ZONE_TASK_PREVIEW_COUNT);
  const hiddenTasks = row.tasks.slice(REPORT_ZONE_TASK_PREVIEW_COUNT);
  previewTasks.forEach((task) => {
    previewList.appendChild(buildZoneTaskChip(task));
  });
  tasks.appendChild(previewList);

  if (hiddenTasks.length) {
    const moreWrap = document.createElement("div");
    moreWrap.className = "mt-1 grid gap-1";
    moreWrap.setAttribute("data-test-skedpal", "report-zone-more");

    const moreList = document.createElement("div");
    moreList.className = "hidden flex min-h-8 flex-wrap gap-1.5";
    moreList.setAttribute("data-test-skedpal", "report-zone-more-list");
    hiddenTasks.forEach((task) => {
      moreList.appendChild(buildZoneTaskChip(task));
    });

    const toggleBtn = document.createElement("button");
    toggleBtn.type = "button";
    toggleBtn.className =
      "justify-self-start rounded border-slate-700 bg-slate-900/50 px-1.5 py-0.5 text-xs text-slate-300 hover:border-lime-400/70";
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
  const card = document.createElement("div");
  card.className = "rounded-2xl border-slate-800 bg-slate-900/70 p-4 shadow";
  card.setAttribute("data-test-skedpal", "report-zones-card");

  const header = document.createElement("div");
  header.className = "text-base font-semibold text-slate-100";
  header.setAttribute("data-test-skedpal", "report-zones-title");
  header.textContent = "Zones";

  const subtitle = document.createElement("div");
  subtitle.className = "mt-1 text-xs text-slate-400";
  subtitle.setAttribute("data-test-skedpal", "report-zones-subtitle");
  subtitle.textContent = "Drag tasks between zones to change their scheduling cap group.";

  card.appendChild(header);
  card.appendChild(subtitle);

  const list = document.createElement("div");
  list.className = "mt-3 grid gap-2";
  list.setAttribute("data-test-skedpal", "report-zones-list");
  (rows || []).forEach((row) => {
    list.appendChild(buildZoneRow(row));
  });
  card.appendChild(list);
  return card;
}
