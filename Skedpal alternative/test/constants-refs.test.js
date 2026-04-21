import assert from "assert";
import { afterEach, describe, it } from "mocha";

describe("constants dom refs", () => {
  const previousDocument = global.document;

  afterEach(() => {
    global.document = previousDocument;
  });

  it("populates querySelector-based refs when available", async () => {
    global.document = {
      querySelector: (_selector) => ({ id: "stub-node" }),
      querySelectorAll: (_selector) => [{ id: "stub-node" }],
      getElementById: (id) => ({ id })
    };

    const { domRefs } = await import("../src/ui/constants.js?qs=1");
    assert.ok(Array.isArray(domRefs.views));
    assert.ok(domRefs.taskLinkClearBtn);
    assert.ok(domRefs.taskTitleGrammarBtn);
    assert.ok(domRefs.calendarSplitToggleSlot);
  });

  it("uses the subsection delete icon for all shared remove variants", async () => {
    global.document = {
      querySelector: () => null,
      querySelectorAll: () => [],
      getElementById: () => null
    };

    const { removeIconSvg, removeAllIconSvg } = await import("../src/ui/constants.js?remove=1");
    assert.strictEqual(removeAllIconSvg, removeIconSvg);
  });
});
