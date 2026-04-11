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

describe("app shell layout", () => {
  it("omits the unused Today navigation and view", () => {
    const markup = readProjectFile("pages", "partials", "app-shell.html");

    assert.ok(!markup.includes('data-view="today"'));
    assert.ok(!markup.includes('data-test-skedpal="nav-today"'));
    assert.ok(!markup.includes('data-test-skedpal="today-view"'));
    assert.ok(!markup.includes('data-test-skedpal="today-list"'));
  });

  it("keeps the task templates settings area compact", () => {
    const markup = readProjectFile("pages", "partials", "app-shell.html");

    assert.ok(markup.includes('id="settings-task-templates" class="px-4 py-2.5"'));
    assert.ok(
      markup.includes(
        'class="grid gap-2 md:grid-cols-[160px_minmax(0,1fr)_auto] md:items-center" data-test-skedpal="task-templates-grid"'
      )
    );
    assert.ok(
      markup.includes('class="max-w-xl text-xs leading-tight text-slate-400" data-test-skedpal="task-templates-subtitle"')
    );
    assert.ok(markup.includes('id="task-template-list-wrap" class="hidden mt-2"'));
    assert.ok(markup.includes('id="task-template-list" class="grid gap-2"'));
  });
});
