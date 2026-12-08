import { ADD_TASK_ROW_TEST_ID } from "../constants.js";

function isTaskAddRow(node) {
  return node?.getAttribute?.("data-test-skedpal") === ADD_TASK_ROW_TEST_ID;
}

export function restoreTaskAddRowFooterPosition(zone) {
  if (!zone?.appendChild) {return;}
  const addRows = [...(zone.children || [])].filter(isTaskAddRow);
  addRows.forEach((addRow) => zone.appendChild(addRow));
}

export function handleTaskSortableChange(event) {
  restoreTaskAddRowFooterPosition(event?.to);
}
