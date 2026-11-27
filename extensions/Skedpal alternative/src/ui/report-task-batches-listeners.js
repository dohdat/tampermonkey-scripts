import {
  clearReportTaskBatchDragState,
  handleReportTaskBatchDragEnd,
  handleReportTaskBatchDragLeave,
  handleReportTaskBatchDragOver,
  handleReportTaskBatchDragStart,
  handleReportTaskBatchDrop
} from "./report-task-batches-actions.js";

export function setupReportTaskBatchListeners(reportList) {
  if (!reportList) {return () => {};}
  reportList.addEventListener("dragstart", handleReportTaskBatchDragStart);
  reportList.addEventListener("dragover", handleReportTaskBatchDragOver);
  reportList.addEventListener("dragleave", handleReportTaskBatchDragLeave);
  reportList.addEventListener("drop", handleReportTaskBatchDrop);
  reportList.addEventListener("dragend", handleReportTaskBatchDragEnd);
  return () => {
    reportList.removeEventListener("dragstart", handleReportTaskBatchDragStart);
    reportList.removeEventListener("dragover", handleReportTaskBatchDragOver);
    reportList.removeEventListener("dragleave", handleReportTaskBatchDragLeave);
    reportList.removeEventListener("drop", handleReportTaskBatchDrop);
    reportList.removeEventListener("dragend", handleReportTaskBatchDragEnd);
    clearReportTaskBatchDragState();
  };
}
