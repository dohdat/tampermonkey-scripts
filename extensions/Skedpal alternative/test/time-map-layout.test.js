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

describe("time map layout styles", () => {
  it("widens both panels and positions all ranges inside one full-width track", () => {
    const css = readProjectFile("styles", "tailwind.input.css");

    assert.match(css, /:is\(#timemap-modal,#task-timemap-override-modal\) \.timemap-modal__panel\{[^}]*width:min\(var\(--space-75\),100%\)/);
    assert.match(css, /\.timemap-day-body \[data-timeline-stack\]\{position:relative;grid-template-columns:minmax\(0,1fr\)\}/);
    assert.match(css, /\.timemap-day-body \.timemap-timeline\{grid-column:2\}/);
    assert.match(css, /\.timemap-timeline-row \+ \.timemap-timeline-row\{position:absolute;inset:0\}/);
    assert.match(css, /\.timemap-timeline-row \+ \.timemap-timeline-row \.task-timemap-global-block\{display:none\}/);
  });

  it("keeps the copy schedule button steady as destination days change", () => {
    const css = readProjectFile("styles", "tailwind.input.css");

    assert.ok(css.includes(".timemap-day-duplicate-picker__footer>.btn{min-inline-size:var(--space-7);transition:none}"));
  });

  it("keeps the override day trash visible on the last stacked range", () => {
    const css = readProjectFile("styles", "tailwind.input.css");

    assert.match(css, /\[data-timeline-stack\]:has\(> \.timemap-timeline-row \+ \.timemap-timeline-row\) :is\(\.timemap-block-drag-handle,\.timemap-block-remove:not\(\[data-day-remove\]\)\)\{visibility:hidden\}/);
    assert.match(css, /\.timemap-timeline-row:not\(:last-child\) \[data-day-remove\]\{visibility:hidden\}/);
  });

  it("uses the shared compact radius for timeline ranges and controls", () => {
    const css = readProjectFile("styles", "tailwind.input.css");

    assert.ok(
      css.includes(".timemap-timeline{position:relative;height:var(--size-35px);border-radius:var(--radius-ui-sm);")
    );
    assert.ok(
      css.includes("background:repeating-linear-gradient(90deg,transparent 0,transparent calc(12.5% - var(--size-1px)),rgba(var(--color-slate-500-rgb),.18)")
    );
    assert.ok(
      css.includes(".timemap-block-range{position:absolute;top:var(--size-2px);bottom:var(--size-2px);border-radius:var(--radius-ui-sm);")
    );
    assert.ok(
      css.includes(".timemap-block-drag-handle{height:14px;width:14px;border:0;background:transparent;color:var(--color-slate-400);display:inline-flex;align-items:center;justify-content:center;opacity:0;pointer-events:none;cursor:all-scroll!important;")
    );
    assert.ok(css.includes(".timemap-block-drag-handle *{cursor:inherit}"));
    assert.ok(
      css.includes(".timemap-block-range[data-block-compact=\"true\"]{min-width:var(--size-48px,48px);padding:0 var(--space-0-45)}")
    );
    assert.ok(
      css.includes(".timemap-block-handle{position:absolute;z-index:1;top:calc(var(--size-4px) * -1);bottom:calc(var(--size-4px) * -1);width:var(--size-24px);border-radius:var(--radius-ui-sm);display:flex;align-items:center;justify-content:center;background:transparent;color:transparent;cursor:ew-resize;opacity:1}")
    );
    assert.ok(css.includes(".timemap-block-handle--start{left:calc(var(--size-24px) / -2)}"));
    assert.ok(css.includes(".timemap-block-handle--end{right:calc(var(--size-24px) / -2)}"));
    assert.ok(!css.includes(".timemap-block-handle svg"));
  });

  it("anchors the time editor above clipping containers with a neutral surface", () => {
    const css = readProjectFile("styles", "tailwind.input.css");

    assert.match(css, /\.timemap-block-time-editor:popover-open\s*\{[^}]*position-anchor:--timemap-range-editor-anchor[^}]*position-try-fallbacks:flip-block/);
    assert.match(css, /\.timemap-block-time-editor\s*\{[^}]*border:[^;]*var\(--dropdown-border\)[^}]*box-shadow:var\(--shadow-tooltip\)/);
    assert.match(css, /\.timemap-block-time-editor__fallback-toggle\{border:[^;]*dashed transparent\}/);
    assert.match(css, /\.timemap-block-time-editor__fallback-toggle\[aria-pressed="true"\]\{border-color:[^;]*!important/);
    assert.match(css, /\.timemap-block-time-editor__fallback-toggle\[aria-pressed="true"\]\{[^}]*background:rgba\(var\(--color-amber-400-rgb\)/);
  });

  it("uses the same button size for Fallback, Delete and Close in the time range header", () => {
    const css = readProjectFile("styles", "tailwind.input.css");

    assert.match(css, /\.timemap-block-time-editor__header>:is\(\.timemap-block-time-editor__remove,\.timemap-block-time-editor__fallback-toggle,\.dialog-close-btn\)\{[^}]*width:var\(--size-24px\);height:var\(--size-24px\)/);
    assert.match(css, /\.timemap-block-time-editor__header>\.dialog-close-btn \.modal-close-icon\{width:var\(--size-14px\);height:var\(--size-14px\)/);
  });

  it("gives time dropdowns room for single-line options independently of field width", () => {
    const css = readProjectFile("styles", "tailwind.input.css");

    assert.match(css, /\.timemap-block-time-editor \.time-picker>\.priority-dropdown__menu\{min-inline-size:min\(var\(--space-9\),calc\(100vw - var\(--space-1\)\)\)/);
    assert.match(css, /\.timemap-block-time-editor \.time-picker \.priority-dropdown__option\{white-space:nowrap;overflow-wrap:normal\}/);
  });

  it("uses the shared labeled Add link style outside the task form", () => {
    const css = readProjectFile("styles", "tailwind.input.css");
    const sharedAction = ":is(.task-form-related .task-form-attachments__attach,.task-link-editor__add)";

    assert.ok(css.includes(`${sharedAction} .sr-only{`));
    assert.ok(css.includes(`${sharedAction}:hover{background:var(--task-form-value-hover);`));
    assert.ok(css.includes(`${sharedAction}:focus-visible{outline:var(--size-2px)`));
    assert.match(css, /\.timemap-block-time-editor__link-header\{display:flex;flex-wrap:wrap;/);
  });

  it("widens the time editor when it has a title field and keeps it within the available width", () => {
    const css = readProjectFile("styles", "tailwind.input.css");

    assert.match(css, /\.timemap-block-time-editor:has\(>\.timemap-block-time-editor__title-field\)\{--timemap-time-editor-width:var\(--size-520px\)\}/);
    assert.match(css, /\.timemap-block-time-editor\s*\{[^}]*width:min\(var\(--timemap-time-editor-width,var\(--size-260px\)\),100%,calc\(100vw - var\(--space-2\)\)\)/);
  });
});
