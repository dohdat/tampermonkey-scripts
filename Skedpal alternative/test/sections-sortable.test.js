import assert from "assert";
import { describe, it } from "mocha";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const {
  buildSectionOrder,
  buildSubsectionListFromOrder,
  addCollapsedId,
  canDropSubsectionInContainer,
  didSortableEventMoveDom
} = await import("../src/ui/sections-sortable-helpers.js");

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, "..");

describe("sections sortable", () => {
  it("orders sections by the dragged id list", () => {
    const sections = [
      { id: "s1", name: "One" },
      { id: "s2", name: "Two" },
      { id: "s3", name: "Three" }
    ];
    const ordered = buildSectionOrder(sections, ["s3", "s1"]);
    assert.deepStrictEqual(
      ordered.map((section) => section.id),
      ["s3", "s1", "s2"]
    );
  });

  it("updates subsection parents based on drag order nodes", () => {
    const list = [
      { id: "sub-1", name: "A", parentId: "" },
      { id: "sub-2", name: "B", parentId: "" },
      { id: "sub-3", name: "C", parentId: "sub-2" }
    ];
    const orderedNodes = [
      { id: "sub-2", parentId: "" },
      { id: "sub-1", parentId: "sub-2" },
      { id: "sub-3", parentId: "sub-2" }
    ];
    const updated = buildSubsectionListFromOrder(list, orderedNodes);
    const byId = new Map(updated.map((item) => [item.id, item]));
    assert.deepStrictEqual(
      updated.map((item) => item.id),
      ["sub-2", "sub-1", "sub-3"]
    );
    assert.strictEqual(byId.get("sub-1")?.parentId, "sub-2");
  });

  it("adds collapsed ids only once", () => {
    assert.deepStrictEqual(addCollapsedId(["a"], "a"), ["a"]);
    assert.deepStrictEqual(addCollapsedId(["a"], "b"), ["a", "b"]);
    assert.deepStrictEqual(addCollapsedId([], ""), []);
  });

  it("handles non-array inputs when adding collapsed ids", () => {
    assert.deepStrictEqual(addCollapsedId(null, "a"), ["a"]);
    assert.deepStrictEqual(addCollapsedId(undefined, ""), []);
  });

  it("detects section drops that moved the DOM without a settings update", () => {
    const source = {};
    const target = {};

    assert.strictEqual(
      didSortableEventMoveDom({ from: source, to: target, oldIndex: 0, newIndex: 0 }),
      true
    );
    assert.strictEqual(
      didSortableEventMoveDom({ from: source, to: source, oldIndex: 0, newIndex: 2 }),
      true
    );
    assert.strictEqual(
      didSortableEventMoveDom({ from: source, to: source, oldIndex: 1, newIndex: 1 }),
      false
    );
  });

  it("blocks dragging a child subsection out into the subsection zoom root", () => {
    const zoomRoot = {
      dataset: { subsectionSortRoot: "true" }
    };
    const childSubsection = {
      dataset: { subsectionCard: "sub-child" },
      contains: () => false
    };
    const zoomFilter = {
      type: "subsection",
      subsectionId: "sub-parent"
    };

    assert.strictEqual(
      canDropSubsectionInContainer(zoomRoot, childSubsection, zoomFilter),
      false
    );
  });

  it("allows valid subsection drops outside the subsection zoom root", () => {
    const regularContainer = {
      dataset: { parentSubsectionId: "sub-parent" }
    };
    const childSubsection = {
      dataset: { subsectionCard: "sub-child" },
      contains: () => false
    };
    const zoomFilter = {
      type: "subsection",
      subsectionId: "sub-parent"
    };

    assert.strictEqual(
      canDropSubsectionInContainer(regularContainer, childSubsection, zoomFilter),
      true
    );
  });

  it("allows dragging the zoomed subsection within its zoom root", () => {
    const zoomRoot = {
      dataset: { subsectionSortRoot: "true" }
    };
    const zoomedSubsection = {
      dataset: { subsectionCard: "sub-parent" },
      contains: () => false
    };
    const zoomFilter = {
      type: "subsection",
      subsectionId: "sub-parent"
    };

    assert.strictEqual(
      canDropSubsectionInContainer(zoomRoot, zoomedSubsection, zoomFilter),
      true
    );
  });

  it("blocks dropping a subsection inside its own descendants", () => {
    const descendantContainer = {
      dataset: { parentSubsectionId: "sub-child" }
    };
    const parentSubsection = {
      dataset: { subsectionCard: "sub-parent" },
      contains: (node) => node === descendantContainer
    };

    assert.strictEqual(
      canDropSubsectionInContainer(descendantContainer, parentSubsection, null),
      false
    );
  });

  it("rejects subsection drops with missing drag or target elements", () => {
    const container = { dataset: {} };
    const dragEl = {
      dataset: { subsectionCard: "sub-child" },
      contains: () => false
    };

    assert.strictEqual(canDropSubsectionInContainer(null, dragEl, null), false);
    assert.strictEqual(canDropSubsectionInContainer(container, null, null), false);
  });

  it("starts subsection collapse only after Sortable drag begins", () => {
    const source = fs.readFileSync(
      path.join(projectRoot, "src", "ui", "sections-sortable.js"),
      "utf8"
    );
    const subsectionSortableBlock = source.match(
      /const sortable = new Sortable\(container, \{[\s\S]*?onEnd: handleSubsectionSortEnd[\s\S]*?\}\);/
    )?.[0] || "";

    assert.ok(source.includes("function handleSubsectionSortStart(event)"));
    assert.ok(subsectionSortableBlock.includes("onStart: handleSubsectionSortStart"));
    assert.ok(subsectionSortableBlock.includes("onEnd: handleSubsectionSortEndAndSync"));
    assert.ok(subsectionSortableBlock.includes("put: canPutSubsectionInContainer"));
    assert.ok(!subsectionSortableBlock.includes("forceFallback: true"));
    assert.ok(source.includes('[data-subsection-container][data-subsection-sort-root="true"]'));
    assert.ok(source.includes("topContainer.dataset.parentSubsectionId || \"\""));
    assert.ok(source.includes('const handle = event.target?.closest?.("[data-section-drag-handle]");'));
    assert.ok(source.includes('style.setAttribute("data-test-skedpal", "section-sortable-styles");'));
  });
});
