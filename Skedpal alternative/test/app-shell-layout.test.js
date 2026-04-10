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

describe("app shell layout", () => {
  it("omits the unused Today navigation and view", () => {
    const markup = readProjectFile("pages", "partials", "app-shell.html");

    assert.ok(!markup.includes('data-view="today"'));
    assert.ok(!markup.includes('data-test-skedpal="nav-today"'));
    assert.ok(!markup.includes('data-test-skedpal="today-view"'));
    assert.ok(!markup.includes('data-test-skedpal="today-list"'));
  });
});
