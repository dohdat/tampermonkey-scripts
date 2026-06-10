import {
  deleteChatSkill,
  getAllChatSkills,
  saveChatSkill
} from "../data/db.js";
import { normalizeChatSkillTrigger } from "./chat-skills.js";
import { buildIconButton } from "./icon-button.js";

let editingSkillId = "";

function getById(root, id) {
  return root.getElementById?.(id) || null;
}

function getRefs(root = document) {
  return {
    add: getById(root, "chat-skill-add"),
    cancel: getById(root, "chat-skill-cancel"),
    form: getById(root, "chat-skill-form"),
    instructions: getById(root, "chat-skill-instructions"),
    list: getById(root, "chat-skill-list"),
    modal: getById(root, "chat-skill-modal"),
    modalTitle: getById(root, "chat-skill-modal-title"),
    name: getById(root, "chat-skill-name"),
    status: getById(root, "chat-skill-status"),
    submit: getById(root, "chat-skill-save"),
    trigger: getById(root, "chat-skill-trigger")
  };
}

function setTestId(node, value) {
  node.setAttribute("data-test-skedpal", value);
  return node;
}

function setStatus(refs, message = "", variant = "info") {
  if (!refs.status) {return;}
  refs.status.textContent = message;
  refs.status.dataset.variant = variant;
}

function sortSkills(skills = []) {
  return [...(Array.isArray(skills) ? skills : [])].sort((a, b) =>
    String(a?.name || a?.trigger || "").localeCompare(String(b?.name || b?.trigger || ""))
  );
}

function resetForm(refs) {
  editingSkillId = "";
  if (refs.name) {refs.name.value = "";}
  if (refs.trigger) {refs.trigger.value = "";}
  if (refs.instructions) {refs.instructions.value = "";}
  if (refs.submit) {refs.submit.textContent = "Save Skill";}
  if (refs.modalTitle) {refs.modalTitle.textContent = "Add skill";}
}

function fillForm(refs, skill) {
  editingSkillId = skill?.id || "";
  if (refs.name) {refs.name.value = skill?.name || "";}
  if (refs.trigger) {refs.trigger.value = skill?.trigger || "";}
  if (refs.instructions) {refs.instructions.value = skill?.instructions || "";}
  if (refs.submit) {refs.submit.textContent = "Update Skill";}
  if (refs.modalTitle) {refs.modalTitle.textContent = "Edit skill";}
}

function openSkillModal(refs) {
  if (!refs.modal) {return;}
  refs.modal.hidden = false;
  refs.modal.classList.remove("hidden");
  document.body?.classList?.add("modal-open");
  refs.name?.focus?.();
}

function closeSkillModal(refs) {
  if (!refs.modal) {return;}
  refs.modal.hidden = true;
  refs.modal.classList.add("hidden");
  document.body?.classList?.remove("modal-open");
}

function buildSkillRow(skill) {
  const row = setTestId(document.createElement("article"), "chat-skill-row");
  row.className =
    "grid gap-2 rounded-xl border border-slate-800 bg-slate-950/60 px-3 py-2 md:grid-cols-[minmax(0,1fr)_auto] md:items-start";
  row.dataset.chatSkillId = skill.id || "";

  const copy = setTestId(document.createElement("div"), "chat-skill-row-copy");
  copy.className = "min-w-0 space-y-1";

  const title = setTestId(document.createElement("div"), "chat-skill-row-title");
  title.className = "break-words text-sm font-semibold text-slate-100";
  title.textContent = skill.name || "Untitled skill";

  const trigger = setTestId(document.createElement("div"), "chat-skill-row-trigger");
  trigger.className = "text-xs font-semibold text-lime-300";
  trigger.textContent = `$${skill.trigger || ""}`;

  const instructions = setTestId(document.createElement("p"), "chat-skill-row-instructions");
  instructions.className = "line-clamp-3 text-xs leading-snug text-slate-400";
  instructions.textContent = skill.instructions || "";

  const actions = setTestId(document.createElement("div"), "chat-skill-row-actions");
  actions.className = "flex shrink-0 flex-wrap items-center gap-1.5";

  const edit = buildIconButton({
    label: "Edit skill",
    preset: "edit",
    className: "title-icon-btn chat-skill-edit-btn",
    dataset: { chatSkillEdit: skill.id || "" },
    testId: "chat-skill-edit",
    iconTestId: "chat-skill-edit-icon",
    labelTestId: "chat-skill-edit-label"
  });

  const remove = buildIconButton({
    label: "Delete skill",
    preset: "delete",
    className: "title-icon-btn chat-skill-delete-btn",
    dataset: { chatSkillDelete: skill.id || "" },
    testId: "chat-skill-delete",
    iconTestId: "chat-skill-delete-icon",
    labelTestId: "chat-skill-delete-label"
  });

  copy.appendChild(title);
  copy.appendChild(trigger);
  copy.appendChild(instructions);
  actions.appendChild(edit);
  actions.appendChild(remove);
  row.appendChild(copy);
  row.appendChild(actions);
  return row;
}

function renderEmptyList(refs) {
  const empty = setTestId(document.createElement("div"), "chat-skill-empty");
  empty.className =
    "rounded-xl border border-dashed border-slate-700 bg-slate-950/50 px-3 py-3 text-sm text-slate-400";
  empty.textContent = "No chat skills yet.";
  refs.list.appendChild(empty);
}

