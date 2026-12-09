import assert from "assert";
import { beforeEach, describe, it } from "mocha";
import { SUBSECTION_HOLD_UNTIL_RELEASE } from "../src/constants.js";

class FakeElement {
  constructor(tagName = "div") {
    this.tagName = tagName.toUpperCase();
    this.dataset = {};
    this.attributes = {};
    this.className = "";
    this.title = "";
    this.type = "";
    this.innerHTML = "";
    this.disabled = false;
    this.style = {};
    this.children = [];
    this._classSet = new Set();
    this.classList = {
      add: (...names) => names.forEach((name) => this._classSet.add(name)),
      contains: (name) => this._classSet.has(name)
    };
  }

  setAttribute(name, value) {
    const stringValue = String(value);
    this.attributes[name] = stringValue;
    if (name.startsWith("data-")) {
      const key = name
        .slice(5)
        .split("-")
        .map((part, index) => (index === 0 ? part : part.charAt(0).toUpperCase() + part.slice(1)))
        .join("");
      this.dataset[key] = stringValue;
    }
  }

  appendChild(child) {
    this.children.push(child);
    return child;
  }
}

function installDomStubs() {
  global.document = {
    createElement: (tagName) => new FakeElement(tagName),
    querySelectorAll: () => [],
    querySelector: () => null,
    getElementById: () => null
  };
}

installDomStubs();

