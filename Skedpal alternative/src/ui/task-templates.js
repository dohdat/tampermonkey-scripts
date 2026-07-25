import {
  getAllTaskTemplates,
  saveTaskTemplate,
  deleteTaskTemplate
} from "../data/db.js";
import {
  SORT_AFTER,
  caretDownIconSvg,
  caretRightIconSvg,
  domRefs
} from "./constants.js";
import { buildIconButton } from "./icon-button.js";
import { formatDurationShort } from "./duration-utils.js";
import { state } from "./state/page-state.js";
import { openTemplateEditor, openTemplateSubtaskEditor } from "./tasks/tasks-actions.js";
import { buildTaskCardShell } from "./tasks/task-card.js";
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
  toggleTemplateSubtaskList
} from "./task-templates-utils.js";
import { destroyTemplateSortables, setupTemplateSortables } from "./task-template-sortable.js";

const SORT_BEFORE = -1;

function buildTemplateTaskShell(template, { dataTest, depth = 0, hasChildren = false } = {}) {
  const shell = buildTaskCardShell(
    {
      id: template?.id || "",
      title: getTemplateTitle(template),
      durationMin: Number(template?.durationMin) || 0
    },
    {
      dataTest,
      depth,
      hasChildren
    }
  );
  const surface = shell.querySelector?.('[data-test-skedpal="task-card-surface"]') || shell.children?.[0];
  if (surface?.style) {
    surface.style.padding = "var(--space-0-55)";
  }
  return { shell, surface };
}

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

function buildTemplateDragHandle({ subtaskId = "" } = {}) {
  const dragHandle = document.createElement("button");
  dragHandle.type = "button";
  dragHandle.className = "title-icon-btn task-drag-handle cursor-all-scroll";
  dragHandle.setAttribute("data-skedpal-tooltip", "Drag to move");
  dragHandle.setAttribute("aria-label", "Drag to move");
  const handleAttr = subtaskId ? "data-template-subtask-drag-handle" : "data-template-drag-handle";
  dragHandle.setAttribute(handleAttr, "true");
  dragHandle.setAttribute(
    "data-test-skedpal",
    subtaskId ? "task-template-subtask-drag-handle" : "task-template-drag-handle"
  );
  if (subtaskId) {
    dragHandle.dataset.subtaskId = subtaskId;
  }
  const dot = document.createElement("span");
  dot.className = "task-drag-handle__dot";
  dot.setAttribute("aria-hidden", "true");
  dot.setAttribute("data-test-skedpal", "task-template-drag-handle-dot");
  dragHandle.appendChild(dot);
  return dragHandle;
}

function buildTemplateCollapseButton(template, isExpanded) {
  const tooltipText = isExpanded ? "Collapse template subtasks" : "Expand template subtasks";
  const collapseBtn = document.createElement("button");
  collapseBtn.type = "button";
  collapseBtn.dataset.templateToggleSubtasks = template?.id || "";
  collapseBtn.className = "title-icon-btn task-collapse-btn";
  collapseBtn.setAttribute("data-skedpal-tooltip", tooltipText);
  collapseBtn.setAttribute("aria-label", tooltipText);
  collapseBtn.setAttribute("aria-expanded", isExpanded ? "true" : "false");
  collapseBtn.setAttribute("data-test-skedpal", "task-template-collapse-btn");
  collapseBtn.innerHTML = isExpanded ? caretDownIconSvg : caretRightIconSvg;
  return collapseBtn;
}

function buildTemplateSubtaskCollapseButton(subtask, isExpanded = true) {
  const tooltipText = isExpanded ? "Collapse template subtasks" : "Expand template subtasks";
  const collapseBtn = document.createElement("button");
  collapseBtn.type = "button";
  collapseBtn.dataset.templateToggleSubtaskChildren = subtask?.id || "";
  collapseBtn.className = "title-icon-btn task-collapse-btn";
  collapseBtn.setAttribute("data-skedpal-tooltip", tooltipText);
  collapseBtn.setAttribute("aria-label", tooltipText);
  collapseBtn.setAttribute("aria-expanded", isExpanded ? "true" : "false");
  collapseBtn.setAttribute("data-test-skedpal", "task-template-subtask-collapse-btn");
  collapseBtn.innerHTML = isExpanded ? caretDownIconSvg : caretRightIconSvg;
  return collapseBtn;
}

