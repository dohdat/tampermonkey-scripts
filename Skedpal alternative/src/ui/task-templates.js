import {
  getAllTaskTemplates,
  saveTaskTemplate,
  deleteTaskTemplate
} from "../data/db.js";
import {
  SORT_AFTER,
  domRefs
} from "./constants.js";
import { buildIconButton } from "./icon-button.js";
import { state } from "./state/page-state.js";
import { openTemplateEditor, openTemplateSubtaskEditor } from "./tasks/tasks-actions.js";
import {
  buildTemplateAttachImageButton,
  buildTemplateAttachmentCountButton,
  cleanupTemplateAttachmentInput,
  createTemplateImagePasteController,
  getTemplateImageCount,
  openTemplateAttachmentPicker,
  openTemplateAttachments
} from "./task-template-attachments.js";
import {
  setDisclosureButtonState,
  toggleTemplateSubtaskList,
  getExpandedTemplateIds,
} from "./task-templates-utils.js";
import { destroyTemplateSortables, setupTemplateSortables } from "./task-template-sortable.js";

const SORT_BEFORE = -1;

function buildTemplateActionButton({
  label,
  iconSvg,
  preset = "",
  dataset = {},
  testId,
  className = "title-icon-btn",
  color = ""
}) {
  return buildIconButton({
    label,
    iconSvg,
    preset,
    className,
    dataset,
    testId,
    color
  });
}

function getTemplateTitle(template) {
  return template?.title || "Untitled template";
}

function getTemplateOrder(template) {
  const order = Number(template?.order);
  return Number.isFinite(order) ? order : null;
}

function sortTemplates(list) {
  return [...list].sort((a, b) => {
    const orderA = getTemplateOrder(a);
    const orderB = getTemplateOrder(b);
    if (orderA !== null && orderB !== null && orderA !== orderB) {
      return orderA - orderB;
    }
    if (orderA !== null && orderB === null) {return SORT_BEFORE;}
    if (orderA === null && orderB !== null) {return SORT_AFTER;}
    return getTemplateTitle(a).localeCompare(getTemplateTitle(b));
  });
}

function renderEmptyTemplateList(container) {
  const empty = document.createElement("div");
  empty.className =
    "flex items-center justify-center rounded-xl border-dashed border-slate-700 bg-slate-900/60 px-3 py-3 text-sm text-slate-400";
  empty.textContent = "No task templates yet.";
  empty.setAttribute("data-test-skedpal", "task-template-empty");
  container.appendChild(empty);
}

