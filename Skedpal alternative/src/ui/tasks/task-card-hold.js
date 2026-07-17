import { SUBSECTION_HOLD_UNTIL_RELEASE } from "../constants.js";

const DATE_ONLY_VALUE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export function formatTaskOnHoldLabel(holdUntil) {
  if (!holdUntil) {return "On hold";}
  if (holdUntil === SUBSECTION_HOLD_UNTIL_RELEASE) {return "On hold until release";}
  if (DATE_ONLY_VALUE_PATTERN.test(holdUntil)) {return `On hold until ${holdUntil}`;}
  const date = new Date(holdUntil);
  if (!Number.isNaN(date.getTime())) {
    return `On hold until ${date.toLocaleString(undefined, {
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit"
    })}`;
  }
  return `On hold until ${holdUntil}`;
}

export function getTaskOnHoldReleaseOptions(onHoldInfo) {
  return {
    onHoldReleaseTaskId:
      onHoldInfo && typeof onHoldInfo.sourceTaskId === "string" ? onHoldInfo.sourceTaskId : "",
    onHoldReleaseSectionId:
      onHoldInfo && typeof onHoldInfo.sourceSectionId === "string" ? onHoldInfo.sourceSectionId : "",
    onHoldReleaseSubsectionId:
      onHoldInfo && typeof onHoldInfo.sourceSubsectionId === "string" ? onHoldInfo.sourceSubsectionId : ""
  };
}
