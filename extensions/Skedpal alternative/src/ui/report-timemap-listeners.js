import {
  clearReportTimeMapDragState,
  handleReportTimeMapDragEnd,
  handleReportTimeMapDragLeave,
  handleReportTimeMapDragOver,
  handleReportTimeMapDragStart,
  handleReportTimeMapDrop
} from "./report-timemap-actions.js";

export function setupReportTimeMapListeners(reportList) {
  if (!reportList) {return () => {};}
  reportList.addEventListener("dragstart", handleReportTimeMapDragStart);
  reportList.addEventListener("dragover", handleReportTimeMapDragOver);
  reportList.addEventListener("dragleave", handleReportTimeMapDragLeave);
  reportList.addEventListener("drop", handleReportTimeMapDrop);
  reportList.addEventListener("dragend", handleReportTimeMapDragEnd);
  return () => {
    reportList.removeEventListener("dragstart", handleReportTimeMapDragStart);
    reportList.removeEventListener("dragover", handleReportTimeMapDragOver);
    reportList.removeEventListener("dragleave", handleReportTimeMapDragLeave);
    reportList.removeEventListener("drop", handleReportTimeMapDrop);
    reportList.removeEventListener("dragend", handleReportTimeMapDragEnd);
    clearReportTimeMapDragState();
  };
}