function buildSubtaskRow(subtask, templateId) {
  const row = document.createElement("div");
  row.className =
    "group grid gap-1.5 rounded-xl border border-slate-800/70 bg-slate-950/60 px-2.5 py-1.5 text-sm text-slate-200 md:grid-cols-[minmax(0,1fr)_auto] md:items-center";
  row.setAttribute("data-test-skedpal", "task-template-subtask-row");
  row.setAttribute("data-template-subtask-row", "true");
  row.dataset.subtaskId = subtask.id || "";
  row.tabIndex = 0;

  const content = document.createElement("div");
  content.className = "flex min-w-0 items-center gap-1.5";
  content.setAttribute("data-test-skedpal", "task-template-subtask-content");

  const dragHandle = document.createElement("button");
  dragHandle.type = "button";
  dragHandle.className =
    "cursor-all-scroll rounded-lg border border-slate-800 px-1.5 py-0.5 text-xs font-semibold text-slate-400 opacity-0 transition group-hover:opacity-100 hover:border-lime-400 hover:text-lime-300";
  dragHandle.title = "Drag subtask";
  dragHandle.setAttribute("aria-label", "Drag subtask");
  dragHandle.innerHTML = `<svg aria-hidden="true" viewBox="0 0 20 20" width="14" height="14" fill="currentColor"><path d="M7 4.5a1.25 1.25 0 1 1-2.5 0A1.25 1.25 0 0 1 7 4.5ZM7 10a1.25 1.25 0 1 1-2.5 0A1.25 1.25 0 0 1 7 10Zm-1.25 6.75a1.25 1.25 0 1 0 0-2.5 1.25 1.25 0 0 0 0 2.5ZM15.5 4.5a1.25 1.25 0 1 1-2.5 0 1.25 1.25 0 0 1 2.5 0ZM14.25 11.25a1.25 1.25 0 1 0 0-2.5 1.25 1.25 0 0 0 0 2.5Zm1.25 4a1.25 1.25 0 1 1-2.5 0 1.25 1.25 0 0 1 2.5 0Z"></path></svg>`;
  dragHandle.setAttribute("data-template-subtask-drag-handle", "true");
  dragHandle.setAttribute("data-test-skedpal", "task-template-subtask-drag-handle");

  const label = document.createElement("div");
  label.className = "min-w-0 break-words text-sm font-semibold leading-tight text-slate-100";
  label.textContent = getTemplateTitle(subtask);
  label.setAttribute("data-test-skedpal", "task-template-subtask-title");
  label.title = label.textContent;

  const actions = document.createElement("div");
  actions.className = "task-template-subtask-actions flex flex-wrap items-center gap-1";
  actions.setAttribute("data-test-skedpal", "task-template-subtask-actions");

  const addChildBtn = buildTemplateActionButton({
    label: "Add subtask",
    preset: "add",
    dataset: { templateAddChildSubtask: subtask.id || "", templateId },
    testId: "task-template-subtask-add-child",
    className: "title-icon-btn title-icon-btn--add"
  });

  const editBtn = buildTemplateActionButton({
    label: "Edit subtask",
    preset: "edit",
    dataset: { templateSubtaskEdit: subtask.id || "", templateId },
    testId: "task-template-subtask-edit"
  });

  const removeBtn = buildTemplateActionButton({
    label: "Remove subtask",
    preset: "delete",
    dataset: { templateSubtaskDelete: subtask.id || "", templateId },
    testId: "task-template-subtask-delete",
    className: "title-icon-btn border-slate-700 bg-slate-800 text-slate-300"
  });
  const attachmentCountBtn = buildTemplateAttachmentCountButton({
    templateId,
    subtaskId: subtask.id || "",
    count: getTemplateImageCount(subtask)
  });
  const attachImageBtn = buildTemplateAttachImageButton(templateId, subtask.id || "");

  if (attachmentCountBtn) {
    actions.appendChild(attachmentCountBtn);
  }
  actions.appendChild(attachImageBtn);
  actions.appendChild(addChildBtn);
  actions.appendChild(editBtn);
  actions.appendChild(removeBtn);
  content.appendChild(dragHandle);
  content.appendChild(label);
  row.appendChild(content);
  row.appendChild(actions);
  return row;
}

function buildTemplateSubtaskTree(subtasks) {
  const items = Array.isArray(subtasks) ? subtasks : [];
  const ids = new Set(items.map((entry) => entry.id).filter(Boolean));
  const childrenByParent = items.reduce((map, subtask) => {
    const parentKey =
      subtask.subtaskParentId && ids.has(subtask.subtaskParentId)
        ? subtask.subtaskParentId
        : "";
    if (!map.has(parentKey)) {map.set(parentKey, []);}
    map.get(parentKey).push(subtask);
    return map;
  }, new Map());
  return {
    roots: childrenByParent.get("") || [],
    childrenByParent
  };
}

function collectTemplateDescendantIds(subtasks, parentId) {
  if (!parentId) {return new Set();}
  const { childrenByParent } = buildTemplateSubtaskTree(subtasks);
  const toRemove = new Set([parentId]);
  const stack = [parentId];
  while (stack.length) {
    const current = stack.pop();
    const children = childrenByParent.get(current) || [];
    children.forEach((child) => {
      if (!child.id || toRemove.has(child.id)) {return;}
      toRemove.add(child.id);
      stack.push(child.id);
    });
  }
  return toRemove;
}

