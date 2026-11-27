import assert from "assert";
import { describe, it } from "mocha";
import {
  buildChatSkillExpandedPrompt,
  normalizeChatSkillTrigger,
  parseChatSkillCommand,
  resolveChatSkillPrompt
} from "../src/ui/chat-skills.js";

describe("chat skills", () => {
  it("normalizes saved triggers for chat use", () => {
    assert.strictEqual(normalizeChatSkillTrigger("$ Daily Standup "), "daily-standup");
    assert.strictEqual(normalizeChatSkillTrigger("Daily___Standup!!"), "daily-standup");
  });

  it("parses dollar commands with optional user input", () => {
    assert.deepStrictEqual(parseChatSkillCommand("$ daily-standup include blockers"), {
      input: "include blockers",
      trigger: "daily-standup"
    });
    assert.deepStrictEqual(parseChatSkillCommand("$daily-standup"), {
      input: "",
      trigger: "daily-standup"
    });
    assert.strictEqual(parseChatSkillCommand("daily-standup"), null);
  });

  it("expands a matched skill into a runnable prompt", async () => {
    const result = await resolveChatSkillPrompt("$daily-standup for work", {
      skills: [{
        id: "skill-1",
        name: "Daily standup",
        trigger: "daily-standup",
        instructions: "Create Yesterday, Today, and Blockers."
      }]
    });

    assert.strictEqual(result.matched, true);
    assert.strictEqual(result.missing, undefined);
    assert.ok(result.prompt.includes('Run the saved SkedPal chat skill "Daily standup".'));
    assert.ok(result.prompt.includes("Instructions:\nCreate Yesterday, Today, and Blockers."));
    assert.ok(result.prompt.includes("Additional user input:\nfor work"));
  });

  it("loads skills lazily when no list is provided", async () => {
    const result = await resolveChatSkillPrompt("$daily-standup", {
      loadSkillsFn: async () => [{
        id: "skill-1",
        name: "Daily standup",
        trigger: "daily-standup",
        instructions: "Create standup notes."
      }]
    });

    assert.strictEqual(result.matched, true);
    assert.ok(result.prompt.includes("Create standup notes."));
  });

  it("returns a clear reply when a command has no matching skill", async () => {
    const result = await resolveChatSkillPrompt("$unknown", { skills: [] });

    assert.strictEqual(result.matched, true);
    assert.strictEqual(result.missing, true);
    assert.strictEqual(result.reply, "No saved skill found for $unknown. Add it in Settings > Skills.");
  });

  it("leaves normal prompts unchanged", async () => {
    const result = await resolveChatSkillPrompt("what is on my plate?", { skills: [] });

    assert.deepStrictEqual(result, { matched: false, prompt: "what is on my plate?" });
  });

  it("builds a compact prompt when optional fields are missing", () => {
    const prompt = buildChatSkillExpandedPrompt({ instructions: "Summarize tasks." });

    assert.ok(prompt.includes('Run the saved SkedPal chat skill "Saved skill".'));
    assert.ok(prompt.includes("Instructions:\nSummarize tasks."));
  });
});
