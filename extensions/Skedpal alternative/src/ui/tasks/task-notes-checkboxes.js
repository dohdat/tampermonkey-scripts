import { TASK_NOTES_CHECKLIST_FAILED_MARKER } from "../../core/constants.js";

const TASK_NOTES_TEXT_NODE = 3;
const TASK_NOTES_TREE_WALKER_TEXT = 4;
const TASK_NOTES_FIRST_CHECKBOX_INDEX = 0;
const TASK_NOTES_BEFORE_FIRST_CHECKBOX_INDEX = -1;
const TASK_NOTES_CHECKBOX_LINE_RE = /^(\s*)(?:[-*]\s+)?\[([- xX])\]\s*/;
const TASK_NOTES_CHECKBOX_MARKER_RE = /\[([- xX])\]/g;

function createTaskNotesTextNode(value) {
  if (typeof document?.createTextNode === "function") {
    return document.createTextNode(value);
  }
  return { nodeType: TASK_NOTES_TEXT_NODE, textContent: value };
}

function createTaskNotesFragment() {
  if (typeof document?.createDocumentFragment === "function") {
    return document.createDocumentFragment();
  }
  const span = document.createElement("span");
  span.setAttribute("data-test-skedpal", "task-notes-checkbox-fragment");
  return span;
}

function createTaskNotesCheckbox(index, marker, disabled) {
  const checked = marker.toLowerCase() === "x";
  const failed = marker === TASK_NOTES_CHECKLIST_FAILED_MARKER;
  const checkbox = document.createElement("span");
  checkbox.setAttribute("role", "checkbox");
  checkbox.setAttribute("aria-checked", failed ? "mixed" : String(checked));
  checkbox.setAttribute("aria-disabled", String(disabled));
  checkbox.className = "task-notes-checkbox";
  checkbox.dataset.taskNotesCheckboxIndex = String(index);
  const action = checked ? "Mark note item incomplete" : "Mark note item complete";
  checkbox.setAttribute("aria-label", failed ? "Failed checklist item" : action);
  checkbox.setAttribute("data-test-skedpal", "task-notes-checkbox");
  return checkbox;
}

function createTaskNotesCheckboxLabel(value) {
  const label = document.createElement("span");
  label.className = "task-notes-checkbox-label";
  label.textContent = value;
  label.setAttribute("data-test-skedpal", "task-notes-checkbox-label");
  return label;
}

function collectTaskNotesTextNodesWithWalker(root) {
  if (typeof document?.createTreeWalker !== "function") {return null;}
  const walker = document.createTreeWalker(root, TASK_NOTES_TREE_WALKER_TEXT);
  const nodes = [];
  let node = walker.nextNode();
  while (node) {
    nodes.push(node);
    node = walker.nextNode();
  }
  return nodes;
}

function collectTaskNotesTextNodesFallback(root, nodes = []) {
  Array.from(root?.childNodes || []).forEach((node) => {
    if (node?.nodeType === TASK_NOTES_TEXT_NODE) {
      nodes.push(node);
      return;
    }
    collectTaskNotesTextNodesFallback(node, nodes);
  });
  return nodes;
}

function collectTaskNotesTextNodes(root) {
  return collectTaskNotesTextNodesWithWalker(root) || collectTaskNotesTextNodesFallback(root);
}

function replaceTaskNotesTextNodeWithCheckbox(node, index, match, disabled) {
  const text = node.nodeValue ?? node.textContent ?? "";
  const fragment = createTaskNotesFragment();
  const prefix = match[1] || "";
  const remainder = text.slice(match[0].length);
  if (prefix) {
    fragment.appendChild(createTaskNotesTextNode(prefix));
  }
  fragment.appendChild(createTaskNotesCheckbox(index, match[2], disabled));
  fragment.appendChild(createTaskNotesCheckboxLabel(remainder));
  if (typeof node.replaceWith === "function") {
    node.replaceWith(fragment);
    return;
  }
  node.parentNode?.replaceChild?.(fragment, node);
}

export function renderTaskNotesCheckboxes(root, { disabled = false } = {}) {
  let checkboxIndex = 0;
  collectTaskNotesTextNodes(root).forEach((node) => {
    const text = node.nodeValue ?? node.textContent ?? "";
    const match = text.match(TASK_NOTES_CHECKBOX_LINE_RE);
    if (!match) {return;}
    replaceTaskNotesTextNodeWithCheckbox(node, checkboxIndex, match, disabled);
    checkboxIndex += 1;
  });
  return checkboxIndex;
}

export function toggleTaskNotesCheckboxAtIndex(value, index, checked) {
  const source = String(value || "");
  const targetIndex = Number(index);
  if (!Number.isInteger(targetIndex) || targetIndex < TASK_NOTES_FIRST_CHECKBOX_INDEX) {return source;}
  let checkboxIndex = TASK_NOTES_BEFORE_FIRST_CHECKBOX_INDEX;
  let changed = false;
  const nextValue = source.replace(TASK_NOTES_CHECKBOX_MARKER_RE, (marker) => {
    checkboxIndex += 1;
    if (checkboxIndex !== targetIndex) {return marker;}
    changed = true;
    return checked ? "[x]" : "[ ]";
  });
  return changed ? nextValue : source;
}