function renderSubtaskTree(container, templateId, subtasks) {
  const { roots, childrenByParent } = buildTemplateSubtaskTree(subtasks);
  const visited = new Set();
  const appendSubtask = (subtask, parentContainer) => {
    if (subtask.id && visited.has(subtask.id)) {return;}
    if (subtask.id) {visited.add(subtask.id);}
    const node = document.createElement("div");
    node.className = "space-y-2";
    node.dataset.subtaskId = subtask.id || "";
    node.setAttribute("data-template-subtask-node", "true");
    node.setAttribute("data-test-skedpal", "task-template-subtask-node");
    node.appendChild(buildSubtaskRow(subtask, templateId));
    const children = childrenByParent.get(subtask.id) || [];
    if (children.length) {
      const childWrap = document.createElement("div");
      childWrap.className = "ml-3 space-y-1.5 border-l border-slate-800/60 pl-3";
      childWrap.setAttribute("data-test-skedpal", "task-template-subtask-children");
      childWrap.setAttribute("data-template-subtask-container", "true");
      childWrap.dataset.parentSubtaskId = subtask.id || "";
      childWrap.dataset.templateId = templateId || "";
      node.appendChild(childWrap);
      children.forEach((child) => appendSubtask(child, childWrap));
    }
    parentContainer.appendChild(node);
  };
  roots.forEach((subtask) => appendSubtask(subtask, container));
}

function buildTemplateTitle(template, subtaskCount) {
  const titleWrap = document.createElement("div");
  titleWrap.className = "group flex min-w-0 items-center gap-1.5";
  titleWrap.setAttribute("data-test-skedpal", "task-template-title-wrap");
  const dragHandle = document.createElement("button");
  dragHandle.type = "button";
  dragHandle.className =
    "cursor-all-scroll rounded-lg border border-slate-700 px-1.5 py-0.5 text-xs font-semibold text-slate-300 opacity-0 transition group-hover:opacity-100 hover:border-lime-400 hover:text-lime-300";
  dragHandle.title = "Drag template";
  dragHandle.setAttribute("aria-label", "Drag template");
  dragHandle.innerHTML = `<svg aria-hidden="true" viewBox="0 0 20 20" width="14" height="14" fill="currentColor"><path d="M7 4.5a1.25 1.25 0 1 1-2.5 0A1.25 1.25 0 0 1 7 4.5ZM7 10a1.25 1.25 0 1 1-2.5 0A1.25 1.25 0 0 1 7 10Zm-1.25 6.75a1.25 1.25 0 1 0 0-2.5 1.25 1.25 0 0 0 0 2.5ZM15.5 4.5a1.25 1.25 0 1 1-2.5 0 1.25 1.25 0 0 1 2.5 0ZM14.25 11.25a1.25 1.25 0 1 0 0-2.5 1.25 1.25 0 0 0 0 2.5Zm1.25 4a1.25 1.25 0 1 1-2.5 0 1.25 1.25 0 0 1 2.5 0Z"></path></svg>`;
  dragHandle.setAttribute("data-template-drag-handle", "true");
  dragHandle.setAttribute("data-test-skedpal", "task-template-drag-handle");
  const title = document.createElement("span");
  title.className = "min-w-0 truncate text-sm font-semibold text-slate-100";
  title.textContent = getTemplateTitle(template);
  title.setAttribute("data-test-skedpal", "task-template-title");
  title.title = title.textContent;
  const count = document.createElement("span");
  count.className =
    "rounded-full border border-slate-700 bg-slate-800/70 px-1.5 py-0.5 text-[11px] font-semibold leading-none text-slate-200";
  count.textContent = `${subtaskCount} ${subtaskCount === 1 ? "subtask" : "subtasks"}`;
  count.setAttribute("data-test-skedpal", "task-template-subtask-count");
  titleWrap.appendChild(dragHandle);
  titleWrap.appendChild(title);
  titleWrap.appendChild(count);
  return titleWrap;
}

