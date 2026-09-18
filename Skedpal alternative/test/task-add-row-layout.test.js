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

describe("task add row layout", () => {
  it("matches the task row left gutter", () => {
    const css = readProjectFile("styles", "tailwind.input.css");
    assert.ok(
      css.includes(".task-add-row{padding-left:calc((var(--size-26px) * 2) + var(--space-0-3))}")
    );
    assert.ok(
      css.includes(".task-add-row--subsection{margin-top:var(--space-0-35)}")
    );
    assert.ok(
      css.includes('[data-test-skedpal="task-add-button"]{min-height:var(--size-30px);line-height:1;padding-left:calc(var(--size-2px) + var(--size-4px) + var(--size-1px))}')
    );
    assert.ok(
      css.includes('[data-test-skedpal="tasks-view"] [data-test-skedpal="task-add-button"]{padding-left:calc(var(--space-0-55) + var(--size-4px))}')
    );
    assert.ok(
      css.includes('[data-test-skedpal="task-add-icon"]{display:inline-flex;align-items:center;justify-content:center;flex:0 0 var(--size-16px);width:var(--size-16px);height:var(--size-16px);line-height:0}')
    );
    assert.ok(
      css.includes('[data-test-skedpal="task-add-icon"] svg{display:block;width:var(--size-14px);height:var(--size-14px)}')
    );
    assert.ok(
      css.includes('[data-test-skedpal="task-add-label"]{display:inline-flex;align-items:center;line-height:1}')
    );
  });
});
