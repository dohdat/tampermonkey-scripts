import { TASK_NOTES_CALLOUT_ICON, TASK_NOTES_QUOTE_ICON, TASK_NOTES_STYLED_TEXT_TAGS } from "./task-notes-constants.js";

class TaskNotesTextBlock {
  static isReadOnlySupported = true;
  static conversionConfig = { export: "text", import: "text" };
  static sanitize = { text: { br: true } };

  static get pasteConfig() {
    return { tags: [TASK_NOTES_STYLED_TEXT_TAGS[this.type].toUpperCase()] };
  }

  constructor({ data, readOnly }) {
    this.text = data.text ?? "";
    this.readOnly = readOnly;
  }

  render() {
    const { type, toolbox } = this.constructor;
    const element = document.createElement(TASK_NOTES_STYLED_TEXT_TAGS[type]);
    element.className = "task-notes-text-block";
    element.setAttribute("data-test-skedpal", `task-notes-${type}-block`);
    if (!this.readOnly) {
      element.contentEditable = "true";
      element.setAttribute("aria-label", toolbox.title);
      element.setAttribute("data-placeholder", `Add a ${type}...`);
    }
    element.innerHTML = this.text;
    this.element = element;
    return element;
  }

  save(element) {
    return { text: element.textContent.trim() ? element.innerHTML : "" };
  }

  merge({ text }) {
    this.element.insertAdjacentHTML("beforeend", text);
    this.element.normalize();
  }

  onPaste(event) {
    this.element.innerHTML = event.detail.data.innerHTML;
  }
}

export class TaskNotesQuoteTool extends TaskNotesTextBlock {
  static type = "quote";
  static toolbox = { title: "Quote", icon: TASK_NOTES_QUOTE_ICON };
}

export class TaskNotesCalloutTool extends TaskNotesTextBlock {
  static type = "callout";
  static toolbox = { title: "Callout", icon: TASK_NOTES_CALLOUT_ICON };
}
