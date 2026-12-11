import assert from "assert";
import { describe, it } from "mocha";
import {
  getTaskNotesForRepeatOccurrence,
  resetRepeatChecklistForNextOccurrence,
  setTaskNotesForRepeatOccurrence
} from "../src/ui/tasks/task-repeat-checklist.js";

describe("repeat task checklists", () => {
  it("keeps TimeMap checklist changes on their own occurrence and range", () => {
    const rule = { day: 1, startTime: "08:00", endTime: "10:00", notesOverride: "[ ] Morning item" };
    const task = {
      notes: "[x] Default item",
      repeat: { type: "custom", unit: "week" },
      timeMapOverrides: {
        custom: { rules: [rule, { day: 1, startTime: "12:00", endTime: "14:00", notesOverride: "[ ] Lunch item" }] }
      }
    };
    const occurrence = { timeMapId: "custom", start: new Date(2026, 11, 7, 9), occurrenceId: "first" };
    const result = setTaskNotesForRepeatOccurrence(task, "[-] Morning item", occurrence);
    assert.strictEqual(result.notes, task.notes);
    assert.strictEqual(getTaskNotesForRepeatOccurrence(result, occurrence), "[-] Morning item");
    assert.strictEqual(getTaskNotesForRepeatOccurrence(result, { ...occurrence, occurrenceId: "next" }), "[ ] Morning item");
    assert.strictEqual(getTaskNotesForRepeatOccurrence(result, { ...occurrence, start: new Date(2026, 11, 7, 13) }), "[ ] Lunch item");
    assert.strictEqual(getTaskNotesForRepeatOccurrence(result, { ...occurrence, timeMapId: "other" }), "[x] Default item");
    rule.notesOverride = "[ ] Updated template";
    assert.strictEqual(getTaskNotesForRepeatOccurrence(result, occurrence), "[ ] Updated template");
  });

  it("starts new weekday occurrences with a clean TimeMap checklist and keeps saved results", () => {
    const template = "<ul><li>[-] Fast until 11am</li><li>[x] Take a walk</li><li>[ ] Use [x] in a Notes example</li></ul>";
    const clean = "<ul><li>[ ] Fast until 11am</li><li>[ ] Take a walk</li><li>[ ] Use [x] in a Notes example</li></ul>";
    const task = {
      notes: "[-] Fast until 11am\n[ ] Base task note",
      repeat: { type: "custom", unit: "week", weeklyMode: "all", weeklyDays: [1, 2, 3, 4, 5] },
      timeMapOverrides: {
        morning: { rules: [4, 5].map((day) => ({ day, startTime: "08:00", endTime: "10:00", notesOverride: template })) }
      }
    };
    const thursday = { timeMapId: "morning", start: new Date(2026, 11, 10, 8), occurrenceId: "task-2026-12-10" };
    const friday = { ...thursday, start: new Date(2026, 11, 11, 8), occurrenceId: "task-2026-12-11" };

    assert.strictEqual(getTaskNotesForRepeatOccurrence(task, friday), clean);
    const edited = setTaskNotesForRepeatOccurrence(task, template, thursday);
    assert.strictEqual(getTaskNotesForRepeatOccurrence(edited, thursday), template);
    assert.strictEqual(getTaskNotesForRepeatOccurrence(edited, friday), clean);
    assert.strictEqual(edited.timeMapOverrides.morning.rules[0].notesOverride, template);
  });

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

  it("starts a daily completion-mode checklist unchecked when there is no saved draft", () => {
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

  it("keeps a nested failure on its weekly occurrence and clears it from the next one", () => {
    const occurrence = { occurrenceId: "task-2026-12-10", start: new Date(2026, 11, 10, 12) };
    const next = { occurrenceId: "task-2026-12-17", start: new Date(2026, 11, 17, 12) };
    const task = { repeat: { type: "custom", unit: "week" } };
    const notes = JSON.stringify({
      blocks: [{
        type: "list",
        data: { style: "checklist", items: [{
          content: "Habits", meta: { checked: true }, items: [
            { content: "Exercise", meta: { checked: false, failed: true }, items: [] }
          ]
        }] }
      }]
    });
    const updated = setTaskNotesForRepeatOccurrence(task, notes, occurrence);
    const completed = resetRepeatChecklistForNextOccurrence(updated, occurrence);

    assert.strictEqual(getTaskNotesForRepeatOccurrence(completed, occurrence), notes);
    const nextItem = JSON.parse(getTaskNotesForRepeatOccurrence(completed, next)).blocks[0].data.items[0];
    assert.deepStrictEqual(nextItem.meta, { checked: false });
    assert.deepStrictEqual(nextItem.items[0].meta, { checked: false });
  });

  it("resets legacy checklist markers and keeps literal markers in item labels", () => {
    const task = { notes: "<ul><li>[-] Milk</li><li>[x] Use [-] and [x] in label</li></ul>" };
    assert.strictEqual(
      resetRepeatChecklistForNextOccurrence(task).notes,
      "<ul><li>[ ] Milk</li><li>[ ] Use [-] and [x] in label</li></ul>"
    );
  });

  it("keeps the current daily checklist across midnight and clears it on completion", () => {
    const occurrence = new Date(2026, 10, 22, 20, 0, 0);
    const rescheduled = new Date(2026, 10, 23, 20, 0, 0);
    const nextOccurrence = new Date(2026, 10, 24, 20, 0, 0);
    const task = {
      notes: "[ ] Milk",
      repeat: { unit: "day", dayMode: "completion" }
    };
    const updated = setTaskNotesForRepeatOccurrence(task, "[x] Milk", occurrence);

    assert.strictEqual(getTaskNotesForRepeatOccurrence(updated, occurrence), "[x] Milk");
    assert.strictEqual(getTaskNotesForRepeatOccurrence(updated, rescheduled), "[x] Milk");

    const completed = {
      ...resetRepeatChecklistForNextOccurrence(updated, rescheduled),
      completedOccurrences: [{ occurrenceDate: rescheduled.toISOString() }]
    };
    assert.strictEqual(getTaskNotesForRepeatOccurrence(completed, rescheduled), "[x] Milk");
    assert.strictEqual(getTaskNotesForRepeatOccurrence(completed, nextOccurrence), "[ ] Milk");
  });

  it("carries forward a draft saved by an older version without reviving completed checklists", () => {
    const task = {
      notes: "[x] Milk\n[ ] Solid food",
      repeat: { unit: "day", dayMode: "completion" },
      completedOccurrences: ["2026-11-21"],
      checklistNotesByOccurrence: {
        "2026-11-21": "[x] Milk\n[x] Solid food",
        "2026-11-22": "[x] Milk\n[ ] Solid food"
      }
    };
    const occurrence = new Date(2026, 10, 23, 20, 0, 0);
    assert.strictEqual(getTaskNotesForRepeatOccurrence(task, occurrence), task.notes);
    assert.strictEqual(
      getTaskNotesForRepeatOccurrence(task, new Date(2026, 10, 21, 20, 0, 0)),
      "[x] Milk\n[x] Solid food"
    );
    assert.strictEqual(
      getTaskNotesForRepeatOccurrence({ ...task, completedOccurrences: ["2026-11-22"] }, occurrence),
      "[ ] Milk\n[ ] Solid food"
    );
  });

  it("keeps checklist edits on the same weekly occurrence when its calendar date changes", () => {
    const occurrence = { occurrenceId: "task-2026-11-25", start: new Date(2026, 10, 22, 20, 0, 0) };
    const rescheduled = { ...occurrence, start: new Date(2026, 10, 23, 20, 0, 0) };
    const nextOccurrence = { occurrenceId: "task-2026-12-02", start: new Date(2026, 10, 29, 20, 0, 0) };
    const task = { notes: "[ ] Upstairs\n[ ] Downstairs", repeat: { type: "custom", unit: "week" } };
    const updated = setTaskNotesForRepeatOccurrence(task, "[x] Upstairs\n[ ] Downstairs", occurrence);

    assert.strictEqual(getTaskNotesForRepeatOccurrence(updated, rescheduled), "[x] Upstairs\n[ ] Downstairs");
    assert.strictEqual(getTaskNotesForRepeatOccurrence(updated, nextOccurrence), task.notes);
    assert.strictEqual(
      getTaskNotesForRepeatOccurrence(
        setTaskNotesForRepeatOccurrence(updated, "[ ] Upstairs\n[x] Downstairs", nextOccurrence),
        rescheduled
      ),
      "[x] Upstairs\n[ ] Downstairs"
    );
  });

  it("keeps a flexible weekly checklist when the scheduler assigns it a new day in the same week", () => {
    const task = {
      notes: "[ ] Upstairs",
      repeat: { type: "custom", unit: "week", weeklyMode: "any", weeklyAnyCount: 2 }
    };
    const occurrence = { occurrenceId: "task-2026-11-23-2", start: new Date(2026, 10, 23, 20, 0, 0) };
    const rescheduled = { occurrenceId: "task-2026-11-24-2", start: new Date(2026, 10, 24, 20, 0, 0) };
    const otherOccurrence = { ...rescheduled, occurrenceId: "task-2026-11-24" };
    const nextWeek = { occurrenceId: "task-2026-11-30-2", start: new Date(2026, 10, 30, 20, 0, 0) };
    const updated = setTaskNotesForRepeatOccurrence(task, "[x] Upstairs", occurrence);

    assert.strictEqual(getTaskNotesForRepeatOccurrence(updated, rescheduled), "[x] Upstairs");
    assert.strictEqual(getTaskNotesForRepeatOccurrence(updated, otherOccurrence), "[ ] Upstairs");
    assert.strictEqual(getTaskNotesForRepeatOccurrence(updated, nextWeek), "[ ] Upstairs");
  });
});
