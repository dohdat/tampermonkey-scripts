import { closeIconSvg, editIconSvg } from "../constants.js";
import { buildIconButton } from "../icon-button.js";

export function buildTaskDetailClearButton(label, testId) {
  return buildIconButton({
    label,
    testId,
    iconSvg: closeIconSvg,
    className: "task-detail-icon-btn",
    iconTestId: `${testId}-icon`,
    labelTestId: `${testId}-label`
  });
}

export function buildReminderDeleteButton(taskId, reminderId, { disabled = false } = {}) {
  const button = buildIconButton({
    preset: "delete",
    label: "Remove reminder",
    className: "task-detail-icon-btn",
    dataset: { deleteTaskReminder: taskId, deleteTaskReminderId: reminderId },
    testId: "task-reminder-delete",
    iconTestId: "task-reminder-delete-icon",
    labelTestId: "task-reminder-delete-label"
  });
  button.disabled = disabled;
  return button;
}

export function buildTaskDetailEditButton({ label, testId, dataset, disabled }) {
  const button = buildIconButton({
    label,
    testId,
    iconSvg: editIconSvg,
    className: "task-detail-icon-btn",
    dataset,
    iconTestId: `${testId}-icon`,
    labelTestId: `${testId}-label`
  });
  button.disabled = disabled;
  return button;
}

export function buildTaskDetailMenuButton({ anchor, label, testId, panelKey, taskId, disabled }) {
  anchor.setAttribute("data-task-detail-menu-anchor", "true");
  const button = buildTaskDetailEditButton({
    label, testId, disabled,
    dataset: { taskDetailMenu: panelKey, taskDetailMenuTaskId: taskId }
  });
  button.setAttribute("aria-haspopup", "menu");
  button.setAttribute("aria-expanded", "false");
  return button;
}

export function buildTaskDetailSelect(className, testId) {
  const select = document.createElement("select");
  select.className = `task-detail-select ${className}`;
  select.setAttribute("data-test-skedpal", testId);

  const button = document.createElement("button");
  button.type = "button";
  button.setAttribute("data-test-skedpal", `${testId}-trigger`);
  const label = document.createElement("selectedcontent");
  label.setAttribute("data-test-skedpal", `${testId}-label`);
  button.appendChild(label);
  select.appendChild(button);
  return select;
}
