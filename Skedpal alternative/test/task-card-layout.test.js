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
      css.includes(".task-title-row{display:flex;flex-wrap:nowrap;align-items:center;justify-content:flex-start;gap:var(--space-0-3);min-width:0}")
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
  });
});
