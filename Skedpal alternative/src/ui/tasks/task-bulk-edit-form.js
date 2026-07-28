import { TIME_MAP_MODE_KEEP, TIME_MAP_MODE_REPLACE, domRefs } from "../constants.js";
import { formatMinutesInputValue } from "../duration-utils.js";

export const BULK_EDIT_DATE_MODE_KEEP = "keep";
export const BULK_EDIT_DATE_MODE_CLEAR = "clear";
export const BULK_EDIT_DATE_MODE_SET = "set";

export function getBulkEditNodes() {
  return {
    banner: domRefs.taskBulkEditBanner,
    count: domRefs.taskBulkEditCount,
    reminderBtn: domRefs.taskBulkEditReminderBtn,
    applyBtn: domRefs.taskBulkEditApplyBtn,
    cancelBtn: domRefs.taskBulkEditCancelBtn,
    closeBtn: domRefs.taskBulkEditCloseBtn,
    priorityInput: domRefs.taskBulkEditPriorityInput,
    deadlineInput: domRefs.taskBulkEditDeadlineInput,
    deadlineClearBtn: domRefs.taskBulkEditDeadlineClearBtn,
    startFromInput: domRefs.taskBulkEditStartFromInput,
    startFromClearBtn: domRefs.taskBulkEditStartFromClearBtn,
    durationInput: domRefs.taskBulkEditDurationInput,
    durationSyncBtn: domRefs.taskBulkEditDurationSyncBtn,
    durationIncreaseBtn: domRefs.taskBulkEditDurationIncreaseBtn,
    durationDecreaseBtn: domRefs.taskBulkEditDurationDecreaseBtn,
    minBlockInput: domRefs.taskBulkEditMinBlockInput,
    minBlockIncreaseBtn: domRefs.taskBulkEditMinBlockIncreaseBtn,
    minBlockDecreaseBtn: domRefs.taskBulkEditMinBlockDecreaseBtn,
    timeMapMode: domRefs.taskBulkEditTimeMapMode,
    zoneInput: domRefs.taskBulkEditZoneInput,
    taskBatchInput: domRefs.taskBulkEditTaskBatchInput,
    moveToTrigger: domRefs.taskBulkEditMoveToTrigger,
    moveToSummary: domRefs.taskBulkEditMoveToSummary,
    moveToPanel: domRefs.taskBulkEditMoveToPanel,
    moveToSearchInput: domRefs.taskBulkEditMoveToSearchInput,
    moveToInput: domRefs.taskBulkEditMoveToInput,
    moveToOptions: domRefs.taskBulkEditMoveToOptions,
    moveToEmptyState: domRefs.taskBulkEditMoveToEmptyState,
    timeMapOptions: domRefs.taskBulkEditTimeMapOptions
  };
}

function setTimeMapOptionsEnabled(container, enabled) {
  if (!container) {return;}
  const wrap = container.closest?.('[data-test-skedpal="task-bulk-edit-timemap-wrap"]');
  if (wrap) {
    wrap.classList.toggle("hidden", !enabled);
  }
  const inputs = container.querySelectorAll("input[type='checkbox']");
  inputs.forEach((input) => {
    input.disabled = !enabled;
  });
}

export function updateTimeMapMode(nodes) {
  if (!nodes?.timeMapMode || !nodes.timeMapOptions) {return;}
  setTimeMapOptionsEnabled(
    nodes.timeMapOptions,
    (nodes.timeMapMode.value || TIME_MAP_MODE_KEEP) === TIME_MAP_MODE_REPLACE
  );
}

export function syncBulkEditDurationHelper(nodes) {
  formatMinutesInputValue(nodes?.durationInput, { allowBlank: true });
}

export function syncBulkEditMinBlockHelper(nodes) {
  formatMinutesInputValue(nodes?.minBlockInput, { allowBlank: true });
}

export function getBulkEditDateMode(input) {
  return input?.dataset?.bulkEditDateMode || BULK_EDIT_DATE_MODE_KEEP;
}

export function setBulkEditDateMode(input, mode) {
  if (!input?.dataset) {return;}
  input.dataset.bulkEditDateMode = mode;
  input.placeholder = mode === BULK_EDIT_DATE_MODE_CLEAR ? "Clear" : "Keep";
}

export function syncBulkEditDateField(input, clearButton) {
  if (!input || !clearButton) {return;}
  const hasValue = Boolean((input.value || "").trim());
  clearButton.classList.remove("hidden");
  if (hasValue && getBulkEditDateMode(input) !== BULK_EDIT_DATE_MODE_SET) {
    setBulkEditDateMode(input, BULK_EDIT_DATE_MODE_SET);
    return;
  }
  if (!hasValue && getBulkEditDateMode(input) === BULK_EDIT_DATE_MODE_SET) {
    setBulkEditDateMode(input, BULK_EDIT_DATE_MODE_KEEP);
  }
}
