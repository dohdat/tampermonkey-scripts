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

describe("task templates layout", () => {
  it("renders compact template card and subtask class structures", () => {
    const source = readProjectFile("src", "ui", "task-templates.js");
    const css = readProjectFile("styles", "tailwind.input.css");

    assert.ok(
      source.includes(
        '"space-y-2 rounded-2xl border border-slate-800 bg-slate-900/70 p-3 shadow-sm"'
      )
    );
    assert.ok(
      source.includes(
        '"grid gap-2 md:grid-cols-[minmax(0,1fr)_auto] md:items-center"'
      )
    );
    assert.ok(
      source.includes(
        '"group grid gap-1.5 rounded-xl border border-slate-800/70 bg-slate-950/60 px-2.5 py-1.5 text-sm text-slate-200 md:grid-cols-[minmax(0,1fr)_auto] md:items-center"'
      )
    );
    assert.ok(
      source.includes(
        '"rounded-full border border-slate-700 bg-slate-800/70 px-1.5 py-0.5 text-[11px] font-semibold leading-none text-slate-200"'
      )
    );
    assert.ok(source.includes('"ml-3 space-y-1.5 border-l border-slate-800/60 pl-3"'));
    assert.ok(source.includes('`grid gap-1.5${isExpanded ? "" : " hidden"}`'));
    assert.ok(css.includes('[data-test-skedpal="task-template-card"],[data-test-skedpal="task-template-subtask-row"]'));
  });

  it("uses shared icon presets for template edit actions", () => {
    const source = readProjectFile("src", "ui", "task-templates.js");

    assert.ok(source.includes('testId: "task-template-subtask-edit"'));
    assert.ok(source.includes('testId: "task-template-edit"'));
    assert.ok(source.includes('preset: "edit"'));
  });

  it("uses shared icon presets for template delete actions", () => {
    const source = readProjectFile("src", "ui", "task-templates.js");

    assert.ok(source.includes('testId: "task-template-delete",'));
    assert.ok(source.includes('preset: "delete"'));
  });

  it("renders template image attachment actions", () => {
    const source = readProjectFile("src", "ui", "task-template-attachments.js");

    assert.ok(source.includes('"task-template-attach-image"'));
    assert.ok(source.includes('"task-template-subtask-attach-image"'));
    assert.ok(source.includes('testId: subtaskId ? "task-template-subtask-view-attachments" : "task-template-view-attachments"'));
    assert.ok(source.includes('input.accept = "image/*";'));
    assert.ok(source.includes('input.setAttribute("data-test-skedpal", "task-template-attachment-input")'));
  });
});
