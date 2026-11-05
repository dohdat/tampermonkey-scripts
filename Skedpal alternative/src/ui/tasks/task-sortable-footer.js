import { ADD_TASK_ROW_TEST_ID, TASK_FUTURE_START_SEPARATOR_TEST_ID } from "../constants.js";

function isTaskAddRow(node) {
  return node?.getAttribute?.("data-test-skedpal") === ADD_TASK_ROW_TEST_ID;
}

function getFutureStartSeparator(zone) {
  return [...(zone?.children || [])].find(
    (node) => node?.getAttribute?.("data-test-skedpal") === TASK_FUTURE_START_SEPARATOR_TEST_ID
  ) || null;
}

export function restoreTaskAddRowFooterPosition(zone) {
  if (!zone?.appendChild) {return;}
  const addRows = [...(zone.children || [])].filter(isTaskAddRow);
  const futureStartSeparator = getFutureStartSeparator(zone);
  addRows.forEach((addRow) => {
    if (futureStartSeparator && zone.insertBefore) {
      zone.insertBefore(addRow, futureStartSeparator);
      return;
    }
    zone.appendChild(addRow);
  });
}

export function handleTaskSortableChange(event) {
  restoreTaskAddRowFooterPosition(event?.to);
}
