import { duplicateIconSvg } from "../constants.js";
import { TASK_NOTES_DUPLICATE_ACTION } from "./task-notes-constants.js";

export function insertTaskNotesCopies(editor, copies, afterId) {
  const afterIndex = editor.blocks.getBlockIndex(afterId);
  if (afterIndex < 0 || !copies.length) {return false;}
  let index = afterIndex + 1;
  let lastCopy;
  // Insert emits the Editor.js change event and allocates a new ID for each copy.
  for (const { type, data } of copies) {
    lastCopy = editor.blocks.insert(type, data, undefined, index, false);
    index += 1;
  }
  editor.caret.setToBlock(lastCopy, "end");
  return true;
}

export class TaskNotesDuplicateTune {
  static isTune = true;

  constructor({ api, block, config }) {
    this.api = api;
    this.block = block;
    this.onBlockDuplicate = config.onBlockDuplicate;
  }

  render() {
    return {
      name: TASK_NOTES_DUPLICATE_ACTION,
      title: "Duplicate",
      icon: duplicateIconSvg.replace("<svg ", '<svg data-test-skedpal="task-notes-duplicate-block-icon" '),
      closeOnActivate: true,
      onActivate: () => this.duplicateBlock()
    };
  }

  async duplicateBlock() {
    try {
      const saved = await this.block.save();
      if (!saved || !this.block.holder.isConnected) {return;}
      const copy = { type: saved.tool, data: structuredClone(saved.data) };
      if (insertTaskNotesCopies(this.api, [copy], this.block.id)) {this.onBlockDuplicate();}
    } catch (error) {
      console.warn("Failed to duplicate the task notes block.", error);
    }
  }
}
