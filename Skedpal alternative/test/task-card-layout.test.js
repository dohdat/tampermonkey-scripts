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

describe("task card layout styles", () => {
  it("truncates long task titles and keeps the task row on one line in tasks view", () => {
    const css = readProjectFile("styles", "tailwind.input.css");
    assert.ok(
      css.includes(".task-card-shell{position:relative;overflow:visible;padding-left:calc(var(--size-26px) + var(--space-0-15))}")
    );
    assert.ok(
      css.includes(".task-card-surface{margin-left:0}")
    );
    assert.ok(
      css.includes(".task-title-row{position:relative;display:flex;flex-wrap:nowrap;align-items:center;justify-content:flex-start;gap:var(--space-0-3);min-width:0;padding-left:0;margin-left:0}")
    );
    assert.ok(
      css.includes(".task-drag-handle{position:absolute;left:0;top:15px;z-index:1;flex:0 0 auto;opacity:0;pointer-events:none;transform:translateY(-50%);transition:opacity var(--motion-base) ease,color var(--motion-base) ease,border-color var(--motion-base) ease;background:rgba(var(--color-slate-900-rgb),.78);color:var(--color-slate-500);cursor:all-scroll;touch-action:none}")
    );
    assert.ok(
      css.includes(".task-card-shell:hover .task-drag-handle,.task-card-shell:focus-within .task-drag-handle,.task-drag-handle:hover,.task-drag-handle:focus-visible,.task-card--dragging .task-drag-handle,.sortable-chosen .task-drag-handle,.sortable-drag .task-drag-handle{opacity:.92;pointer-events:auto}")
    );
    assert.ok(
      css.includes(".task-title-cluster{display:flex;align-items:center;gap:var(--space-0-3);flex:1 1 auto;min-width:0}")
    );
    assert.ok(
      css.includes(".task-actions-wrap{display:flex;align-items:center;gap:var(--space-0-3);margin-left:auto;flex:0 0 auto;min-width:0;flex-wrap:nowrap;justify-content:flex-end}")
    );
    assert.ok(
      css.includes(".task-title-main{display:flex;align-items:center;gap:var(--space-0-4);flex:0 1 auto;min-width:0;max-width:100%;overflow:hidden}")
    );
    assert.ok(
      css.includes(".task-title-text{flex:1 1 auto;min-width:0;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;word-break:normal;line-height:var(--line-height-title);font-size:var(--font-size-base)}")
    );
    assert.ok(
      css.includes(".task-title-link{display:flex;align-items:center;flex:1 1 auto;max-width:100%;min-width:0;overflow:hidden}")
    );
    assert.ok(
      css.includes(".task-title-link-text{flex:1 1 auto;min-width:0;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}")
    );
    assert.ok(
      css.includes('.task-title-cluster>[data-test-skedpal="task-duration"],.task-title-cluster>[data-test-skedpal="task-repeat-streak"]{flex:0 0 auto}')
    );
    assert.ok(
      css.includes('[data-test-skedpal="tasks-view"] .task-title-row{flex-wrap:nowrap;align-items:center;gap:var(--space-0-25)}')
    );
    assert.ok(
      css.includes("@media (hover: none){.task-drag-handle{opacity:.92;pointer-events:auto}}")
    );
  });

  it("dims future-start task content without dimming the action menu", () => {
    const css = readProjectFile("styles", "tailwind.input.css");
    assert.ok(
      !css.includes(".task-card--start-from-not-today{opacity:0.6}")
    );
    assert.ok(
      css.includes(".task-card--start-from-not-today .task-title-cluster > :not(.task-title-actions),")
    );
    assert.ok(
      css.includes(".task-card--start-from-not-today .task-summary-row,")
    );
    assert.ok(
      css.includes(".task-card--start-from-not-today .task-details{opacity:.6}")
    );
  });
});
