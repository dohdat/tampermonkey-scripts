import { REMINDER_CADENCE_REPEAT } from "../constants.js";
import { buildIconButton } from "../icon-button.js";
import { buildReminderLabel } from "./task-reminder-preview.js";

function buildReminderRemoveButton(options = {}) {
  const dataset = {};
  if (options.reminderId) {
    dataset.reminderRemoveId = options.reminderId;
  }
  if (Number.isFinite(options.pendingDay) && options.pendingDay > 0) {
    dataset.reminderPendingDay = options.pendingDay;
    dataset.reminderPendingCadence = options.pendingCadence || "";
  }
  return buildIconButton({
    label: "Remove reminder",
    preset: "delete",
    className: "task-reminder-remove-btn",
    dataset,
    testId: "task-reminder-remove",
    iconTestId: "task-reminder-remove-icon",
    labelTestId: "task-reminder-remove-label"
  });
}

export function buildExistingReminderRow(entry) {
  const row = document.createElement("div");
  row.className = "task-reminder-row";
  row.setAttribute("data-test-skedpal", "task-reminder-existing-item");

  const label = document.createElement("span");
  label.textContent = buildReminderLabel(entry);
  label.setAttribute("data-test-skedpal", "task-reminder-existing-label");
  row.appendChild(label);

  if (entry.dismissedAt) {
    const dismissed = document.createElement("span");
    dismissed.className = "task-reminder-caption";
    dismissed.textContent = "Dismissed";
    dismissed.setAttribute("data-test-skedpal", "task-reminder-existing-dismissed");
    row.appendChild(dismissed);
  }
  row.appendChild(buildReminderRemoveButton({ reminderId: entry.id }));
  return row;
}

export function buildPendingReminderRow(entry) {
  const row = document.createElement("div");
  row.className = "task-reminder-row";
  row.setAttribute("data-test-skedpal", "task-reminder-pending-item");

  const label = document.createElement("span");
  label.textContent = buildReminderLabel(entry);
  label.setAttribute("data-test-skedpal", "task-reminder-pending-label");
  row.appendChild(label);

  const badge = document.createElement("span");
  badge.className = "task-reminder-pending-badge";
  badge.textContent = "Unsaved";
  badge.setAttribute("data-test-skedpal", "task-reminder-pending-badge");
  row.appendChild(badge);
  row.appendChild(
    buildReminderRemoveButton({
      pendingDay: entry.days,
      pendingCadence: entry.cadence === REMINDER_CADENCE_REPEAT ? entry.cadence : ""
    })
  );

  return row;
}
