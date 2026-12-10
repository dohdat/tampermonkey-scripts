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
  it("sizes the subtask chevron independently of its button", () => {
    const css = readProjectFile("styles", "tailwind.input.css");
    assert.ok(
      css.includes('[data-test-skedpal="task-collapse-btn"]>svg{width:var(--size-18px);height:var(--size-18px)}')
    );
  });

  it("hides reminder delete buttons on pointer devices until row hover or button focus", () => {
    const css = readProjectFile("styles", "tailwind.input.css");
    assert.match(css, /@media \(hover:hover\)\{\s*:is\(\.task-reminder-edit-menu-row,\.task-reminder-value\):not\(:hover\)>\[data-test-skedpal="task-reminder-delete"\]:not\(:focus-visible\)\{opacity:0;pointer-events:none\}/);
  });

  it("keeps the task title start aligned when hover actions take up space", () => {
    const css = readProjectFile("styles", "tailwind.input.css");
    assert.match(css, /\.task-title-main>\.task-complete-btn\{flex-shrink:0\}/);
  });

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
      css.includes(".task-card-shell:hover:not(:where([data-task-hover-suppressed] *)) .task-complete-btn,.task-complete-btn:focus-visible{color:var(--color-lime-300);opacity:.9}")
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
      css.includes(".task-collapse-btn:hover:not(:where([data-task-hover-suppressed] *)){background:rgba(var(--color-lime-400-rgb),.1)!important;color:var(--color-lime-300);opacity:.9}")
    );
    assert.ok(
      css.includes(".task-card-shell:hover:not(:where([data-task-hover-suppressed] *)) .task-collapse-btn,.task-collapse-btn:focus-visible{color:var(--color-lime-300);opacity:.9}")
    );
    assert.ok(
      css.includes(".task-card-surface{margin-left:0;border-radius:var(--radius-ui-block)}")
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
      css.includes(".task-card-shell:hover:not(:where([data-task-hover-suppressed] *)) .task-drag-handle,.task-drag-handle:hover:not(:where([data-task-hover-suppressed] *)),.task-drag-handle:focus-visible,.task-card--dragging .task-drag-handle,.sortable-chosen .task-drag-handle,.sortable-drag .task-drag-handle{opacity:.92;pointer-events:auto}")
    );
    assert.ok(
      css.includes(".task-card-shell:hover:not(:where([data-task-hover-suppressed] *)) .task-drag-handle,.task-drag-handle:focus-visible{color:var(--color-lime-300)}")
    );
    assert.ok(
      css.includes("#task-list .task-card-shell:not(.sortable-selected,.task-card--dragging,.sortable-drag)>.task-drag-handle{color:var(--color-slate-400)}")
    );
    assert.ok(
      css.includes("#task-list .task-card-shell.sortable-selected>.task-drag-handle{opacity:.92;pointer-events:auto;color:var(--color-lime-300)}")
    );
    assert.ok(
      css.includes(".task-drag-handle__dot{display:block;width:var(--size-6px);height:var(--size-6px);border-radius:var(--radius-ui-pill);background:radial-gradient(circle closest-side,currentColor calc(100% - var(--size-1px) / 2),transparent);box-shadow:0 0 0 var(--size-1px) rgba(var(--color-slate-950-rgb),.55)}")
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
      css.includes(".task-title-text{display:flex;align-items:center;flex:1 1 auto;min-width:0;min-height:var(--size-26px);overflow:hidden;white-space:nowrap;text-overflow:ellipsis;word-break:normal;line-height:var(--line-height-title);font-size:var(--font-size-sm-plus);font-weight:normal}")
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
      css.includes(".task-card-shell:hover:not(:where([data-task-hover-suppressed] *)) .task-repeat-streak-badge,.task-card-shell:focus-within .task-repeat-streak-badge,.task-repeat-streak-badge:hover:not(:where([data-task-hover-suppressed] *)),.task-repeat-streak-badge:focus-visible{background-color:var(--task-repeat-streak-fill);opacity:1}")
    );
    const titleIndicatorStyle = css.match(/:is\(\.custom-timemap-indicator,\.task-title-reminder-indicator\)\{([^}]+)\}/)?.[1] || "";
    assert.match(titleIndicatorStyle, /width:var\(--size-12px\);height:var\(--size-12px\);color:var\(--color-lime-200\)/);
    assert.doesNotMatch(titleIndicatorStyle, /border|background|shadow/);
    assert.match(css, /\.task-notes-btn,\.task-notes-btn:hover\{background:transparent\}/);
    assert.match(css, /\.task-notes-btn svg\{display:block;width:var\(--size-12px\);height:var\(--size-12px\)\}/);
    assert.ok(
      css.includes(".task-attachments-btn{width:auto;min-width:var(--size-26px);padding:0 var(--space-0-35);gap:var(--space-0-25);border-color:transparent!important;background:transparent;color:rgba(var(--color-slate-300-rgb),.64);opacity:.6;box-shadow:none}")
    );
    assert.ok(
      css.includes(".task-card-shell:hover:not(:where([data-task-hover-suppressed] *)) .task-attachments-btn,.task-card-shell:focus-within .task-attachments-btn,.task-attachments-btn:hover:not(:where([data-task-hover-suppressed] *)),.task-attachments-btn:focus-visible{background:rgba(var(--color-lime-400-rgb),.1);color:var(--color-lime-200);opacity:1}")
    );
    assert.ok(
      css.includes(".task-card-shell:hover:not(:where([data-task-hover-suppressed] *)) .task-attachments-btn-count,.task-card-shell:focus-within .task-attachments-btn-count,.task-attachments-btn:hover:not(:where([data-task-hover-suppressed] *)) .task-attachments-btn-count,.task-attachments-btn:focus-visible .task-attachments-btn-count{background:rgba(var(--color-lime-400-rgb),.16);color:var(--color-lime-200)}")
    );
    assert.ok(
      css.includes('[data-test-skedpal="task-duration"]{align-items:center;justify-content:center;width:var(--size-35px);min-width:var(--size-35px);height:var(--size-26px);min-height:var(--size-26px);padding:0;border-radius:var(--radius-ui-sm);background:rgba(var(--color-slate-800-rgb),.32);color:rgba(var(--color-slate-300-rgb),.72);line-height:1;opacity:.72;cursor:default;user-select:none;transition:none}')
    );
    assert.ok(
      css.includes('.task-card-shell:is(:hover:not(:where([data-task-hover-suppressed] *)),.sortable-selected) [data-test-skedpal="task-duration"]{background:var(--color-slate-800);color:var(--color-slate-100);opacity:1}')
    );
    assert.ok(
      css.includes('[data-test-skedpal="task-summary-scheduled-time"]{display:inline-flex;align-items:center;min-height:var(--size-24px);padding:0 var(--space-0-5);border-radius:var(--radius-ui-sm);background:transparent;color:rgba(var(--color-slate-300-rgb),.72);font-weight:var(--font-weight-semibold);opacity:.64;transition:color var(--motion-base) ease,opacity var(--motion-base) ease}')
    );
    assert.ok(
      css.includes('.task-card-shell:is(:hover:not(:where([data-task-hover-suppressed] *)),:focus-within,.sortable-selected) [data-test-skedpal="task-summary-scheduled-time"],[data-test-skedpal="task-summary-scheduled-time"]:hover:not(:where([data-task-hover-suppressed] *)){background:transparent;color:var(--color-slate-100);opacity:1}')
    );
    assert.ok(
      css.includes(".task-summary-status-icon{border:0!important;border-radius:var(--radius-ui-sm)!important;background:transparent!important;box-shadow:none!important}")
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

  it("uses selection state for the task list tint and supports focus tint elsewhere", () => {
    const css = readProjectFile("styles", "tailwind.input.css");
    const selectedDetails = css.match(/\.task-card-shell:is\(\.sortable-selected,[^\n]+>\.task-card-surface>\.task-details\{([^}]*)\}/)?.[1] || "";
    const selectionTintRules = css.split("\n").filter(line => line.startsWith(".task-card-shell:is(.sortable-selected,"));
    assert.strictEqual(selectionTintRules.length, 3);
    selectionTintRules.forEach(rule => assert.match(rule, /:not\(:where\(#task-list \*\)\):has\(>\.task-card-surface>\.task-details :is\(:focus,select:open,:popover-open,\.ce-popover--opened\)\)/));
    assert.match(selectedDetails, /background-color:color-mix\(in srgb,var\(--card-selection-fill\) 80%,rgb\(var\(--color-black-rgb\)\)\)/);
    assert.match(selectedDetails, /opacity:1/);
    assert.match(css, /\.task-details__value--date[^\n]*\{display:inline-flex;align-items:center;/);
  });

  it("keeps a separate themed background for inline Notes", () => {
    const css = readProjectFile("styles", "tailwind.input.css");
    const notesBody = css.match(/\.task-notes-section__body\{([^}]+)\}/)?.[1] || "";
    assert.match(notesBody, /\bborder:/);
    assert.match(notesBody, /background:color-mix\(in srgb,var\(--color-slate-950\) 78%,var\(--color-slate-800\)\)/);
  });

  it("spaces the divider above the first visible Starts later task", () => {
    const css = readProjectFile("styles", "tailwind.input.css");
    assert.match(css, /@scope \(\.tasks-layout-tight \[data-test-skedpal="subsection-task-zone"\]>\.task-card-shell:nth-child\(1 of \[data-task-future-start-group="true"\]:not\(\[hidden\],\.hidden\)\)\)\{\s*:scope\{--task-later-divider-space:var\(--size-6px\);margin-block-start:var\(--task-later-divider-space\)\}/);
    assert.match(css, /:scope:not\(\.sortable-ghost,\.sortable-drag,\.task-card-shell--reorder-drop-before,\.task-card-shell--reorder-drop-after\)::before\{[^}]*pointer-events:none;[^}]*block-size:var\(--size-1px\);background:rgba\(var\(--color-slate-400-rgb\),\.4\)/);
  });

  it("dims future-start task summaries at rest and keeps them readable on hover or selection", () => {
    const css = readProjectFile("styles", "tailwind.input.css");
    assert.ok(
      !css.includes(".task-card--start-from-not-today{opacity:0.6}")
    );
    assert.ok(
      css.includes(".task-card--start-from-not-today:where(:not(:hover:not(:where([data-task-hover-suppressed] *)),.sortable-selected)) .task-title-cluster > :not(.task-title-actions),")
    );
    assert.ok(
      css.includes(".task-card--start-from-not-today:where(:not(:hover:not(:where([data-task-hover-suppressed] *)),.sortable-selected)) .task-summary-row{opacity:.6}")
    );
    assert.ok(
      !css.includes(".task-card--start-from-not-today .task-details")
    );
  });

  it("keeps section and subsection titles larger than task titles", () => {
    const css = readProjectFile("styles", "tailwind.input.css");
    assert.ok(css.includes('[data-test-skedpal="section-title-text"]{font-size:var(--font-size-base-plus)}'));
    assert.ok(css.includes('[data-test-skedpal="subsection-title-text"]{font-size:var(--font-size-base)}'));
    assert.ok(!css.includes('[data-test-skedpal="tasks-view"] [data-test-skedpal="section-title-text"]'));
    assert.ok(!css.includes('[data-test-skedpal="tasks-view"] [data-test-skedpal="subsection-title-text"]'));
  });

  it("keeps task title typography independent of inline notes", () => {
    const css = readProjectFile("styles", "tailwind.input.css");
    const inlineNotes = '[data-test-skedpal="task-notes-section-body"]:not([data-notes-expanded])';
    assert.ok(css.includes(".task-title-text--subtask{font-size:var(--font-size-sm)}"));
    assert.ok(!css.includes('[data-test-skedpal="tasks-view"] .task-title-text'));
    assert.match(css, /\.task-notes-editorjs\{[^}]*font-size:var\(--font-size-sm\)/);
    assert.ok(css.includes(`${inlineNotes} .task-notes-rich{font-size:var(--font-size-sm);`));
  });

  it("separates adjacent Notes blocks and keeps soft breaks at the paragraph line height", () => {
    const css = readProjectFile("styles", "tailwind.input.css");
    const inlineNotes = '[data-test-skedpal="task-notes-section-body"]:not([data-notes-expanded])';
    assert.ok(css.includes(".task-notes-editorjs .codex-editor__redactor>.ce-block+.ce-block{margin-block-start:var(--space-0-25)}"));
    assert.ok(css.includes(`${inlineNotes}{--task-notes-paragraph-line-height:calc(1.5em + var(--space-0-2) * 2)}`));
    assert.ok(css.includes(".task-notes-editorjs .ce-paragraph{padding-block:0;line-height:var(--task-notes-paragraph-line-height,2.4em)}"));
  });

  it("paints selection over Notes images without blocking their controls", () => {
    const css = readProjectFile("styles", "tailwind.input.css").replace(/\r\n/g, "\n");
    const overlay = ".task-notes-attachment__image-preview::before";
    const selectAll = `.task-notes-editorjs[data-notes-all-selected] ${overlay}`;
    const selectBlocks = `.task-notes-editorjs :is(.ce-block--selected,[data-test-skedpal="task-notes-bulk-selected-block"]) ${overlay}`;
    const rule = css.split(`${selectAll},\n${selectBlocks}{`)[1]?.split("}")[0];
    assert.match(rule, /position:absolute;inset:0;/);
    assert.match(rule, /pointer-events:none/);
    assert.match(rule, /background:rgba\(var\(--color-sky-400-rgb\),\.16\)/);
  });

  it("uses the shared radius scale for Notes selections, previews, and utility classes", () => {
    const source = readProjectFile("styles", "tailwind.input.css");
    assert.match(source, /\.task-notes-editorjs\[data-notes-all-selected\] \.ce-block__content,[^{]*\{border-radius:var\(--radius-ui-block\)/);
    assert.match(source, /\.task-notes-attachment :is\(img,video\)\{[^}]*border-radius:var\(--radius-ui-xs\)/);
    assert.match(source, /\.task-notes-attachment\{[^}]*grid-template-columns:minmax\(0,1fr\)/);
    const compiled = readProjectFile("styles", "tailwind.css");
    assert.ok(compiled.includes(".rounded{border-radius:var(--radius-ui-block)}"));
    assert.ok(compiled.includes(".rounded-md{border-radius:var(--radius-ui-sm)}"));
    assert.ok(compiled.includes(".rounded-lg{border-radius:var(--radius-ui-md)}"));
    assert.ok(compiled.includes(".rounded-xl{border-radius:var(--radius-ui-lg)}"));
    assert.ok(compiled.includes(".rounded-2xl{border-radius:var(--radius-ui-xl)}"));
    assert.ok(compiled.includes(".rounded-full{border-radius:var(--radius-ui-pill)}"));
  });

  it("only overrides Editor.js toolbar positioning for a single empty notes paragraph", () => {
    const css = readProjectFile("styles", "tailwind.input.css").replace(/\s*([>{}])\s*/g, "$1");
    assert.ok(
      css.includes(':is(.task-notes-section__body,.notes-focus-panel[data-notes-expanded])>[data-test-skedpal="task-notes-editorjs"]>.codex-editor--empty:has(>.codex-editor__redactor>.ce-block:only-child>.ce-block__content>.ce-paragraph)>.ce-toolbar{top:calc((var(--task-notes-paragraph-line-height,2.4em) - var(--size-24px)) / 2)!important}')
    );
  });

  it("keeps both expanded Notes block controls inside the left gutter", () => {
    const css = readProjectFile("styles", "tailwind.input.css");
    assert.ok(css.includes(".notes-focus-panel[data-notes-expanded] .ce-toolbar__actions{left:calc(var(--notes-focus-toolbar-gutter) * -1)!important;right:auto!important}"));
  });

  it("gives expanded Notes the full available height, a centered editor, and larger image previews", () => {
    const css = readProjectFile("styles", "tailwind.input.css");
    assert.match(css, /\.notes-focus-dialog>\.notes-focus-panel\[data-notes-expanded\]\{[^}]*width:min\(var\(--size-1440px\),100%\);height:100%;/);
    assert.ok(css.includes(".notes-focus-panel[data-notes-expanded]>.notes-focus__header>*{inline-size:min(100%,var(--size-780px))}"));
    assert.ok(css.includes(".notes-focus-panel[data-notes-expanded]>.task-notes-editorjs>.codex-editor{max-inline-size:var(--size-780px);margin-inline:auto}"));
    assert.ok(css.includes(".notes-focus-panel[data-notes-expanded] .task-notes-attachment img{max-block-size:min(var(--size-620px),60dvh)}"));
    assert.match(css, /\.task-notes-attachment :is\(img,video\)\{[^}]*max-block-size:var\(--size-360px\)/);
  });

  it("limits checklist hover backgrounds to unselected blocks and rows", () => {
    const css = readProjectFile("styles", "tailwind.input.css").replace(/\s+/g, " ");
    const hoverRow = '.cdx-list__item:not(:has(>[data-test-skedpal="task-notes-checklist-selection"])):has(>.cdx-list__checkbox:hover,>.cdx-list__item-content:hover)::after';
    assert.ok(css.includes(`.task-notes-editorjs .ce-block:not(.ce-block--selected) .cdx-list-checklist ${hoverRow}{content:"";background:rgba(var(--color-white-rgb),.04)}`));
  });

  it("uses themed styles for Editor.js notes and note actions", () => {
    const css = readProjectFile("styles", "tailwind.input.css");
    assert.ok(
      css.includes(".task-notes-section__body:has(>.task-notes-section__actions){padding-top:var(--size-30px)}")
    );
    assert.ok(
      css.includes(":is(.task-notes-section__body,.calendar-event-modal__detail-value--notes-editor):not([data-notes-expanded])>.task-notes-editorjs{max-block-size:min(var(--size-360px),45dvh);overflow:auto}")
    );
    assert.ok(css.includes(".task-notes-section__body:not([data-notes-expanded])>.task-notes-editorjs[data-notes-media-loading]{block-size:var(--size-35px);overflow:hidden}"));
    assert.ok(css.includes(".task-details:has(>.task-notes-section>.task-notes-section__body>.task-notes-editorjs[data-notes-media-loading])>.task-details__created-helper{visibility:hidden}"));
    assert.match(css, /\.task-details\[data-task-details-layout-pending\]\{block-size:0;[^}]*visibility:hidden/);
    assert.ok(css.includes(".task-details:is([data-task-details-layout-pending],[data-task-details-revealing]){overflow:clip}"));
    assert.ok(
      css.includes(':is(.task-notes-section__body,.calendar-event-modal__detail-value--notes-editor):not([data-notes-expanded])>.task-notes-editorjs[data-notes-empty="true"]{scrollbar-width:none}')
    );
    assert.match(css, /\.ce-inline-toolbar>\.ce-popover--inline\.ce-popover--opened\{\s*position:fixed;position-anchor:--task-notes-inline-menu/);
    assert.match(css, /:is\(\.ce-settings,\.ce-toolbox\)>\.ce-popover--opened\{\s*position:fixed;position-anchor:--task-notes-block-menu/);
    assert.ok(
      css.includes(".task-notes-section__actions{position:absolute;right:var(--space-0-35);top:var(--space-0-2);")
    );
    assert.ok(
      css.includes('.task-notes-editorjs[data-notes-empty="true"] + .task-notes-section__actions{display:none}')
    );
    assert.ok(
      css.includes(".task-notes-section__action{display:inline-flex;align-items:center;justify-content:center;width:var(--size-28px);height:var(--size-28px);border:0;border-radius:var(--radius-ui-sm);background:transparent;color:var(--color-slate-400);box-shadow:none}")
    );
    assert.ok(
      css.includes(".task-notes-section__action:hover{background:rgba(var(--color-white-rgb),.08);color:var(--color-slate-100)}")
    );
    assert.ok(
      css.includes(".task-notes-editorjs{position:relative;min-height:var(--size-36px);padding-left:calc((var(--size-24px) * 2) + var(--space-0-5));padding-right:var(--space-0-5);color:var(--color-slate-100);font-size:var(--font-size-sm)}")
    );
    const expandedNotesStyles = css.match(/\.notes-focus-dialog>\.notes-focus-panel\[data-notes-expanded\]\{([^}]*)\}/)?.[1];
    assert.ok(expandedNotesStyles);
    assert.match(expandedNotesStyles, /background:color-mix/);
    assert.ok(css.includes(".task-notes-editorjs:focus{outline:none}"));
    assert.ok(
      css.includes(".task-notes-editorjs .codex-editor,.task-notes-editorjs .ce-block,.task-notes-editorjs .ce-block__content,.task-notes-editorjs .ce-paragraph,.task-notes-editorjs .ce-header,.task-notes-editorjs .cdx-list{animation:none!important;transition:none!important}")
    );
    assert.ok(
      css.includes(".task-notes-editorjs .codex-editor{color:var(--color-slate-100)}")
    );
    assert.ok(
      css.includes(".task-notes-editorjs .cdx-list-checklist{--spacing-s:var(--space-0-2);--size-checkbox:var(--size-16px);--line-height:var(--size-26px);--checkbox-background:transparent;")
    );
    assert.ok(
      css.includes(".task-notes-editorjs .cdx-list-checklist .cdx-list__item-content{min-width:0;margin-inline-start:var(--space-0-2);padding-inline:0 var(--space-0-5)}")
    );
    assert.ok(
      css.includes(".task-notes-editorjs :is(.cdx-list__checkbox--checked,.cdx-list__checkbox--failed)+.cdx-list__item-content{color:var(--color-slate-400);text-decoration:line-through")
    );
    assert.match(
      css,
      /\.cdx-list__checkbox--failed\+\.cdx-list__item-content,\s*\.task-notes-checkbox\[aria-checked="mixed"\]\+\.task-notes-checkbox-label\{text-decoration-color:var\(--color-red-400\)\}/
    );
    assert.ok(
      css.includes('.task-notes-editorjs .ce-popover-item:not(.ce-popover-item--active) [data-test-skedpal="task-notes-checklist-title-icon"] path{visibility:hidden}')
    );
    assert.ok(
      css.includes(".task-notes-checkbox[aria-checked=\"true\"]:after{content:\"\";display:block;box-sizing:border-box;width:var(--size-6px);height:var(--size-4px)")
    );
    assert.ok(
      css.includes(".task-notes-editorjs .codex-editor__redactor{padding-bottom:0!important}")
    );
    assert.ok(
      css.includes(".task-notes-editorjs .ce-block__content,.task-notes-editorjs .ce-toolbar__content{max-width:var(--size-900px);margin:0}")
    );
    assert.ok(
      css.includes(".task-notes-editorjs h1.ce-header,.task-notes-rich h1{font-size:var(--font-size-lg);font-weight:var(--font-weight-bold);line-height:var(--line-height-tight)}")
    );
    assert.ok(
      css.includes(".task-notes-editorjs h2.ce-header,.task-notes-rich h2{font-size:var(--font-size-base-plus);font-weight:var(--font-weight-bold);line-height:var(--line-height-tight)}")
    );
    assert.ok(
      css.includes(".task-notes-editorjs h3.ce-header,.task-notes-rich h3{font-size:var(--font-size-base);font-weight:var(--font-weight-bold);line-height:var(--line-height-snug)}")
    );
    assert.ok(
      css.includes(".task-notes-editorjs .ce-block--selected .ce-block__content{border-radius:var(--radius-ui-block);background:rgba(var(--color-slate-700-rgb),.28)}")
    );
    assert.ok(
      css.includes('.task-notes-editorjs [data-test-skedpal="task-notes-checklist-selection"]{background:rgba(var(--color-sky-400-rgb),.16)}')
    );
    assert.ok(
      css.includes(".task-notes-editorjs .ce-toolbar__plus,.task-notes-editorjs .ce-toolbar__settings-btn{width:var(--size-24px);height:var(--size-24px);border:0;border-radius:var(--radius-ui-sm);background:transparent;")
    );
    assert.ok(
      css.includes(".task-notes-editorjs .ce-toolbar__plus:hover,.task-notes-editorjs .ce-toolbar__plus:focus-visible,.task-notes-editorjs .ce-toolbar__settings-btn:hover,.task-notes-editorjs .ce-toolbar__settings-btn:focus-visible{background:rgba(var(--color-sky-400-rgb),.12);color:var(--color-slate-200);opacity:1}")
    );
    assert.ok(
      css.includes(".task-notes-editorjs .ce-toolbar__plus svg,.task-notes-editorjs .ce-toolbar__settings-btn svg{width:var(--size-24px);height:var(--size-24px)}")
    );
    assert.ok(
      css.includes(".task-notes-editorjs .ce-toolbar__plus,.task-notes-editorjs .ce-toolbar__settings-btn,.task-notes-editorjs .ce-toolbar__actions,.task-notes-editorjs .ce-popover,.task-notes-editorjs .ce-popover__container,.task-notes-editorjs .ce-popover-item,.task-notes-editorjs .ce-conversion-toolbar,.task-notes-editorjs .ce-settings,.task-notes-editorjs .ce-settings__button,.task-notes-editorjs .ce-inline-toolbar,.task-notes-editorjs .ce-inline-tool,.task-notes-editorjs .ce-inline-toolbar__dropdown,.task-notes-editorjs .cdx-list__checkbox-check,.task-notes-editorjs .cdx-list__checkbox-check:before{animation:none!important;transition:none!important}")
    );
    assert.ok(
      css.includes(".task-notes-editorjs .ce-popover,.task-notes-editorjs .ce-popover__container,.task-notes-editorjs .ce-conversion-toolbar,.task-notes-editorjs .ce-settings,.task-notes-editorjs .ce-inline-toolbar,.task-notes-editorjs .ce-inline-toolbar__dropdown,.task-notes-editorjs .ce-inline-tool-input{background:linear-gradient(135deg,var(--color-slate-800),var(--color-slate-900))!important;color:var(--color-slate-100)!important}")
    );
    assert.ok(
      !css.includes(".task-notes-editorjs .ce-toolbar__actions{")
    );
    assert.ok(
      !css.includes(".task-notes-editorjs .ce-popover:not(.ce-popover--inline){--width:")
    );
    assert.ok(
      !css.includes(".task-notes-editorjs .cdx-settings-button--focused-animated")
    );
    assert.ok(
      !css.includes(".task-notes-editorjs .wobble")
    );
    const editorJs = readProjectFile("src", "ui", "tasks", "task-notes-editorjs.js");
    assert.ok(
      editorJs.includes('const TASK_NOTES_LIST_COUNTER_TYPES = Object.freeze(["numeric"]);')
    );
    assert.ok(
      editorJs.includes('"Unordered"') &&
      editorJs.includes('"Ordered"') &&
      editorJs.includes('"Checklist"')
    );
    assert.ok(
      editorJs.includes("class TaskNotesListTool extends EditorjsList")
    );
    assert.ok(
      editorJs.includes("static get conversionConfig()")
    );
    assert.ok(
      editorJs.includes("counterTypes: TASK_NOTES_LIST_COUNTER_TYPES")
    );
  });

  it("shares Notes menu styling across the block actions and add-block menus", () => {
    const css = readProjectFile("styles", "tailwind.input.css");
    const menus = ".task-notes-editorjs :is(.ce-settings,.ce-toolbox)";
    assert.ok(css.includes(`${menus} .ce-popover{--width:min(var(--size-240px),calc(100vw - var(--space-2)))`));
    assert.ok(css.includes(`${menus} .ce-popover-item__title{font-size:var(--font-size-sm-plus);font-weight:400}`));
    assert.ok(css.includes(`${menus} .cdx-search-field__input::placeholder{color:var(--color-slate-400)!important}`));
  });

  it("hides the Editor.js toolbar hint while a Notes block menu is open", () => {
    const css = readProjectFile("styles", "tailwind.input.css");
    assert.ok(css.includes("body:has(.task-notes-editorjs :is(.ce-settings,.ce-toolbox) .ce-popover--opened)>.ct:has(.ce-toolbar__plus-shortcut){visibility:hidden}"));
  });
});
