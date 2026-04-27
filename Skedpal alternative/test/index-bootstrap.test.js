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

describe("index bootstrap", () => {
  it("inlines the app shell and modals instead of fetching partials at runtime", () => {
    const markup = readProjectFile("pages", "index.html");

    assert.ok(markup.includes('data-test-skedpal="app-shell"'));
    assert.ok(markup.includes('data-test-skedpal="task-form-wrap"'));
    assert.ok(markup.includes('src="../src/ui/page.js"'));
    assert.ok(!markup.includes("bootstrap.js"));
    assert.ok(!markup.includes('id="app-shell-root"'));
    assert.ok(!markup.includes('id="modals-root"'));
  });

  it("includes the Google Calendar banner reminder setting in the loaded shell", () => {
    const markup = readProjectFile("pages", "index.html");

    assert.ok(markup.includes('data-test-skedpal="google-calendar-event-reminder-label"'));
    assert.ok(markup.includes('id="google-calendar-event-reminder-minutes"'));
    assert.ok(markup.includes("Default reminder"));
  });
});
