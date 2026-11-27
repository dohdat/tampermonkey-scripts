import { getAllChatSkills } from "../data/db.js";

const CHAT_SKILL_COMMAND_REGEX = /^\$\s*([A-Za-z0-9][A-Za-z0-9_-]*)(?:\s+([\s\S]*))?$/;

export function normalizeChatSkillTrigger(value = "") {
  return String(value || "")
    .trim()
    .replace(/^\$+/, "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "-")
    .replace(/[^a-z0-9-]/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
}

export function parseChatSkillCommand(prompt = "") {
  const match = CHAT_SKILL_COMMAND_REGEX.exec(String(prompt || "").trim());
  if (!match) {return null;}
  const trigger = normalizeChatSkillTrigger(match[1]);
  if (!trigger) {return null;}
  return {
    input: String(match[2] || "").trim(),
    trigger
  };
}

export function buildChatSkillExpandedPrompt(skill, userInput = "") {
  const name = String(skill?.name || skill?.trigger || "Saved skill").trim();
  const trigger = normalizeChatSkillTrigger(skill?.trigger || "");
  const instructions = String(skill?.instructions || "").trim();
  return [
    `Run the saved SkedPal chat skill "${name}".`,
    trigger ? `Trigger: $${trigger}` : "",
    `Instructions:\n${instructions}`,
    userInput ? `Additional user input:\n${userInput}` : "",
    "Use the current SkedPal context already provided by the app. Return only the requested output unless the saved instructions ask for task changes."
  ].filter(Boolean).join("\n\n");
}

function sortChatSkills(skills = []) {
  return [...(Array.isArray(skills) ? skills : [])].sort((a, b) =>
    String(a?.name || a?.trigger || "").localeCompare(String(b?.name || b?.trigger || ""))
  );
}

export async function resolveChatSkillPrompt(prompt, options = {}) {
  const command = parseChatSkillCommand(prompt);
  if (!command) {
    return { matched: false, prompt };
  }
  const skills = sortChatSkills(
    Array.isArray(options.skills)
      ? options.skills
      : await (options.loadSkillsFn || getAllChatSkills)()
  );
  const skill = skills.find((entry) => normalizeChatSkillTrigger(entry?.trigger) === command.trigger);
  if (!skill) {
    return {
      matched: true,
      missing: true,
      reply: `No saved skill found for $${command.trigger}. Add it in Settings > Skills.`
    };
  }
  return {
    matched: true,
    prompt: buildChatSkillExpandedPrompt(skill, command.input),
    skill
  };
}
