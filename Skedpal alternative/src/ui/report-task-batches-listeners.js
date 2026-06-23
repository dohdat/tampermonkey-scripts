import {
  clearReportTaskBatchDragState,
  handleReportTaskBatchDragEnd,
  handleReportTaskBatchDragLeave,
  handleReportTaskBatchDragOver,
  handleReportTaskBatchDragStart,
  handleReportTaskBatchDrop,
  handleReportTaskBatchNameChange
} from "./report-task-batches-actions.js";

function handleReportTaskBatchChangeEvent(event) {
  void handleReportTaskBatchNameChange(event);
}

export function setupReportTaskBatchListeners(reportList) {
  if (!reportList) {return () => {};}
  reportList.addEventListener("change", handleReportTaskBatchChangeEvent);
  reportList.addEventListener("dragstart", handleReportTaskBatchDragStart);
  reportList.addEventListener("dragover", handleReportTaskBatchDragOver);
  reportList.addEventListener("dragleave", handleReportTaskBatchDragLeave);
  reportList.addEventListener("drop", handleReportTaskBatchDrop);
  reportList.addEventListener("dragend", handleReportTaskBatchDragEnd);
  return () => {
    reportList.removeEventListener("change", handleReportTaskBatchChangeEvent);
    reportList.removeEventListener("dragstart", handleReportTaskBatchDragStart);
    reportList.removeEventListener("dragover", handleReportTaskBatchDragOver);
    reportList.removeEventListener("dragleave", handleReportTaskBatchDragLeave);
    reportList.removeEventListener("drop", handleReportTaskBatchDrop);
    reportList.removeEventListener("dragend", handleReportTaskBatchDragEnd);
    clearReportTaskBatchDragState();
  };
}
