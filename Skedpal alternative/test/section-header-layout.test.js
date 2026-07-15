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
      css.includes(".section-title-row,.subsection-title-row{position:relative;padding-left:calc(var(--size-26px) + var(--space-0-15));margin-left:calc((var(--size-26px) + var(--space-0-15)) * -0.45);cursor:pointer;user-select:none}")
    );
    assert.ok(
      css.includes(".subsection-title-row{padding-left:calc(var(--size-26px) + var(--space-0-25));margin-left:0}")
    );
    assert.ok(
      css.includes('[data-test-skedpal="section-title-text"],[data-test-skedpal="subsection-title-text"]{display:inline-flex;align-items:center;min-height:var(--size-26px);line-height:1}')
    );
    assert.ok(
      css.includes('[data-test-skedpal="subsection-title-text"],.subsection-collapsed-task-count{transform:translateY(calc(var(--size-1px) * -1))}')
    );
    assert.ok(
      css.includes('[data-test-skedpal="section-drag-handle"],[data-test-skedpal="subsection-drag-handle"]{position:absolute;left:0;top:50%;z-index:1;opacity:0;pointer-events:none;transform:translateY(-50%);transition:opacity var(--motion-base) ease,color var(--motion-base) ease,border-color var(--motion-base) ease;background:transparent!important;color:var(--color-slate-500);box-shadow:none;cursor:all-scroll;touch-action:none}')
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
      css.includes(".title-icon-btn.task-drag-handle[data-task-drag-handle],.title-icon-btn[data-subsection-drag-handle][data-zoom-subsection]{cursor:pointer!important}")
    );
    assert.ok(
      css.includes('.section-title-row:hover [data-test-skedpal="section-drag-handle"],.subsection-title-row:hover [data-test-skedpal="subsection-drag-handle"],[data-test-skedpal="section-drag-handle"]:hover,[data-test-skedpal="section-drag-handle"]:focus-visible,[data-test-skedpal="subsection-drag-handle"]:hover,[data-test-skedpal="subsection-drag-handle"]:focus-visible,.template-sortable-chosen [data-test-skedpal="section-drag-handle"],.template-sortable-chosen [data-test-skedpal="subsection-drag-handle"],.template-sortable-drag [data-test-skedpal="section-drag-handle"],.template-sortable-drag [data-test-skedpal="subsection-drag-handle"]{opacity:.92;pointer-events:auto}')
    );
    assert.ok(
      css.includes('[data-test-skedpal="section-drag-handle"]:hover,[data-test-skedpal="subsection-drag-handle"]:hover{background:transparent!important;color:var(--color-lime-300)}')
    );
    assert.ok(
      css.includes('@media (hover: none){[data-test-skedpal="section-drag-handle"],[data-test-skedpal="subsection-drag-handle"]{opacity:.92;pointer-events:auto}}')
    );
    assert.ok(
      css.includes(".subsection-scheduling-disabled-badge{position:relative;display:inline-flex;align-items:center;justify-content:center;align-self:center;flex:0 0 var(--size-16px);width:var(--size-16px);height:var(--size-16px);margin-left:var(--space-0-25);color:var(--color-orange-400);line-height:0}")
    );
    assert.ok(
      css.includes(".subsection-scheduling-disabled-badge svg{width:var(--size-16px);height:var(--size-16px);flex:0 0 auto}")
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
      css.includes(".subsection-collapsed-task-count{display:inline-flex;align-items:center;justify-content:center;align-self:center;flex:0 0 auto;height:var(--size-14px);min-width:var(--size-14px);margin-left:calc(var(--space-0-35) * -1);padding:0 var(--size-1px);font-size:var(--font-size-xs);font-weight:400;line-height:var(--size-14px);color:inherit;opacity:1;font-variant-numeric:tabular-nums;cursor:default;user-select:none}")
    );
    assert.ok(
      css.includes(".subsection-collapse-body{transition:none}")
    );
    assert.ok(
      css.includes('[data-test-skedpal="subsection-collapse-btn"]{border-color:transparent!important;background:transparent;color:var(--color-slate-400);box-shadow:none;opacity:.55}')
    );
    assert.ok(
      css.includes('[data-test-skedpal="subsection-collapse-btn"]:hover{background:rgba(var(--color-lime-400-rgb),.1);color:var(--color-lime-300);opacity:.9}')
    );
    assert.ok(
      renderSource.includes('"section-title-row title-hover-group flex items-center gap-2 text-base font-semibold text-slate-100";')
    );
    assert.ok(renderSource.includes("title.appendChild(dragHandle);"));
    assert.ok(
      renderSource.includes('subTitle.className = "subsection-title-row title-hover-group flex items-center gap-2";')
    );
    assert.ok(renderSource.includes("subTitle.appendChild(dragHandle);"));
    assert.ok(renderSource.includes('collapseSubBtn.setAttribute("aria-expanded", subCollapsed ? "false" : "true");'));
    assert.ok(renderSource.includes('subBody.className = "subsection-collapse-body";'));
    assert.ok(renderSource.includes('subBody.setAttribute("data-test-skedpal", "subsection-body");'));
    assert.ok(renderSource.includes('badge.setAttribute("data-test-skedpal", "subsection-scheduling-disabled-badge");'));
    assert.ok(renderSource.includes('badge.setAttribute("data-skedpal-tooltip", "Do not schedule tasks in this subsection");'));
    assert.ok(renderSource.includes("badge.innerHTML = scheduleDisabledIconSvg;"));
    assert.ok(!renderSource.includes('badge.setAttribute("data-test-skedpal", "subsection-scheduling-on-hold-badge");'));
    assert.ok(
      renderSource.indexOf("subTitle.appendChild(buildCollapsedSubsectionTaskCount(taskCount));") <
        renderSource.indexOf("subTitle.appendChild(buildSchedulingDisabledBadge());")
    );
    assert.ok(
      renderSource.indexOf("subTitleActions.appendChild(favoriteSubBtn);") <
        renderSource.indexOf("subTitleActions.appendChild(holdSubBtn);")
    );
  });
});
