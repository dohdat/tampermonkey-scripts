import { TASK_FIELD_LABELS, TASK_REPEAT_SCHEDULE_LABELS } from "../constants.js";
import { buildTaskDetailClearButton, buildTaskDetailSelect } from "./task-card-detail-controls.js";

const TASK_DETAIL_REPEAT_CURRENT_VALUE = "__current__";
const TASK_DETAIL_CUSTOM_REPEAT_VALUE = "__custom__";

function buildRepeatSelect(repeatSummary, isRepeating) {
  const select = buildTaskDetailSelect("task-repeat-select", "task-detail-repeat-select");
  const currentOption = document.createElement("option");
  currentOption.value = TASK_DETAIL_REPEAT_CURRENT_VALUE;
  currentOption.textContent = repeatSummary;
  currentOption.setAttribute("data-test-skedpal", "task-detail-repeat-option-current");
  select.appendChild(currentOption);
  const customOption = document.createElement("option");
  customOption.value = TASK_DETAIL_CUSTOM_REPEAT_VALUE;
  customOption.textContent = isRepeating ? TASK_REPEAT_SCHEDULE_LABELS.edit : TASK_REPEAT_SCHEDULE_LABELS.create;
  customOption.setAttribute("data-test-skedpal", "task-detail-repeat-option-custom");
  select.appendChild(customOption);
  select.value = TASK_DETAIL_REPEAT_CURRENT_VALUE;
  return select;
}

export function buildRepeatDetailItem({
  buildDetailItemElement,
  iconSvg,
  repeatSummary,
  isRepeating,
  onClear,
  onCustom,
  disableInteractions = false
}) {
  const { item, valueEl } = buildDetailItemElement({
    key: "repeat",
    label: TASK_FIELD_LABELS.repeat,
    iconSvg,
    valueTestId: "task-repeat"
  });
  valueEl.textContent = "";
  const select = buildRepeatSelect(repeatSummary, isRepeating);
  const clearBtn = buildTaskDetailClearButton("Clear repeat", "task-repeat-clear");
  valueEl.appendChild(select);
  if (isRepeating) {valueEl.appendChild(clearBtn);}

  function handleClearClick(event) {
    event.preventDefault();
    onClear();
  }

  async function handleRepeatChange() {
    if (select.value !== TASK_DETAIL_CUSTOM_REPEAT_VALUE) {return;}
    select.value = TASK_DETAIL_REPEAT_CURRENT_VALUE;
    await onCustom?.();
  }

  if (!disableInteractions) {
    select.addEventListener("change", handleRepeatChange);
    select.addEventListener("input", handleRepeatChange);
    if (isRepeating) {clearBtn.addEventListener("click", handleClearClick);}
  }

  return {
    item,
    cleanup: () => {
      if (disableInteractions) {return;}
      select.removeEventListener("change", handleRepeatChange);
      select.removeEventListener("input", handleRepeatChange);
      if (isRepeating) {clearBtn.removeEventListener("click", handleClearClick);}
    }
  };
}
