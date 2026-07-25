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
      css.includes(".timemap-block-handle{position:absolute;top:var(--size-4px);bottom:var(--size-4px);width:var(--size-10px);border-radius:var(--radius-ui-sm);display:flex;align-items:center;justify-content:center;background:transparent;color:transparent;cursor:ew-resize;opacity:1}")
    );
    assert.ok(css.includes(".timemap-block-handle--start{left:0}"));
    assert.ok(css.includes(".timemap-block-handle--end{right:0}"));
    assert.ok(!css.includes(".timemap-block-handle svg"));
  });
});
