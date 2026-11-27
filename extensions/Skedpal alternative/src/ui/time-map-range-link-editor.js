import { buildIconButton } from "./icon-button.js";
import { bindTaskLinkEditor, renderTaskLinkEditor } from "./tasks/task-link-editor.js";
import { normalizeTaskLinksInputValue } from "./tasks/task-links.js";

function createFieldElement(tag, testId, className = "") {
  const node = document.createElement(tag);
  node.setAttribute("data-test-skedpal", testId);
  node.className = className;
  return node;
}

export function createTimeMapRangeLinkEditor(block, baseTaskLinks) {
  const baseLinks = normalizeTaskLinksInputValue(baseTaskLinks);
  const field = createFieldElement("div", "task-link-inline-field", "timemap-block-time-editor__link-field");
  field.setAttribute("role", "group");
  field.setAttribute("aria-label", "Links when scheduled here");
  const header = createFieldElement("div", "timemap-block-time-editor-link-header", "timemap-block-time-editor__link-header");
  const label = createFieldElement("span", "timemap-block-time-editor-link-label");
  label.textContent = "Links when scheduled here";

  const reset = createFieldElement("button", "timemap-block-time-editor-link-reset", "btn ghost");
  reset.type = "button";
  reset.textContent = "Use task links";
  reset.classList.toggle("hidden", block.dataset.linkOverride === undefined);

  const add = buildIconButton({
    label: "Add link",
    preset: "add",
    className: "title-icon-btn task-link-editor__add",
    testId: "task-link-add",
    iconTestId: "timemap-block-time-editor-link-add-icon",
    labelTestId: "timemap-block-time-editor-link-add-label"
  });

  const input = createFieldElement("input", "task-link-input");
  input.type = "hidden";
  input.value = block.dataset.linkOverride ?? baseLinks;
  const list = createFieldElement("div", "task-link-list", "task-link-editor__list");
  header.appendChild(label);
  header.appendChild(reset);
  header.appendChild(add);
  field.appendChild(header);
  field.appendChild(input);
  field.appendChild(list);

  function syncLinkOverride(value) {
    const links = normalizeTaskLinksInputValue(value);
    if (value && !links) {return;}
    if (links === baseLinks) {
      delete block.dataset.linkOverride;
    } else {
      block.dataset.linkOverride = links;
    }
    reset.classList.toggle("hidden", block.dataset.linkOverride === undefined);
  }

  function handleReset() {
    syncLinkOverride(baseLinks);
    input.value = baseLinks;
    renderTaskLinkEditor(field);
    add.focus();
  }

  const cleanupLinkEditor = bindTaskLinkEditor(field, syncLinkOverride);
  reset.addEventListener("click", handleReset);
  return {
    node: field,
    cleanup() {
      cleanupLinkEditor();
      reset.removeEventListener("click", handleReset);
    }
  };
}
