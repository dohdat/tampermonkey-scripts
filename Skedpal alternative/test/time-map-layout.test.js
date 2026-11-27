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
  it("keeps the copy schedule button steady as destination days change", () => {
    const css = readProjectFile("styles", "tailwind.input.css");

    assert.ok(css.includes(".timemap-day-duplicate-picker__footer>.btn{min-inline-size:var(--space-7);transition:none}"));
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

  it("anchors the time editor above clipping containers with a neutral surface and divided footer", () => {
    const css = readProjectFile("styles", "tailwind.input.css");

    assert.match(css, /\.timemap-block-time-editor:popover-open\s*\{[^}]*position-anchor:--timemap-range-editor-anchor[^}]*position-try-fallbacks:flip-block/);
    assert.match(css, /\.timemap-block-time-editor\s*\{[^}]*border:[^;]*var\(--dropdown-border\)[^}]*box-shadow:var\(--shadow-tooltip\)/);
    assert.match(css, /\.timemap-block-time-editor__actions\{[^}]*border-top:[^;]*var\(--task-form-divider\)/);
  });

  it("gives time dropdowns room for single-line options independently of field width", () => {
    const css = readProjectFile("styles", "tailwind.input.css");

    assert.match(css, /\.timemap-block-time-editor \.time-picker>\.priority-dropdown__menu\{min-inline-size:min\(var\(--space-9\),calc\(100vw - var\(--space-1\)\)\)/);
    assert.match(css, /\.timemap-block-time-editor \.time-picker \.priority-dropdown__option\{white-space:nowrap;overflow-wrap:normal\}/);
  });

  it("widens the time editor when it has a title field and keeps it within the available width", () => {
    const css = readProjectFile("styles", "tailwind.input.css");

    assert.match(css, /\.timemap-block-time-editor:has\(>\.timemap-block-time-editor__title-field\)\{--timemap-time-editor-width:var\(--size-520px\)\}/);
    assert.match(css, /\.timemap-block-time-editor\s*\{[^}]*width:min\(var\(--timemap-time-editor-width,var\(--size-260px\)\),100%,calc\(100vw - var\(--space-2\)\)\)/);
  });
});
