import { clockIconSvg } from "./constants.js";
import { buildIconButton } from "./icon-button.js";
import {
  hasTaskTimeMapOverride,
  readSubsectionTimeMapOverrides,
  readTaskTimeMapOverrides
} from "./tasks/task-timemap-overrides-state.js";

export function buildTaskTimeMapOverrideAction(tm, isSelected) {
  if (!isSelected) {return null;}
  const hasOverride = hasTaskTimeMapOverride(readTaskTimeMapOverrides(), tm.id);
  return buildIconButton({
    label: hasOverride ? "Edit task TimeMap override" : "Customize this task TimeMap",
    iconSvg: clockIconSvg,
    className: `task-timemap-override-btn${hasOverride ? " task-timemap-override-btn--active" : ""}`,
    dataset: { taskTimemapOverride: tm.id },
    testId: "task-timemap-override",
    iconTestId: "task-timemap-override-icon",
    labelTestId: "task-timemap-override-label",
    color: hasOverride ? tm.color : ""
  });
}

export function buildSubsectionTimeMapOverrideAction(tm, isSelected) {
  if (!isSelected) {return null;}
  const hasOverride = hasTaskTimeMapOverride(readSubsectionTimeMapOverrides(), tm.id);
  return buildIconButton({
    label: hasOverride ? "Edit subsection TimeMap override" : "Customize this subsection TimeMap",
    iconSvg: clockIconSvg,
    className: `task-timemap-override-btn${hasOverride ? " task-timemap-override-btn--active" : ""}`,
    dataset: { subsectionTimemapOverride: tm.id },
    testId: "subsection-timemap-override",
    iconTestId: "subsection-timemap-override-icon",
    labelTestId: "subsection-timemap-override-label",
    color: hasOverride ? tm.color : ""
  });
}
