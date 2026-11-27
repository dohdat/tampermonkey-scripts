import assert from "assert";
import { describe, it } from "mocha";

import {
  buildRenderSectionsList,
  buildSectionNameLookup,
  buildSubsectionChildrenIndex,
  buildSubsectionNameLookup,
  buildTaskSectionIndex,
  getSafeSectionLabel,
  getSafeSubsectionLabel,
  getSectionNameFromLookup,
  getSubsectionNameFromLookup,
  isUuidLikeLabel
} from "../src/ui/tasks/task-render-indexes.js";

describe("task render indexes", () => {
  it("builds section and subsection name lookups with defaults", () => {
    const sectionLookup = buildSectionNameLookup([{ id: "section-1", name: "Work" }]);
    const subsectionLookup = buildSubsectionNameLookup({
      "section-1": [{ id: "sub-1", name: "Deep work" }]
    });

    assert.strictEqual(getSectionNameFromLookup(sectionLookup, "section-1"), "Work");
    assert.strictEqual(getSectionNameFromLookup(sectionLookup, "section-work-default"), "Work");
    assert.strictEqual(
      getSubsectionNameFromLookup(subsectionLookup, "section-1", "sub-1"),
      "Deep work"
    );
    assert.strictEqual(getSubsectionNameFromLookup(subsectionLookup, "section-1", "missing"), "");
  });

  it("ignores invalid lookup entries and preserves explicit default names", () => {
    const sectionLookup = buildSectionNameLookup([
      { id: "section-work-default", name: "Desk" },
      { name: "Missing id" }
    ]);
    const subsectionLookup = buildSubsectionNameLookup({
      "section-1": [{ name: "Missing id" }]
    });

    assert.strictEqual(getSectionNameFromLookup(sectionLookup, "section-work-default"), "Desk");
    assert.strictEqual(getSectionNameFromLookup(sectionLookup, ""), "");
    assert.strictEqual(getSubsectionNameFromLookup(subsectionLookup, "", "sub-1"), "");
    assert.strictEqual(getSubsectionNameFromLookup(subsectionLookup, "section-1", ""), "");
  });

  it("does not expose uuid-like section or subsection names", () => {
    const sectionUuid = "0a0bb949-8d32-46a1-9459-e173eaaeb809";
    const subsectionUuid = "63dd8b80-9cf4-45e2-bbce-cbd6a5577403";
    const sectionLookup = buildSectionNameLookup([{ id: "section-1", name: sectionUuid }]);
    const subsectionLookup = buildSubsectionNameLookup({
      "section-1": [{ id: "sub-1", name: subsectionUuid }]
    });

    assert.strictEqual(isUuidLikeLabel(sectionUuid), true);
    assert.strictEqual(getSafeSectionLabel(sectionUuid), "Untitled section");
    assert.strictEqual(getSafeSubsectionLabel(subsectionUuid), "Unnamed subsection");
    assert.strictEqual(getSectionNameFromLookup(sectionLookup, "section-1"), "");
    assert.strictEqual(getSubsectionNameFromLookup(subsectionLookup, "section-1", "sub-1"), "");
  });

  it("indexes tasks by section, ungrouped state, and subsection ids", () => {
    const { sectionTasks, ungroupedTasks, subsectionIds } = buildTaskSectionIndex([
      { id: "t1", section: "section-1", subsection: "" },
      { id: "t2", section: "section-1", subsection: "sub-1" },
      { id: "t3", section: "", subsection: "" }
    ]);

    assert.deepStrictEqual(
      (sectionTasks.get("section-1") || []).map((task) => task.id),
      ["t1", "t2"]
    );
    assert.deepStrictEqual(
      (ungroupedTasks.get("section-1") || []).map((task) => task.id),
      ["t1"]
    );
    assert.deepStrictEqual([...(subsectionIds.get("section-1") || new Set())], ["sub-1"]);
    assert.deepStrictEqual((sectionTasks.get("") || []).map((task) => task.id), ["t3"]);
  });

  it("returns empty indexes for invalid task and subsection inputs", () => {
    const emptyTaskIndex = buildTaskSectionIndex(null);
    const emptyChildren = buildSubsectionChildrenIndex(null);

    assert.strictEqual(emptyTaskIndex.sectionTasks.size, 0);
    assert.strictEqual(emptyTaskIndex.ungroupedTasks.size, 0);
    assert.strictEqual(emptyTaskIndex.subsectionIds.size, 0);
    assert.strictEqual(emptyChildren.size, 0);
  });

  it("indexes subsection children by parent id", () => {
    const children = buildSubsectionChildrenIndex([
      { id: "root-1", parentId: "" },
      { id: "child-1", parentId: "root-1" },
      { id: "child-2", parentId: "root-1" }
    ]);

    assert.deepStrictEqual(
      (children.get("") || []).map((subsection) => subsection.id),
      ["root-1"]
    );
    assert.deepStrictEqual(
      (children.get("root-1") || []).map((subsection) => subsection.id),
      ["child-1", "child-2"]
    );
  });

  it("builds render sections from visible tasks and zoom filters", () => {
    const sections = [{ id: "section-1", name: "Work" }];
    const filteredTasks = [
      { id: "t1", section: "section-1" },
      { id: "t2", section: "section-2" },
      { id: "t3", section: "" }
    ];

    assert.deepStrictEqual(
      buildRenderSectionsList(sections, filteredTasks, null).map((section) => section.id),
      ["section-1", "section-2", ""]
    );
    assert.deepStrictEqual(
      buildRenderSectionsList(sections, filteredTasks, {
        type: "section",
        sectionId: "section-2"
      }).map((section) => section.id),
      ["section-2"]
    );
  });

  it("falls back to a no-section bucket for invalid or empty inputs", () => {
    assert.deepStrictEqual(
      buildRenderSectionsList(null, null, null).map((section) => section.id),
      [""]
    );
  });

  it("keeps only the target section for subsection and task zoom filters", () => {
    const sections = [
      { id: "section-1", name: "Work" },
      { id: "section-2", name: "Personal" }
    ];
    const filteredTasks = [
      { id: "t1", section: "section-1" },
      { id: "t2", section: "section-2" }
    ];

    assert.deepStrictEqual(
      buildRenderSectionsList(sections, filteredTasks, {
        type: "subsection",
        sectionId: "section-1",
        subsectionId: "sub-1"
      }).map((section) => section.id),
      ["section-1"]
    );
    assert.deepStrictEqual(
      buildRenderSectionsList(sections, filteredTasks, {
        type: "task",
        sectionId: "section-2",
        taskId: "t2"
      }).map((section) => section.id),
      ["section-2"]
    );
  });
});
