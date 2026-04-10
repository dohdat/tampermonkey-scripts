import { REMINDER_CADENCE_REPEAT, removeIconSvg } from "../constants.js";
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
    iconSvg: removeIconSvg,
    className: "task-reminder-remove-btn",
    dataset,
    testId: "task-reminder-remove",
    iconTestId: "task-reminder-remove-icon",
    labelTestId: "task-reminder-remove-label"
  });
}

export function buildExistingReminderRow(entry) {
  const row = document.createElement("div");
  row.className =
    "task-reminder-row flex items-center justify-between gap-2 rounded-lg border-slate-800 bg-slate-950/60 px-3 py-2 text-xs text-slate-300";
  row.setAttribute("data-test-skedpal", "task-reminder-existing-item");

  const label = document.createElement("span");
  label.textContent = buildReminderLabel(entry);
  label.setAttribute("data-test-skedpal", "task-reminder-existing-label");
  row.appendChild(label);
  row.appendChild(buildReminderRemoveButton({ reminderId: entry.id }));

  if (entry.dismissedAt) {
    const dismissed = document.createElement("span");
    dismissed.className = "text-slate-500";
    dismissed.textContent = "Dismissed";
    dismissed.setAttribute("data-test-skedpal", "task-reminder-existing-dismissed");
    row.appendChild(dismissed);
  }
  return row;
}

export function buildPendingReminderRow(entry) {
  const row = document.createElement("div");
  row.className =
    "task-reminder-row task-reminder-row--pending flex items-center justify-between gap-2 rounded-lg border-slate-800 bg-slate-950/40 px-3 py-2 text-xs text-slate-300";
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
