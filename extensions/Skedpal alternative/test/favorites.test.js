import assert from "assert";
import { describe, it } from "mocha";

import {
  applyFavoriteOrder,
  applyTaskFavoriteOrder,
  buildFavoriteKey,
  getNextFavoriteOrder,
  toggleFavoriteById
} from "../src/ui/favorites.js";

describe("favorites", () => {
  it("builds favorite keys for sections, subsections, and tasks", () => {
    assert.strictEqual(
      buildFavoriteKey({ type: "section", sectionId: "work" }),
      "section:work"
    );
    assert.strictEqual(
      buildFavoriteKey({ type: "subsection", sectionId: "work", subsectionId: "ops" }),
      "subsection:work:ops"
    );
    assert.strictEqual(buildFavoriteKey({ type: "section" }), "section:");
    assert.strictEqual(buildFavoriteKey({ type: "subsection" }), "subsection::");
    assert.strictEqual(buildFavoriteKey({ type: "task", taskId: "task-1" }), "task:task-1");
    assert.strictEqual(buildFavoriteKey({ type: "task" }), "task:");
  });

  it("calculates next favorite order across sections, subsections, and tasks", () => {
    const settings = {
      sections: [
        { id: "s1", favorite: true, favoriteOrder: 2 },
        { id: "s2", favorite: false, favoriteOrder: null }
      ],
      subsections: {
        s1: [
          { id: "sub-1", favorite: true, favoriteOrder: 5 },
          { id: "sub-2", favorite: false, favoriteOrder: null }
        ],
        s2: null
      }
    };
    const tasks = [
      { id: "task-1", favorite: true, favoriteOrder: 8 },
      { id: "task-2", favorite: false, favoriteOrder: 99 }
    ];

    assert.strictEqual(getNextFavoriteOrder(settings, tasks), 9);
    assert.strictEqual(getNextFavoriteOrder(null), 1);
  });

  it("toggles favorite without clearing other favorites", () => {
    const list = [
      { id: "sub-1", favorite: false, favoriteOrder: null },
      { id: "sub-2", favorite: true, favoriteOrder: 2 }
    ];

    const updated = toggleFavoriteById(list, "sub-1", 3);

    assert.strictEqual(updated[0].favorite, true);
    assert.strictEqual(updated[0].favoriteOrder, 3);
    assert.strictEqual(updated[1].favorite, true);
    assert.strictEqual(updated[1].favoriteOrder, 2);
  });

  it("clears favorite order when unfavoriting", () => {
    const list = [
      { id: "sub-1", favorite: true, favoriteOrder: 1 },
      { id: "sub-2", favorite: false, favoriteOrder: null }
    ];

    const updated = toggleFavoriteById(list, "sub-1", 4);

    assert.strictEqual(updated[0].favorite, false);
    assert.strictEqual(updated[0].favoriteOrder, null);
    assert.strictEqual(updated[1].favorite, false);
    assert.strictEqual(updated[1].favoriteOrder, null);
  });

  it("applies favorite order with existing keys and leaves non-favorites alone", () => {
    const settings = {
      sections: [
        { id: "s1", favorite: true, favoriteOrder: null },
        { id: "s2", favorite: false, favoriteOrder: 9 }
      ],
      subsections: {
        s1: [{ id: "sub-1", favorite: true, favoriteOrder: null }],
        s2: [{ id: "sub-2", favorite: false, favoriteOrder: 4 }]
      }
    };

    const orderedKeys = ["section:s1", "subsection:s1:sub-1"];
    const updated = applyFavoriteOrder(settings, orderedKeys);

    assert.strictEqual(updated.sections[0].favoriteOrder, 1);
    assert.strictEqual(updated.sections[1].favoriteOrder, 9);
    assert.strictEqual(updated.subsections.s1[0].favoriteOrder, 2);
    assert.strictEqual(updated.subsections.s2[0].favoriteOrder, 4);
  });

  it("applies task favorite order without changing non-favorite tasks", () => {
    const tasks = [
      { id: "task-1", favorite: true, favoriteOrder: null },
      { id: "task-2", favorite: false, favoriteOrder: 9 },
      { id: "task-3", favorite: true, favoriteOrder: 5 }
    ];

    const updated = applyTaskFavoriteOrder(tasks, ["task:task-3", "task:task-1"]);

    assert.strictEqual(updated[0].favoriteOrder, 2);
    assert.strictEqual(updated[1].favoriteOrder, 9);
    assert.strictEqual(updated[2].favoriteOrder, 1);
  });
});
