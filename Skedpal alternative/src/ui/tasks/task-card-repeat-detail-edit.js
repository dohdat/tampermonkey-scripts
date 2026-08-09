const TASK_DETAIL_REPEAT_CURRENT_VALUE = "__current__";
const TASK_DETAIL_CUSTOM_REPEAT_VALUE = "__custom__";
const TASK_DETAIL_CUSTOM_REPEAT_LABEL = "Custom...";

function buildRepeatSelect(repeatSummary) {
  const select = document.createElement("select");
  select.className = "task-detail-select task-repeat-select";
  select.setAttribute("data-test-skedpal", "task-detail-repeat-select");
  const currentOption = document.createElement("option");
  currentOption.value = TASK_DETAIL_REPEAT_CURRENT_VALUE;
  currentOption.textContent = repeatSummary;
  currentOption.setAttribute("data-test-skedpal", "task-detail-repeat-option-current");
  select.appendChild(currentOption);
  const customOption = document.createElement("option");
  customOption.value = TASK_DETAIL_CUSTOM_REPEAT_VALUE;
  customOption.textContent = TASK_DETAIL_CUSTOM_REPEAT_LABEL;
  customOption.setAttribute("data-test-skedpal", "task-detail-repeat-option-custom");
  select.appendChild(customOption);
  select.value = TASK_DETAIL_REPEAT_CURRENT_VALUE;
  return select;
}

function buildRepeatClearButton() {
  const clearBtn = document.createElement("button");
  clearBtn.type = "button";
  clearBtn.className = "task-detail-clear-btn";
  clearBtn.setAttribute("aria-label", "Clear repeat");
  clearBtn.setAttribute("data-test-skedpal", "task-repeat-clear");
  clearBtn.textContent = "x";
  return clearBtn;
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
    label: "Repeat",
    iconSvg,
    valueTestId: "task-repeat"
  });
  valueEl.textContent = "";
  const select = buildRepeatSelect(repeatSummary);
  const clearBtn = buildRepeatClearButton();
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
