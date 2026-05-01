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

describe("section header layout", () => {
  it("positions section and subsection drag handles on the left", () => {
    const css = readProjectFile("styles", "tailwind.input.css");
    const renderSource = readProjectFile("src", "ui", "tasks", "tasks-render.js");

    assert.ok(
      css.includes(".section-title-row,.subsection-title-row{position:relative;padding-left:calc(var(--size-26px) + var(--space-0-15));margin-left:calc((var(--size-26px) + var(--space-0-15)) * -0.45)}")
    );
    assert.ok(
      css.includes(".subsection-title-row{padding-left:calc(var(--size-26px) + var(--space-0-25));margin-left:0}")
    );
    assert.ok(
      css.includes('[data-test-skedpal="section-title-text"],[data-test-skedpal="subsection-title-text"]{display:inline-flex;align-items:center;min-height:var(--size-26px);line-height:1}')
    );
    assert.ok(
      css.includes('[data-test-skedpal="section-drag-handle"],[data-test-skedpal="subsection-drag-handle"]{position:absolute;left:0;top:50%;z-index:1;opacity:0;pointer-events:none;transform:translateY(-50%);transition:opacity var(--motion-base) ease,color var(--motion-base) ease,border-color var(--motion-base) ease;background:rgba(var(--color-slate-900-rgb),.78);color:var(--color-slate-500);cursor:all-scroll;touch-action:none}')
    );
    assert.ok(
      css.includes('[data-test-skedpal="section-drag-handle"]{left:calc(var(--size-6px) * -1)}')
    );
    assert.ok(
      css.includes('[data-test-skedpal="subsection-drag-handle"]{left:0}')
    );
    assert.ok(
      css.includes(".title-icon-btn[data-task-drag-handle],.title-icon-btn[data-section-drag-handle],.title-icon-btn[data-subsection-drag-handle],[data-template-drag-handle],[data-template-subtask-drag-handle]{cursor:all-scroll!important}")
    );
    assert.ok(
      css.includes('.section-title-row:hover [data-test-skedpal="section-drag-handle"],.section-title-row:focus-within [data-test-skedpal="section-drag-handle"],.subsection-title-row:hover [data-test-skedpal="subsection-drag-handle"],.subsection-title-row:focus-within [data-test-skedpal="subsection-drag-handle"],[data-test-skedpal="section-drag-handle"]:hover,[data-test-skedpal="section-drag-handle"]:focus-visible,[data-test-skedpal="subsection-drag-handle"]:hover,[data-test-skedpal="subsection-drag-handle"]:focus-visible,.template-sortable-chosen [data-test-skedpal="section-drag-handle"],.template-sortable-chosen [data-test-skedpal="subsection-drag-handle"],.template-sortable-drag [data-test-skedpal="section-drag-handle"],.template-sortable-drag [data-test-skedpal="subsection-drag-handle"]{opacity:.92;pointer-events:auto}')
    );
    assert.ok(
      css.includes('@media (hover: none){[data-test-skedpal="section-drag-handle"],[data-test-skedpal="subsection-drag-handle"]{opacity:.92;pointer-events:auto}}')
    );
    assert.ok(
      css.includes(".subsection-scheduling-disabled-badge{display:inline-flex;align-items:center;justify-content:center;align-self:center;flex:0 0 var(--size-16px);width:var(--size-16px);height:var(--size-16px);color:rgba(var(--color-slate-400-rgb),.74);line-height:0;transition:color var(--motion-base) ease,opacity var(--motion-base) ease}")
    );
    assert.ok(
      css.includes(".subsection-title-row:hover .subsection-scheduling-disabled-badge,.subsection-title-row:focus-within .subsection-scheduling-disabled-badge{color:var(--color-slate-100);opacity:1}")
    );
    assert.ok(
      css.includes(".subsection-scheduling-disabled-badge svg{width:var(--size-14px);height:var(--size-14px);flex:0 0 auto;transform:translateY(var(--size-1px))}")
    );
    assert.ok(
      css.includes(".subsection-title-row .title-icon-btn,.subsection-title-row .subsection-scheduling-disabled-badge{line-height:0}")
    );
    assert.ok(
      css.includes(".subsection-title-row .title-icon-btn>svg,.subsection-title-row .title-icon-btn>span,.subsection-title-row .title-icon-btn>span>svg,.subsection-title-row .subsection-scheduling-disabled-badge svg{display:block;margin:auto}")
    );
    assert.ok(
      css.includes(".subsection-title-row .title-icon-btn>span{display:inline-flex;align-items:center;justify-content:center}")
    );
    assert.ok(
      css.includes(".subsection-collapsed-task-count{display:inline-flex;align-items:center;justify-content:center;align-self:center;flex:0 0 auto;height:var(--size-14px);min-width:var(--size-14px);padding:0 var(--size-1px);font-size:var(--font-size-xs);font-weight:400;line-height:var(--size-14px);color:rgba(var(--color-slate-400-rgb),.86);opacity:.86;font-variant-numeric:tabular-nums;cursor:default;user-select:none;transition:color var(--motion-base) ease,opacity var(--motion-base) ease}")
    );
    assert.ok(
      css.includes(".subsection-title-row:hover .subsection-collapsed-task-count,.subsection-title-row:focus-within .subsection-collapsed-task-count{color:var(--color-slate-100);opacity:1}")
    );
    assert.ok(
      css.includes('[data-test-skedpal="subsection-collapse-btn"]{border-color:transparent!important;background:transparent;color:var(--color-slate-400);box-shadow:none;opacity:.55}')
    );
    assert.ok(
      css.includes('[data-test-skedpal="subsection-collapse-btn"]:hover{background:rgba(var(--color-lime-400-rgb),.1);color:var(--color-lime-300);opacity:.9}')
    );
    assert.ok(
      renderSource.includes('title.className =\n    "section-title-row title-hover-group flex items-center gap-2 text-base font-semibold text-slate-100";')
    );
    assert.ok(renderSource.includes("title.appendChild(dragHandle);"));
    assert.ok(
      renderSource.includes('subTitle.className = "subsection-title-row title-hover-group flex items-center gap-2";')
    );
    assert.ok(renderSource.includes("subTitle.appendChild(dragHandle);"));
    assert.ok(renderSource.includes('badge.setAttribute("data-test-skedpal", "subsection-scheduling-disabled-badge");'));
    assert.ok(renderSource.includes('badge.setAttribute("data-skedpal-tooltip", "Do not schedule tasks in this subsection");'));
    assert.ok(renderSource.includes("badge.innerHTML = scheduleDisabledIconSvg;"));
    assert.ok(
      renderSource.indexOf("subTitle.appendChild(buildCollapsedSubsectionTaskCount(taskCount));") <
        renderSource.indexOf("subTitle.appendChild(buildSchedulingDisabledBadge());")
    );
  });
});
