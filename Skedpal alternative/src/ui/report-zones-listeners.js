import {
  clearReportZoneDragState,
  handleReportZoneDragEnd,
  handleReportZoneDragLeave,
  handleReportZoneDragOver,
  handleReportZoneDragStart,
  handleReportZoneDrop
} from "./report-zones-actions.js";

export function setupReportZoneListeners(reportList) {
  if (!reportList) {return () => {};}
  reportList.addEventListener("dragstart", handleReportZoneDragStart);
  reportList.addEventListener("dragover", handleReportZoneDragOver);
  reportList.addEventListener("dragleave", handleReportZoneDragLeave);
  reportList.addEventListener("drop", handleReportZoneDrop);
  reportList.addEventListener("dragend", handleReportZoneDragEnd);
  return () => {
    reportList.removeEventListener("dragstart", handleReportZoneDragStart);
    reportList.removeEventListener("dragover", handleReportZoneDragOver);
    reportList.removeEventListener("dragleave", handleReportZoneDragLeave);
    reportList.removeEventListener("drop", handleReportZoneDrop);
    reportList.removeEventListener("dragend", handleReportZoneDragEnd);
    clearReportZoneDragState();
  };
}
