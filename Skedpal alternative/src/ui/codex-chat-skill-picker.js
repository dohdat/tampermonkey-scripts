import { ONE } from "../constants.js";
import { normalizeChatSkillTrigger } from "./chat-skills.js";

const PREVIOUS_SUGGESTION = -ONE;
const CHAT_SKILL_TRIGGER_SELECTOR = "[data-codex-chat-skill-trigger]";

function setTestId(node, value) {
  node.setAttribute("data-test-skedpal", value);
  return node;
}

function getChatSkillQuery(prompt = "") {
  const match = /^\$\s*([A-Za-z0-9_-]*)$/.exec(String(prompt || ""));
  return match ? normalizeChatSkillTrigger(match[ONE]) : null;
}

function sortChatSkillOptions(skills = []) {
  return [...(Array.isArray(skills) ? skills : [])].sort((a, b) =>
    String(a?.name || a?.trigger || "").localeCompare(String(b?.name || b?.trigger || ""))
  );
}

export function filterChatSkillSuggestions(skills = [], query = "") {
  const normalizedQuery = normalizeChatSkillTrigger(query);
  const sorted = sortChatSkillOptions(skills);
  if (!normalizedQuery) {return sorted;}
  return sorted.filter((skill) => {
    const trigger = normalizeChatSkillTrigger(skill?.trigger || "");
    const name = String(skill?.name || "").toLowerCase();
    return trigger.includes(normalizedQuery) || name.includes(normalizedQuery);
  });
}

function setVisible(skillList, isVisible) {
  if (!skillList) {return;}
  skillList.hidden = !isVisible;
  skillList.classList.toggle("hidden", !isVisible);
}

function clearList(skillList) {
  if (!skillList) {return;}
  if (typeof skillList.replaceChildren === "function") {
    skillList.replaceChildren();
    return;
  }
  skillList.innerHTML = "";
}

function buildSkillSuggestionButton(skill, index, activeIndex) {
  const triggerValue = normalizeChatSkillTrigger(skill?.trigger || "");
  const option = setTestId(document.createElement("button"), "codex-chatbot-skill-option");
  option.type = "button";
  option.className = "codex-chatbot__skill-option";
  option.setAttribute("data-codex-chat-skill-trigger", triggerValue);
  option.setAttribute("role", "option");
  option.setAttribute("aria-selected", index === activeIndex ? "true" : "false");
  const name = setTestId(document.createElement("span"), "codex-chatbot-skill-option-name");
  name.className = "codex-chatbot__skill-option-name";
  name.textContent = skill?.name || triggerValue || "Untitled skill";
  const trigger = setTestId(document.createElement("span"), "codex-chatbot-skill-option-trigger");
  trigger.className = "codex-chatbot__skill-option-trigger";
  trigger.textContent = `$${triggerValue}`;
  option.appendChild(name);
  option.appendChild(trigger);
  return option;
}

function renderEmpty(skillList) {
  const empty = setTestId(document.createElement("div"), "codex-chatbot-skill-empty");
  empty.className = "codex-chatbot__skill-empty";
  empty.textContent = "No matching skills.";
  skillList.appendChild(empty);
}

function createPickerState({ input, skillList, loadSkillsFn }) {
  return {
    activeIndex: 0,
    input,
    loadSkillsFn,
    requestId: 0,
    skillList,
    suggestions: []
  };
}

function clearPicker(state) {
  state.suggestions = [];
  state.activeIndex = 0;
  clearList(state.skillList);
  setVisible(state.skillList, false);
}

function renderPicker(state) {
  clearList(state.skillList);
  if (!state.suggestions.length) {
    renderEmpty(state.skillList);
    setVisible(state.skillList, true);
    return;
  }
  state.suggestions.forEach((skill, index) => {
    state.skillList.appendChild(buildSkillSuggestionButton(skill, index, state.activeIndex));
  });
  setVisible(state.skillList, true);
}

function selectPickerSuggestion(state, index = state.activeIndex) {
  if (!state.input || !state.suggestions.length) {return false;}
  const skill = state.suggestions[index] || state.suggestions[0];
  const trigger = normalizeChatSkillTrigger(skill?.trigger || "");
  if (!trigger) {return false;}
  state.input.value = `$${trigger} `;
  clearPicker(state);
  state.input.focus?.();
  return true;
}

function movePickerSuggestion(state, delta) {
  if (!state.suggestions.length) {return false;}
  state.activeIndex = (state.activeIndex + delta + state.suggestions.length) % state.suggestions.length;
  renderPicker(state);
  return true;
}

async function updatePicker(state) {
  const query = getChatSkillQuery(state.input?.value || "");
  if (query === null) {
    clearPicker(state);
    return;
  }
  const nextRequestId = ++state.requestId;
  try {
    const skills = await state.loadSkillsFn();
    if (nextRequestId !== state.requestId) {return;}
    state.suggestions = filterChatSkillSuggestions(skills, query);
    state.activeIndex = 0;
    renderPicker(state);
  } catch (error) {
    console.warn("Failed to load chat skills.", error);
    clearPicker(state);
  }
}

function handlePickerKeydown(state, event) {
  const isVisible = Boolean(state.skillList && !state.skillList.hidden);
  if (!isVisible) {return false;}
  if (event.key === "ArrowDown") {
    event.preventDefault();
    return movePickerSuggestion(state, ONE);
  }
  if (event.key === "ArrowUp") {
    event.preventDefault();
    return movePickerSuggestion(state, PREVIOUS_SUGGESTION);
  }
  if (event.key === "Tab" || event.key === "Enter") {
    const didSelect = selectPickerSuggestion(state);
    if (didSelect) {event.preventDefault();}
    return didSelect;
  }
  if (event.key === "Escape") {
    event.preventDefault();
    clearPicker(state);
    return true;
  }
  return false;
}

function handlePickerClick(state, event) {
  const option = event?.target?.closest?.(CHAT_SKILL_TRIGGER_SELECTOR);
  if (!option) {return;}
  event.preventDefault?.();
  const trigger = option.dataset.codexChatSkillTrigger || "";
  const index = state.suggestions.findIndex((skill) => normalizeChatSkillTrigger(skill?.trigger || "") === trigger);
  selectPickerSuggestion(state, index >= 0 ? index : 0);
}

export function initCodexChatSkillPicker({ input, skillList, loadSkillsFn }) {
  const state = createPickerState({ input, skillList, loadSkillsFn });

  function handleInput() {
    void updatePicker(state);
  }

  function handleClick(event) {
    handlePickerClick(state, event);
  }

  input?.addEventListener("input", handleInput);
  skillList?.addEventListener("click", handleClick);

  return {
    clear: () => clearPicker(state),
    handleKeydown: (event) => handlePickerKeydown(state, event),
    cleanup() {
      input?.removeEventListener("input", handleInput);
      skillList?.removeEventListener("click", handleClick);
      state.requestId += ONE;
      clearPicker(state);
    }
  };
}
