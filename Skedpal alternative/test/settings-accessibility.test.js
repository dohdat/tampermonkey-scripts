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

describe("settings accessibility", () => {
  it("includes accessible titles and live status regions in settings markup", () => {
    const markup = readProjectFile("pages", "partials", "app-shell.html");

    assert.ok(markup.includes('data-test-skedpal="section-form-toggle"'));
    assert.ok(markup.includes('title="Add a new section"'));
    assert.ok(markup.includes('data-test-skedpal="task-background-select"'));
    assert.ok(markup.includes('title="Choose how task and calendar cards are colored"'));
    assert.ok(markup.includes('data-test-skedpal="google-calendar-connect"'));
    assert.ok(markup.includes('title="Connect to Google Calendar"'));
    assert.ok(markup.includes('data-test-skedpal="google-calendar-refresh"'));
    assert.ok(markup.includes('title="Refresh Google Calendar list"'));
    assert.ok(markup.includes('data-test-skedpal="google-calendar-disconnect"'));
    assert.ok(markup.includes('title="Disconnect Google Calendar"'));
    assert.ok(markup.includes('data-test-skedpal="backup-now"'));
    assert.ok(markup.includes('title="Create a backup now"'));
    assert.ok(markup.includes('data-test-skedpal="backup-import"'));
    assert.ok(markup.includes('title="Import a backup JSON file"'));
    assert.ok(markup.includes('data-test-skedpal="backup-status" role="status" aria-live="polite"'));
    assert.ok(markup.includes('data-test-skedpal="google-calendar-status" role="status" aria-live="polite"'));
    assert.ok(markup.includes('data-test-skedpal="horizon-input"'));
    assert.ok(markup.includes('title="Scheduling horizon in days"'));
    assert.ok(markup.includes('data-test-skedpal="auto-sort-new-tasks-checkbox"'));
    assert.ok(markup.includes('title="Automatically sort new tasks"'));
  });

  it("keeps dynamic settings controls labeled in source", () => {
    const googleCalendarSource = readProjectFile("src", "ui", "settings-google-calendar.js");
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
    const templateSource = readProjectFile("src", "ui", "task-templates.js");

    assert.ok(googleCalendarSource.includes('checkbox.title = `Select ${calendarName}`;'));
    assert.ok(googleCalendarSource.includes('taskToggle.title = `Treat events from ${calendarName} as tasks`;'));
    assert.ok(googleCalendarSource.includes('summary.title = "Show advanced calendar settings";'));
    assert.ok(googleCalendarDefaultSource.includes('toggle.title = `Set ${calendarName} as the default calendar`;'));
    assert.ok(googleCalendarSyncSource.includes('syncToggle.title = `Sync scheduled events from ${calendarName}`;'));
    assert.ok(googleCalendarSyncSource.includes('daysInput.title = `Number of days to sync from ${calendarName}`;'));
    assert.ok(templateSource.includes('dragHandle.title = "Drag subtask";'));
    assert.ok(templateSource.includes('dragHandle.title = "Drag template";'));
    assert.ok(templateSource.includes("title.title = title.textContent;"));
    assert.ok(templateSource.includes("label.title = label.textContent;"));
  });
});