function buildTemplateActions(template, subtaskCount, isExpanded) {
  const actions = document.createElement("div");
  actions.className = "task-template-actions flex flex-wrap items-center gap-1";
  actions.setAttribute("data-test-skedpal", "task-template-actions");
  const addSubtaskBtn = buildTemplateActionButton({
    label: "Add subtask",
    preset: "add",
    dataset: { templateAddSubtask: template.id || "" },
    testId: "task-template-add-subtask",
    className: "title-icon-btn title-icon-btn--add"
  });

  const editBtn = buildTemplateActionButton({
    label: "Edit template",
    preset: "edit",
    dataset: { templateEdit: template.id || "" },
    testId: "task-template-edit"
  });

  const deleteBtn = buildTemplateActionButton({
    label: "Delete template",
    preset: "delete",
    dataset: { templateDelete: template.id || "" },
    testId: "task-template-delete",
    className: "title-icon-btn border-slate-700 bg-slate-800 text-slate-300"
  });
  const attachmentCountBtn = buildTemplateAttachmentCountButton({
    templateId: template.id || "",
    count: getTemplateImageCount(template)
  });
  const attachImageBtn = buildTemplateAttachImageButton(template.id || "");

  if (attachmentCountBtn) {
    actions.appendChild(attachmentCountBtn);
  }
  actions.appendChild(attachImageBtn);
  actions.appendChild(addSubtaskBtn);
  actions.appendChild(editBtn);
  actions.appendChild(deleteBtn);
  if (subtaskCount > 0) {
    const toggleBtn = buildTemplateActionButton({
      label: isExpanded ? "Collapse template subtasks" : "Expand template subtasks",
      iconSvg: "",
      dataset: { templateToggleSubtasks: template.id || "" },
      testId: "task-template-toggle"
    });
    setDisclosureButtonState(toggleBtn, isExpanded, {
      expandedLabel: "Collapse template subtasks",
      collapsedLabel: "Expand template subtasks"
    });
    actions.appendChild(toggleBtn);
  }
  return actions;
}

function buildTemplateSubtaskList(template, isExpanded) {
  if (!Array.isArray(template.subtasks) || template.subtasks.length === 0) {return null;}
  const subtaskList = document.createElement("div");
  subtaskList.className = `grid gap-1.5${isExpanded ? "" : " hidden"}`;
  subtaskList.dataset.templateSubtaskList = template.id || "";
  subtaskList.dataset.templateId = template.id || "";
  subtaskList.dataset.parentSubtaskId = "";
  subtaskList.setAttribute("data-template-subtask-container", "true");
  subtaskList.setAttribute("data-test-skedpal", "task-template-subtask-list");
  renderSubtaskTree(subtaskList, template.id, template.subtasks);
  return subtaskList;
}

function buildTemplateCard(template, isExpanded) {
  const card = document.createElement("div");
  card.className = "space-y-2 rounded-2xl border border-slate-800 bg-slate-900/70 p-3 shadow-sm";
  card.setAttribute("data-test-skedpal", "task-template-card");
  card.setAttribute("data-template-card", "true");
  card.dataset.templateId = template.id || "";
  card.tabIndex = 0;

  const header = document.createElement("div");
  header.className = "grid gap-2 md:grid-cols-[minmax(0,1fr)_auto] md:items-center";
  header.setAttribute("data-test-skedpal", "task-template-header");

  const subtaskCount = (template.subtasks || []).length;
  const titleWrap = buildTemplateTitle(template, subtaskCount);
  const actions = buildTemplateActions(template, subtaskCount, isExpanded);
  header.appendChild(titleWrap);
  header.appendChild(actions);
  card.appendChild(header);

  const subtaskList = buildTemplateSubtaskList(template, isExpanded);
  if (subtaskList) {
    card.appendChild(subtaskList);
  }

  return card;
}

