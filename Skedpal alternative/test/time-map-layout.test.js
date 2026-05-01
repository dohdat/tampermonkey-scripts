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
      css.includes(".timemap-block-range{position:absolute;top:var(--size-2px);bottom:var(--size-2px);border-radius:var(--radius-ui-sm);")
    );
    assert.ok(
      css.includes(".timemap-block-handle{position:absolute;top:var(--size-4px);bottom:var(--size-4px);width:var(--size-14px);border-radius:var(--radius-ui-sm);")
    );
  });
});
