import { buildReportAssignmentMeta, buildReportAssignmentPanel, buildReportAssignmentTask } from "./report-assignment-list.js";

function getScheduleGroupId(task) {
  return String(task?.scheduleGroupId || "").trim();
}

function getScheduleGroupName(task, groupId) {
  return String(task?.scheduleGroupName || "").trim() || groupId || "Untitled batch";
}

function getTaskTitle(task) {
  return String(task?.title || "").trim() || "Untitled task";
}

function compareTaskBatchRows(a, b) {
  const nameDiff = a.groupName.localeCompare(b.groupName);
  if (nameDiff) {return nameDiff;}
  return a.groupId.localeCompare(b.groupId);
}

function compareTaskBatchTasks(a, b) {
  const priorityDiff = (Number(b?.priority) || 0) - (Number(a?.priority) || 0);
  if (priorityDiff) {return priorityDiff;}
  return a.title.localeCompare(b.title);
}

function getTaskDurationMin(task) {
  const duration = Number(task?.durationMin);
  return Number.isFinite(duration) && duration > 0 ? duration : 0;
}

export function getTaskBatchRows(tasks = []) {
  const rowsByGroupId = new Map();
  (tasks || []).forEach((task) => {
    if (!task || task.completed) {return;}
    const groupId = getScheduleGroupId(task);
    if (!groupId) {return;}
    if (!rowsByGroupId.has(groupId)) {
      rowsByGroupId.set(groupId, {
        groupId,
        groupName: getScheduleGroupName(task, groupId),
        taskCount: 0,
        totalDurationMin: 0,
        tasks: []
      });
    }
    const row = rowsByGroupId.get(groupId);
    row.tasks.push({
      id: task.id || "",
      title: getTaskTitle(task),
      priority: Number(task.priority) || 0
    });
    row.taskCount += 1;
    row.totalDurationMin += getTaskDurationMin(task);
  });
  return Array.from(rowsByGroupId.values())
    .map((row) => ({ ...row, tasks: row.tasks.sort(compareTaskBatchTasks) }))
    .sort(compareTaskBatchRows);
}

function buildTaskBatchTaskChip(task) {
  const chip = buildReportAssignmentTask(task, "report-task-batch-task");
  chip.draggable = true;
  chip.setAttribute("data-report-task-batch-task", task.id || "");
  chip.dataset.taskBatchTaskId = task.id || "";
  return chip;
}

function buildTaskBatchRow(row) {
  const item = document.createElement("li");
  item.className = "report-assignment-row";
  item.setAttribute("data-test-skedpal", "report-task-batch-row");
  item.setAttribute("data-report-task-batch-group", row.groupId);
  item.dataset.scheduleGroupId = row.groupId;
  item.dataset.scheduleGroupName = row.groupName;

  const header = document.createElement("div");
  header.className = "report-assignment-summary";
  header.setAttribute("data-test-skedpal", "report-task-batch-header");

  const name = document.createElement("div");
  name.className = "settings-list-name";
  name.setAttribute("data-test-skedpal", "report-task-batch-name");
  name.dataset.scheduleGroupId = row.groupId;
  name.dataset.scheduleGroupName = row.groupName;
  name.textContent = row.groupName;

  header.appendChild(name);
  header.appendChild(buildReportAssignmentMeta(row, "report-task-batch"));
  item.appendChild(header);

  const tasks = document.createElement("div");
  tasks.className = "report-assignment-tasks";
  tasks.setAttribute("data-test-skedpal", "report-task-batch-tasks");
  row.tasks.forEach((task) => {
    tasks.appendChild(buildTaskBatchTaskChip(task));
  });
  item.appendChild(tasks);
  return item;
}

export function buildTaskBatchesCard(rows = []) {
  const card = buildReportAssignmentPanel(
    "report-task-batches", "Task batches", "Tasks in a batch can be scheduled together within the task batch window."
  );

  if (!rows.length) {
    const empty = document.createElement("div");
    empty.className = "settings-list-empty";
    empty.setAttribute("data-test-skedpal", "report-task-batches-empty");
    empty.textContent = "No task batches.";
    card.appendChild(empty);
    return card;
  }

  const list = document.createElement("ul");
  list.className = "settings-list";
  list.setAttribute("data-test-skedpal", "report-task-batches-list");
  rows.forEach((row) => {
    list.appendChild(buildTaskBatchRow(row));
  });
  card.appendChild(list);
  return card;
}