function toggleTemplateSubtaskChildren(btn) {
  if (!btn) {return;}
  const node = btn.closest?.("[data-template-subtask-node]");
  const childWrap = node?.querySelector?.(":scope > [data-template-subtask-container]");
  if (!childWrap) {return;}
  const isHidden = childWrap.classList.toggle("hidden");
  setDisclosureButtonState(btn, !isHidden, {
    expandedLabel: "Collapse template subtasks",
    collapsedLabel: "Expand template subtasks"
  });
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

function appendTemplateSubtaskControls(row, subtask, hasChildren) {
  row.appendChild(buildTemplateDragHandle({ subtaskId: subtask.id || "" }));
  if (hasChildren) {
    row.appendChild(buildTemplateSubtaskCollapseButton(subtask, false));
  }
}

function buildSubtaskRow(subtask, templateId, hasChildren = false) {
  const { shell: row, surface } = buildTemplateTaskShell(subtask, {
    dataTest: "task-template-subtask-row",
    depth: 0,
    hasChildren
  });
  row.setAttribute("data-test-skedpal", "task-template-subtask-row");
  row.setAttribute("data-template-subtask-row", "true");
  row.dataset.subtaskId = subtask.id || "";
  row.dataset.templateId = templateId || "";
  appendTemplateSubtaskControls(row, subtask, hasChildren);

  const header = document.createElement("div");
  header.className = "task-title-row title-hover-group";
  header.setAttribute("data-test-skedpal", "task-template-subtask-title-row");

  const titleCluster = document.createElement("div");
  titleCluster.className = "task-title-cluster";
  titleCluster.setAttribute("data-test-skedpal", "task-template-subtask-title-cluster");
  const titleWrap = buildTemplateTitle(subtask, 0, { isSubtask: true, showCount: false });

  const actions = document.createElement("div");
  actions.className = "task-template-subtask-actions task-title-actions title-actions task-title-hover-actions";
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
  titleCluster.appendChild(titleWrap);
  titleCluster.appendChild(actions);
  header.appendChild(titleCluster);
  surface.appendChild(header);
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
    const children = childrenByParent.get(subtask.id) || [];
    node.appendChild(buildSubtaskRow(subtask, templateId, children.length > 0));
    if (children.length) {
      const childWrap = document.createElement("div");
      childWrap.className = "ml-3 hidden space-y-1.5 border-l border-slate-800/60 pl-2";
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

function buildTemplateTitle(template, subtaskCount, { isSubtask = false, showCount = true } = {}) {
  const titleWrap = document.createElement("h3");
  titleWrap.className = `task-title-main ${isSubtask ? "text-sm" : "text-base"} ${
    subtaskCount > 0 ? "font-semibold" : "font-normal"
  }`;
  titleWrap.setAttribute("data-test-skedpal", "task-template-title-wrap");
  const title = document.createElement("div");
  title.className = "task-title-text";
  title.textContent = getTemplateTitle(template);
  title.setAttribute("data-test-skedpal", isSubtask ? "task-template-subtask-title" : "task-template-title");
  title.setAttribute("data-skedpal-tooltip", title.textContent);
  if (isSubtask) {
    title.classList.add("task-title-text--subtask");
  }
  titleWrap.appendChild(title);
  if (showCount) {
    const count = document.createElement("span");
    count.className = "pill pill-muted";
    count.textContent = `${subtaskCount} ${subtaskCount === 1 ? "subtask" : "subtasks"}`;
    count.setAttribute("data-test-skedpal", "task-template-subtask-count");
    titleWrap.appendChild(count);
  }
  return titleWrap;
}

function buildTemplateActions(template) {
  const actions = document.createElement("div");
  actions.className = "task-template-actions task-title-actions title-actions task-title-hover-actions";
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
  return actions;
}

function buildTemplateSubtaskList(template, isExpanded) {
  if (!Array.isArray(template.subtasks) || template.subtasks.length === 0) {return null;}
  const subtaskList = document.createElement("div");
  subtaskList.className = `grid gap-1.5 pt-1${isExpanded ? "" : " hidden"}`;
  subtaskList.dataset.templateSubtaskList = template.id || "";
  subtaskList.dataset.templateId = template.id || "";
  subtaskList.dataset.parentSubtaskId = "";
  subtaskList.setAttribute("data-template-subtask-container", "true");
  subtaskList.setAttribute("data-test-skedpal", "task-template-subtask-list");
  renderSubtaskTree(subtaskList, template.id, template.subtasks);
  return subtaskList;
}

function buildTemplateCard(template, isExpanded) {
  const subtaskCount = (template.subtasks || []).length;
  const { shell: card, surface } = buildTemplateTaskShell(template, {
    dataTest: "task-template-card",
    hasChildren: subtaskCount > 0
  });
  card.setAttribute("data-test-skedpal", "task-template-card");
  card.setAttribute("data-template-card", "true");
  card.dataset.templateId = template.id || "";
  card.appendChild(buildTemplateDragHandle());
  if (subtaskCount > 0) {
    card.appendChild(buildTemplateCollapseButton(template, isExpanded));
  }

  const header = document.createElement("div");
  header.className = "task-title-row title-hover-group";
  header.setAttribute("data-test-skedpal", "task-template-header");

  const titleWrap = buildTemplateTitle(template, subtaskCount);
  const durationPill = document.createElement("span");
  durationPill.className = "pill pill-muted pill--subtask";
  durationPill.setAttribute("data-test-skedpal", "task-template-duration");
  durationPill.textContent = formatDurationShort(Number(template.durationMin) || 0);
  const titleCluster = document.createElement("div");
  titleCluster.className = "task-title-cluster";
  titleCluster.setAttribute("data-test-skedpal", "task-template-title-cluster");
  const actions = buildTemplateActions(template);
  titleCluster.appendChild(titleWrap);
  titleCluster.appendChild(durationPill);
  titleCluster.appendChild(actions);
  header.appendChild(titleCluster);
  surface.appendChild(header);

  const subtaskList = buildTemplateSubtaskList(template, isExpanded);
  if (subtaskList) {
    surface.appendChild(subtaskList);
  }

  return card;
}

export function renderTaskTemplates() {
  const list = domRefs.taskTemplateList;
  if (!list) {return;}
  const expandedIds = state.expandedTaskTemplateIds instanceof Set ? state.expandedTaskTemplateIds : new Set();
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
      const isExpanded = toggleTemplateSubtaskList(card, btn);
      const templateId = btn.dataset.templateToggleSubtasks || card?.dataset?.templateId || "";
      if (!templateId) {return;}
      if (!(state.expandedTaskTemplateIds instanceof Set)) {state.expandedTaskTemplateIds = new Set();}
      if (isExpanded) {
        state.expandedTaskTemplateIds.add(templateId);
      } else {
        state.expandedTaskTemplateIds.delete(templateId);
      }
    }
  },
  {
    when: (btn) => Boolean(btn.dataset.templateToggleSubtaskChildren),
    run: (btn) => {
      toggleTemplateSubtaskChildren(btn);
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
