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
      css.includes(".task-card-shell{position:relative;overflow:visible;padding-left:calc((var(--size-26px) * 2) + var(--space-0-3))}")
    );
    assert.ok(
      css.includes(".task-card-shell--has-collapse{padding-left:calc((var(--size-26px) * 2) + var(--space-0-3))}")
    );
    assert.ok(
      css.includes(".task-complete-btn{border-color:transparent!important;background:transparent;color:var(--color-slate-400);box-shadow:none;opacity:.55}")
    );
    assert.ok(
      css.includes(".task-card-shell:hover .task-complete-btn,.task-complete-btn:focus-visible{color:var(--color-lime-300);opacity:.9}")
    );
    assert.ok(
      css.includes(".task-complete-btn__icon{display:inline-flex;align-items:center;justify-content:center;transition:none}")
    );
    assert.ok(
      css.includes(".task-complete-btn__icon svg{width:var(--size-16px);height:var(--size-16px)}")
    );
    assert.ok(
      css.includes(".task-complete-btn{position:relative;overflow:visible;transition:none}")
    );
    assert.ok(
      css.includes(".task-complete-btn svg{transition:none}")
    );
    assert.ok(
      css.includes(".task-collapse-btn{position:absolute;left:calc(var(--size-26px) + var(--space-0-15));top:15px;z-index:1;flex:0 0 auto;transform:translateY(-50%);border-color:transparent!important;background:transparent!important;color:var(--color-slate-400);box-shadow:none;opacity:.55}")
    );
    assert.ok(
      css.includes(".task-collapse-btn:hover{background:rgba(var(--color-lime-400-rgb),.1)!important;color:var(--color-lime-300);opacity:.9}")
    );
    assert.ok(
      css.includes(".task-card-shell:hover .task-collapse-btn,.task-collapse-btn:focus-visible{color:var(--color-lime-300);opacity:.9}")
    );
    assert.ok(
      css.includes(".task-card-surface{margin-left:0}")
    );
    assert.ok(
      css.includes('[data-test-skedpal="task-card-surface"]')
    );
    assert.ok(
      css.includes(".task-title-row{position:relative;display:flex;flex-wrap:nowrap;align-items:center;justify-content:flex-start;gap:var(--space-0-3);min-width:0;padding-left:0;margin-left:0}")
    );
    assert.ok(
      css.includes(".task-drag-handle{position:absolute;left:0;top:15px;z-index:1;flex:0 0 auto;opacity:0;pointer-events:none;transform:translateY(-50%);transition:none;background:transparent!important;color:var(--color-slate-500);box-shadow:none;cursor:all-scroll;touch-action:none}")
    );
    assert.ok(
      css.includes(".task-card-shell:not(.task-card-shell--has-collapse) .task-drag-handle{left:calc(var(--size-26px) + var(--space-0-15))}")
    );
    assert.ok(
      css.includes(".task-card-shell:hover .task-drag-handle,.task-drag-handle:hover,.task-drag-handle:focus-visible,.task-card--dragging .task-drag-handle,.sortable-chosen .task-drag-handle,.sortable-drag .task-drag-handle{opacity:.92;pointer-events:auto}")
    );
    assert.ok(
      css.includes(".task-card-shell:hover .task-drag-handle,.task-drag-handle:focus-visible{color:var(--color-lime-300)}")
    );
    assert.ok(
      css.includes(".task-drag-handle__dot{display:block;width:var(--size-6px);height:var(--size-6px);border-radius:999px;background:currentColor;box-shadow:0 0 0 var(--size-1px) rgba(var(--color-slate-950-rgb),.55)}")
    );
    assert.ok(
      css.includes(".title-icon-btn.task-drag-handle[data-task-drag-handle],.title-icon-btn[data-subsection-drag-handle][data-zoom-subsection]{cursor:pointer!important}")
    );
    assert.ok(
      css.includes(".task-card-shell--reorder-drop-before::before,.task-card-shell--reorder-drop-after::before{content:\"\";position:absolute;left:calc((var(--size-26px) * 2) + var(--space-0-6) + var(--size-8px));right:0;height:var(--size-2px)")
    );
    assert.ok(
      css.includes(".task-card-shell--reorder-drop-before::after,.task-card-shell--reorder-drop-after::after,.task-drop-zone--reorder-drop-empty::after,.task-add-row--reorder-drop-before::after{content:\"\";position:absolute;left:calc((var(--size-26px) * 2) + var(--space-0-6) - var(--size-4px));width:var(--size-8px);height:var(--size-8px)")
    );
    assert.ok(
      css.includes(".task-drop-zone--reorder-drop-empty::before{content:\"\";position:absolute;left:calc((var(--size-26px) * 2) + var(--space-0-6) + var(--size-8px));right:0;top:var(--space-0-4);height:var(--size-2px)")
    );
    assert.ok(
      css.includes(".task-add-row--reorder-drop-before::before{content:\"\";position:absolute;left:calc((var(--size-26px) * 2) + var(--space-0-6) + var(--size-8px));right:0;top:calc(var(--space-0-4) * -1);height:var(--size-2px)")
    );
    assert.ok(
      css.includes(".task-card-shell.sortable-ghost,.task-card-shell.sortable-chosen,.task-card-shell.sortable-drag{box-shadow:none!important;outline:none!important}")
    );
    assert.ok(
      css.includes('[data-test-skedpal="task-list"]:focus,[data-test-skedpal="task-list"]:focus-visible,[data-test-skedpal="subsection-card"]:focus,[data-test-skedpal="subsection-card"]:focus-visible{outline:none}')
    );
    assert.ok(
      css.includes(".task-card-shell.sortable-ghost,.task-card-shell.sortable-chosen:not(.sortable-drag){opacity:.36;transform:none;filter:none}")
    );
    assert.ok(
      css.includes(".task-card-shell.sortable-drag{z-index:var(--z-modal);opacity:.68!important;transform:translate3d(var(--space-0-5),calc(var(--space-0-3) * -1),0);filter:drop-shadow")
    );
    assert.ok(
      !css.includes(".task-card-shell.sortable-drag{z-index:var(--z-modal);opacity:.68!important;transform:translate3d(var(--space-0-5),calc(var(--space-0-3) * -1),0) scale(")
    );
    assert.ok(
      css.includes(".task-card-shell.sortable-drag [data-test-skedpal=\"task-card-surface\"]{border-color:rgba(var(--color-lime-300-rgb),.72)!important;box-shadow:")
    );
    assert.ok(
      css.includes(".task-title-cluster{display:flex;align-items:center;gap:var(--space-0-3);flex:1 1 auto;min-width:0}")
    );
    assert.ok(
      css.includes(".task-actions-wrap{display:flex;align-items:center;gap:var(--space-0-3);margin-left:auto;flex:0 0 auto;min-width:0;flex-wrap:nowrap;justify-content:flex-end}")
    );
    assert.ok(
      css.includes(".task-title-actions{display:flex;flex-wrap:nowrap;align-items:center;gap:var(--space-0-3);margin-left:0;justify-content:flex-start}")
    );
    assert.ok(
      css.includes(".task-title-hover-actions{display:inline-flex;align-items:center;gap:var(--space-0-3);transition:none}")
    );
    assert.ok(
      css.includes(".task-title-main{display:flex;align-items:center;gap:var(--space-0-2);flex:0 1 auto;min-width:0;max-width:100%;min-height:var(--size-26px);overflow:hidden}")
    );
    assert.ok(
      css.includes(".task-title-text{display:flex;align-items:center;flex:1 1 auto;min-width:0;min-height:var(--size-26px);overflow:hidden;white-space:nowrap;text-overflow:ellipsis;word-break:normal;line-height:var(--line-height-title);font-size:var(--font-size-base)}")
    );
    assert.ok(
      css.includes(".task-title-main .task-title-text{transform:translateY(calc(var(--size-1px) * -1))}")
    );
    assert.ok(
      css.includes(".task-title-link{display:flex;align-items:center;align-self:stretch;flex:1 1 auto;max-width:100%;min-width:0;overflow:hidden}")
    );
    assert.ok(
      css.includes(".task-title-link-text{flex:1 1 auto;min-width:0;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}")
    );
    assert.ok(
      css.includes(".task-title-link .open-in-new-tab-icon,.task-title-link:hover .open-in-new-tab-icon,.task-title-link:focus-visible .open-in-new-tab-icon{align-self:center;line-height:0;transform:none}")
    );
    assert.ok(
      css.includes('.task-title-cluster>[data-test-skedpal="task-duration"],.task-title-cluster>[data-test-skedpal="task-repeat-streak"]{flex:0 0 auto}')
    );
    assert.ok(
      css.includes(".task-repeat-streak-badge{border:0!important;background-color:transparent;box-shadow:none;opacity:.68;transition:background-color var(--motion-base) ease,opacity var(--motion-base) ease,color var(--motion-base) ease}")
    );
    assert.ok(
      css.includes(".task-card-shell:hover .task-repeat-streak-badge,.task-card-shell:focus-within .task-repeat-streak-badge,.task-repeat-streak-badge:hover,.task-repeat-streak-badge:focus-visible{background-color:var(--task-repeat-streak-fill);opacity:1}")
    );
    assert.ok(
      css.includes(".task-title-modified-timemap{display:inline-flex;align-items:center;align-self:center;justify-content:center;width:var(--size-16px);height:var(--size-16px);border:var(--size-1px) solid rgba(var(--color-lime-300-rgb),.78);border-radius:var(--radius-ui-sm);")
    );
    assert.ok(
      css.includes(".task-attachments-btn{width:auto;min-width:var(--size-26px);padding:0 var(--space-0-35);gap:var(--space-0-25);border-color:transparent!important;background:transparent;color:rgba(var(--color-slate-300-rgb),.64);opacity:.6;box-shadow:none}")
    );
    assert.ok(
      css.includes(".task-card-shell:hover .task-attachments-btn,.task-card-shell:focus-within .task-attachments-btn,.task-attachments-btn:hover,.task-attachments-btn:focus-visible{background:rgba(var(--color-lime-400-rgb),.1);color:var(--color-lime-200);opacity:1}")
    );
    assert.ok(
      css.includes(".task-card-shell:hover .task-attachments-btn-count,.task-card-shell:focus-within .task-attachments-btn-count,.task-attachments-btn:hover .task-attachments-btn-count,.task-attachments-btn:focus-visible .task-attachments-btn-count{background:rgba(var(--color-lime-400-rgb),.16);color:var(--color-lime-200)}")
    );
    assert.ok(
      css.includes('[data-test-skedpal="task-duration"]{align-items:center;justify-content:center;width:var(--size-35px);min-width:var(--size-35px);height:var(--size-26px);min-height:var(--size-26px);padding:0;border-radius:var(--radius-ui-sm);background:rgba(var(--color-slate-800-rgb),.32);color:rgba(var(--color-slate-300-rgb),.72);line-height:1;opacity:.72;cursor:default;user-select:none;transition:none}')
    );
    assert.ok(
      css.includes('.task-card-shell:hover [data-test-skedpal="task-duration"]{background:var(--color-slate-800);color:var(--color-slate-100);opacity:1}')
    );
    assert.ok(
      css.includes('[data-test-skedpal="task-summary-scheduled-time"]{display:inline-flex;align-items:center;min-height:var(--size-24px);padding:0 var(--space-0-5);border-radius:var(--radius-ui-sm);background:transparent;color:rgba(var(--color-slate-300-rgb),.72);font-weight:var(--font-weight-semibold);opacity:.64;transition:color var(--motion-base) ease,opacity var(--motion-base) ease}')
    );
    assert.ok(
      css.includes('.task-card-shell:hover [data-test-skedpal="task-summary-scheduled-time"],.task-card-shell:focus-within [data-test-skedpal="task-summary-scheduled-time"],[data-test-skedpal="task-summary-scheduled-time"]:hover{background:transparent;color:var(--color-slate-100);opacity:1}')
    );
    assert.ok(
      css.includes(".task-summary-status-icon{border:0!important;border-radius:var(--radius-ui-sm)!important;background:transparent!important;box-shadow:none!important}")
    );
    assert.ok(
      css.includes(".task-details{margin-top:var(--space-0-35);display:flex;flex-direction:column;gap:var(--space-0-35);padding:var(--space-0-45);border:var(--size-1px) solid rgba(var(--color-slate-700-rgb),.6);border-radius:var(--radius-ui-sm);background:rgba(var(--color-slate-900-rgb),.55);box-shadow:var(--shadow-float)}")
    );
    assert.ok(
      css.includes('[data-test-skedpal="tasks-view"] .task-title-row{flex-wrap:nowrap;align-items:center;gap:var(--space-0-25)}')
    );
    assert.ok(
      css.includes('[data-test-skedpal="tasks-view"] [data-test-skedpal="task-duration"]{height:var(--size-24px);min-height:var(--size-24px);padding:0}')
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

  it("keeps Editor.js notes block popovers stable without over-styling the inline toolbar", () => {
    const css = readProjectFile("styles", "tailwind.input.css");
    assert.ok(
      css.includes(".task-notes-editorjs .ce-popover:not(.ce-popover--inline),.ce-popover:not(.ce-popover--inline){--width:200px;--max-height:340px;--item-height:32px;--item-padding:3px}")
    );
    assert.ok(
      css.includes(".task-notes-editorjs .ce-toolbar__actions{align-items:center;gap:var(--space-0-15);padding-right:var(--space-0-35);transform:translateX(var(--space-0-45))}")
    );
    assert.ok(
      css.includes(".task-notes-editorjs .ce-popover:not(.ce-popover--inline) *,.ce-popover:not(.ce-popover--inline) *{animation:none!important;transition:none!important}")
    );
    assert.ok(
      css.includes(".task-notes-editorjs .ce-popover:not(.ce-popover--inline) .ce-popover-item,.ce-popover:not(.ce-popover--inline) .ce-popover-item{box-sizing:border-box!important;width:100%;min-height:var(--item-height);height:var(--item-height);flex:0 0 var(--item-height);gap:var(--space-0-45)}")
    );
    assert.ok(
      css.includes(".task-notes-editorjs .ce-popover--inline .ce-popover-item,.ce-popover--inline .ce-popover-item{width:auto!important;min-height:initial!important;height:auto!important;flex:0 0 auto!important;gap:initial!important;color:var(--color-slate-200)!important;background:transparent!important}")
    );
    assert.ok(
      css.includes(".task-notes-editorjs .ce-popover--inline>.ce-popover__container,.task-notes-editorjs .ce-popover--inline .ce-popover__items,.task-notes-editorjs .ce-inline-toolbar,.ce-popover--inline>.ce-popover__container,.ce-popover--inline .ce-popover__items{max-height:none!important;overflow:visible!important}")
    );
    assert.ok(
      css.includes(".task-notes-editorjs .ce-popover--inline .ce-popover-item__icon,.ce-popover--inline .ce-popover-item__icon{width:auto!important;height:auto!important;flex:0 0 auto!important;background:transparent!important;border-color:transparent!important;color:inherit!important}")
    );
    assert.ok(
      css.includes(".task-notes-editorjs .cdx-settings-button--focused-animated,.task-notes-editorjs .wobble{animation:none!important;transform:none!important}")
    );
    const editorJs = readProjectFile("src", "ui", "tasks", "task-notes-editorjs.js");
    assert.ok(
      editorJs.includes('const TASK_NOTES_LIST_COUNTER_TYPES = Object.freeze(["numeric"]);')
    );
    assert.ok(
      editorJs.includes('const TASK_NOTES_HIDDEN_LIST_SETTING_LABELS = new Set(["Start with", "Counter type"]);')
    );
    assert.ok(
      editorJs.includes("class TaskNotesListTool extends EditorjsList")
    );
    assert.ok(
      editorJs.includes("counterTypes: TASK_NOTES_LIST_COUNTER_TYPES")
    );
  });
});
