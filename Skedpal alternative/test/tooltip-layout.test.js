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

describe("tooltip layout styles", () => {
  it("uses the shared compact radius and dark modal surface", () => {
    const css = readProjectFile("styles", "tailwind.input.css");

    assert.ok(
      css.includes(".ui-tooltip{position:fixed;left:0;top:0;z-index:var(--z-tooltip);max-width:min(240px,calc(100vw - var(--space-2)));padding:var(--space-0-45) var(--space-0-65);border:var(--size-1px) solid rgba(var(--color-slate-400-rgb),.18);border-radius:var(--radius-ui-sm);background:linear-gradient(135deg,var(--color-slate-800),var(--color-slate-900));")
    );
    assert.ok(
      css.includes(".ui-tooltip__arrow{position:absolute;left:var(--skedpal-tooltip-arrow-left,50%);width:var(--size-10px);height:var(--size-10px);border-radius:var(--size-2px);border:var(--size-1px) solid rgba(var(--color-slate-400-rgb),.18);background:var(--color-slate-900);")
    );
  });

  it("keeps the notes selection toolbar aligned with tooltip styling", () => {
    const css = readProjectFile("styles", "tailwind.input.css");

    assert.ok(
      css.includes(".task-notes-editor-wrap .__toolbar{display:none;position:absolute;left:0;top:0;z-index:20;align-items:center;flex-wrap:nowrap;margin:0;gap:.25rem;max-width:calc(100% - 1rem);border:var(--size-1px) solid rgba(var(--color-slate-400-rgb),.18);border-radius:var(--radius-ui-sm);background:linear-gradient(135deg,var(--color-slate-800),var(--color-slate-900));padding:.25rem;box-shadow:var(--shadow-tooltip);pointer-events:none}")
    );
    assert.ok(
      css.includes('.task-notes-editor-wrap .__toolbar-item{position:relative;margin-right:0;min-width:var(--size-32px);height:var(--size-32px);display:inline-flex;align-items:center;justify-content:center;border:var(--size-1px) solid rgba(var(--color-slate-400-rgb),.12);border-radius:var(--radius-ui-sm);background:rgba(var(--color-slate-900-rgb),.58);')
    );
  });
});