describe("tasks render helpers", () => {
  beforeEach(() => {
    installDomStubs();
  });

  it("builds section and subsection action buttons without section placement review", async () => {
    const {
      buildDragHandleButton,
      buildSectionActionButtons,
      buildSubsectionActionButtons
    } = await import("../src/ui/tasks/tasks-render-helpers.js?task-org-buttons=1");
    const { plusIconSvg } = await import("../src/ui/constants.js");

    const icons = {
      caretDownIconSvg: "<svg></svg>",
      caretRightIconSvg: "<svg></svg>",
      favoriteIconSvg: "<svg></svg>",
      holdIconSvg: "<svg></svg>",
      releaseHoldIconSvg: "<svg data-release='true'></svg>",
      sortIconSvg: "<svg></svg>"
    };

    const sectionButtons = buildSectionActionButtons({
      section: { id: "section-home", favorite: false },
      isCollapsed: false,
      icons
    });
    const subsectionButtons = buildSubsectionActionButtons({
      sub: { id: "sub-cleaning", favorite: false },
      sectionId: "section-home",
      isNoSection: false,
      icons
    });
    const noSectionSubsectionButtons = buildSubsectionActionButtons({
      sub: { id: "sub-loose", favorite: true, schedulingHoldUntil: "2026-04-10" },
      sectionId: "section-home",
      isNoSection: true,
      icons,
      isSchedulingOnHold: true
    });
    const legacyHoldSubsectionButtons = buildSubsectionActionButtons({
      sub: { id: "sub-legacy", favorite: false, schedulingPausedUntil: "2026-04-11" },
      sectionId: "section-home",
      isNoSection: false,
      icons,
      isSchedulingOnHold: true
    });
    const indefiniteHoldSubsectionButtons = buildSubsectionActionButtons({
      sub: { id: "sub-indefinite", favorite: false, schedulingHoldUntil: SUBSECTION_HOLD_UNTIL_RELEASE },
      sectionId: "section-home",
      isNoSection: false,
      icons,
      isSchedulingOnHold: true
    });
    const defaultSectionButtons = buildSectionActionButtons({
      section: { id: "section-work-default", favorite: true },
      isCollapsed: true,
      canDelete: false,
      icons
    });
    const dragHandle = buildDragHandleButton({
      label: "Drag subsection",
      datasetKey: "subsectionDragHandle",
      datasetValue: "sub-cleaning",
      testId: "drag-handle"
    });

    assert.strictEqual(sectionButtons.reviewSectionBtn, undefined);
    assert.strictEqual(subsectionButtons.reviewSubBtn, undefined);
    assert.strictEqual(defaultSectionButtons.removeSectionBtn.disabled, true);
    assert.strictEqual(defaultSectionButtons.removeSectionBtn.attributes["data-skedpal-tooltip"], "Keep at least one section.");
    assert.ok(defaultSectionButtons.removeSectionBtn.classList.contains("cursor-not-allowed"));
    assert.ok(defaultSectionButtons.collapseBtn.innerHTML.includes("<svg>"));
    assert.strictEqual(
      sectionButtons.collapseBtn.attributes["data-skedpal-tooltip"],
      "Show or hide section tasks"
    );
    assert.strictEqual(
      sectionButtons.collapseBtn.attributes["aria-label"],
      "Show or hide section tasks"
    );
    assert.strictEqual(
      subsectionButtons.sortSubBtn.attributes["data-skedpal-tooltip"],
      "Sort tasks by priority"
    );
    assert.strictEqual(
      subsectionButtons.sortSubBtn.attributes["aria-label"],
      "Sort tasks by priority"
    );
    assert.strictEqual(
      subsectionButtons.holdSubBtn.attributes["aria-label"],
      "Put subsection on hold"
    );
    assert.strictEqual(subsectionButtons.holdSubBtn.dataset.holdSubsection, "sub-cleaning");
    assert.strictEqual(subsectionButtons.holdSubBtn.dataset.holdActive, "false");
    assert.strictEqual(subsectionButtons.holdSubBtn.children[0].innerHTML, icons.holdIconSvg);
    assert.strictEqual(legacyHoldSubsectionButtons.holdSubBtn.dataset.holdUntil, "2026-04-11");
    assert.strictEqual(
      indefiniteHoldSubsectionButtons.holdSubBtn.attributes["aria-label"],
      "Release hold"
    );
    assert.strictEqual(sectionButtons.editSectionBtn.attributes["aria-label"], "Edit section");
    assert.strictEqual(sectionButtons.zoomSectionBtn, undefined);
    assert.strictEqual(
      subsectionButtons.editSubBtn.attributes["aria-label"],
      "Edit subsection"
    );
    assert.strictEqual(
      subsectionButtons.favoriteSubBtn.attributes["aria-label"],
      "Add subsection to favorites"
    );
    assert.strictEqual(defaultSectionButtons.favoriteSectionBtn, null);
    assert.strictEqual(sectionButtons.favoriteSectionBtn.attributes["aria-label"], "Add section to favorites");
    assert.strictEqual(subsectionButtons.favoriteSubBtn.className.includes("favorite-active"), false);
    assert.ok(noSectionSubsectionButtons.favoriteSubBtn.className.includes("favorite-active"));
    assert.ok(noSectionSubsectionButtons.holdSubBtn.className.includes("subsection-hold-active"));
    assert.strictEqual(noSectionSubsectionButtons.holdSubBtn.children[0].innerHTML, icons.releaseHoldIconSvg);
    assert.strictEqual(
      noSectionSubsectionButtons.holdSubBtn.attributes["aria-label"],
      "Remove hold until 2026-04-10"
    );
    assert.strictEqual(noSectionSubsectionButtons.addChildSubBtn.dataset.sectionId, "");
    assert.strictEqual(noSectionSubsectionButtons.addChildSubBtn.attributes["aria-label"], "Add subsection");
    assert.strictEqual(subsectionButtons.editSubBtn.className, "title-icon-btn");
    assert.strictEqual(subsectionButtons.removeSubBtn.className, "title-icon-btn");
    assert.strictEqual(
      sectionButtons.addSubsectionToggle.children[0].innerHTML,
      plusIconSvg
    );
    assert.strictEqual(
      subsectionButtons.addChildSubBtn.children[0].innerHTML,
      plusIconSvg
    );
    assert.strictEqual(dragHandle.dataset.subsectionDragHandle, "sub-cleaning");
    assert.strictEqual(dragHandle.attributes["data-test-skedpal"], "drag-handle");
    assert.strictEqual(dragHandle.attributes["data-skedpal-tooltip"], "Drag subsection");
  });

  it("builds parent, depth, collapsed, child, and duration helpers for nested tasks", async () => {
    const {
      buildParentMap,
      buildTaskDepthGetter,
      buildCollapsedAncestorChecker,
      buildChildrenByParent,
      buildDurationCalculator
    } = await import("../src/ui/tasks/tasks-render-helpers.js?task-org-buttons=1a");

    const tasks = [
      { id: "parent", durationMin: 45 },
      { id: "child-a", subtaskParentId: "parent", durationMin: 10 },
      { id: "child-b", subtaskParentId: "parent", durationMin: 20 },
      { id: "grandchild", subtaskParentId: "child-a", durationMin: 15 },
      { id: "loose", durationMin: "bad" }
    ];
    const parentById = buildParentMap(tasks);
    const getDepth = buildTaskDepthGetter(parentById);
    const hasCollapsedAncestor = buildCollapsedAncestorChecker(parentById, new Set(["parent"]));
    const childrenByParent = buildChildrenByParent(tasks);
    const getDuration = buildDurationCalculator(childrenByParent);

    assert.strictEqual(parentById.get("child-a"), "parent");
    assert.strictEqual(parentById.get("grandchild"), "child-a");
    assert.strictEqual(parentById.has("parent"), false);

    assert.strictEqual(getDepth(""), 0);
    assert.strictEqual(getDepth("missing"), 0);
    assert.strictEqual(getDepth("parent"), 0);
    assert.strictEqual(getDepth("child-a"), 1);
    assert.strictEqual(getDepth("grandchild"), 2);
    assert.strictEqual(getDepth("grandchild"), 2);

    assert.strictEqual(hasCollapsedAncestor(""), false);
    assert.strictEqual(hasCollapsedAncestor("missing"), false);
    assert.strictEqual(hasCollapsedAncestor("parent"), false);
    assert.strictEqual(hasCollapsedAncestor("child-a"), true);
    assert.strictEqual(hasCollapsedAncestor("grandchild"), true);
    assert.strictEqual(hasCollapsedAncestor("grandchild"), true);

    assert.deepStrictEqual(
      childrenByParent.get("parent").map((task) => task.id),
      ["child-a", "child-b"]
    );
    assert.deepStrictEqual(
      childrenByParent.get("child-a").map((task) => task.id),
      ["grandchild"]
    );
    assert.strictEqual(childrenByParent.has("loose"), false);

    assert.strictEqual(getDuration(null), 0);
    assert.strictEqual(getDuration(tasks[3]), 15);
    assert.strictEqual(getDuration(tasks[1]), 15);
    assert.strictEqual(getDuration(tasks[2]), 20);
    assert.strictEqual(getDuration(tasks[0]), 35);
    assert.strictEqual(getDuration(tasks[4]), 0);
    assert.strictEqual(getDuration(tasks[0]), 35);
  });

  it("marks repeat tasks whose first occurrence is outside the scheduling horizon", async () => {
    const OriginalDate = Date;
    const fixedNow = new OriginalDate(2026, 3, 10, 12, 0, 0, 0);
    global.Date = class extends OriginalDate {
      constructor(...args) {
        if (args.length === 0) {
          return new OriginalDate(fixedNow.getTime());
        }
        return new OriginalDate(...args);
      }
      static now() {
        return fixedNow.getTime();
      }
    };

    try {
      const { buildFirstOccurrenceOutOfRangeMap } =
        await import("../src/ui/tasks/tasks-render-helpers.js?task-org-buttons=1b");

      const tasks = [
        {
          id: "repeat-out",
          repeatAnchor: new Date(2026, 4, 10, 8, 0, 0, 0).toISOString(),
          repeat: { type: "custom", unit: "day", interval: 1 }
        },
        {
          id: "repeat-in",
          repeatAnchor: new Date(2026, 3, 11, 8, 0, 0, 0).toISOString(),
          repeat: { type: "custom", unit: "day", interval: 1 }
        },
        {
          id: "one-off",
          repeat: { type: "none" }
        }
      ];

      const outOfRange = buildFirstOccurrenceOutOfRangeMap(tasks, {
        schedulingHorizonDays: 14
      });

      assert.strictEqual(outOfRange.get("repeat-out"), true);
      assert.strictEqual(outOfRange.has("repeat-in"), false);
      assert.strictEqual(outOfRange.has("one-off"), false);
      assert.deepStrictEqual(buildFirstOccurrenceOutOfRangeMap(
        tasks,
        { schedulingHorizonDays: 14 },
        [tasks[1]]
      ), new Map());
    } finally {
      global.Date = OriginalDate;
    }
  });

  it("builds first-occurrence warnings only for the requested task rows", async () => {
    const { buildFirstOccurrenceUnscheduledMaps } =
      await import("../src/ui/tasks/tasks-render-helpers.js");
    const now = new Date(2026, 4, 11, 12);
    const selected = {
      id: "selected",
      scheduleStatus: "unscheduled",
      durationMin: 30,
      repeatAnchor: new Date(2026, 4, 11, 8).toISOString(),
      repeat: { type: "custom", unit: "day", interval: 1 },
      scheduledInstances: []
    };
    const tasks = [selected, { ...selected, id: "other" }];
    const settings = { schedulingHorizonDays: 14 };
    const all = buildFirstOccurrenceUnscheduledMaps(tasks, settings, now);
    const scoped = buildFirstOccurrenceUnscheduledMaps(tasks, settings, now, [], [selected]);

    assert.deepStrictEqual([...all.unscheduledById.keys()], ["selected", "other"]);
    assert.deepStrictEqual([...scoped.unscheduledById.keys()], ["selected"]);
    assert.deepStrictEqual(scoped.unscheduledOccurrenceDateById.get("selected"),
      all.unscheduledOccurrenceDateById.get("selected"));
  });

  it("does not mark the first completion-based daily occurrence as unscheduled when a block exists", async () => {
    const { buildFirstOccurrenceUnscheduledMap } =
      await import("../src/ui/tasks/tasks-render-helpers.js?task-org-buttons=2");

    const task = {
      id: "task-completion-fallback",
      repeatAnchor: new Date(2026, 0, 1, 8, 0, 0, 0),
      repeat: {
        type: "custom",
        unit: "day",
        interval: 1,
        dayMode: "completion"
      },
      completedOccurrences: ["2026-01-09"],
      scheduledInstances: [
        {
          start: new Date(2026, 0, 9, 9, 0, 0, 0).toISOString(),
          end: new Date(2026, 0, 9, 10, 0, 0, 0).toISOString(),
          occurrenceId: "mismatch-occurrence"
        }
      ]
    };

    const unscheduled = buildFirstOccurrenceUnscheduledMap([task], {
      schedulingHorizonDays: 14
    });

    assert.strictEqual(unscheduled.has("task-completion-fallback"), false);
  });

  it("does not warn before a flexible completion-based repeat is scheduled", async () => {
    const { buildFirstOccurrenceUnscheduledMap } =
      await import("../src/ui/tasks/tasks-render-helpers.js?completion-repeat-warning=1");
    const now = new Date(2026, 10, 5, 12, 0, 0, 0);
    const task = {
      id: "task-completion-flexible",
      scheduleStatus: "unscheduled",
      repeatAnchor: new Date(2026, 9, 9, 8, 0, 0, 0).toISOString(),
      repeat: {
        type: "custom",
        unit: "day",
        interval: 30,
        dayMode: "completion"
      },
      completedOccurrences: ["2026-10-09"],
      scheduledInstances: []
    };

    const unscheduled = buildFirstOccurrenceUnscheduledMap(
      [task],
      { schedulingHorizonDays: 14 },
      now
    );

    assert.strictEqual(unscheduled.has("task-completion-flexible"), false);
  });

  it("does not mark repeat tasks as first-occurrence unscheduled before start-from arrives", async () => {
    const { buildFirstOccurrenceUnscheduledMap } =
      await import("../src/ui/tasks/tasks-render-helpers.js?task-org-buttons=2a");
    const now = new Date(2026, 3, 10, 12, 0, 0, 0);
    const task = {
      id: "future-repeat",
      repeatAnchor: new Date(2026, 0, 1, 8, 0, 0, 0).toISOString(),
      startFrom: new Date(2026, 3, 24, 8, 0, 0, 0).toISOString(),
      repeat: { type: "custom", unit: "day", interval: 1 },
      scheduledInstances: []
    };

    const unscheduled = buildFirstOccurrenceUnscheduledMap([task], {
      schedulingHorizonDays: 21
    }, now);

    assert.strictEqual(unscheduled.has("future-repeat"), false);
  });

  it("does not mark daily repeats unscheduled when the next occurrence is outside assigned TimeMap days", async () => {
    const { buildFirstOccurrenceUnscheduledMap } =
      await import("../src/ui/tasks/tasks-render-helpers.js?task-org-buttons=2aa");
    const now = new Date(2026, 4, 9, 12, 0, 0, 0);
    const task = {
      id: "daily-weekday-map",
      scheduleStatus: "unscheduled",
      durationMin: 30,
      timeMapIds: ["workdays"],
      repeatAnchor: new Date(2026, 4, 9, 8, 0, 0, 0).toISOString(),
      repeat: { type: "custom", unit: "day", interval: 1 },
      scheduledInstances: []
    };
    const timeMaps = [
      {
        id: "workdays",
        rules: [
          { day: 1, startTime: "09:00", endTime: "17:00" },
          { day: 2, startTime: "09:00", endTime: "17:00" },
          { day: 3, startTime: "09:00", endTime: "17:00" },
          { day: 4, startTime: "09:00", endTime: "17:00" },
          { day: 5, startTime: "09:00", endTime: "17:00" }
        ]
      }
    ];

    const unscheduled = buildFirstOccurrenceUnscheduledMap([task], {
      schedulingHorizonDays: 14
    }, now, timeMaps);

    assert.strictEqual(unscheduled.has("daily-weekday-map"), false);
  });

  it("does not count fallback TimeMap rules as repeat-day availability", async () => {
    const { buildFirstOccurrenceUnscheduledMap } =
      await import("../src/ui/tasks/tasks-render-helpers.js?task-org-buttons=2ae");
    const now = new Date(2026, 4, 9, 12, 0, 0, 0);
    const task = {
      id: "daily-work-map",
      scheduleStatus: "scheduled",
      durationMin: 30,
      timeMapIds: ["work"],
      repeatAnchor: new Date(2026, 4, 8, 16, 21, 50, 462).toISOString(),
      repeat: { type: "custom", unit: "day", interval: 1, dayMode: "anchor" },
      completedOccurrences: [
        { occurrenceDate: "2026-05-09T06:59:59.999Z", completedAt: "2026-05-08T23:22:03.740Z" }
      ],
      scheduledInstances: [
        {
          start: new Date(2026, 4, 11, 7, 30, 0, 0).toISOString(),
          end: new Date(2026, 4, 11, 8, 0, 0, 0).toISOString(),
          occurrenceId: "daily-work-map-2026-05-11"
        }
      ]
    };
    const timeMaps = [
      {
        id: "work",
        rules: [
          { day: 0, startTime: "07:00", endTime: "22:00", mode: "fallback" },
          { day: 1, startTime: "07:00", endTime: "18:00", mode: "regular" },
          { day: 2, startTime: "07:00", endTime: "18:00", mode: "regular" },
          { day: 3, startTime: "07:00", endTime: "18:00", mode: "regular" },
          { day: 4, startTime: "07:00", endTime: "18:00", mode: "regular" },
          { day: 5, startTime: "07:00", endTime: "18:00", mode: "regular" },
          { day: 6, startTime: "07:00", endTime: "22:00", mode: "fallback" }
        ]
      }
    ];

    const unscheduled = buildFirstOccurrenceUnscheduledMap([task], {
      schedulingHorizonDays: 21
    }, now, timeMaps);

    assert.strictEqual(unscheduled.has("daily-work-map"), false);
  });

  it("marks daily repeats unscheduled when the next occurrence is on an assigned TimeMap day", async () => {
    const { buildFirstOccurrenceUnscheduledMap } =
      await import("../src/ui/tasks/tasks-render-helpers.js?task-org-buttons=2ab");
    const now = new Date(2026, 4, 11, 12, 0, 0, 0);
    const task = {
      id: "daily-weekday-map",
      scheduleStatus: "unscheduled",
      durationMin: 30,
      timeMapIds: ["workdays"],
      repeatAnchor: new Date(2026, 4, 11, 8, 0, 0, 0).toISOString(),
      repeat: { type: "custom", unit: "day", interval: 1 },
      scheduledInstances: []
    };
    const timeMaps = [
      {
        id: "workdays",
        rules: [
          { day: 1, startTime: "09:00", endTime: "17:00" },
          { day: 2, startTime: "09:00", endTime: "17:00" },
          { day: 3, startTime: "09:00", endTime: "17:00" },
          { day: 4, startTime: "09:00", endTime: "17:00" },
          { day: 5, startTime: "09:00", endTime: "17:00" }
        ]
      }
    ];

    const unscheduled = buildFirstOccurrenceUnscheduledMap([task], {
      schedulingHorizonDays: 14
    }, now, timeMaps);

    assert.strictEqual(unscheduled.get("daily-weekday-map"), true);
  });

  it("does not show an ordered child warning before its assigned occurrence date", async () => {
    const { buildFirstOccurrenceUnscheduledMap } =
      await import("../src/ui/tasks/tasks-render-helpers.js?ordered-future-warning=1");
    const now = new Date(2026, 8, 15, 12, 0, 0, 0);
    const repeat = {
      type: "custom",
      unit: "day",
      interval: 3,
      repeatSubtasksInOrder: true
    };
    const parent = {
      id: "ordered-parent",
      repeat,
      repeatAnchor: new Date(2026, 8, 15, 8, 0, 0, 0).toISOString()
    };
    const firstChild = {
      id: "ordered-first-child",
      title: "Buy from Que Huong",
      subtaskParentId: parent.id,
      order: 1,
      scheduleStatus: "scheduled",
      durationMin: 30,
      timeMapIds: ["all-days"],
      repeat,
      repeatAnchor: parent.repeatAnchor,
      scheduledInstances: [{
        start: new Date(2026, 8, 15, 13, 0, 0, 0).toISOString(),
        end: new Date(2026, 8, 15, 13, 30, 0, 0).toISOString(),
        occurrenceId: "ordered-first-child-2026-09-15"
      }]
    };
    const child = {
      id: "ordered-future-child",
      title: "Buy from Sprouts",
      subtaskParentId: parent.id,
      order: 2,
      scheduleStatus: "unscheduled",
      durationMin: 30,
      timeMapIds: ["all-days"],
      repeat,
      repeatAnchor: parent.repeatAnchor,
      scheduledInstances: []
    };
    const unscheduled = buildFirstOccurrenceUnscheduledMap(
      [parent, firstChild, child],
      { schedulingHorizonDays: 14 },
      now,
      [{
        id: "all-days",
        days: [0, 1, 2, 3, 4, 5, 6],
        startTime: "09:00",
        endTime: "17:00"
      }]
    );

    assert.strictEqual(unscheduled.has(child.id), false);
  });

  it("respects task availability rules when suppressing unavailable repeat days", async () => {
    const { buildFirstOccurrenceUnscheduledMap } =
      await import("../src/ui/tasks/tasks-render-helpers.js?task-org-buttons=2ac");
    const now = new Date(2026, 4, 9, 12, 0, 0, 0);
    const task = {
      id: "daily-weekday-availability",
      scheduleStatus: "unscheduled",
      durationMin: 30,
      timeMapIds: ["all-days"],
      availabilityRules: [{ days: [1, 2, 3, 4, 5], startTime: "09:00", endTime: "17:00" }],
      repeatAnchor: new Date(2026, 4, 9, 8, 0, 0, 0).toISOString(),
      repeat: { type: "custom", unit: "day", interval: 1 },
      scheduledInstances: []
    };
    const timeMaps = [
      {
        id: "all-days",
        days: [0, 1, 2, 3, 4, 5, 6],
        startTime: "09:00",
        endTime: "17:00"
      }
    ];

    const unscheduled = buildFirstOccurrenceUnscheduledMap([task], {
      schedulingHorizonDays: 14
    }, now, timeMaps);

    assert.strictEqual(unscheduled.has("daily-weekday-availability"), false);
  });

  it("respects TimeMap overrides when checking available repeat days", async () => {
    const { buildFirstOccurrenceUnscheduledMap } =
      await import("../src/ui/tasks/tasks-render-helpers.js?task-org-buttons=2ad");
    const timeMaps = [
      {
        id: "all-days",
        days: [0, 1, 2, 3, 4, 5, 6],
        startTime: "09:00",
        endTime: "17:00"
      }
    ];
    const baseTask = {
      id: "daily-override-weekdays",
      scheduleStatus: "unscheduled",
      durationMin: 30,
      timeMapIds: ["all-days"],
      timeMapOverrides: {
        "all-days": {
          rules: [
            { day: 1, startTime: "10:00", endTime: "16:00" },
            { day: 2, startTime: "10:00", endTime: "16:00" },
            { day: 3, startTime: "10:00", endTime: "16:00" },
            { day: 4, startTime: "10:00", endTime: "16:00" },
            { day: 5, startTime: "10:00", endTime: "16:00" }
          ]
        }
      },
      repeat: { type: "custom", unit: "day", interval: 1 },
      scheduledInstances: []
    };
    const weekendUnscheduled = buildFirstOccurrenceUnscheduledMap([{
      ...baseTask,
      repeatAnchor: new Date(2026, 4, 9, 8, 0, 0, 0).toISOString()
    }], { schedulingHorizonDays: 14 }, new Date(2026, 4, 9, 12, 0, 0, 0), timeMaps);
    const weekdayUnscheduled = buildFirstOccurrenceUnscheduledMap([{
      ...baseTask,
      repeatAnchor: new Date(2026, 4, 11, 8, 0, 0, 0).toISOString()
    }], { schedulingHorizonDays: 14 }, new Date(2026, 4, 11, 12, 0, 0, 0), timeMaps);

    assert.strictEqual(weekendUnscheduled.has("daily-override-weekdays"), false);
    assert.strictEqual(weekdayUnscheduled.get("daily-override-weekdays"), true);
  });

  it("counts donated holiday fallback TimeMap windows as available on holidays", async () => {
    const { hasTaskTimeMapRuleOnDate, normalizeHolidayDateSet } =
      await import("../src/ui/tasks/task-timemap-day-availability.js?holiday-donate=1");
    const holidayDate = new Date(2026, 4, 11, 12, 0, 0, 0);
    const holidayDateSet = normalizeHolidayDateSet(["2026-05-11"]);
    const timeMaps = [
      {
        id: "work",
        skipHolidays: true,
        holidayFallbackTimeMapIds: ["personal"],
        rules: [{ day: 1, startTime: "09:00", endTime: "17:00" }]
      }
    ];

    assert.strictEqual(
      hasTaskTimeMapRuleOnDate(
        { id: "personal-task", timeMapIds: ["personal"] },
        holidayDate,
        timeMaps,
        holidayDateSet
      ),
      true
    );
    assert.strictEqual(
      hasTaskTimeMapRuleOnDate(
        { id: "errands-task", timeMapIds: ["errands"] },
        holidayDate,
        timeMaps,
        holidayDateSet
      ),
      false
    );
  });

  it("does not mark weekly-any tasks as first-occurrence unscheduled before the selected week ends", async () => {
    const OriginalDate = Date;
    const fixedNow = new OriginalDate(2026, 3, 9, 12, 0, 0, 0);
    global.Date = class extends OriginalDate {
      constructor(...args) {
        if (args.length === 0) {
          return new OriginalDate(fixedNow.getTime());
        }
        return new OriginalDate(...args);
      }
      static now() {
        return fixedNow.getTime();
      }
    };

    try {
      const { buildFirstOccurrenceUnscheduledMap } =
        await import("../src/ui/tasks/tasks-render-helpers.js?task-org-buttons=2b");

      const task = {
        id: "task-weekly-any-pending",
        repeatAnchor: new Date(2026, 1, 13, 9, 0, 0, 0).toISOString(),
        repeat: {
          type: "custom",
          unit: "week",
          interval: 12,
          weeklyDays: [0, 1, 2, 3, 4, 5, 6],
          weeklyMode: "any"
        },
        completedOccurrences: ["2026-02-14T07:59:59.999Z"],
        scheduledInstances: []
      };

      const unscheduled = buildFirstOccurrenceUnscheduledMap([task], {
        schedulingHorizonDays: 21
      });

      assert.strictEqual(unscheduled.has("task-weekly-any-pending"), false);
    } finally {
      global.Date = OriginalDate;
    }
  });

  it("marks weekly-any tasks as unscheduled after the due week has elapsed", async () => {
    const OriginalDate = Date;
    const fixedNow = new OriginalDate(2026, 3, 12, 12, 0, 0, 0);
    global.Date = class extends OriginalDate {
      constructor(...args) {
        if (args.length === 0) {
          return new OriginalDate(fixedNow.getTime());
        }
        return new OriginalDate(...args);
      }
      static now() {
        return fixedNow.getTime();
      }
    };

    try {
      const { buildFirstOccurrenceUnscheduledMap } =
        await import("../src/ui/tasks/tasks-render-helpers.js?task-org-buttons=2c");

      const task = {
        id: "task-weekly-any-overdue",
        scheduleStatus: "unscheduled",
        repeatAnchor: new Date(2026, 3, 6, 9, 0, 0, 0).toISOString(),
        repeat: {
          type: "custom",
          unit: "week",
          interval: 1,
          weeklyDays: [0, 1, 2, 3, 4, 5, 6],
          weeklyMode: "any"
        },
        completedOccurrences: [],
        scheduledInstances: []
      };

      const unscheduled = buildFirstOccurrenceUnscheduledMap([task], {
        schedulingHorizonDays: 21
      });

      assert.strictEqual(unscheduled.get("task-weekly-any-overdue"), true);
    } finally {
      global.Date = OriginalDate;
    }
  });

  it("does not warn for an overdue completion-based repeat with only a future stale block", async () => {
    const OriginalDate = Date;
    const fixedNow = new OriginalDate(2026, 3, 6, 12, 0, 0, 0);
    global.Date = class extends OriginalDate {
      constructor(...args) {
        if (args.length === 0) {
          return new OriginalDate(fixedNow.getTime());
        }
        return new OriginalDate(...args);
      }
      static now() {
        return fixedNow.getTime();
      }
    };

    try {
      const { buildFirstOccurrenceUnscheduledMap } =
        await import("../src/ui/tasks/tasks-render-helpers.js?task-org-buttons=3");

      const task = {
        id: "task-completion-future-stale",
        repeatAnchor: new Date(2026, 3, 1, 8, 0, 0, 0),
        repeat: {
          type: "custom",
          unit: "day",
          interval: 4,
          dayMode: "completion"
        },
        completedOccurrences: ["2026-04-01"],
        scheduledInstances: [
          {
            start: new Date(2026, 3, 9, 7, 0, 0, 0).toISOString(),
            end: new Date(2026, 3, 9, 7, 15, 0, 0).toISOString(),
            occurrenceId: "task-completion-future-stale-2026-04-09"
          }
        ]
      };

      const unscheduled = buildFirstOccurrenceUnscheduledMap([task], {
        schedulingHorizonDays: 14
      });

      assert.strictEqual(unscheduled.has("task-completion-future-stale"), false);
    } finally {
      global.Date = OriginalDate;
    }
  });

  it("does not mark a deferred sequential-single child as first-occurrence unscheduled", async () => {
    const OriginalDate = Date;
    const fixedNow = new OriginalDate(2026, 3, 7, 12, 0, 0, 0);
    global.Date = class extends OriginalDate {
      constructor(...args) {
        if (args.length === 0) {
          return new OriginalDate(fixedNow.getTime());
        }
        return new OriginalDate(...args);
      }
      static now() {
        return fixedNow.getTime();
      }
    };

    try {
      const { buildFirstOccurrenceUnscheduledMap } =
        await import("../src/ui/tasks/tasks-render-helpers.js?task-org-buttons=4");

      const tasks = [
        {
          id: "parent",
          title: "Washing clothes tasks",
          subtaskScheduleMode: "sequential-single",
          repeatAnchor: new Date(2026, 3, 7, 8, 0, 0, 0),
          completedOccurrences: [],
          repeat: {
            type: "custom",
            unit: "day",
            interval: 7,
            dayMode: "completion"
          }
        },
        {
          id: "wash",
          title: "Wash & dry clothes",
          subtaskParentId: "parent",
          order: 1,
          repeatAnchor: new Date(2026, 0, 17, 8, 0, 0, 0),
          completedOccurrences: ["2026-04-07"],
          repeat: {
            type: "custom",
            unit: "day",
            interval: 7,
            dayMode: "completion"
          },
          scheduledInstances: [
            {
              start: new Date(2026, 3, 14, 7, 0, 0, 0).toISOString(),
              end: new Date(2026, 3, 14, 7, 15, 0, 0).toISOString(),
              occurrenceId: "wash-2026-04-14"
            }
          ]
        },
        {
          id: "fold",
          title: "Fold clothes",
          subtaskParentId: "parent",
          order: 2,
          repeatAnchor: new Date(2026, 3, 7, 8, 0, 0, 0),
          completedOccurrences: ["2026-04-07"],
          repeat: {
            type: "custom",
            unit: "day",
            interval: 7,
            dayMode: "completion"
          },
          scheduledInstances: []
        }
      ];

      const unscheduled = buildFirstOccurrenceUnscheduledMap(tasks, {
        schedulingHorizonDays: 14
      });

      assert.strictEqual(unscheduled.has("fold"), false);
      assert.strictEqual(unscheduled.has("wash"), false);
    } finally {
      global.Date = OriginalDate;
    }
  });

  it("does not mark a completed earlier sequential-single repeat child as unscheduled", async () => {
    const OriginalDate = Date;
    const fixedNow = new OriginalDate(2026, 3, 11, 12, 0, 0, 0);
    global.Date = class extends OriginalDate {
      constructor(...args) {
        if (args.length === 0) {
          return new OriginalDate(fixedNow.getTime());
        }
        return new OriginalDate(...args);
      }
      static now() {
        return fixedNow.getTime();
      }
    };

    try {
      const { buildFirstOccurrenceUnscheduledMap } =
        await import("../src/ui/tasks/tasks-render-helpers.js?task-org-buttons=5");

      const tasks = [
        {
          id: "parent",
          title: "Washing clothes tasks",
          subtaskScheduleMode: "sequential-single",
          repeatAnchor: new Date(2026, 3, 11, 8, 0, 0, 0),
          completedOccurrences: [],
          repeat: {
            type: "custom",
            unit: "day",
            interval: 7,
            dayMode: "completion"
          }
        },
        {
          id: "wash",
          title: "Wash & dry clothes",
          subtaskParentId: "parent",
          order: 1,
          repeatAnchor: new Date(2026, 3, 11, 8, 0, 0, 0),
          completedOccurrences: ["2026-04-11"],
          repeat: {
            type: "custom",
            unit: "day",
            interval: 7,
            dayMode: "completion"
          },
          scheduledInstances: []
        },
        {
          id: "fold",
          title: "Fold clothes",
          subtaskParentId: "parent",
          order: 2,
          repeatAnchor: new Date(2026, 3, 11, 8, 0, 0, 0),
          completedOccurrences: [],
          repeat: {
            type: "custom",
            unit: "day",
            interval: 7,
            dayMode: "completion"
          },
          scheduledInstances: [
            {
              start: new Date(2026, 3, 11, 18, 15, 0, 0).toISOString(),
              end: new Date(2026, 3, 11, 18, 45, 0, 0).toISOString(),
              occurrenceId: "fold-2026-04-11"
            }
          ]
        }
      ];

      const unscheduled = buildFirstOccurrenceUnscheduledMap(tasks, {
        schedulingHorizonDays: 14
      });

      assert.strictEqual(unscheduled.has("wash"), false);
      assert.strictEqual(unscheduled.has("fold"), false);
    } finally {
      global.Date = OriginalDate;
    }
  });
});
