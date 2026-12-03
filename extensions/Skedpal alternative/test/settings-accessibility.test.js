import assert from "assert";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { describe, it } from "mocha";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, "..");

function readProjectFile(...segments) {
  return fs.readFileSync(path.join(projectRoot, ...segments), "utf8");
}

function readSettingsHelpRows(markup, section) {
  const rows = markup.matchAll(
    /data-test-skedpal="(?:general|scheduling)-[^"]+-label-row">\s*<label[^>]*\bfor="([^"]+)"[^>]*>[^<]+<\/label>\s*<button\s+type="button"\s+data-field-help\s+data-test-skedpal="([^"]+)"\s+aria-label="([^"]+)"\s+aria-description="([^"]+)"/g
  );
  return Array.from(rows, ([, control, testId, label, description]) => ({ control, testId, label, description }))
    .filter(({ testId }) => testId.startsWith(`${section}-`));
}

describe("settings accessibility", () => {
  it("includes accessible titles and live status regions in settings markup", () => {
    const markup = readProjectFile("pages", "partials", "app-shell.html");
    const modalsMarkup = readProjectFile("pages", "partials", "modals.html");

    assert.ok(markup.includes('data-test-skedpal="section-form-toggle"'));
    assert.ok(markup.includes('data-test-skedpal="section-form-toggle-label">Add section</span>'));
    assert.ok(markup.includes('aria-haspopup="dialog" aria-controls="section-modal"'));
    assert.match(modalsMarkup, /id="section-modal"[^>]*role="dialog"[^>]*aria-modal="true"[^>]*aria-labelledby="section-modal-title"/);
    assert.match(modalsMarkup, /type="submit" form="section-form"[^>]*>Add section<\/button>/);
    assert.ok(markup.includes('data-test-skedpal="task-background-select"'));
    assert.ok(markup.includes('aria-labelledby="appearance-task-colors-title"'));
    assert.ok(markup.includes('data-test-skedpal="google-calendar-connect"'));
    assert.ok(markup.includes('title="Sign in with Google Calendar"'));
    assert.ok(markup.includes('data-test-skedpal="google-calendar-refresh"'));
    assert.ok(markup.includes('title="Refresh calendars"'));
    assert.ok(markup.includes('data-test-skedpal="google-calendar-disconnect"'));
    assert.ok(markup.includes('title="Disconnect from Google Calendar"'));
    assert.ok(markup.includes('data-test-skedpal="google-calendar-section-toggle"'));
    assert.ok(markup.includes('title="Collapse Google Calendar"'));
    assert.ok(markup.includes('data-test-skedpal="google-calendar-section-content"'));
    assert.ok(markup.includes('data-test-skedpal="backup-now"'));
    assert.ok(markup.includes('title="Create backup now"'));
    assert.ok(markup.includes('data-test-skedpal="backup-import"'));
    assert.ok(markup.includes('title="Import backup JSON"'));
    assert.ok(markup.includes('data-test-skedpal="backup-status" role="status" aria-live="polite"'));
    assert.ok(markup.includes('data-test-skedpal="google-calendar-status" role="status" aria-live="polite"'));
    assert.ok(markup.includes('data-test-skedpal="horizon-input"'));
    assert.ok(markup.includes('aria-label="Planning window, in days"'));
    assert.ok(markup.includes('data-test-skedpal="schedule-group-window-input"'));
    assert.ok(markup.includes('aria-label="Task batch window, in days"'));
    assert.ok(markup.includes('data-test-skedpal="stale-one-off-task-days-input"'));
    assert.ok(markup.includes('aria-label="Days in backlog before a one-off task alert"'));
    assert.ok(markup.includes('data-test-skedpal="auto-sort-new-tasks-checkbox"'));
    assert.ok(markup.includes('data-test-skedpal="auto-sort-new-tasks-track"'));
    assert.ok(markup.includes('aria-label="Auto-sort new tasks"'));
    assert.ok(markup.includes('data-test-skedpal="sidebar-always-open-checkbox"'));
    assert.ok(markup.includes('data-test-skedpal="sidebar-always-open-track"'));
    assert.ok(markup.includes('aria-label="Keep sidebar open"'));
    assert.ok(markup.includes('data-test-skedpal="auto-reschedule-enabled-checkbox"'));
    assert.ok(markup.includes('data-test-skedpal="auto-reschedule-enabled-track"'));
    assert.ok(markup.includes('aria-label="Automatic scheduling"'));
    assert.ok(markup.includes('aria-label="Hours between automatic scheduling runs"'));
    assert.ok(markup.includes('data-test-skedpal="auto-reschedule-last-run-value"'));
    assert.ok(markup.includes('role="status"'));
    assert.ok(markup.includes('aria-live="polite"'));
    assert.ok(!markup.includes('title="Planning window, in days"'));
    assert.ok(!markup.includes('title="Auto-sort new tasks"'));
    assert.ok(!markup.includes('title="Auto reschedule interval in hours"'));
    assert.ok(markup.includes('data-test-skedpal="task-completion-sound-enabled-checkbox"'));
    assert.ok(markup.includes('role="switch"'));
    assert.ok(markup.includes('title="Enable task completion sound"'));
    assert.ok(markup.includes('data-test-skedpal="task-completion-sound-enabled-track"'));
    assert.ok(markup.includes('data-test-skedpal="animations-enabled-checkbox"'));
    assert.ok(markup.includes('title="Enable interface animations"'));
    assert.ok(markup.includes('data-test-skedpal="animations-enabled-track"'));
    assert.ok(markup.includes('data-test-skedpal="codex-chat-enabled-checkbox"'));
    assert.ok(markup.includes('title="Enable Codex Chat and Skills"'));
    assert.ok(markup.includes('data-test-skedpal="codex-chat-enabled-track"'));
    assert.ok(markup.includes('aria-label="Enable Codex Chat and Skills"'));
    assert.ok(markup.includes('data-test-skedpal="fix-grammar-enabled-checkbox"'));
    assert.ok(markup.includes('title="Enable Fix grammar"'));
    assert.ok(markup.includes('data-test-skedpal="fix-grammar-enabled-track"'));
    assert.ok(markup.includes('aria-label="Enable Fix grammar"'));
    assert.ok(!markup.includes('data-test-skedpal="chat-skills-enabled-checkbox"'));
    assert.ok(markup.includes('data-test-skedpal="notification-center-tab-notifications"'));
    assert.ok(!markup.includes('title="Show notifications"'));
    assert.ok(markup.includes('data-test-skedpal="notification-center-tab-activities"'));
    assert.ok(!markup.includes('title="Show activities"'));
    assert.ok(markup.includes('data-test-skedpal="task-bulk-edit-count"'));
    assert.ok(markup.includes('role="status"'));
    assert.ok(markup.includes('data-test-skedpal="scheduled-summary"'));
    assert.ok(modalsMarkup.includes('data-test-skedpal="task-organization-modal-status"'));
    assert.ok(modalsMarkup.includes('role="status"'));
    assert.ok(modalsMarkup.includes('aria-live="polite"'));
  });

  it("gives ambiguous General settings accessible help beside their labels in both sources", () => {
    const partial = readSettingsHelpRows(readProjectFile("pages", "partials", "app-shell.html"), "general");
    const index = readSettingsHelpRows(readProjectFile("pages", "index.html"), "general");

    assert.deepEqual(index, partial);
    assert.deepEqual(partial.map(({ control }) => control), [
      "auto-sort-new-tasks",
      "codex-chat-enabled",
      "fix-grammar-enabled",
      "notepad-auto-open-patterns",
      "notepad-auto-open-page-url",
      "stale-one-off-task-days"
    ]);
    const alert = partial.find(({ control }) => control === "stale-one-off-task-days");
    assert.match(alert.description, /unscheduled one-time task.*backlog/);
  });

  it("opens the labeled Fix grammar prompt dialog from an edit icon beside the switch", () => {
    const index = readProjectFile("pages", "index.html");
    const app = readProjectFile("pages", "partials", "app-shell.html");
    const modals = readProjectFile("pages", "partials", "modals.html");
    const actions = /data-test-skedpal="fix-grammar-actions"[\s\S]*?data-test-skedpal="fix-grammar-enabled-checkbox"/;
    const edit = /id="fix-grammar-prompt-edit"[\s\S]*?aria-label="Edit Fix grammar prompt"[\s\S]*?aria-haspopup="dialog"[\s\S]*?aria-controls="fix-grammar-prompt-dialog"/;
    for (const markup of [index, app]) {
      assert.match(markup.match(actions)?.[0] || "", edit);
      assert.doesNotMatch(markup, /fix-grammar-prompt-row/);
    }
    const dialog = /<div\s+id="fix-grammar-prompt-dialog"[\s\S]*?form="fix-grammar-prompt-form"[^>]*>[\s\S]*?<\/div>\s*<\/div>\s*<\/div>/;
    const markup = modals.match(dialog)?.[0] || "";
    assert.strictEqual(index.match(dialog)?.[0], markup);
    assert.match(markup, /aria-labelledby="fix-grammar-prompt-title"/);
    assert.match(markup, /role="dialog"/);
    assert.match(markup, /class="task-modal__header"[^>]*>[\s\S]*?class="dialog-close-btn"[\s\S]*?<\/div>\s*<form id="fix-grammar-prompt-form"/);
    assert.match(markup, /<\/form>\s*<div class="task-modal__actions task-modal__actions--fixed"[^>]*>[\s\S]*?<button type="submit" form="fix-grammar-prompt-form"/);
    assert.match(markup, /<label for="fix-grammar-prompt"/);
    assert.match(markup, /<textarea\s+id="fix-grammar-prompt"[\s\S]*?aria-describedby="fix-grammar-prompt-hint"/);
    assert.match(markup, /id="fix-grammar-prompt-hint"[^>]*>[^<]*restore the default/);
  });

  it("explains planning, batching, and automatic scheduling in both sources", () => {
    const partial = readSettingsHelpRows(readProjectFile("pages", "partials", "app-shell.html"), "scheduling");
    const index = readSettingsHelpRows(readProjectFile("pages", "index.html"), "scheduling");

    assert.deepEqual(index, partial);
    assert.deepEqual(partial.map(({ control }) => control), [
      "horizon", "schedule-group-window-days", "auto-reschedule-enabled", "auto-reschedule-hours"
    ]);
    const [planning, group, enabled, interval] = partial;
    assert.match(planning.description, /days ahead.*scheduling run/);
    assert.match(group.description, /4-day window.*Monday through Thursday.*same day/);
    assert.match(enabled.description, /in the background.*reschedule manually/);
    assert.match(interval.description, /every two hours.*Last run/);
  });

  it("keeps dynamic settings controls labeled in source", () => {
    const googleCalendarSource = readProjectFile("src", "ui", "settings-google-calendar.js");
    const googleCalendarLayoutSource = readProjectFile(
      "src",
      "ui",
      "settings-google-calendar-layout.js"
    );
    const googleCalendarDefaultSource = readProjectFile(
      "src",
      "ui",
      "settings-google-calendar-default.js"
    );
    const googleCalendarSyncSource = readProjectFile(
      "src",
      "ui",
      "settings-google-calendar-sync.js"
    );
    const googleCalendarToggleSource = readProjectFile(
      "src",
      "ui",
      "settings-google-calendar-toggle.js"
    );
    const templateSource = readProjectFile("src", "ui", "task-templates.js");
    const taskOrganizationSource = readProjectFile("src", "ui", "task-organization-modal.js");
    const notificationSource = readProjectFile("src", "ui", "notifications.js");
    const constantsSource = readProjectFile("src", "ui", "constants.js");
    const taskLinkEditorSource = readProjectFile("src", "ui", "tasks", "task-link-editor.js");

    assert.ok(googleCalendarSource.includes('checkbox.title = `Select ${calendarName}`;'));
    assert.ok(googleCalendarSource.includes('label: `Treat events from ${calendarName} as tasks`'));
    assert.ok(googleCalendarSource.includes('label: `Show ${calendarName} in allowed TimeMaps`'));
    assert.ok(googleCalendarSource.includes('datasetKey: "calendarTimemapToggle"'));
    assert.ok(googleCalendarLayoutSource.includes('input.setAttribute("aria-label", label);'));
    assert.ok(googleCalendarLayoutSource.includes('field.title = label;'));
    assert.ok(googleCalendarSource.includes('row.dataset.calendarExpanded = "false";'));
    assert.ok(!googleCalendarSource.includes("persistSettingsSafely(\n      { googleCalendarTaskSettings: settingsMap },\n      \"Failed to save calendar task settings.\"\n    );\n    renderCalendarList("));
    assert.ok(googleCalendarToggleSource.includes('expandedLabel: "Collapse Google Calendar"'));
    assert.ok(googleCalendarToggleSource.includes('collapsedLabel: "Show Google Calendar settings"'));
    assert.ok(googleCalendarLayoutSource.includes('data-test-skedpal", "google-calendar-list-header"'));
    assert.ok(googleCalendarLayoutSource.includes('testId: "google-calendar-advanced-toggle"'));
    assert.ok(googleCalendarLayoutSource.includes('testId: "google-calendar-remove-button"'));
    assert.ok(googleCalendarLayoutSource.includes('Expand advanced calendar settings'));
    assert.ok(googleCalendarLayoutSource.includes("Remove ${calendarName} from this app"));
    assert.ok(googleCalendarDefaultSource.includes('toggle.title = `Set ${calendarName} as the default calendar`;'));
    assert.ok(googleCalendarSyncSource.includes('label: `Sync scheduled events from ${calendarName}`'));
    assert.ok(googleCalendarSyncSource.includes('daysInput.title = `Number of days to sync from ${calendarName}`;'));
    assert.ok(templateSource.includes('dragHandle.setAttribute("data-skedpal-tooltip", "Drag to move");'));
    assert.ok(templateSource.includes('dragHandle.setAttribute("aria-label", "Drag to move");'));
    assert.ok(templateSource.includes('"data-template-subtask-drag-handle" : "data-template-drag-handle"'));
    assert.ok(templateSource.includes('"task-drag-handle__dot"'));
    assert.ok(taskLinkEditorSource.includes("handle.innerHTML = dragHandleIconSvg;"));
    assert.ok(constantsSource.includes('<circle cx="10" cy="10" r="4.25"></circle>'));
    assert.ok(!constantsSource.includes("A1.25 1.25"));
    assert.ok(templateSource.includes('title.setAttribute("data-skedpal-tooltip", title.textContent);'));
    assert.ok(taskOrganizationSource.includes('status.setAttribute("role", "status");'));
    assert.ok(taskOrganizationSource.includes('status.setAttribute("aria-live", "polite");'));
    assert.ok(taskOrganizationSource.includes('acceptBtn.title = "Accept suggestion";'));
    assert.ok(taskOrganizationSource.includes('rejectBtn.title = "Reject suggestion";'));
    assert.ok(notificationSource.includes('return `Notifications (${labelCount} ${noun})`;'));
    assert.ok(notificationSource.includes('setNodeAttribute(button, "aria-label", buttonLabel);'));
  });
});
