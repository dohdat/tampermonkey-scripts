import { saveTaskTemplate } from "../data/db.js";
import Sortable from "../../vendor/sortable.esm.js";
import {
  ONE_HUNDRED,
  TEMPLATE_SORTABLE_STYLE_ID
} from "./constants.js";
import { state } from "./state/page-state.js";
import { getTemplateCardFromNode } from "./task-templates-utils.js";

let templateSortableInstances = [];

function getTemplateOrder(template) {
  const order = Number(template?.order);
  return Number.isFinite(order) ? order : null;
}

function ensureTemplateSortableStyles() {
  if (document.getElementById(TEMPLATE_SORTABLE_STYLE_ID)) {return;}
  const style = document.createElement("style");
  style.id = TEMPLATE_SORTABLE_STYLE_ID;
  style.setAttribute("data-test-skedpal", "task-template-sortable-styles");
  style.textContent = `
.template-sortable-ghost { opacity: 0.55; }
.template-sortable-drag { opacity: 0.9; }
.template-sortable-chosen {
  box-shadow: 0 10px 25px rgba(var(--color-lime-400-rgb), 0.25);
  outline: 2px solid rgba(var(--color-lime-400-rgb), 0.35);
  outline-offset: 2px;
}
`;
  document.head.appendChild(style);
}

export function destroyTemplateSortables() {
  templateSortableInstances.forEach((instance) => instance?.destroy?.());
  templateSortableInstances = [];
}

function collectTemplateCards(list) {
  return [...(list?.querySelectorAll?.(":scope > [data-template-id]") || [])];
}

async function handleTemplateListSortEnd(event) {
  if (!event?.to || (event.from === event.to && event.oldIndex === event.newIndex)) {return;}
  const list = event.to;
  const cards = collectTemplateCards(list);
  if (!cards.length) {return;}
  const templatesById = new Map(
    (state.taskTemplatesCache || []).map((template) => [template.id, template])
  );
  const updates = [];
  cards.forEach((card, index) => {
    const templateId = card.dataset.templateId;
    if (!templateId) {return;}
    const template = templatesById.get(templateId);
    if (!template) {return;}
    const order = index + 1;
    if (getTemplateOrder(template) !== order) {
      updates.push({ ...template, order });
    }
  });
  if (!updates.length) {return;}
  await Promise.all(updates.map((template) => saveTaskTemplate(template)));
  window.dispatchEvent(new CustomEvent("skedpal:templates-updated"));
}

function getTemplateSubtaskList(card) {
  return card?.querySelector?.("[data-template-subtask-list]") || null;
}

function buildSubtaskOrderFromDom(container, parentId, store) {
  const nodes = [...(container?.children || [])].filter(
    (node) => node?.dataset?.templateSubtaskNode === "true"
  );
  nodes.forEach((node) => {
    const subtaskId = node.dataset.subtaskId;
    if (!subtaskId) {return;}
    const original = store.subtasksById.get(subtaskId);
    if (!original) {return;}
    const desiredParentId = parentId || null;
    store.nextSubtasks.push(
      (original.subtaskParentId || null) === desiredParentId
        ? original
        : { ...original, subtaskParentId: desiredParentId }
    );
    const childContainer = node.querySelector(":scope > [data-template-subtask-container]");
    if (childContainer) {
      buildSubtaskOrderFromDom(childContainer, subtaskId, store);
    }
  });
}

function buildTemplateSubtasksFromDom(card, template) {
  const list = getTemplateSubtaskList(card);
  if (!list) {return Array.isArray(template.subtasks) ? template.subtasks : [];}
  const subtasksById = new Map(
    (template.subtasks || []).map((subtask) => [subtask.id, subtask])
  );
  const store = { subtasksById, nextSubtasks: [] };
  buildSubtaskOrderFromDom(list, "", store);
  return store.nextSubtasks;
}

function hasSubtaskOrderChanged(currentSubtasks, nextSubtasks) {
  if (currentSubtasks.length !== nextSubtasks.length) {return true;}
  for (let i = 0; i < currentSubtasks.length; i += 1) {
    const current = currentSubtasks[i];
    const next = nextSubtasks[i];
    if (current?.id !== next?.id) {return true;}
    if ((current?.subtaskParentId || null) !== (next?.subtaskParentId || null)) {return true;}
  }
  return false;
}

function findTemplateById(templateId) {
  return (state.taskTemplatesCache || []).find((template) => template.id === templateId) || null;
}

async function handleTemplateSubtaskSortEnd(event) {
  if (!event?.to) {return;}
  if (event.from === event.to && event.oldIndex === event.newIndex) {return;}
  const container = event.to;
  const card = getTemplateCardFromNode(container);
  const templateId = card?.dataset?.templateId || "";
  if (!templateId || !card) {return;}
  const template = findTemplateById(templateId);
  if (!template) {return;}
  const nextSubtasks = buildTemplateSubtasksFromDom(card, template);
  if (!hasSubtaskOrderChanged(template.subtasks || [], nextSubtasks)) {return;}
  await saveTaskTemplate({ ...template, subtasks: nextSubtasks });
  window.dispatchEvent(new CustomEvent("skedpal:templates-updated"));
}

function isSubtaskMoveValid(event) {
  const dragged = event?.dragged;
  const targetContainer = event?.to;
  if (!dragged || !targetContainer) {return true;}
  return !dragged.contains(targetContainer);
}

export function setupTemplateSortables(list) {
  destroyTemplateSortables();
  if (!list || typeof list.addEventListener !== "function") {return;}
  if (typeof window === "undefined" || typeof document === "undefined") {return;}
  ensureTemplateSortableStyles();
  templateSortableInstances.push(new Sortable(list, {
    animation: ONE_HUNDRED,
    draggable: "[data-template-id]",
    handle: "[data-template-drag-handle]",
    ghostClass: "template-sortable-ghost",
    chosenClass: "template-sortable-chosen",
    dragClass: "template-sortable-drag",
    swapThreshold: 0.65,
    onEnd: handleTemplateListSortEnd
  }));
  list.querySelectorAll("[data-template-subtask-container]").forEach((container) => {
    templateSortableInstances.push(new Sortable(container, {
      group: {
        name: `template-subtasks-${container.dataset.templateId || "default"}`,
        pull: true,
        put: true
      },
      animation: ONE_HUNDRED,
      draggable: "[data-template-subtask-node]",
      handle: "[data-template-subtask-drag-handle]",
      ghostClass: "template-sortable-ghost",
      chosenClass: "template-sortable-chosen",
      dragClass: "template-sortable-drag",
      swapThreshold: 0.65,
      onMove: isSubtaskMoveValid,
      onEnd: handleTemplateSubtaskSortEnd
    }));
  });
}
