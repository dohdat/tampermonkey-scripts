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
    assert.match(css, /\.task-add-row\{[^}]*padding-left:calc\(\(var\(--size-26px\) \* 2\) \+ var\(--space-0-3\)\)/);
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
    assert.match(css, /\[data-test-skedpal="task-add-label"\]\{display:inline-flex;align-items:center;line-height:1[;}]/);
  });

  it("matches the quick-add label, input, and preview sizes to task and subtask titles", () => {
    const css = readProjectFile("styles", "tailwind.input.css");
    assert.match(css, /\.task-add-row\{[^}]*--task-add-title-font-size:var\(--font-size-sm-plus\)/);
    assert.ok(css.includes(".task-add-row--subtask{--task-add-title-font-size:var(--font-size-sm)}"));
    assert.ok(css.includes('.task-add-row :is([data-test-skedpal="task-add-input"],.task-title-parser-preview--add){font-size:var(--task-add-title-font-size);line-height:var(--line-height-title)}'));
    assert.match(css, /\[data-test-skedpal="task-add-label"\]\{[^}]*font-size:var\(--task-add-title-font-size\)/);
  });

  it("keeps the quick-add input at the button height when opened", () => {
    const css = readProjectFile("styles", "tailwind.input.css");
    assert.match(css, /\[data-test-skedpal="task-add-button"\]\{[^}]*min-height:var\(--size-30px\)/);
    assert.ok(css.includes('[data-test-skedpal="task-add-input"]{height:var(--size-30px);padding-block:0}'));
  });

  it("centers the quick-add preview on the input text baseline", () => {
    const css = readProjectFile("styles", "tailwind.input.css");
    const previewRule = css.match(/\.task-title-parser-preview--add\{([^}]+)\}/)?.[1];
    assert.ok(previewRule?.includes("align-content:center"));
    assert.ok(previewRule.includes("bottom:calc(var(--size-1px) * -1)"));
  });

  it("keeps quick-add text visible in the input while previewing highlight backgrounds", () => {
    const css = readProjectFile("styles", "tailwind.input.css");
    assert.match(css, /\.task-title-parser-preview--add\{[^}]*-webkit-text-fill-color:transparent[;}]/);
    assert.match(css, /\.task-title-parser-input--highlighted:not\(\[data-test-skedpal="task-add-input"\]\)\{color:transparent!important[;}]/);
  });

  it("aligns the quick-add label glyphs with the plus icon", () => {
    const css = readProjectFile("styles", "tailwind.input.css");
    assert.match(css, /\[data-test-skedpal="task-add-label"\]\{[^}]*transform:translateY\(calc\(var\(--size-1px\) \* -1\)\)/);
  });
});
