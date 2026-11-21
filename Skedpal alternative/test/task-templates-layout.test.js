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
    assert.ok(source.includes("row.appendChild(buildTemplateSubtaskCollapseButton(subtask, false));"));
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
    assert.ok(source.includes('count.className = "task-template-meta"'));
    assert.ok(source.includes('duration.className = "task-template-meta"'));
    assert.ok(css.includes('[data-test-skedpal="task-template-title"]{font-size:var(--font-size-tw-sm);font-weight:var(--font-weight-medium)}'));
    assert.match(css, /\.task-template-meta\{[^}]*color:var\(--color-slate-400\);font-size:var\(--font-size-xs\);font-weight:400/);
    assert.ok(source.includes('"ml-3 hidden space-y-1.5 border-l border-slate-800/60 pl-2"'));
    assert.ok(source.includes('`grid gap-1.5 pt-1${isExpanded ? "" : " hidden"}`'));
    assert.ok(source.includes("state.expandedTaskTemplateIds instanceof Set"));
    assert.ok(css.includes('[data-test-skedpal="task-template-card"],[data-test-skedpal="task-template-subtask-row"]'));
    assert.ok(
      css.includes('[data-test-skedpal="task-template-card"]>[data-test-skedpal="task-card-surface"],[data-test-skedpal="task-template-subtask-row"]>[data-test-skedpal="task-card-surface"]{padding:var(--size-2px) var(--space-0-35)!important;border-color:rgba(var(--color-slate-600-rgb),.42);background:rgba(var(--color-slate-700-rgb),.28)')
    );
    assert.ok(
      css.includes('[data-test-skedpal="task-template-card"]>[data-template-drag-handle].task-drag-handle{top:calc(var(--size-2px) + (var(--size-26px) / 2));opacity:0;pointer-events:auto}')
    );
    assert.ok(
      css.includes('[data-test-skedpal="task-template-subtask-row"]>[data-template-subtask-drag-handle].task-drag-handle{top:calc(var(--size-2px) + (var(--size-26px) / 2));opacity:0;pointer-events:none}')
    );
    assert.ok(
      css.includes('[data-test-skedpal="task-template-card"]>[data-test-skedpal="task-template-collapse-btn"],[data-test-skedpal="task-template-subtask-row"]>[data-test-skedpal="task-template-subtask-collapse-btn"]{top:calc(var(--size-2px) + (var(--size-26px) / 2))}')
    );
    assert.ok(
      css.includes('[data-test-skedpal="task-template-card"] [data-template-subtask-drag-handle].task-drag-handle{opacity:0;pointer-events:none}')
    );
    assert.ok(!css.includes('[data-test-skedpal="task-template-card"]:hover>[data-template-drag-handle].task-drag-handle'));
    assert.ok(
      css.includes('[data-test-skedpal="task-template-card"]:has(>[data-test-skedpal="task-card-surface"]>[data-test-skedpal="task-template-header"]:hover)>[data-template-drag-handle].task-drag-handle')
    );
    assert.ok(!css.includes('[data-test-skedpal="task-template-card"]:focus-within .task-template-actions'));
    assert.ok(!css.includes('[data-test-skedpal="task-template-subtask-row"]:focus-within .task-template-subtask-actions'));
    assert.ok(!css.includes('[data-test-skedpal="task-template-card"]:hover .task-template-actions'));
    assert.ok(
      css.includes('[data-test-skedpal="task-template-card"]:has(>[data-test-skedpal="task-card-surface"]>[data-test-skedpal="task-template-header"]:hover)>[data-test-skedpal="task-card-surface"]>[data-test-skedpal="task-template-header"] .task-template-actions')
    );
    assert.ok(!css.includes('[data-test-skedpal="task-template-subtask-row"]:focus-within>[data-template-subtask-drag-handle].task-drag-handle'));
    assert.ok(
      css.includes('[data-test-skedpal="task-template-subtask-row"]:hover>[data-template-subtask-drag-handle].task-drag-handle')
    );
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
