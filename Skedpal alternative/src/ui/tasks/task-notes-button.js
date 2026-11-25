import { noteIconSvg } from "../constants.js";
import { buildIconButton } from "../icon-button.js";

function getNotesButtonLabel(detailsOpen) {
  return detailsOpen ? "Hide notes" : "Show notes";
}

export function buildTaskNotesButton(taskId, detailsOpen) {
  const button = buildIconButton({
    label: getNotesButtonLabel(detailsOpen),
    iconSvg: noteIconSvg,
    className: "task-notes-btn",
    dataset: { toggleTaskDetails: taskId },
    testId: "task-notes-btn",
    iconTestId: "task-notes-icon",
    labelTestId: "task-notes-btn-label"
  });
  button.setAttribute("aria-pressed", detailsOpen ? "true" : "false");
  return button;
}

export function updateTaskNotesButtonState(button, detailsOpen) {
  const label = getNotesButtonLabel(detailsOpen);
  button.setAttribute("data-skedpal-tooltip", label);
  button.setAttribute("aria-label", label);
  button.setAttribute("aria-pressed", detailsOpen ? "true" : "false");
  const srOnlyLabel = button.querySelector?.('[data-test-skedpal="task-notes-btn-label"]');
  if (srOnlyLabel) {srOnlyLabel.textContent = label;}
}
