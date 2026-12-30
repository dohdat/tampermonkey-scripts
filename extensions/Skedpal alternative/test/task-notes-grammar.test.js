import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "mocha";

const originalDocument = globalThis.document;
globalThis.document ??= { getElementById: () => null, querySelector: () => null, querySelectorAll: () => [] };
const { TASK_NOTES_GRAMMAR } = await import("../src/ui/constants.js");
const { fixTaskNotesGrammar } = await import("../src/ui/tasks/task-notes-grammar.js");
const { requestTaskNotesGrammar } = await import("../src/ui/tasks/task-ai.js");
const { state } = await import("../src/ui/state/page-state.js");
globalThis.document = originalDocument;

function makeNotes(fields) {
  const groups = fields.map((fragments) => fragments.map((fragment) => {
    const data = typeof fragment === "string" ? fragment : fragment.link;
    return { data, parentElement: { closest: () => typeof fragment === "string" ? null : fragment } };
  }));
  const holder = {
    querySelectorAll(selector) {
      assert.strictEqual(selector, TASK_NOTES_GRAMMAR.textSelector);
      return groups.map((nodes) => ({
        contains: () => true,
        ownerDocument: {
          createTreeWalker: () => {
            let index = 0;
            return { nextNode: () => nodes[index++] || null };
          }
        }
      }));
    },
    contains: (node) => groups.some((group) => group.includes(node))
  };
  return { holder, groups };
}

