import assert from "node:assert/strict";
import { describe, it } from "mocha";
import { removeNotesDeletionSelection } from "../src/ui/tasks/task-notes-bulk-deletion.js";

function item(content, children = [], checked = false) {
  return { content, items: children, meta: { checked } };
}

describe("Task Notes bulk deletion", () => {
  it("removes selected rows and blocks while preserving formatting, checks, and unselected descendants", () => {
    const retainedChild = item("<b>Retained child</b>", [], true);
    const retainedSibling = item("Unselected sibling", [], true);
    const list = { id: "list", type: "list", data: { style: "checklist", items: [item("Parent", [item("Remove child"), retainedChild]), retainedSibling] } };
    const removed = { id: "remove", type: "paragraph", data: { text: "Remove whole block" } };
    const retainedBlock = { id: "keep", type: "paragraph", data: { text: "Preserve outside the selection" } };
    const selection = new Map([
      ["list", new Map([[0, { selected: true, children: new Map([[0, { selected: true }]]) }]])],
      ["remove", null]
    ]);
    assert.deepEqual(removeNotesDeletionSelection({ blocks: [list, removed, retainedBlock] }, selection), {
      blocks: [{ ...list, data: { ...list.data, items: [retainedChild, retainedSibling] } }, retainedBlock]
    });
    assert.equal(list.data.items[0].items.length, 2);
  });

  it("removes a list block when all its rows are selected", () => {
    const list = { id: "list", type: "list", data: { style: "checklist", items: [item("Remove")] } };
    const selected = new Map([["list", new Map([[0, { selected: true }]])]]);
    assert.deepEqual(removeNotesDeletionSelection({ blocks: [list] }, selected).blocks, []);
  });
});
