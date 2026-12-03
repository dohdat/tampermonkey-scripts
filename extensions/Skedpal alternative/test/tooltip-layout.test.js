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

  it("hides tooltips immediately while a select picker is open", () => {
    const css = readProjectFile("styles", "tailwind.input.css");

    assert.ok(css.includes(":root:has(select:open) .ui-tooltip{opacity:0;visibility:hidden;transition:none}"));
  });

  it("keeps popover tooltips anchored to their calculated coordinates and shows their arrow", () => {
    const css = readProjectFile("styles", "tailwind.input.css");

    assert.ok(css.includes(".ui-tooltip[popover]{right:auto;bottom:auto;margin:0;overflow:visible}"));
  });

  it("does not keep the removed modal notes editor toolbar styles", () => {
    const css = readProjectFile("styles", "tailwind.input.css");

    assert.ok(!css.includes(".task-notes-editor-wrap"));
  });
});