describe("task notes grammar", () => {
  const originalNodeFilter = globalThis.NodeFilter;
  beforeEach(() => { globalThis.NodeFilter = { SHOW_TEXT: 4 }; });
  afterEach(() => { globalThis.NodeFilter = originalNodeFilter; });

  it("corrects editable fragments in place and can undo the changes", async () => {
    const { holder, groups } = makeNotes([["My notes is ", "  ", "here\nnow", { link: "https://example.com" }], ["Wash bottle's"]]);
    let saves = 0;
    const undo = await fixTaskNotesGrammar({
      holder,
      canApply: () => true,
      onApply: () => { saves += 1; },
      request: async (source) => {
        assert.deepEqual(source, [["My notes is ", "here\nnow"], ["Wash bottle's"]]);
        return [["My notes are", "here\nnow"], ["Wash bottles"]];
      }
    });
    assert.deepEqual(groups.map((group) => group.map(({ data }) => data)), [
      ["My notes are ", "  ", "here\nnow", "https://example.com"], ["Wash bottles"]
    ]);
    assert.equal(saves, 1);
    undo();
    assert.equal(groups[0][0].data, "My notes is ");
    assert.equal(groups[1][0].data, "Wash bottle's");
    assert.equal(saves, 2);
  });

  it("discards a response after the editor closes or the text changes", async () => {
    for (const closeEditor of [true, false]) {
      const { holder, groups } = makeNotes([["My note"]]);
      let open = true;
      const result = await fixTaskNotesGrammar({
        holder,
        canApply: () => open,
        onApply: () => assert.fail("An outdated response was applied"),
        request: async () => {
          if (closeEditor) {open = false;}
          else {groups[0][0].data = "User edit";}
          return [["My edited note"]];
        }
      });
      assert.equal(result, null);
      assert.equal(groups[0][0].data, closeEditor ? "My note" : "User edit");
    }
  });

  it("leaves the whole note intact after invalid output and skips no-op saves", async () => {
    const { holder, groups } = makeNotes([["Teh note", "second\nline"]]);
    const apply = (response) => fixTaskNotesGrammar({
      holder,
      canApply: () => true,
      onApply: () => assert.fail("Unexpected grammar save"),
      request: async () => response
    });
    await assert.rejects(apply([]), /match the notes/);
    await assert.rejects(apply([["The note"]]), /match the notes/);
    await assert.rejects(apply([["The note", "second line"]]), /text structure/);
    assert.equal(await apply([["Teh note", "second\nline"]]), null);
    assert.equal(groups[0][0].data, "Teh note");
  });

  it("suggests a more specific title even when the checklist needs no grammar changes", async () => {
    const notes = [["Shampoo"], ["Conditioner"], ["Body wash"]];
    const { holder } = makeNotes(notes);
    let suggestion;
    const undo = await fixTaskNotesGrammar({
      holder,
      canApply: () => true,
      getTitle: () => "Refill Bathroom Items",
      onTitleSuggestion: (title) => { suggestion = title; },
      onApply: () => assert.fail("No notes edits to save"),
      request: async (groups, options) => {
        assert.deepEqual(groups, notes);
        assert.deepEqual(options, { title: "Refill Bathroom Items" });
        return { notes, suggestedTitle: " Refill Shower Bottles " };
      }
    });
    assert.equal(suggestion, "Refill Shower Bottles");
    assert.equal(undo, null);
  });

  it("applies the notes correction but drops a suggestion for an outdated title", async () => {
    const { holder, groups } = makeNotes([["Bodywash"]]);
    let currentTitle = "Refill Bathroom Items";
    const undo = await fixTaskNotesGrammar({
      holder,
      canApply: () => true,
      getTitle: () => currentTitle,
      onTitleSuggestion: () => assert.fail("Stale title suggestion was shown"),
      onApply: () => {},
      request: async () => {
        currentTitle = "Refill Toiletries";
        return { notes: [["Body wash"]], suggestedTitle: "Refill Shower Bottles" };
      }
    });
    assert.equal(groups[0][0].data, "Body wash");
    undo();
    assert.equal(groups[0][0].data, "Bodywash");
  });

  it("uses the configured grammar provider and rejects truncated or unparseable responses", async () => {
    const previousFetch = globalThis.fetch;
    const previousSettings = state.settingsCache;
    const source = [["Teh checklist item"]];
    let reply = { message: { content: '```json\n[["The checklist item"]]\n```' }, finish_reason: "stop" };
    state.settingsCache = { ...previousSettings, groqApiKey: "test-key" };
    globalThis.fetch = async (_url, options) => {
      const requestBody = JSON.parse(options.body);
      assert.deepEqual(JSON.parse(requestBody.messages.at(-1).content), source);
      return { ok: true, json: async () => ({ choices: [reply] }) };
    };
    try {
      assert.deepEqual(await requestTaskNotesGrammar(source), [["The checklist item"]]);
      reply = { ...reply, finish_reason: "length" };
      await assert.rejects(requestTaskNotesGrammar(source), /truncated/);
      reply = { message: { content: "Not JSON" }, finish_reason: "stop" };
      await assert.rejects(requestTaskNotesGrammar(source), /valid JSON/);
    } finally {
      globalThis.fetch = previousFetch;
      state.settingsCache = previousSettings;
    }
  });

  it("sends the title and editable notes together to request a grounded rewrite", async () => {
    const previousFetch = globalThis.fetch;
    const previousSettings = state.settingsCache;
    const title = "Refill Bathroom Items";
    const notes = [["Shampoo"], ["Conditioner"], ["Bodywash"]];
    const expected = { notes: [["Shampoo"], ["Conditioner"], ["Body wash"]], suggestedTitle: "Refill Shower Bottles" };
    state.settingsCache = { ...previousSettings, groqApiKey: "test-key", fixGrammarPrompt: "Use US spelling." };
    globalThis.fetch = async (_url, options) => {
      const { messages } = JSON.parse(options.body);
      assert.match(messages[0].content, /Use US spelling\./);
      assert.match(messages[0].content, /A useful rewrite is allowed/);
      assert.deepEqual(JSON.parse(messages.at(-1).content), { title, notes });
      return { ok: true, json: async () => ({ choices: [{ message: { content: JSON.stringify(expected) } }] }) };
    };
    try {
      assert.deepEqual(await requestTaskNotesGrammar(notes, { title }), expected);
    } finally {
      globalThis.fetch = previousFetch;
      state.settingsCache = previousSettings;
    }
  });
});
