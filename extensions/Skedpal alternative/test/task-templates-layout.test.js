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
  it("renders templates with regular task card shell structures", () => {
    const source = readProjectFile("src", "ui", "task-templates.js");
    const tree = readProjectFile("src", "ui", "task-templates-utils.js");
    const css = readProjectFile("styles", "tailwind.input.css");

    assert.ok(source.includes('import { buildTaskCardShell } from "./tasks/task-card.js";'));
    assert.ok(
      source.includes(
        'const { shell: card, surface } = buildTemplateTaskShell(template, {'
      )
    );
    assert.ok(
      source.includes(
        'const { shell: row, surface } = buildTemplateTaskShell(subtask, {'
      )
    );
    assert.ok(source.includes('"task-title-row title-hover-group"'));
    assert.ok(source.includes('"task-title-cluster"'));
    assert.ok(source.includes('task-title-main text-sm'));
    assert.ok(source.includes('"task-title-text"'));
    assert.ok(!source.includes('surface.style.padding = "var(--space-0-55)"'));
    assert.ok(source.includes('"title-icon-btn task-drag-handle cursor-all-scroll"'));
    assert.ok(source.includes('"title-icon-btn task-collapse-btn"'));
    assert.ok(source.includes('"task-template-subtask-collapse-btn"'));
    assert.ok(source.includes("toggleTemplateSubtaskChildren(btn);"));
    assert.ok(source.includes("row.appendChild(buildTemplateSubtaskCollapseButton(subtask, isExpanded));"));
    assert.ok(!source.includes("dragHandle.dataset.templateId = templateId;"));
    assert.ok(
      source.includes(
        '"task-template-actions task-title-actions title-actions task-title-hover-actions"'
      )
    );
    assert.ok(
      source.includes(
        '"task-template-subtask-actions task-title-actions title-actions task-title-hover-actions"'
      )
    );
    assert.ok(source.includes('count.className = "settings-list-meta task-template-meta"'));
    assert.ok(source.includes('duration.className = "settings-list-meta task-template-meta"'));
    assert.ok(tree.includes('childWrap.className = `task-template-branch${isExpanded ? "" : " hidden"}`'));
    assert.ok(source.includes('`task-template-branch${isExpanded ? "" : " hidden"}`'));
    assert.ok(source.includes("state.expandedTaskTemplateIds instanceof Set"));
    assert.match(css, /\.task-template-list \.task-card-surface\{[^}]*background:transparent!important;box-shadow:none/);
    assert.match(css, /\.task-template-branch\{margin-inline-start:var\(--template-branch-start\);[^}]*border-inline-start:/);
    assert.match(css, /\.task-template-branch\[data-template-subtask-list\]\{margin-inline-start:calc\(var\(--template-branch-start\) - var\(--template-row-gutter\)\)/);
    assert.match(css, /\.task-template-list \.task-title-row:is\(:hover,:focus-within\) \.task-title-actions\{opacity:1;pointer-events:auto}/);
    assert.match(css, /@container \(max-width:420px\)\{\.task-template-list \.task-title-actions\{opacity:1;pointer-events:auto}/);
    assert.match(css, /\.task-template-list :is\(\.task-collapse-btn,\.task-drag-handle\)\{top:calc\(var\(--size-38px\) \/ 2\)/);
    assert.ok(css.includes('[data-template-subtask-row]:hover>.task-drag-handle'));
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
    assert.ok(source.includes("input.accept = TASK_ATTACHMENT_FILE_ACCEPT;"));
    assert.ok(source.includes('input.setAttribute("data-test-skedpal", "task-template-attachment-input")'));
  });
});
