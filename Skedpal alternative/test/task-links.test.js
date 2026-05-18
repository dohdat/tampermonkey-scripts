import assert from "assert";
import { describe, it } from "mocha";

import {
  getPrimaryTaskLink,
  getTaskLinkCount,
  getTaskLinks,
  normalizeTaskLinksInputValue
} from "../src/ui/tasks/task-links.js";

describe("task links", () => {
  it("normalizes multiple task links to one link per line", () => {
    const value = " https://one.example/page, https://two.example/spec\nhttps://one.example/page ";

    assert.deepStrictEqual(getTaskLinks(value), [
      "https://one.example/page",
      "https://two.example/spec"
    ]);
    assert.strictEqual(
      normalizeTaskLinksInputValue(value),
      "https://one.example/page\nhttps://two.example/spec"
    );
  });

  it("resolves the primary task link from a task object", () => {
    const task = {
      link: "https://one.example/page\nhttps://two.example/spec"
    };

    assert.strictEqual(getPrimaryTaskLink(task), "https://one.example/page");
    assert.strictEqual(getTaskLinkCount(task), 2);
  });
});
