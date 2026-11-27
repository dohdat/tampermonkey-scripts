import assert from "assert";
import { describe, it } from "mocha";

import {
  getTaskFormContext,
  resolveParsedTaskSubmitValues,
  resolveSubsectionTemplateReminderDays,
  resolveTaskOrder,
  resolveTaskRepeatSelection,
  resolveTaskSubtaskScheduleMode,
  validateTemplateForm
} from "../src/ui/tasks/task-action-submit-state.js";

describe("task action submit state", () => {
  it("validates template form requirements and date ordering", () => {
    const options = {
      taskDurationStepMin: 15,
      hasValidTimeMapSelection: (timeMapIds) => Array.isArray(timeMapIds) && timeMapIds.length > 0,
      isStartAfterDeadline: (startFrom, deadline) => Boolean(startFrom && deadline && startFrom > deadline)
    };

    assert.strictEqual(
      validateTemplateForm({
        title: "",
        durationMin: 0,
        timeMapIds: [],
        startFrom: "",
        deadline: ""
      }, options),
      "Title and duration are required."
    );

    assert.strictEqual(
      validateTemplateForm({
        title: "Task",
        durationMin: 10,
        minBlockMin: 10,
        timeMapIds: ["tm-1"],
        startFrom: "",
        deadline: ""
      }, options),
      "Duration must be at least 15 minutes and in 15 minute steps."
    );

    assert.strictEqual(
      validateTemplateForm({
        title: "Task",
        durationMin: 15,
        minBlockMin: 45,
        timeMapIds: ["tm-1"],
        startFrom: "",
        deadline: ""
      }, options),
      "Min block length cannot be more than duration."
    );

    assert.strictEqual(
      validateTemplateForm({
        title: "Task",
        durationMin: 30,
        minBlockMin: 15,
        timeMapIds: [],
        startFrom: "",
        deadline: ""
      }, options),
      "Select at least one TimeMap."
    );

    assert.strictEqual(
      validateTemplateForm({
        title: "Task",
        durationMin: 30,
        timeMapIds: ["tm-1"],
        startFrom: "2026-05-03",
        deadline: "2026-05-02"
      }, options),
      "Start from cannot be after deadline."
    );

    assert.strictEqual(
      validateTemplateForm({
        title: "Task",
        durationMin: 30,
        timeMapIds: ["tm-1"],
        startFrom: "2026-05-01",
        deadline: "2026-05-02"
      }, options),
      ""
    );
  });

  it("resolves task order for in-place edits parent subtasks and new tasks", () => {
    const options = {
      getContainerKey: (section, subsection) => `${section}:${subsection}`,
      getNextSubtaskOrder: () => 7,
      getNextOrder: () => 13,
      tasksCache: [{ id: "task-1" }]
    };

    assert.strictEqual(
      resolveTaskOrder(
        { section: "s1", subsection: "sub-1", order: 4 },
        null,
        "s1",
        "sub-1",
        options
      ),
      4
    );

    assert.strictEqual(
      resolveTaskOrder(
        null,
        { section: "s1", subsection: "sub-1" },
        "s1",
        "sub-1",
        options
      ),
      7
    );

    assert.strictEqual(
      resolveTaskOrder(
        null,
        { section: "s1", subsection: "sub-1" },
        "s1",
        "sub-2",
        options
      ),
      13
    );
  });

  it("resolves repeat selections and subtask schedule visibility", () => {
    const wrap = {
      classList: {
        contains: (name) => name === "hidden"
      }
    };
    const calls = [];
    const resolveSavedMode = (input) => {
      calls.push(input);
      return input.isSelectorVisible ? "visible-mode" : "hidden-mode";
    };

    assert.deepStrictEqual(
      resolveTaskRepeatSelection("custom", { type: "custom", unit: "week" }, { type: "none" }),
      { type: "custom", unit: "week" }
    );
    assert.deepStrictEqual(
      resolveTaskRepeatSelection("none", { type: "custom", unit: "week" }, { type: "none" }),
      { type: "none" }
    );

    assert.strictEqual(
      resolveTaskSubtaskScheduleMode(
        { subtaskScheduleMode: "parallel" },
        false,
        {
          taskSubtaskScheduleWrap: wrap,
          taskSubtaskScheduleValue: "sequential",
          resolveSavedSubtaskScheduleMode: resolveSavedMode
        }
      ),
      "hidden-mode"
    );

    assert.strictEqual(
      resolveTaskSubtaskScheduleMode(
        { subtaskScheduleMode: "parallel" },
        true,
        {
          taskSubtaskScheduleWrap: null,
          taskSubtaskScheduleValue: "sequential",
          resolveSavedSubtaskScheduleMode: resolveSavedMode
        }
      ),
      "visible-mode"
    );

    assert.deepStrictEqual(calls, [
      {
        selectedMode: "sequential",
        existingMode: "parallel",
        isSelectorVisible: false
      },
      {
        selectedMode: "sequential",
        existingMode: "parallel",
        isSelectorVisible: true
      }
    ]);
  });

  it("finds form context and subsection reminder defaults", () => {
    const tasksCache = [
      { id: "parent-1", title: "Parent" },
      { id: "task-1", title: "Task" },
      { id: "child-1", subtaskParentId: "task-1" }
    ];

    assert.deepStrictEqual(
      getTaskFormContext({ id: "task-1", parentId: "parent-1" }, tasksCache),
      {
        parentTask: { id: "parent-1", title: "Parent" },
        existingTask: { id: "task-1", title: "Task" },
        isParentTask: true
      }
    );

    assert.deepStrictEqual(
      getTaskFormContext({ id: "task-2", parentId: "" }, tasksCache),
      {
        parentTask: null,
        existingTask: undefined,
        isParentTask: false
      }
    );

    assert.deepStrictEqual(
      resolveSubsectionTemplateReminderDays("", "sub-1", () => ({ reminderDays: [2] })),
      []
    );
    assert.deepStrictEqual(
      resolveSubsectionTemplateReminderDays("s1", "sub-1", () => ({ reminderDays: [2, 5] })),
      [2, 5]
    );
    assert.deepStrictEqual(
      resolveSubsectionTemplateReminderDays("s1", "sub-1", () => ({ reminderDays: "bad" })),
      []
    );
  });

  it("parses task submit values and syncs repeat labels only when a repeat is found", () => {
    const repeatCalls = [];
    const labelCalls = [];
    const withRepeat = resolveParsedTaskSubmitValues(
      { title: "Review spec weekly", deadline: "", startFrom: "" },
      {
        taskTitleDatasetLiterals: "[\"spec\"]",
        parseTitleLiteralListFn: () => ["spec"],
        pruneTitleLiteralListFn: (title, literals) => literals.filter((entry) => title.includes(entry)),
        parseTitleDatesFn: () => ({
          title: "Review",
          deadline: "2026-05-04T00:00:00.000Z",
          repeat: { type: "custom", unit: "week" }
        }),
        buildParsedTaskFormValuesFn: (values, parsed) => ({
          values: {
            ...values,
            title: parsed.title,
            deadline: "2026-05-04"
          },
          repeatSelection: parsed.repeat
        }),
        formatLocalDateInputValue: () => "unused",
        setRepeatFromSelectionFn: (repeat, target) => repeatCalls.push([repeat.unit, target]),
        syncRepeatSelectLabelFn: () => labelCalls.push("sync")
      }
    );

    assert.deepStrictEqual(withRepeat, {
      values: {
        title: "Review",
        deadline: "2026-05-04",
        startFrom: ""
      },
      parsed: {
        title: "Review",
        deadline: "2026-05-04T00:00:00.000Z",
        repeat: { type: "custom", unit: "week" }
      }
    });
    assert.deepStrictEqual(repeatCalls, [["week", "task"]]);
    assert.deepStrictEqual(labelCalls, ["sync"]);

    repeatCalls.length = 0;
    labelCalls.length = 0;
    const withoutRepeat = resolveParsedTaskSubmitValues(
      { title: "Inbox", deadline: "", startFrom: "" },
      {
        taskTitleDatasetLiterals: "",
        parseTitleLiteralListFn: () => [],
        pruneTitleLiteralListFn: () => [],
        parseTitleDatesFn: () => ({ title: "Inbox" }),
        buildParsedTaskFormValuesFn: (values, parsed) => ({
          values: {
            ...values,
            title: parsed.title
          },
          repeatSelection: null
        }),
        formatLocalDateInputValue: () => "unused",
        setRepeatFromSelectionFn: () => repeatCalls.push("set"),
        syncRepeatSelectLabelFn: () => labelCalls.push("sync")
      }
    );

    assert.deepStrictEqual(withoutRepeat, {
      values: {
        title: "Inbox",
        deadline: "",
        startFrom: ""
      },
      parsed: {
        title: "Inbox"
      }
    });
    assert.deepStrictEqual(repeatCalls, []);
    assert.deepStrictEqual(labelCalls, []);
  });
});
