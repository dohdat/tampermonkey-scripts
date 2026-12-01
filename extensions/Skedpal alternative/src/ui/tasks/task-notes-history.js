import { TASK_NOTES_HISTORY_LIMIT } from "./task-notes-constants.js";
import { normalizeTaskNotesEditorJsData } from "./task-notes-editorjs-data.js";

function describeBlock(block) {
  const [normalized] = normalizeTaskNotesEditorJsData({ blocks: [block] }).blocks;
  return normalized ?? { type: block.type, style: block.data?.style };
}

function makeEntry(data) {
  if (!data?.blocks) {return null;}
  return { data, signature: JSON.stringify(data.blocks.map(describeBlock)) };
}

export function createTaskNotesHistory() {
  const entries = [];
  let index = 0, pending = Promise.resolve();

  function record(data) {
    const entry = Promise.resolve(data).then(makeEntry).catch(() => null);
    pending = pending.then(async () => {
      const next = await entry;
      if (!next || next.signature === entries[index]?.signature) {return;}
      entries.splice(index + 1, entries.length, next);
      if (entries.length > TASK_NOTES_HISTORY_LIMIT) {entries.shift();}
      index = entries.length - 1;
    });
    return pending;
  }

  async function step(currentData, redo, apply) {
    await record(currentData);
    const next = redo ? index + 1 : index - 1;
    if (!entries[next]) {return;}
    await apply(entries[next].data);
    index = next;
  }

  return { record, step };
}

function isHistoryShortcut(event) {
  return (event.ctrlKey || event.metaKey) && !event.altKey && !event.isComposing
    && !event.defaultPrevented && event.key.toLowerCase() === "z";
}

export function setupTaskNotesHistoryShortcuts(scope, onHistory) {
  if (!scope?.addEventListener) {return () => {};}
  function handleHistoryKeydown(event) {
    if (!isHistoryShortcut(event) || event.target?.matches?.("input")) {return;}
    event.preventDefault();
    event.stopImmediatePropagation();
    if (!event.repeat) {void onHistory(Boolean(event.shiftKey));}
  }
  scope.addEventListener("keydown", handleHistoryKeydown, true);
  return () => scope.removeEventListener("keydown", handleHistoryKeydown, true);
}