export function renderTaskTemplates() {
  const list = domRefs.taskTemplateList;
  if (!list) {return;}
  const expandedIds = getExpandedTemplateIds(list);
  list.innerHTML = "";
  const templates = sortTemplates(state.taskTemplatesCache || []);
  if (!templates.length) {
    renderEmptyTemplateList(list);
    destroyTemplateSortables();
    return;
  }
  const fragment = document.createDocumentFragment();
  templates.forEach((template) => {
    const isExpanded = expandedIds.has(template.id || "");
    fragment.appendChild(buildTemplateCard(template, isExpanded));
  });
  list.appendChild(fragment);
  setupTemplateSortables(list);
}

export async function loadTaskTemplates() {
  const templates = await getAllTaskTemplates();
  state.taskTemplatesCache = Array.isArray(templates) ? templates : [];
  renderTaskTemplates();
  window.dispatchEvent(new CustomEvent("skedpal:templates-loaded"));
}

async function handleTemplateDelete(templateId) {
  if (!templateId) {return;}
  await deleteTaskTemplate(templateId);
  await loadTaskTemplates();
  window.dispatchEvent(new CustomEvent("skedpal:templates-updated"));
}

function findTemplateById(templateId) {
  return (state.taskTemplatesCache || []).find((template) => template.id === templateId) || null;
}

function findTemplateSubtask(templateId, subtaskId) {
  const template = findTemplateById(templateId);
  if (!template) {return { template: null, subtask: null };}
  const subtask = (template.subtasks || []).find((entry) => entry.id === subtaskId) || null;
  return { template, subtask };
}

const templateClickHandlers = [
  {
    when: (btn) => Boolean(btn.dataset.templateAttachImage),
    run: (btn) => {
      openTemplateAttachmentPicker(
        btn.dataset.templateAttachImage,
        btn.dataset.templateAttachmentSubtask || ""
      );
    }
  },
  {
    when: (btn) => Boolean(btn.dataset.templateViewAttachments),
    run: (btn) => {
      void openTemplateAttachments(
        btn.dataset.templateViewAttachments,
        btn.dataset.templateAttachmentSubtask || ""
      );
    }
  },
  {
    when: (btn) => Boolean(btn.dataset.templateToggleSubtasks),
    run: (btn) => {
      const card = btn.closest?.("[data-template-id]");
      toggleTemplateSubtaskList(card, btn);
    }
  },
  {
    when: (btn) => Boolean(btn.dataset.templateEdit),
    run: (btn) => {
      const template = findTemplateById(btn.dataset.templateEdit);
      if (template) {
        openTemplateEditor(template);
      }
    }
  },
  {
    when: (btn) => Boolean(btn.dataset.templateDelete),
    run: (btn) => {
      void handleTemplateDelete(btn.dataset.templateDelete);
    }
  },
  {
    when: (btn) => Boolean(btn.dataset.templateAddSubtask),
    run: (btn) => {
      const template = findTemplateById(btn.dataset.templateAddSubtask);
      if (template) {
        openTemplateSubtaskEditor(template, null);
      }
    }
  },
  {
    when: (btn) => Boolean(btn.dataset.templateAddChildSubtask && btn.dataset.templateId),
    run: (btn) => {
      const template = findTemplateById(btn.dataset.templateId);
      if (template) {
        openTemplateSubtaskEditor(template, null, btn.dataset.templateAddChildSubtask);
      }
    }
  },
  {
    when: (btn) => Boolean(btn.dataset.templateSubtaskEdit && btn.dataset.templateId),
    run: (btn) => {
      const { template, subtask } = findTemplateSubtask(
        btn.dataset.templateId,
        btn.dataset.templateSubtaskEdit
      );
      if (template && subtask) {
        openTemplateSubtaskEditor(template, subtask);
      }
    }
  },
  {
    when: (btn) => Boolean(btn.dataset.templateSubtaskDelete && btn.dataset.templateId),
    run: (btn) => {
      const template = findTemplateById(btn.dataset.templateId);
      if (!template) {return;}
      const toRemove = collectTemplateDescendantIds(
        template.subtasks || [],
        btn.dataset.templateSubtaskDelete
      );
      const nextSubtasks = (template.subtasks || []).filter(
        (entry) => !entry.id || !toRemove.has(entry.id)
      );
      const updated = { ...template, subtasks: nextSubtasks };
      void saveTaskTemplate(updated).then(() => {
        window.dispatchEvent(new CustomEvent("skedpal:templates-updated"));
      });
    }
  }
];