function renderSkillList(refs, skills = []) {
  if (!refs.list) {return;}
  refs.list.innerHTML = "";
  const sorted = sortSkills(skills);
  if (!sorted.length) {
    renderEmptyList(refs);
    return;
  }
  sorted.forEach((skill) => refs.list.appendChild(buildSkillRow(skill)));
}

function validateSkillFormValues({ name, trigger, instructions }, skills = []) {
  if (!name) {
    throw new Error("Name is required.");
  }
  if (!trigger) {
    throw new Error("Trigger is required.");
  }
  if (!instructions) {
    throw new Error("Instructions are required.");
  }
  const duplicate = skills.find(
    (skill) =>
      skill?.id !== editingSkillId &&
      normalizeChatSkillTrigger(skill?.trigger) === trigger
  );
  if (duplicate) {
    throw new Error(`$${trigger} already exists.`);
  }
}

async function loadAndRenderSkills(refs) {
  const skills = await getAllChatSkills();
  renderSkillList(refs, skills);
  return skills;
}

function createSkillFromForm(refs, skills = []) {
  const name = String(refs.name?.value || "").trim();
  const trigger = normalizeChatSkillTrigger(refs.trigger?.value || name);
  const instructions = String(refs.instructions?.value || "").trim();
  validateSkillFormValues({ name, trigger, instructions }, skills);
  const now = new Date().toISOString();
  return {
    createdAt: skills.find((skill) => skill?.id === editingSkillId)?.createdAt || now,
    id: editingSkillId || globalThis.crypto?.randomUUID?.() || `chat-skill-${Date.now()}`,
    instructions,
    name,
    trigger,
    updatedAt: now
  };
}

export async function saveChatSkillFromSettings(refs = getRefs()) {
  const skills = await getAllChatSkills();
  const skill = createSkillFromForm(refs, skills);
  await saveChatSkill(skill);
  resetForm(refs);
  renderSkillList(refs, await getAllChatSkills());
  setStatus(refs, `Saved $${skill.trigger}.`, "success");
  closeSkillModal(refs);
  return skill;
}

async function handleSubmit(event) {
  event?.preventDefault?.();
  const refs = getRefs();
  setStatus(refs, "Saving...", "loading");
  try {
    await saveChatSkillFromSettings(refs);
  } catch (error) {
    setStatus(refs, error?.message || "Failed to save skill.", "error");
  }
}

async function handleListClick(event) {
  const target = event?.target;
  const editButton = target?.closest?.("[data-chat-skill-edit]");
  const deleteButton = target?.closest?.("[data-chat-skill-delete]");
  if (!editButton && !deleteButton) {return;}
  event.preventDefault?.();
  const refs = getRefs();
  const skills = await getAllChatSkills();
  if (editButton) {
    const skill = skills.find((entry) => entry?.id === editButton.dataset.chatSkillEdit);
    if (skill) {
      fillForm(refs, skill);
      setStatus(refs, `Editing $${skill.trigger}.`, "info");
      openSkillModal(refs);
    }
    return;
  }
  const skill = skills.find((entry) => entry?.id === deleteButton.dataset.chatSkillDelete);
  if (!skill) {return;}
  await deleteChatSkill(skill.id);
  if (editingSkillId === skill.id) {
    resetForm(refs);
    closeSkillModal(refs);
  }
  renderSkillList(refs, await getAllChatSkills());
  setStatus(refs, `Deleted $${skill.trigger}.`, "success");
}

function handleAddClick(event) {
  event?.preventDefault?.();
  const refs = getRefs();
  resetForm(refs);
  setStatus(refs, "");
  openSkillModal(refs);
}

function handleCancelClick(event) {
  event?.preventDefault?.();
  const refs = getRefs();
  resetForm(refs);
  closeSkillModal(refs);
  setStatus(refs, "");
}

function handleModalClick(event) {
  const refs = getRefs();
  if (event?.target === refs.modal) {
    handleCancelClick(event);
  }
}

function handleDocumentKeydown(event) {
  if (event?.key !== "Escape") {return;}
  const refs = getRefs();
  if (!refs.modal || refs.modal.hidden) {return;}
  handleCancelClick(event);
}

function handleTriggerBlur(event) {
  const input = event?.currentTarget;
  if (!input) {return;}
  input.value = normalizeChatSkillTrigger(input.value);
}

export function initChatSkillsSettings(root = document) {
  const refs = getRefs(root);
  if (!refs.form || !refs.list) {return () => {};}
  void loadAndRenderSkills(refs).catch((error) => {
    console.warn("Failed to load chat skills.", error);
    setStatus(refs, "Failed to load skills.", "error");
  });
  refs.add?.addEventListener("click", handleAddClick);
  refs.form.addEventListener("submit", handleSubmit);
  refs.list.addEventListener("click", handleListClick);
  refs.cancel?.addEventListener("click", handleCancelClick);
  refs.modal?.addEventListener("click", handleModalClick);
  refs.trigger?.addEventListener("blur", handleTriggerBlur);
  document.addEventListener("keydown", handleDocumentKeydown);
  return () => {
    refs.add?.removeEventListener("click", handleAddClick);
    refs.form?.removeEventListener("submit", handleSubmit);
    refs.list?.removeEventListener("click", handleListClick);
    refs.cancel?.removeEventListener("click", handleCancelClick);
    refs.modal?.removeEventListener("click", handleModalClick);
    refs.trigger?.removeEventListener("blur", handleTriggerBlur);
    document.removeEventListener("keydown", handleDocumentKeydown);
  };
}
