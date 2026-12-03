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
  it("loads the local Popper and Tippy scripts in order with the selected animation", () => {
    const html = readProjectFile("pages", "index.html");
    const popper = html.indexOf('src="../vendor/tippy-6.3.7/popper-2.11.8.min.js"');
    const tippy = html.indexOf('src="../vendor/tippy-6.3.7/tippy.umd.min.js"');
    assert.ok(popper >= 0 && popper < tippy);
    assert.ok(tippy < html.indexOf('src="../src/ui/page.js"'));
    assert.match(html, /href="\.\.\/vendor\/tippy-6\.3\.7\/tippy\.css"/u);
    assert.match(html, /href="\.\.\/vendor\/tippy-6\.3\.7\/shift-away-subtle\.css"/u);
  });

  it("uses the shared compact radius and dark modal surface", () => {
    const css = readProjectFile("styles", "tailwind.input.css");

    assert.match(css, /\.tippy-box\[data-theme="skedpal"\]\{[^}]*border-radius:var\(--radius-ui-sm\);background:var\(--color-slate-900\)/u);
    assert.ok(css.includes('.tippy-box[data-theme="skedpal"] .tippy-arrow{color:var(--color-slate-900)}'));
  });

  it("hides tooltips immediately while a select picker is open", () => {
    const css = readProjectFile("styles", "tailwind.input.css");

    assert.ok(css.includes(':root:has(select:open) [data-test-skedpal="ui-tooltip"]{visibility:hidden!important}'));
  });

  it("keeps popover tooltips anchored to their calculated coordinates and shows their arrow", () => {
    const css = readProjectFile("styles", "tailwind.input.css");

    assert.ok(css.includes('[data-test-skedpal="ui-tooltip"][popover]{inset:auto;margin:0;padding:0;border:0;background:transparent;overflow:visible}'));
  });

  it("does not keep the removed modal notes editor toolbar styles", () => {
    const css = readProjectFile("styles", "tailwind.input.css");

    assert.ok(!css.includes(".task-notes-editor-wrap"));
  });
});