function handleTemplateListClick(event) {
  const btn = event.target.closest("button");
  if (!btn) {return;}
  const match = templateClickHandlers.find((handler) => handler.when(btn));
  if (!match) {return;}
  match.run(btn);
}

export function initTaskTemplates() {
  const { taskTemplateNewBtn, taskTemplateList, taskTemplateToggleBtn, taskTemplateListWrap } = domRefs;
  const cleanupFns = [];
  const templateImagePasteController = createTemplateImagePasteController();
  const handleNewClick = () => openTemplateEditor(null);
  if (taskTemplateNewBtn) {
    taskTemplateNewBtn.addEventListener("click", handleNewClick);
    cleanupFns.push(() => taskTemplateNewBtn.removeEventListener("click", handleNewClick));
  }
  const handleToggleClick = () => {
    if (!taskTemplateListWrap || !taskTemplateToggleBtn) {return;}
    const isHidden = taskTemplateListWrap.classList.toggle("hidden");
    setDisclosureButtonState(taskTemplateToggleBtn, !isHidden, {
      expandedLabel: "Collapse templates",
      collapsedLabel: "Expand templates"
    });
  };
  if (taskTemplateToggleBtn) {
    setDisclosureButtonState(taskTemplateToggleBtn, !taskTemplateListWrap?.classList.contains("hidden"), {
      expandedLabel: "Collapse templates",
      collapsedLabel: "Expand templates"
    });
    taskTemplateToggleBtn.addEventListener("click", handleToggleClick);
    cleanupFns.push(() => taskTemplateToggleBtn.removeEventListener("click", handleToggleClick));
  }
  if (taskTemplateList) {
    taskTemplateList.addEventListener("click", handleTemplateListClick);
    cleanupFns.push(() => taskTemplateList.removeEventListener("click", handleTemplateListClick));
    const handleTemplatePasteTargetFocus = (event) => {
      templateImagePasteController.setActiveTargetFromNode(event.target);
    };
    const handleTemplatePasteTargetPointerDown = (event) => {
      templateImagePasteController.setActiveTargetFromNode(event.target);
    };
    taskTemplateList.addEventListener("focusin", handleTemplatePasteTargetFocus);
    taskTemplateList.addEventListener("pointerdown", handleTemplatePasteTargetPointerDown);
    cleanupFns.push(() => taskTemplateList.removeEventListener("focusin", handleTemplatePasteTargetFocus));
    cleanupFns.push(() =>
      taskTemplateList.removeEventListener("pointerdown", handleTemplatePasteTargetPointerDown)
    );
  }
  const handleTemplateImagePaste = (event) => {
    void templateImagePasteController.handlePaste(event);
  };
  document.addEventListener("paste", handleTemplateImagePaste);
  cleanupFns.push(() => document.removeEventListener("paste", handleTemplateImagePaste));
  const handleTemplatesUpdated = () => {
    void loadTaskTemplates();
  };
  window.addEventListener("skedpal:templates-updated", handleTemplatesUpdated);
  cleanupFns.push(() => window.removeEventListener("skedpal:templates-updated", handleTemplatesUpdated));
  return () => {
    destroyTemplateSortables();
    cleanupTemplateAttachmentInput();
    templateImagePasteController.clearActiveTarget();
    cleanupFns.forEach((cleanup) => cleanup());
  };
}
