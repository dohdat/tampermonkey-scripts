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

describe("task modal layout", () => {
  it("keeps the task intake modal on shared field primitives", () => {
    const markup = readProjectFile("pages", "partials", "modals.html");

    assert.ok(markup.includes('data-test-skedpal="task-modal-panel"'));
    assert.ok(markup.includes('data-test-skedpal="task-title-header"'));
    assert.ok(markup.includes('for="task-title"'));
    assert.ok(markup.includes('data-test-skedpal="task-priority-dropdown"'));
    assert.ok(markup.includes('data-test-skedpal="task-duration-stepper"'));
    assert.ok(markup.includes('data-test-skedpal="task-min-block-stepper"'));
    assert.ok(markup.includes('data-test-skedpal="task-template-select"'));
    assert.ok(markup.includes('data-test-skedpal="task-modal-section-time-grid"'));
    assert.ok(markup.includes('data-test-skedpal="task-modal-section-organization-grid"'));
    assert.ok(markup.includes('data-test-skedpal="subsection-task-priority-dropdown"'));
  });

  it("normalizes add and edit task form control height and select chrome", () => {
    const styles = readProjectFile("styles", "tailwind.input.css");

    assert.ok(styles.includes(".task-modal__section:not(.task-modal__section--title) .field-input,.task-modal__section:not(.task-modal__section--title) .priority-dropdown__trigger{min-height:calc(var(--space-2-5) + var(--size-4px));padding-top:var(--space-0-45);padding-bottom:var(--space-0-45);font-size:var(--font-size-sm);line-height:var(--line-height-tight)}"));
    assert.ok(styles.includes("button.priority-dropdown__trigger:not(:hover):not(:focus-visible):not([aria-expanded=\"true\"]){border-color:var(--color-slate-700)!important}"));
    assert.ok(styles.includes(".priority-dropdown__trigger:hover,.priority-dropdown__trigger[aria-expanded=\"true\"]{border-color:var(--color-lime-400)!important}"));
    assert.ok(styles.includes(".priority-dropdown__trigger:focus-visible{outline:none;border-color:var(--color-lime-400)!important;box-shadow:0 0 0 var(--size-1px) rgba(var(--color-lime-400-rgb), .35),0 var(--size-10px) var(--size-30px) rgba(var(--color-black-rgb), .25)}"));
    assert.ok(styles.includes(".priority-dropdown__option[data-priority=\"2\"] .priority-dropdown__icon{color:var(--color-priority-2);background:rgba(var(--color-priority-2-rgb),.15)}"));
    assert.ok(styles.includes(".priority-dropdown[data-priority=\"1\"] .priority-dropdown__trigger .priority-dropdown__icon{color:var(--color-priority-1);background:rgba(var(--color-priority-1-rgb),.15)}"));
    assert.ok(styles.includes("select.field-input{-webkit-appearance:none;-moz-appearance:none;appearance:none;"));
    assert.ok(styles.includes("select.field-input option,select.field-input optgroup{background:var(--color-slate-900);color:var(--color-slate-200)}"));
    assert.ok(styles.includes(".btn:disabled{cursor:not-allowed;opacity:.5;box-shadow:none}"));
    assert.ok(styles.includes(".btn.primary:disabled{background:var(--color-slate-700);border-color:var(--color-slate-700);color:var(--color-slate-400)}"));
  });

  it("starts the reminder modal save action disabled in the source markup", () => {
    const markup = readProjectFile("pages", "partials", "modals.html");

    assert.ok(markup.includes('id="task-reminder-save" data-test-skedpal="task-reminder-save" disabled'));
  });

  it("uses the shared task-modal backdrop for the calendar create modal", () => {
    const markup = readProjectFile("pages", "partials", "modals.html");

    assert.ok(markup.includes('id="calendar-create-modal"'));
    assert.ok(markup.includes('class="task-modal task-modal--floating calendar-create-modal hidden"'));
    assert.ok(markup.includes('data-test-skedpal="calendar-create-panel"'));
    assert.ok(markup.includes('class="task-modal__panel task-modal__panel--surface task-modal__panel--task" data-test-skedpal="calendar-create-panel"'));
    assert.ok(!markup.includes('class="task-modal calendar-create-modal calendar-event-modal-overlay hidden"'));
  });
});
