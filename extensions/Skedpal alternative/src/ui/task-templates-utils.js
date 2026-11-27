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

export function getTemplateCardFromNode(node) {
  if (!node?.closest) {return null;}
  return node.closest("[data-template-card]");
}
