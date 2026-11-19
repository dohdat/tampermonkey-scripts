import assert from "assert";
import { describe, it } from "mocha";
import {
  getTaskNotesForRepeatOccurrence,
  resetRepeatChecklistForNextOccurrence,
  setTaskNotesForRepeatOccurrence
} from "../src/ui/tasks/task-repeat-checklist.js";

describe("repeat task checklists", () => {
  it("keeps completed checklist items on their occurrence and resets the next one", () => {
    const today = new Date(2026, 10, 19, 20, 0, 0);
    const tomorrow = new Date(2026, 10, 20, 20, 0, 0);
    const completedTask = resetRepeatChecklistForNextOccurrence({
      notes: "[x] Milk\n[x] Solid food",
      repeat: { type: "daily" }
    }, today);

    assert.strictEqual(completedTask.notes, "[ ] Milk\n[ ] Solid food");
    assert.strictEqual(getTaskNotesForRepeatOccurrence(completedTask, today), "[x] Milk\n[x] Solid food");
    assert.strictEqual(getTaskNotesForRepeatOccurrence(completedTask, tomorrow), "[ ] Milk\n[ ] Solid food");
  });

  it("shows an unchecked fallback for a new repeat occurrence after an earlier completion", () => {
    const tomorrow = new Date(2026, 10, 20, 20, 0, 0);
    const task = {
      notes: "[x] Milk\n[x] Solid food",
      completedOccurrences: ["2026-11-19T20:00:00.000Z"]
    };

    assert.strictEqual(getTaskNotesForRepeatOccurrence(task, tomorrow), "[ ] Milk\n[ ] Solid food");
  });

  it("resets every daily completion-mode occurrence without a saved checklist state", () => {
    const occurrence = new Date(2026, 10, 20, 20, 0, 0);
    const task = {
      notes: "[x] Milk",
      repeat: { unit: "day", dayMode: "completion" }
    };

    assert.strictEqual(getTaskNotesForRepeatOccurrence(task, occurrence), "[ ] Milk");
  });

  it("resets checked EditorJS checklist items for the next daily occurrence", () => {
    const occurrence = new Date(2026, 10, 22, 20, 0, 0);
    const notes = JSON.stringify({
      blocks: [{
        type: "list",
        data: {
          style: "checklist",
          items: [{ content: "Milk", meta: { checked: true }, items: [] }]
        }
      }]
    });
    const task = { notes, repeat: { unit: "day", dayMode: "completion" } };

    const nextNotes = getTaskNotesForRepeatOccurrence(task, occurrence);
    assert.match(nextNotes, /"checked":false/u);
    assert.match(resetRepeatChecklistForNextOccurrence(task, occurrence).notes, /"checked":false/u);
  });

  it("keeps already-unchecked EditorJS checklist notes unchanged", () => {
    const notes = JSON.stringify({
      blocks: [{
        type: "list",
        data: {
          style: "checklist",
          items: [{ content: "Milk", meta: { checked: false }, items: [] }]
        }
      }]
    });
    const task = { notes, repeat: { unit: "day", dayMode: "completion" } };

    assert.strictEqual(
      getTaskNotesForRepeatOccurrence(task, { occurrenceStart: new Date(2026, 10, 22, 20, 0, 0) }),
      notes
    );
    assert.strictEqual(resetRepeatChecklistForNextOccurrence(task).notes, notes);
  });

  it("keeps a daily completion-mode checklist draft with its active occurrence", () => {
    const occurrence = new Date(2026, 10, 22, 20, 0, 0);
    const task = {
      notes: "[ ] Milk",
      repeat: { unit: "day", dayMode: "completion" }
    };
    const updated = setTaskNotesForRepeatOccurrence(task, "[x] Milk", occurrence);

    assert.strictEqual(getTaskNotesForRepeatOccurrence(updated, occurrence), "[x] Milk");
    assert.strictEqual(updated.checklistNotesByOccurrence["2026-11-22"], "[x] Milk");
  });
});
