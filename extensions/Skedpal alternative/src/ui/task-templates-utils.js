import { caretDownIconSvg, caretRightIconSvg } from "./constants.js";

export function setDisclosureButtonState(
  button,
  expanded,
  {
    expandedLabel = "Collapse",
    collapsedLabel = "Expand"
  } = {}
) {
  if (!button) {return;}
  const label = expanded ? expandedLabel : collapsedLabel;
  button.innerHTML = expanded ? caretDownIconSvg : caretRightIconSvg;
  if (typeof button.removeAttribute === "function") {
    button.removeAttribute("title");
  } else if ("title" in button) {
    button.title = "";
  }
  button.setAttribute("data-skedpal-tooltip", label);
  button.setAttribute("aria-label", label);
  button.setAttribute("aria-expanded", String(expanded));
}

export function toggleTemplateSubtaskList(card, btn) {
  if (!card || !btn) {return false;}
  const subtaskList = card.querySelector?.("[data-template-subtask-list]");
  if (!subtaskList) {return false;}
  const isHidden = subtaskList.classList.toggle("hidden");
  setDisclosureButtonState(btn, !isHidden);
  return !isHidden;
}

export function getNextTemplateOrder(templates) {
  const orders = (templates || [])
    .map((template) => Number(template?.order))
    .filter((order) => Number.isFinite(order));
  const maxOrder = orders.length ? Math.max(...orders) : 0;
  return maxOrder + 1;
}

export function getExpandedTemplateIds(list) {
  const expanded = new Set();
  const cards = list?.querySelectorAll?.("[data-template-card]") || [];
  cards.forEach((card) => {
    const templateId = card?.dataset?.templateId || "";
    if (!templateId) {return;}
    const subtaskList = card.querySelector?.("[data-template-subtask-list]");
    if (!subtaskList) {return;}
    const isHidden = subtaskList.classList?.contains?.("hidden")
      ?? String(subtaskList.className || "").split(" ").includes("hidden");
    if (!isHidden) {
      expanded.add(templateId);
    }
  });
  return expanded;
}

export function getExpandedTemplateSubtaskIds(list) {
  const expandedByTemplate = new Map();
  for (const branch of list.querySelectorAll("[data-test-skedpal='task-template-subtask-children']:not(.hidden)")) {
    const { templateId, parentSubtaskId } = branch.dataset;
    if (!expandedByTemplate.has(templateId)) {expandedByTemplate.set(templateId, new Set());}
    expandedByTemplate.get(templateId).add(parentSubtaskId);
  }
  return expandedByTemplate;
}

export function buildTemplateSubtaskTree(subtasks) {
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
  return { roots: childrenByParent.get("") || [], childrenByParent };
}

export function renderTemplateSubtaskTree(container, subtasks, { buildSubtaskRow, expandedSubtaskIds = new Set() }) {
  const { templateId } = container.dataset;
  const { roots, childrenByParent } = buildTemplateSubtaskTree(subtasks);
  const visited = new Set();
  const appendSubtask = (subtask, parentContainer) => {
    if (subtask.id && visited.has(subtask.id)) {return;}
    if (subtask.id) {visited.add(subtask.id);}
    const node = document.createElement("div");
    node.dataset.subtaskId = subtask.id || "";
    node.setAttribute("data-template-subtask-node", "true");
    node.setAttribute("data-test-skedpal", "task-template-subtask-node");
    const children = childrenByParent.get(subtask.id) || [];
    const isExpanded = expandedSubtaskIds.has(subtask.id);
    node.appendChild(buildSubtaskRow(subtask, templateId, { hasChildren: children.length > 0, isExpanded }));
    if (children.length) {
      const childWrap = document.createElement("div");
      childWrap.className = `task-template-branch${isExpanded ? "" : " hidden"}`;
      childWrap.setAttribute("data-test-skedpal", "task-template-subtask-children");
      childWrap.setAttribute("data-template-subtask-container", "true");
      childWrap.dataset.parentSubtaskId = subtask.id || "";
      childWrap.dataset.templateId = templateId;
      node.appendChild(childWrap);
      children.forEach((child) => appendSubtask(child, childWrap));
    }
    parentContainer.appendChild(node);
  };
  roots.forEach((subtask) => appendSubtask(subtask, container));
}

export function getTemplateCardFromNode(node) {
  if (!node?.closest) {return null;}
  return node.closest("[data-template-card]");
}
