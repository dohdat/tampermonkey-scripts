import { TASK_SCHEDULE_GROUP_MODE_SAME_DAY } from "../constants.js";
import { collectTaskBatches } from "../task-batches.js";

const BULK_EDIT_TASK_BATCH_NONE_VALUE = "__skedpal_no_task_batch";

function appendBulkEditTaskBatchOption(select, value, label, testAttr, batch = null) {
  const option = document.createElement("option");
  option.value = value;
  option.textContent = label;
  option.setAttribute("data-test-skedpal", testAttr);
  if (batch) {
    option.dataset.taskBatchId = batch.id;
    option.dataset.taskBatchName = batch.name;
  }
  select.appendChild(option);
}

function findTaskBatchOption(select, value) {
  return [...(select?.children || [])].find((option) => option.value === value) || null;
}

export function renderBulkEditTaskBatchOptions(select, tasks, settings) {
  if (!select) {return;}
  select.innerHTML = "";
  appendBulkEditTaskBatchOption(select, "", "Keep", "task-bulk-edit-task-batch-option-keep");
  appendBulkEditTaskBatchOption(
    select,
    BULK_EDIT_TASK_BATCH_NONE_VALUE,
    "No task batch",
    "task-bulk-edit-task-batch-option-none"
  );
  collectTaskBatches(tasks, settings).forEach((batch) => {
    appendBulkEditTaskBatchOption(
      select,
      batch.id,
      batch.name,
      "task-bulk-edit-task-batch-option",
      batch
    );
  });
  select.value = "";
}

export function parseBulkEditTaskBatchValue(value, select = null) {
  if (!value) {return undefined;}
  if (value === BULK_EDIT_TASK_BATCH_NONE_VALUE) {
    return { scheduleGroupId: "", scheduleGroupName: "", scheduleGroupMode: "" };
  }
  const option = findTaskBatchOption(select, value);
  const name = String(option?.dataset?.taskBatchName || option?.textContent || "").trim();
  if (!name) {return undefined;}
  return {
    scheduleGroupId: value,
    scheduleGroupName: name,
    scheduleGroupMode: TASK_SCHEDULE_GROUP_MODE_SAME_DAY
  };
}

function normalizeTaskBatchUpdate(taskBatch) {
  if (taskBatch === undefined) {return undefined;}
  const scheduleGroupId = String(taskBatch.scheduleGroupId || "");
  return {
    scheduleGroupId,
    scheduleGroupName: String(taskBatch.scheduleGroupName || ""),
    scheduleGroupMode: scheduleGroupId ? taskBatch.scheduleGroupMode : ""
  };
}

function readTaskBatchFields(task) {
  return {
    scheduleGroupId: task.scheduleGroupId || "",
    scheduleGroupName: task.scheduleGroupName || "",
    scheduleGroupMode: task.scheduleGroupMode || ""
  };
}

function taskBatchFieldsMatch(left, right) {
  return left.scheduleGroupId === right.scheduleGroupId &&
    left.scheduleGroupName === right.scheduleGroupName &&
    left.scheduleGroupMode === right.scheduleGroupMode;
}

export function applyBulkEditTaskBatchUpdate(next, task, taskBatch) {
  const update = normalizeTaskBatchUpdate(taskBatch);
  if (update === undefined) {return false;}
  if (taskBatchFieldsMatch(readTaskBatchFields(task), update)) {return false;}
  next.scheduleGroupId = update.scheduleGroupId;
  next.scheduleGroupName = update.scheduleGroupName;
  next.scheduleGroupMode = update.scheduleGroupMode;
  return true;
}
