import assert from "assert";
import { describe, it } from "mocha";

import {
  getPrimaryTaskLink,
  getTaskLinkItems,
  getTaskLinkLabel,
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

  it("ignores ordinary pasted text around task links", () => {
    const value = "https://a.co/d/0clsGd25\n\ntesting notes";

    assert.deepStrictEqual(getTaskLinks(value), ["https://a.co/d/0clsGd25"]);
    assert.strictEqual(normalizeTaskLinksInputValue(value), "https://a.co/d/0clsGd25");
  });

  it("keeps bare domain task links while dropping non-url tokens", () => {
    const value = "example.com/spec testing notes";

    assert.deepStrictEqual(getTaskLinks(value), ["example.com/spec"]);
    assert.strictEqual(normalizeTaskLinksInputValue(value), "example.com/spec");
  });

  it("preserves commas in URL query values when normalizing an edited link", () => {
    const value = "https://www.redfin.com/city/11234/CA/Los-Gatos/filter/property-type=house,max-sqft=3000,school-rating=7";

    assert.deepStrictEqual(getTaskLinks(value), [value]);
    assert.strictEqual(normalizeTaskLinksInputValue(value), value);
  });

  it("resolves the primary task link from a task object", () => {
    const task = {
      link: "https://one.example/page\nhttps://two.example/spec"
    };

    assert.strictEqual(getPrimaryTaskLink(task), "https://one.example/page");
    assert.strictEqual(getTaskLinkCount(task), 2);
  });

  it("parses markdown-style titled task links", () => {
    const value = "[Release Notes](https://one.example/page)\nhttps://two.example/spec";

    assert.deepStrictEqual(getTaskLinkItems(value), [
      { title: "Release Notes", url: "https://one.example/page" },
      { title: "", url: "https://two.example/spec" }
    ]);
    assert.deepStrictEqual(getTaskLinks(value), [
      "https://one.example/page",
      "https://two.example/spec"
    ]);
    assert.strictEqual(
      normalizeTaskLinksInputValue(value),
      "[Release Notes](https://one.example/page)\nhttps://two.example/spec"
    );
  });

  it("drops markdown-style task links without a url-shaped target", () => {
    const value = "[Release Notes](testing)";

    assert.deepStrictEqual(getTaskLinkItems(value), []);
    assert.strictEqual(normalizeTaskLinksInputValue(value), "");
  });

  it("keeps a titled duplicate when the same URL is also pasted raw", () => {
    const value = "https://one.example/page\n[Release Notes](https://one.example/page)";

    assert.deepStrictEqual(getTaskLinkItems(value), [
      { title: "Release Notes", url: "https://one.example/page" }
    ]);
  });

  it("resolves link labels from titles or row metadata", () => {
    assert.strictEqual(
      getTaskLinkLabel({ title: "Release Notes" }, "fallback"),
      "Release Notes"
    );
    assert.strictEqual(
      getTaskLinkLabel({ linkTitle: "Modal Link" }, "fallback"),
      "Modal Link"
    );
    assert.strictEqual(getTaskLinkLabel(null, "fallback"), "fallback");
  });
});
